'use strict';
// Outreach state for leads, kept in data/cache/scout/state.json.
// Machine: new -> approved -> sent -> replied; new|approved -> rejected; reset -> new from anywhere.
// Rejected leads stay rejected until someone resets them. Nothing is ever sent from here.
const fs = require('node:fs');
const path = require('node:path');
const { DIR } = require('./sources/http');

const STATUSES = ['new', 'approved', 'sent', 'replied', 'rejected'];
const TRANSITIONS = {
  approve: { from: ['new', 'approved'], to: 'approved' },
  reject: { from: ['new', 'approved'], to: 'rejected' },
  mark_sent: { from: ['approved'], to: 'sent' },
  mark_replied: { from: ['sent'], to: 'replied' },
  reset: { from: STATUSES, to: 'new' },
};
const ID_RE = /^(lab_[a-f0-9]{10}|prov_[a-z0-9-]{1,48})$/;

let file = path.join(DIR, 'state.json');
let mem = null;
function setFile(f) { file = f; mem = null; }
function load() {
  if (mem) return mem;
  try { mem = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { mem = {}; }
  if (!mem || typeof mem !== 'object' || Array.isArray(mem)) mem = {};
  return mem;
}
function save() {
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(load(), null, 1)); fs.renameSync(file + '.tmp', file); } catch { /* best effort */ }
}
const get = (id) => load()[id] || null;

const cleanText = (v, max) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);

/** Applies an action. Returns { value: entry } or { status, error }. */
function act(id, body) {
  if (!ID_RE.test(String(id))) return { status: 404, error: 'No lead with that id.' };
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { status: 400, error: 'Send a JSON object with an action.' };
  const t = TRANSITIONS[body.action];
  if (!t) return { status: 400, error: `action must be one of ${Object.keys(TRANSITIONS).join(', ')}.` };
  const cur = get(id) || { status: 'new', history: [] };
  if (!t.from.includes(cur.status)) return { status: 409, error: `This lead is ${cur.status}, so it cannot ${body.action.replace('_', ' ')}.${cur.status === 'rejected' ? ' Rejected leads stay rejected unless you reset them.' : ''}` };
  const next = { ...cur, status: t.to, updated_at: new Date().toISOString(), history: [...(cur.history || []), { action: body.action, at: new Date().toISOString() }].slice(-20) };
  if (body.outreach !== undefined) {
    const o = body.outreach;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { status: 400, error: 'outreach must be an object with subject and body.' };
    const subject = cleanText(o.subject, 200), text = cleanText(o.body, 5000);
    if (!subject || !text) return { status: 400, error: 'outreach needs a subject and a body.' };
    next.outreach = { subject, body: text };
  }
  if (body.action === 'reset') delete next.outreach;
  load()[id] = next;
  save();
  return { value: next };
}

/** Overlays the stored status and edited outreach on a lead (returns a copy). */
function apply(lead) {
  const s = get(lead.id);
  if (!s) return lead;
  const out = { ...lead, status: s.status, status_updated_at: s.updated_at };
  if (s.outreach) out.outreach = { ...lead.outreach, ...s.outreach, edited: true };
  return out;
}

module.exports = { act, apply, get, load, setFile, STATUSES, TRANSITIONS, ID_RE };
