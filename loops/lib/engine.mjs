// The loop engine. A run is a graph of cards; each card is one agent's job, run inside three loops:
//   1. the verify loop: agent works -> scope check -> deterministic checks -> retry with the failures as feedback
//   2. the evaluator loop: an independent agent judges the work and can send it back with fixes
//   3. the human loop: gates and questions wait in the inbox; answers flow into the next prompts
// State lives on disk (board, inbox, ledger), so a run survives a crash and resumes where it stopped.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { LOOPS, REPO, now, readJSON, readText, writeJSON, matchesAny, newRunId, frontmatter, sleep, log, color, NEVER_COPY } from './util.mjs';
import { runPaths, ledger, loadBoard, saveBoard, loadInbox, saveInbox, addInboxItem, applyDecisions } from './store.mjs';
import { initWorkspace, addWorktree, commitAll, merge, removeWorktree, head, diffRange, statusFiles, discard } from './git.mjs';
import { composePrompt, expandCmd } from './prompt.mjs';
import { runAgent } from './runner.mjs';

export const CONFIG = readJSON(path.join(LOOPS, 'loops.config.json'), {});
const tail = (s, n) => (s.length > n ? `…${s.slice(-n)}` : s);
const hhmm = () => new Date().toTimeString().slice(0, 8);

export function plan(bookingPath, { pipeline = 'booking', mock = false } = {}) {
  const booking = readJSON(bookingPath, null);
  if (!booking) throw new Error(`cannot read booking ${bookingPath}`);
  const pipe = readJSON(path.join(LOOPS, 'pipelines', `${pipeline}.json`), null);
  if (!pipe) throw new Error(`unknown pipeline ${pipeline}`);
  const id = newRunId(booking.booking_id || booking.id || 'run');
  const p = runPaths(id);
  initWorkspace(p.workspace, { templateDir: pipe.template ? path.join(REPO, pipe.template) : null, booking, symlink: pipe.symlink || [], context: pipe.context || [] });
  const cards = pipe.cards.map((c) => {
    const fm = frontmatter(readText(path.join(LOOPS, 'agents', `${c.role}.md`)));
    return {
      kind: 'build', depends_on: [], scope: [], checks: [], inputs: [], outputs: [], acceptance: [], skills: [], intro: pipe.intro || null, ...c,
      model: c.model || (CONFIG.models && CONFIG.models[c.role]) || fm.model || (CONFIG.models && CONFIG.models.default) || 'claude-sonnet-5-5',
      tools: c.tools || (fm.tools ? fm.tools.split(',').map((t) => t.trim()).filter(Boolean) : ['Read', 'Write', 'Edit']),
      status: 'waiting', iter: 0, rounds: 0, feedback: [], events: [], cost: 0, turns: 0,
    };
  });
  const board = {
    id, pipeline, title: pipe.title, mock, status: 'planned', createdAt: now(),
    booking: { id: booking.booking_id, lab: booking.lab && booking.lab.name, provider: booking.provider && booking.provider.name, slot: booking.provider && booking.provider.slot, platform: booking.option && booking.option.platform && booking.option.platform.name, option: booking.source && booking.source.option_id },
    cards, cost: 0, budgetUsd: CONFIG.budgetUsd || 8, maxParallel: CONFIG.maxParallel || 3, handled: [],
  };
  saveBoard(id, board);
  writeJSON(path.join(p.dir, 'agent-settings.json'), {
    hooks: { PreToolUse: [{ matcher: 'Write|Edit|MultiEdit|NotebookEdit', hooks: [{ type: 'command', command: `node "${path.join(LOOPS, 'hooks', 'scope-guard.mjs')}"` }] }] },
  });
  const subject = booking.booking_id ? `booking ${booking.booking_id}` : (booking.id || path.basename(bookingPath));
  ledger(id, 'plan', `Planned ${cards.length} agents from the ${pipeline} loop for ${subject}`, { cite: [path.relative(REPO, path.resolve(bookingPath))] });
  return id;
}

export async function run(id) {
  const board = loadBoard(id);
  if (!board) throw new Error(`no run ${id}`);
  const p = runPaths(id);
  const byId = (cid) => board.cards.find((c) => c.id === cid);
  let dirty = true;
  let lastSave = 0;
  const save = (force = false) => {
    dirty = true;
    if (force || Date.now() - lastSave > 250) { saveBoard(id, board); lastSave = Date.now(); dirty = false; }
  };
  const say = (cid, msg, tone = '') => console.log(`${color.dim}${hhmm()}${color.off}  ${(cid || '').padEnd(9)} ${tone}${msg}${tone ? color.off : ''}`);
  let lock = Promise.resolve();
  const withLock = (fn) => { const next = lock.then(fn, fn); lock = next.catch(() => {}); return next; };

  for (const c of board.cards) if (c.status === 'running' || c.status === 'verifying') { c.status = 'ready'; c.iter = Math.max(0, c.iter - 1); }
  board.status = 'running';
  board.startedAt = board.startedAt || now();
  save(true);
  ledger(id, 'run', `Loop ${board.mock ? 'started in mock mode' : 'started'}`);

  const dependents = (cid) => {
    const out = new Set();
    const walk = (x) => board.cards.forEach((c) => { if (c.depends_on.includes(x) && !out.has(c.id)) { out.add(c.id); walk(c.id); } });
    walk(cid);
    return [...out].map(byId);
  };
  const reopen = (c, feedback, why, type = 'loop') => {
    c.status = 'ready';
    c.feedback = feedback;
    for (const d of dependents(c.id)) if (d.status !== 'running' && d.status !== 'verifying') d.status = 'waiting';
    ledger(id, type, why, { card: c.id });
    say(c.id, why, color.amber);
  };
  const gateItems = (inbox, c) => inbox.filter((i) => i.kind === 'gate' && i.card === c.id && i.iter === c.iter);
  function isReady(c, inbox) {
    return c.depends_on.every((d) => {
      const dc = byId(d);
      if (!dc || dc.status !== 'done') return false;
      if (dc.kind === 'evaluate' && dc.verdict !== 'pass' && !dc.override) return false;
      if ((dc.gates_after || []).length && !gateItems(inbox, dc).every((g) => g.status === 'approved')) return false;
      if ((dc.gates_after || []).length && gateItems(inbox, dc).length < dc.gates_after.length) return false;
      return !inbox.some((i) => i.kind === 'question' && i.card === d && i.blocking && i.status === 'open');
    });
  }

  async function launch(c) {
    c.iter += 1;
    c.status = 'running';
    c.startedAt = now();
    c.events = c.events.slice(-40);
    const branch = `card/${c.id}-${c.iter}`;
    const wt = path.join(p.wt, `${c.id}-${c.iter}`);
    await withLock(() => addWorktree(p.workspace, wt, branch));
    const upstream = c.depends_on.map((d) => ({ id: d, role: byId(d).role, handoff: readText(path.join(wt, '.loops', d, 'handoff.md')) }));
    let target = null;
    let diff = '';
    if (c.kind === 'evaluate') {
      const t = byId(c.target);
      target = { id: t.id, role: t.role, iter: t.iter, acceptance: t.acceptance, summary: t.summary };
      if (t.baseSha && t.lastMerge) diff = tail(diffRange(p.workspace, t.baseSha, t.lastMerge, t.outputs), 12000);
    }
    const decisions = loadInbox(id).filter((i) => i.status !== 'open' && ['gate', 'question'].includes(i.kind)).map((i) => ({ title: i.title, status: i.status, answer: i.answer }));
    const prompt = composePrompt({ card: c, upstream, decisions, diff, target });
    const cdir = path.join(p.cards, c.id);
    fs.mkdirSync(cdir, { recursive: true });
    fs.writeFileSync(path.join(cdir, `prompt-${c.iter}.md`), prompt);
    ledger(id, 'start', `${c.id} started, iteration ${c.iter}${board.mock ? '' : `, ${c.model}`}`, { card: c.id });
    say(c.id, `started, iteration ${c.iter}  ${color.dim}${board.mock ? 'mock' : c.model}`, color.blue);
    save(true);
    const res = await runAgent({
      cwd: wt, prompt, model: c.model, tools: c.tools, budgetUsd: c.budgetUsd || CONFIG.cardBudgetUsd,
      settingsPath: path.join(p.dir, 'agent-settings.json'), transcriptPath: path.join(cdir, `transcript-${c.iter}.jsonl`),
      mock: board.mock, role: c.role, cardId: c.id, iter: c.iter,
      env: { LOOPS_CARD: c.id, LOOPS_SCOPE: JSON.stringify([...c.scope, `.loops/${c.id}/**`]), LOOPS_WT: wt, LOOPS_LEDGER: p.ledger },
      onEvent: (e) => {
        const text = e.text.replace(/\s+/g, ' ').slice(0, 160);
        c.events.push({ t: now(), kind: e.kind, text });
        if (c.events.length > 40) c.events.shift();
        c.lastEvent = text;
        if (e.kind === 'tool') say(c.id, text, color.dim);
        save();
      },
    });
    c.cost += res.cost;
    c.turns += res.turns;
    board.cost = board.cards.reduce((s, x) => s + x.cost, 0);
    c.status = 'verifying';
    c.lastEvent = 'checking the work';
    save(true);
    await verify(c, wt, branch, res);
    save(true);
  }

  async function verify(c, wt, branch, res) {
    const problems = [];
    if (!res.ok) problems.push(`The agent session ended with an error: ${tail(String(res.error || ''), 600)}`);
    const allowed = [...c.scope, `.loops/${c.id}/**`];
    const changed = statusFiles(wt);
    const outside = changed.filter((f) => !matchesAny(f, allowed));
    if (outside.length) {
      discard(wt, outside);
      problems.push(`You changed files outside your scope; they were thrown away: ${outside.join(', ')}`);
      ledger(id, 'scope', `${c.id} wrote outside its scope, discarded: ${outside.join(', ')}`, { card: c.id });
    }
    const report = readJSON(path.join(wt, '.loops', c.id, 'report.json'), null);
    if (!report) problems.push(`No .loops/${c.id}/report.json was written.`);
    if (!fs.existsSync(path.join(wt, '.loops', c.id, 'handoff.md'))) problems.push(`No .loops/${c.id}/handoff.md was written.`);
    for (const o of c.outputs) if (!fs.existsSync(path.join(wt, o))) problems.push(`Missing output ${o}.`);
    if (c.kind === 'evaluate' && report && !['pass', 'fail'].includes(report.verdict)) problems.push('An evaluator report needs "verdict": "pass" or "fail".');
    const results = [];
    if (!problems.length) {
      for (const cmd of c.checks) {
        c.lastEvent = `check: ${cmd.replace('$LOOPS/checks/', '')}`;
        save();
        const r = await shellAsync(expandCmd(cmd), wt, { LOOPS });
        const out = r.out.trim();
        results.push({ cmd, ok: r.code === 0, out: tail(out, 1600) });
        if (r.code !== 0) problems.push(`Check failed: ${cmd}\n${tail(out, 1200)}`);
        say(c.id, `${r.code === 0 ? 'pass' : 'FAIL'}  ${cmd.replace('$LOOPS/checks/', '')}`, r.code === 0 ? color.green : color.red);
      }
    }
    c.checkResults = results;
    fs.writeFileSync(path.join(runPaths(id).cards, c.id, `checks-${c.iter}.txt`), results.map((r) => `$ ${r.cmd}\n${r.out}\n`).join('\n') || problems.join('\n\n'));
    if (report && report.status === 'blocked' && !problems.length) problems.push(`The agent reported it is blocked: ${report.summary || ''}`);

    if (problems.length) {
      await withLock(() => removeWorktree(runPaths(id).workspace, wt));
      const maxIter = (c.maxIter || CONFIG.maxIter || 3) + (c.iterBase || 0);
      ledger(id, 'verify', `${c.id} iteration ${c.iter} failed: ${problems[0].split('\n')[0]}`, { card: c.id, cite: [`cards/${c.id}/checks-${c.iter}.txt`] });
      if (c.iter < maxIter) return reopen(c, problems, `${c.id} goes around again with ${problems.length} fix${problems.length > 1 ? 'es' : ''}`);
      c.status = 'failed';
      c.feedback = problems;
      addInboxItem(id, { id: `failed-${c.id}-${c.iter}`, kind: 'failed', who: 'ops', card: c.id, iter: c.iter, title: `${c.id} still fails after ${c.iter} tries`, body: problems.join('\n\n').slice(0, 2000), approveLabel: 'Try once more', rejectLabel: 'Stop the run' });
      say(c.id, 'failed, waiting for a human', color.red);
      return;
    }

    await withLock(() => {
      commitAll(wt, `${c.id}: iteration ${c.iter}`);
      c.baseSha = head(runPaths(id).workspace);
      const m = merge(runPaths(id).workspace, branch, `merge ${c.id} (iteration ${c.iter})`);
      if (m.code !== 0) throw new Error(`merge of ${c.id} failed: ${m.out}`);
      c.lastMerge = head(runPaths(id).workspace);
      removeWorktree(runPaths(id).workspace, wt);
    });
    c.report = report;
    c.summary = report.summary || '';
    c.feedback = [];
    c.status = 'done';
    c.doneAt = now();
    c.lastEvent = c.summary;
    ledger(id, 'merge', `${c.id} merged as ${c.lastMerge}: ${c.summary}`, { card: c.id, commit: c.lastMerge, cite: (report.outputs || []).slice(0, 6) });
    say(c.id, `merged ${c.lastMerge}  ${color.dim}${c.summary.slice(0, 90)}`, color.green);
    (report.questions || []).forEach((q, i) => {
      if (!q || !q.q) return;
      addInboxItem(id, { id: `q-${c.id}-${c.iter}-${i}`, kind: 'question', who: q.who || 'lab', card: c.id, iter: c.iter, blocking: !!q.blocking, title: q.q, body: `Asked by the ${c.role}.`, cite: [`.loops/${c.id}/report.json`], approveLabel: 'Answer', rejectLabel: 'Dismiss' });
    });
    for (const g of c.gates_after || []) {
      addInboxItem(id, { id: `${g.id}-${c.iter}`, kind: 'gate', who: g.who || 'ops', card: c.id, iter: c.iter, action: g.action, onReject: g.onReject || 'reopen', title: g.title, body: g.body || '', cite: g.cite || c.outputs, approveLabel: g.approveLabel || 'Approve', rejectLabel: g.rejectLabel || 'Send back' });
      say('inbox', `${g.title}  ${color.dim}(${g.who || 'ops'})`, color.amber);
    }
    if (c.kind === 'evaluate') {
      const t = byId(c.target);
      c.verdict = report.verdict;
      c.score = report.score;
      if (report.verdict === 'pass') {
        ledger(id, 'verdict', `${c.id} passed ${t.id}${report.score != null ? `, score ${report.score}/10` : ''}`, { card: c.id, cite: [`.loops/${c.id}/report.json`] });
      } else {
        c.rounds += 1;
        const fb = (report.feedback && report.feedback.length ? report.feedback : ['The evaluator rejected the work without details.']).slice(0, 8);
        if (c.rounds >= (c.maxRounds || 2)) {
          addInboxItem(id, { id: `verdict-${c.id}-${c.rounds}`, kind: 'verdict', who: 'ops', card: c.id, iter: c.iter, title: `${c.id} still rejects ${t.id} after ${c.rounds} rounds`, body: fb.join('\n'), cite: [`.loops/${c.id}/report.json`], approveLabel: 'Ship as is', rejectLabel: 'Stop the run' });
        } else {
          t.iterBase = t.iter;
          reopen(t, fb, `${c.id} sent ${t.id} back: ${fb[0].slice(0, 140)}`);
        }
      }
    }
  }

  function handleDecisions(inbox) {
    let touched = false;
    for (const item of inbox) {
      if (item.status === 'open' || board.handled.includes(item.id)) continue;
      board.handled.push(item.id);
      const c = item.card && byId(item.card);
      if (item.kind === 'gate' && item.status === 'rejected' && c) {
        if (item.onReject === 'finish') { board.finishNote = `Not deployed: ${item.answer || 'rejected'}`; continue; }
        // a rejected gate reopens the card with the human's words as feedback
        for (const g of inbox) if (g.kind === 'gate' && g.card === c.id && g.status === 'open') { g.status = 'superseded'; board.handled.push(g.id); touched = true; }
        reopen(c, [`A human (${item.who}) sent this back: ${item.answer || 'no reason given'}`], `${item.who === 'lab' ? 'Lab' : item.who === 'provider' ? 'Provider' : 'Ops'} sent ${c.id} back${item.answer ? `: ${item.answer}` : ''}`, 'human');
      }
      if (item.kind === 'gate' && item.status === 'approved' && item.action === 'deploy') deployQueue.push(item);
      if (item.kind === 'failed' && c) {
        if (item.status === 'approved') { c.iterBase = c.iter; c.maxIter = 1; reopen(c, c.feedback, `${c.id} gets one more try`, 'human'); } else board.status = 'stopped';
      }
      if (item.kind === 'verdict' && c) { if (item.status === 'approved') c.override = true; else board.status = 'stopped'; }
      if (item.kind === 'budget') { if (item.status === 'approved') board.budgetUsd = Math.round(board.budgetUsd * 1.5 * 100) / 100; else board.status = 'stopped'; }
      if (item.id === '__stop__') board.status = 'stopped';
    }
    if (touched) saveInbox(id, inbox);
  }

  const deployQueue = [];
  let deploying = null;
  const active = new Map();
  for (;;) {
    const inbox = applyDecisions(id);
    if (readJSON(runPaths(id).decisions, []).some((d) => d.id === '__stop__')) board.status = 'stopped';
    handleDecisions(inbox);
    if (board.status === 'stopped') break;
    for (const c of board.cards) if (c.status === 'waiting' && isReady(c, inbox)) c.status = 'ready';
    if (board.cost >= board.budgetUsd) {
      addInboxItem(id, { id: `budget-${board.budgetUsd}`, kind: 'budget', who: 'ops', title: `Budget of $${board.budgetUsd.toFixed(2)} reached`, body: 'Approve to raise it by half, reject to stop the run.', approveLabel: 'Raise budget', rejectLabel: 'Stop the run' });
    } else {
      for (const c of board.cards) {
        if (active.size >= board.maxParallel) break;
        if (c.status === 'ready' && !active.has(c.id)) {
          active.set(c.id, launch(c).catch((e) => { c.status = 'failed'; c.lastEvent = String(e.message || e); ledger(id, 'error', `${c.id}: ${e.message || e}`, { card: c.id }); say(c.id, String(e.message || e), color.red); }).finally(() => active.delete(c.id)));
        }
      }
    }
    if (!deploying && deployQueue.length) {
      const item = deployQueue.shift();
      deploying = deploy(board, item).finally(() => { deploying = null; });
    }
    const allDone = board.cards.every((c) => c.status === 'done' && (c.kind !== 'evaluate' || c.verdict === 'pass' || c.override));
    const openGates = inbox.some((i) => i.status === 'open' && (i.kind === 'gate' || (i.kind === 'question' && i.blocking)));
    if (allDone && !openGates && !active.size && !deploying && !deployQueue.length) { board.status = 'done'; break; }
    const waitingHuman = !active.size && !deploying && inbox.some((i) => i.status === 'open');
    board.status = waitingHuman ? 'waiting' : 'running';
    if (dirty) save(true);
    await sleep(500);
  }
  await Promise.all([...active.values()]);
  board.finishedAt = now();
  save(true);
  ledger(id, 'run', board.status === 'done' ? `Loop closed: every card done${board.deployUrl ? `, live at ${board.deployUrl}` : ''}` : `Loop ${board.status}`);
  say('', board.status === 'done' ? `loop closed, $${board.cost.toFixed(2)} spent${board.deployUrl ? `, live at ${board.deployUrl}` : ''}` : `loop ${board.status}`, board.status === 'done' ? color.green : color.amber);
  return board;
}

export async function deploy(board, item, { refreshTemplate = false } = {}) {
  const p = runPaths(board.id);
  const name = `orbit-assay-${String(board.booking.id).toLowerCase()}`;
  const out = path.join(p.dir, 'deploy', name);
  // rebuild the folder but keep this booking's own .vercel link from an earlier deploy
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(out)) if (f !== '.vercel') fs.rmSync(path.join(out, f), { recursive: true, force: true });
  const pipe = readJSON(path.join(LOOPS, 'pipelines', `${board.pipeline}.json`), {});
  const excludes = NEVER_COPY.map((x) => `--exclude '${x}'`).join(' ');
  const src = refreshTemplate && pipe.template ? `"${path.join(REPO, pipe.template)}/"` : 'site/';
  const cp = await shellAsync(`rsync -aL ${excludes} ${src} "${out}/" && cp site/mission.config.js "${out}/mission.config.js"`, p.workspace);
  if (cp.code !== 0) { ledger(board.id, 'deploy', `Could not build the deploy folder: ${tail(cp.out, 300)}`); return; }
  const link = readJSON(path.join(out, '.vercel', 'project.json'), null);
  if (link && link.projectName !== name) {
    ledger(board.id, 'deploy', `Refused to deploy: the folder is linked to ${link.projectName}, not ${name}`);
    return;
  }
  const cmd = CONFIG.deploy && CONFIG.deploy.command;
  if (!cmd || board.mock) {
    board.deployDir = out;
    ledger(board.id, 'deploy', `Built the page in ${path.relative(REPO, out)}${board.mock ? ' (mock run, not uploaded)' : ' (no deploy command configured)'}`, { cite: [path.relative(REPO, out)] });
    return;
  }
  ledger(board.id, 'deploy', `Deploying ${name} after approval by ${item.who}`);
  const r = await shellAsync(cmd, out);
  const alias = r.out.match(/Aliased:\s*(https:\/\/\S+)/);
  const urls = r.out.match(/https:\/\/[a-z0-9.-]+\.vercel\.app/g) || [];
  board.deployUrl = alias ? alias[1] : urls.pop();
  ledger(board.id, 'deploy', board.deployUrl ? `Live: ${board.deployUrl}` : `Deploy failed: ${tail(r.out, 400)}`, { cite: board.deployUrl ? [board.deployUrl] : [] });
}

export function shellAsync(command, cwd, env = {}) {
  return new Promise((resolve) => {
    const child = spawn('/bin/bash', ['-c', command], { cwd, env: { ...process.env, ...env } });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => resolve({ code: code ?? 1, out }));
    child.on('error', (e) => resolve({ code: 1, out: String(e) }));
  });
}

export function status(id) {
  const b = loadBoard(id);
  const inbox = loadInbox(id);
  const tone = { done: color.green, running: color.blue, verifying: color.blue, failed: color.red, ready: color.amber };
  console.log(`${b.booking.id}  ${b.title}  ${color.dim}${b.status}, $${b.cost.toFixed(2)}${color.off}`);
  for (const c of b.cards) console.log(`  ${(tone[c.status] || color.dim)}${c.status.padEnd(9)}${color.off} ${c.id.padEnd(9)} ${color.dim}${c.role}, iteration ${c.iter}${c.verdict ? `, ${c.verdict}` : ''}${color.off}  ${(c.lastEvent || '').slice(0, 70)}`);
  const open = inbox.filter((i) => i.status === 'open');
  if (open.length) {
    console.log(`\n  ${color.amber}Waiting for you:${color.off}`);
    for (const i of open) console.log(`  ${i.id.padEnd(22)} ${i.title}  ${color.dim}(${i.who})${color.off}`);
  }
}
export { log };
