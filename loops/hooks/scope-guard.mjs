// PreToolUse hook. An agent may write only inside its own card's scope; anything else is blocked before it happens.
// The loop passes the scope in LOOPS_SCOPE (JSON globs) and the worktree in LOOPS_WT. Exit 2 blocks the tool call
// and the message goes back to the agent.
import fs from 'node:fs';
import path from 'node:path';
import { matchesAny } from '../lib/util.mjs';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const scope = JSON.parse(process.env.LOOPS_SCOPE || 'null');
const wt = process.env.LOOPS_WT;
if (!scope || !wt) process.exit(0);
let input = {};
try { input = JSON.parse(raw); } catch { process.exit(0); }
const ti = input.tool_input || {};
const target = ti.file_path || ti.notebook_path;
if (!target) process.exit(0);
const rel = path.relative(wt, path.resolve(wt, target));
if (rel.startsWith('..') || path.isAbsolute(rel)) block(`${target} is outside your worktree`);
let real = path.resolve(wt, rel);
try { real = fs.realpathSync(path.dirname(real)); } catch { real = path.dirname(real); }
if (!real.startsWith(fs.realpathSync(wt))) block(`${rel} resolves outside your worktree (shared assets are read-only)`);
if (!matchesAny(rel, scope)) block(`${rel} is outside this card's scope (${scope.join(', ')})`);
process.exit(0);

function block(msg) {
  if (process.env.LOOPS_LEDGER) {
    fs.appendFileSync(process.env.LOOPS_LEDGER, `${JSON.stringify({ t: new Date().toISOString(), type: 'blocked', card: process.env.LOOPS_CARD, msg: `Hook blocked ${process.env.LOOPS_CARD}: ${msg}` })}\n`);
  }
  process.stderr.write(`Blocked by the loop: ${msg}. Write only inside your scope and put anything else in your report as a question.\n`);
  process.exit(2);
}
