#!/usr/bin/env node
// loops: run a booking through its loop of agents.
//   node loops/bin/loops.mjs start <booking.json> [--mock] [--serve] [--port 4317] [--pipeline booking]
//   node loops/bin/loops.mjs start --booking bk_xxx [--serve]  a booking made in the marketplace
//   node loops/bin/loops.mjs plan <booking.json> [--mock]      create the run, do not start it
//   node loops/bin/loops.mjs run <run-id> [--serve]             start or resume a run
//   node loops/bin/loops.mjs serve [run-id] [--port 4317]       control pane only
//   node loops/bin/loops.mjs status [run-id]
//   node loops/bin/loops.mjs approve|reject <run-id> <item-id> [answer ...]
//   node loops/bin/loops.mjs stop <run-id>
//   node loops/bin/loops.mjs redeploy <run-id> [--template]  deploy a finished run again, with the current page template
import { plan, run, status, deploy } from '../lib/engine.mjs';
import { serve } from '../lib/server.mjs';
import { listRuns, decide, loadInbox, loadBoard, saveBoard } from '../lib/store.mjs';
import { log, color } from '../lib/util.mjs';
import { fromMarketplace } from '../lib/intake.mjs';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, def) => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--port', '--pipeline', '--booking'].includes(argv[i - 1])));
const [cmd, a1, a2, ...rest] = pos;
const latest = () => (listRuns()[0] || {}).id;

async function main() {
  if (cmd === 'start' || cmd === 'plan') {
    const file = opt('booking') ? fromMarketplace(opt('booking')) : a1;
    if (!file) throw new Error('give a booking file (loops/bookings/OA-0418.json) or --booking bk_xxx from the marketplace');
    if (opt('booking')) log(`marketplace booking ${opt('booking')} taken in as ${file.split('/').pop()}`);
    const id = plan(file, { pipeline: opt('pipeline', 'booking'), mock: flag('mock') });
    log(`run ${color.amber}${id}${color.off} planned${flag('mock') ? ' (mock agents)' : ''}`);
    if (cmd === 'plan') return;
    return go(id);
  }
  if (cmd === 'run') return go(a1 || latest());
  if (cmd === 'serve') { const port = Number(opt('port', 4317)); serve({ port, runId: a1 || null }); log(`control pane on http://127.0.0.1:${port}`); return; }
  if (cmd === 'status') return status(a1 || latest());
  if (cmd === 'approve' || cmd === 'reject') {
    if (!a1 || !a2) throw new Error(`usage: loops ${cmd} <run-id> <item-id> [answer]`);
    if (!loadInbox(a1).some((i) => i.id === a2 && i.status === 'open')) throw new Error(`no open item ${a2} in ${a1}`);
    decide(a1, a2, cmd === 'approve', rest.join(' '));
    return log(`${cmd === 'approve' ? 'approved' : 'sent back'} ${a2}`);
  }
  if (cmd === 'redeploy') {
    const id = a1 || latest();
    const board = loadBoard(id);
    if (!board || board.status !== 'done') throw new Error(`run ${id} is not finished`);
    await deploy(board, { who: 'ops' }, { refreshTemplate: flag('template') });
    saveBoard(id, board);
    return log(board.deployUrl ? `live at ${board.deployUrl}` : 'deploy did not produce a URL, see the ledger');
  }
  if (cmd === 'stop') { decide(a1 || latest(), '__stop__', false, 'stopped from the CLI'); return log('stop requested'); }
  console.log('usage: loops start|plan|run|serve|status|approve|reject|stop (see the top of loops/bin/loops.mjs)');
}

async function go(id) {
  let server = null;
  if (flag('serve')) {
    const port = Number(opt('port', 4317));
    server = serve({ port, runId: id });
    log(`control pane on ${color.amber}http://127.0.0.1:${port}${color.off}`);
  }
  const board = await run(id);
  if (server) { log('pane stays up for a minute, ctrl-c to quit'); setTimeout(() => server.close(), 60000).unref(); }
  process.exitCode = board.status === 'done' ? 0 : 1;
}

main().catch((e) => { console.error(`${color.red}error${color.off} ${e.message || e}`); process.exit(1); });
