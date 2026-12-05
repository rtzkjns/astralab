'use strict';
// Bookings: one booking = one trip. Stored as data/cache/bookings/<id>.json (git-ignored). Illustrative only.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ROOT } = require('../env');
const { cleanText, isoDay, addDays } = require('./util');

const DIR = path.join(require('../env').DATA_DIR, 'bookings');
const ID_RE = /^bk_[a-f0-9]{6}$/;
const ORDER = ['requested', 'confirmed', 'handover', 'launched', 'in_orbit', 'returning', 'delivered'];
const STATUS_LABEL = {
  requested: 'Waiting for the provider', confirmed: 'Confirmed by the provider', declined: 'Declined by the provider', cancelled: 'Cancelled',
  handover: 'Sample handed over', launched: 'Launched', in_orbit: 'Running in orbit', returning: 'On the way back', delivered: 'Sample back in your lab',
};
const POLICY = 'Free rebooking onto the next ride if the launch slips more than 7 days. Payment: 20% at booking, 60% at handover, 20% at delivery. Illustrative terms for this demo.';

function file(id) { return path.join(DIR, `${id}.json`); }
function save(b) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file(b.id) + '.tmp', JSON.stringify(b, null, 1));
  fs.renameSync(file(b.id) + '.tmp', file(b.id));
}
function load(id) {
  if (!ID_RE.test(String(id))) return null;
  try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { return null; }
}
function list() {
  let names = [];
  try { names = fs.readdirSync(DIR).filter((f) => /^bk_[a-f0-9]{6}\.json$/.test(f)); } catch { return []; }
  return names.map((f) => load(f.slice(0, -5))).filter(Boolean).sort((a, b) => (b.created_at > a.created_at ? 1 : b.created_at < a.created_at ? -1 : 0));
}
function newId() { let id; do { id = 'bk_' + crypto.randomBytes(3).toString('hex'); } while (fs.existsSync(file(id))); return id; }

function milestoneDefs(match) {
  const ret = match.return || {};
  const city = match.ride ? (match.ride.pad.city || match.ride.pad.site) : match.launch?.city;
  const back = { splashdown: 'Splashdown', land: 'Capsule lands', 'same-site': 'Landing', none: 'Mission ends (no return)' }[ret.kind] || 'Return';
  const eta = match.eta || {};
  return [
    { id: 'requested', label: 'Request sent' },
    { id: 'confirmed', label: 'Provider confirmed' },
    { id: 'handover', label: `Sample handed over${city ? ` at ${city}` : ''}`, date: eta.handover },
    { id: 'launched', label: match.on_demand ? 'Campaign starts' : 'Liftoff', date: eta.launch, estimate: !!eta.launch_estimate },
    { id: 'in_orbit', label: `Running in ${match.stay?.name || 'the lab'}`, date: eta.stay_start },
    { id: 'returning', label: back + (ret.place && ret.kind !== 'none' ? ` (${String(ret.place).replace(/\s*\(.*\)\s*$/, '')})` : ''), date: eta.stay_end },
    { id: 'delivered', label: ret.kind === 'none' ? 'Final data delivered to your lab' : 'Sample back in your lab', date: eta.back_in_lab || eta.stay_end },
  ];
}

/** Recompute milestone states and dates from the status and history. */
function decorate(b) {
  const defs = milestoneDefs(b.match);
  const reachedIdx = b.status === 'declined' || b.status === 'cancelled'
    ? Math.max(0, ...b.history.map((h) => ORDER.indexOf(h.from)).filter((i) => i >= 0))
    : ORDER.indexOf(b.status);
  const at = (id) => { const h = b.history.find((x) => x.to === id); return h ? isoDay(Date.parse(h.at)) : null; };
  const created = isoDay(Date.parse(b.created_at));
  b.milestones = defs.map((m, i) => {
    let date = m.date || null;
    if (m.id === 'requested') date = created;
    if (m.id === 'confirmed') date = at('confirmed') || (m.date || addDays(b.created_at, 2));
    const terminal = b.status === 'declined' || b.status === 'cancelled';
    const state = i < reachedIdx || (terminal && i === reachedIdx) ? 'done' : i === reachedIdx ? 'current' : 'next';
    return { id: m.id, label: m.label, date, state, ...(m.estimate ? { estimate: true } : {}) };
  });
  b.status_label = STATUS_LABEL[b.status];
  return b;
}

/** body: { plan_id, option_id, lab: { name, contact }, stay_id? }. matchesFor(plan_id, stay_id) -> { value } | { error }. */
async function create(body, { getPlan, matchesFor }) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { status: 400, error: 'The request body must be a JSON object with plan_id, option_id and lab.' };
  const planId = typeof body.plan_id === 'string' ? body.plan_id.trim() : '';
  if (!planId) return { status: 400, error: 'plan_id is required.' };
  const plan = getPlan(planId);
  if (!plan) return { status: 400, error: 'Unknown plan: no plan with that id.' };
  if (plan.status !== 'done') return { status: 400, error: 'That plan has not finished yet, so it cannot be booked.' };
  const optionId = typeof body.option_id === 'string' ? body.option_id.trim() : '';
  if (!optionId) return { status: 400, error: 'option_id is required.' };
  if (body.lab != null && (typeof body.lab !== 'object' || Array.isArray(body.lab))) return { status: 400, error: 'lab must be an object with name and contact.' };
  const lab = body.lab || {};
  for (const k of ['name', 'contact']) if (lab[k] != null && typeof lab[k] !== 'string') return { status: 400, error: `lab.${k} must be text.` };
  if (body.stay_id != null && (typeof body.stay_id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(body.stay_id))) return { status: 400, error: 'stay_id must be a listing id.' };
  const m = await matchesFor(plan, body.stay_id || null);
  if (m.error) return { status: 400, error: m.error };
  const match = m.value.matches.find((x) => x.option_id === optionId);
  if (!match) return { status: 400, error: 'Unknown option: that option is not in the plan.' };
  const input = plan.result.input || {};
  const b = {
    id: newId(), created_at: new Date().toISOString(), status: 'requested',
    lab: { name: cleanText(lab.name, 120) || 'Your lab', contact: cleanText(lab.contact, 160) },
    experiment: { title: cleanText(plan.result.spec?.title || input.experiment?.title, 200), material: cleanText(input.materials?.description, 300) },
    plan_id: plan.plan_id, option_id: optionId, match,
    host: match.ride ? { name: match.ride.provider.name, kind: 'launch provider' } : { name: match.stay.host.name, kind: match.stay.host.kind },
    policy: POLICY, trip_url: match.trip_url, report_url: match.report_url,
    history: [{ at: new Date().toISOString(), action: 'create', from: null, to: 'requested' }],
    illustrative: true,
  };
  save(decorate(b));
  return { status: 201, value: b };
}

function act(id, body) {
  const b = load(id);
  if (!b) return { status: 404, error: 'No booking with that id.' };
  const action = body && typeof body === 'object' ? body.action : null;
  if (!['accept', 'decline', 'cancel', 'advance', 'reset'].includes(action)) return { status: 400, error: 'action must be accept, decline, cancel, advance or reset.' };
  const s = b.status;
  let to = null;
  if (action === 'accept') { if (s !== 'requested') return { status: 409, error: 'Only a request that is waiting for the provider can be accepted.' }; to = 'confirmed'; }
  if (action === 'decline') { if (s !== 'requested') return { status: 409, error: 'Only a request that is waiting for the provider can be declined.' }; to = 'declined'; }
  if (action === 'cancel') { if (!['requested', 'confirmed', 'handover'].includes(s)) return { status: 409, error: 'A booking can only be cancelled before launch.' }; to = 'cancelled'; }
  if (action === 'advance') {
    const i = ORDER.indexOf(s);
    if (i < 0) return { status: 409, error: 'This booking was declined or cancelled; reset it to start again.' };
    if (i === ORDER.length - 1) return { status: 409, error: 'The sample is already back in your lab.' };
    to = ORDER[i + 1];
  }
  if (action === 'reset') { to = 'requested'; b.history = []; }
  b.history.push({ at: new Date().toISOString(), action, from: action === 'reset' ? null : s, to });
  b.status = to;
  save(decorate(b));
  return { status: 200, value: b };
}

module.exports = { create, act, load, list, decorate, ORDER, STATUS_LABEL, DIR, ID_RE };
