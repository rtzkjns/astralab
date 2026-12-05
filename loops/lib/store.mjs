// Run state on disk. Everything an agent or a human needs is a file:
// board.json (cards), inbox.json (decisions the loop asks a human for), decisions.json (human answers),
// ledger.jsonl (every event, with citations), cards/<id>/ (prompt, transcript, gate output).
import fs from 'node:fs';
import path from 'node:path';
import { RUNS, now, readJSON, writeJSON } from './util.mjs';

export function runPaths(id) {
  const dir = path.join(RUNS, id);
  return {
    dir,
    board: path.join(dir, 'board.json'),
    inbox: path.join(dir, 'inbox.json'),
    decisions: path.join(dir, 'decisions.json'),
    ledger: path.join(dir, 'ledger.jsonl'),
    workspace: path.join(dir, 'workspace'),
    wt: path.join(dir, 'wt'),
    cards: path.join(dir, 'cards'),
  };
}
export function ledger(id, type, msg, extra = {}) {
  const p = runPaths(id);
  fs.mkdirSync(p.dir, { recursive: true });
  fs.appendFileSync(p.ledger, `${JSON.stringify({ t: now(), type, msg, ...extra })}\n`);
}
export function readLedger(id, limit = 80) {
  const p = runPaths(id).ledger;
  if (!fs.existsSync(p)) return [];
  const lines = fs.readFileSync(p, 'utf8').trim().split('\n').filter(Boolean);
  return lines.slice(-limit).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
export const loadBoard = (id) => readJSON(runPaths(id).board, null);
export const saveBoard = (id, board) => { board.updatedAt = now(); writeJSON(runPaths(id).board, board); };
export const loadInbox = (id) => readJSON(runPaths(id).inbox, []);
export const saveInbox = (id, inbox) => writeJSON(runPaths(id).inbox, inbox);
export const loadDecisions = (id) => readJSON(runPaths(id).decisions, []);

export function addInboxItem(id, item) {
  const inbox = loadInbox(id);
  if (inbox.some((i) => i.id === item.id)) return;
  inbox.push({ status: 'open', createdAt: now(), ...item });
  saveInbox(id, inbox);
  ledger(id, 'inbox', `Decision needed: ${item.title}`, { item: item.id });
}
// Human answers arrive in decisions.json (written by the control pane or the CLI).
export function applyDecisions(id) {
  const inbox = loadInbox(id);
  const decisions = loadDecisions(id);
  let changed = false;
  for (const d of decisions) {
    const item = inbox.find((i) => i.id === d.id);
    if (item && item.status === 'open') {
      item.status = d.approve ? 'approved' : 'rejected';
      item.answer = d.answer || '';
      item.decidedAt = d.t || now();
      changed = true;
      ledger(id, 'decision', `${item.status === 'approved' ? 'Approved' : 'Rejected'}: ${item.title}${item.answer ? ` (${item.answer})` : ''}`, { item: item.id });
    }
  }
  if (changed) saveInbox(id, inbox);
  return inbox;
}
export function decide(id, itemId, approve, answer = '') {
  const decisions = loadDecisions(id);
  decisions.push({ id: itemId, approve: !!approve, answer, t: now() });
  writeJSON(runPaths(id).decisions, decisions);
}
export function listRuns() {
  if (!fs.existsSync(RUNS)) return [];
  return fs.readdirSync(RUNS)
    .filter((d) => fs.existsSync(path.join(RUNS, d, 'board.json')))
    .map((d) => { const b = readJSON(path.join(RUNS, d, 'board.json'), {}); return { id: d, pipeline: b.pipeline, status: b.status, title: b.title, createdAt: b.createdAt, updatedAt: b.updatedAt }; })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
