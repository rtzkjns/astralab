// Launches one independent agent: a headless Claude Code session (`claude -p`) in the card's worktree,
// streaming its events into the transcript and the board. `mock` swaps in a scripted agent for demos and tests.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { LOOPS } from './util.mjs';

function toolLabel(b) {
  const i = b.input || {};
  const target = i.file_path || i.path || i.pattern || i.command || i.description || '';
  return `${b.name} ${String(target).replaceAll(process.env.HOME || '~~', '~').slice(0, 96)}`.trim();
}

export function runAgent({ cwd, prompt, model, tools, budgetUsd, settingsPath, transcriptPath, mock, role, cardId, iter, env = {}, onEvent }) {
  return new Promise((resolve) => {
    let cmd;
    let args;
    if (mock) {
      cmd = process.execPath;
      args = [path.join(LOOPS, 'lib', 'mock.mjs'), role, cardId, String(iter)];
    } else {
      cmd = 'claude';
      // a clean, isolated session: no user plugins or hooks, no MCP servers, no saved session, only this card's tools
      args = ['-p', '--output-format', 'stream-json', '--verbose', '--model', model,
        '--setting-sources', 'project,local', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands',
        '--permission-mode', 'acceptEdits', '--allowedTools', tools.join(',')];
      if (budgetUsd) args.push('--max-budget-usd', String(budgetUsd));
      if (settingsPath && fs.existsSync(settingsPath)) args.push('--settings', settingsPath);
    }
    const child = spawn(cmd, args, { cwd, env: { ...process.env, LOOPS, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    const transcript = fs.createWriteStream(transcriptPath, { flags: 'a' });
    let buf = '';
    let result = null;
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      buf += chunk.toString();
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        transcript.write(`${line}\n`);
        let ev;
        try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === 'assistant' && ev.message && Array.isArray(ev.message.content)) {
          for (const b of ev.message.content) {
            if (b.type === 'text' && b.text && b.text.trim()) onEvent({ kind: 'text', text: b.text.trim() });
            else if (b.type === 'tool_use') onEvent({ kind: 'tool', text: toolLabel(b) });
          }
        } else if (ev.type === 'result') {
          result = ev;
        }
      }
    });
    child.stderr.on('data', (c) => { stderr += c.toString(); });
    child.on('error', (e) => resolve({ ok: false, code: -1, cost: 0, turns: 0, error: String(e) }));
    child.on('close', (code) => {
      transcript.end();
      const isError = result ? !!result.is_error : code !== 0;
      resolve({
        ok: code === 0 && !isError,
        code,
        cost: (result && result.total_cost_usd) || 0,
        turns: (result && result.num_turns) || 0,
        result: result ? result.result : '',
        error: code === 0 && !isError ? null : (stderr || (result && result.result) || `exit ${code}`).slice(-2000),
      });
    });
    child.stdin.end(prompt);
  });
}
