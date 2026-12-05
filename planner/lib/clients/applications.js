'use strict';
// Lab applications from the lab app (/app/), invites and the web. Stored one file each in data/cache/applications/.
// Validation: required lab name and institution, length limits, plain text only, optional email checked for shape.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ROOT } = require('../env');

let DIR = path.join(require('../env').DATA_DIR, 'applications');
const ID_RE = /^app_[a-f0-9]{10}$/;
const LEAD_RE = /^lab_[a-f0-9]{10}$/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$/;
const SOURCES = ['app', 'invite', 'web'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function setDir(d) { DIR = d; }
const empty = (v) => v === undefined || v === null || v === '';
/** Plain text: no tags, no control characters, no angle brackets, collapsed spaces, length-limited. */
function clean(v, max) {
  if (empty(v)) return '';
  if (typeof v === 'object') return '';
  return String(v).replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
const num = (v, min, max) => { if (empty(v)) return null; const x = Number(v); return Number.isFinite(x) && x >= min && x <= max ? x : undefined; };

/** Returns { value: Application } or { error }. */
function validate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Send a JSON object with lab and experiment.' };
  const lab = body.lab;
  if (!lab || typeof lab !== 'object' || Array.isArray(lab)) return { error: 'lab must be an object with name, institution and role.' };
  const out = { lab: { name: clean(lab.name, 120), institution: clean(lab.institution, 200), role: clean(lab.role, 80), email: null } };
  if (!out.lab.name) return { error: 'Your name is required.' };
  if (!out.lab.institution) return { error: 'Your institution is required.' };
  if (!empty(lab.email)) {
    const e = String(lab.email).trim();
    if (e.length > 200 || !EMAIL_RE.test(e)) return { error: 'The email address does not look right. Leave it empty if you prefer.' };
    out.lab.email = e;
  }
  // experiment: a PlanRequest subset, nested ({ experiment, materials, needs }) or flat ({ title, context, ... })
  const x = body.experiment === undefined || body.experiment === null ? {} : body.experiment;
  if (typeof x !== 'object' || Array.isArray(x)) return { error: 'experiment must be an object.' };
  const ex = x.experiment && typeof x.experiment === 'object' ? x.experiment : x;
  const ma = x.materials && typeof x.materials === 'object' ? x.materials : {};
  const ne = x.needs && typeof x.needs === 'object' ? x.needs : x;
  const exp = {
    title: clean(ex.title, 200), context: clean(ex.context, 4000), process: clean(ex.process, 300), measurement: clean(ex.measurement, 1000),
    materials: { description: clean(ma.description ?? x.material ?? x.materials_description, 2000) },
    needs: { notes: clean(ne.notes, 2000), return_required: null, deadline_date: null, microgravity_min_s: null, destination: clean(ne.destination ?? x.destination, 120) || null },
  };
  if (!empty(ne.return_required)) {
    if (typeof ne.return_required === 'boolean') exp.needs.return_required = ne.return_required;
    else if (['true', 'false'].includes(String(ne.return_required))) exp.needs.return_required = String(ne.return_required) === 'true';
    else return { error: 'return_required must be true or false.' };
  }
  if (!empty(ne.deadline_date)) {
    if (!DATE_RE.test(String(ne.deadline_date)) || Number.isNaN(Date.parse(ne.deadline_date))) return { error: 'The deadline must be a date in the form YYYY-MM-DD.' };
    exp.needs.deadline_date = String(ne.deadline_date);
  }
  const mg = num(ne.microgravity_min_s, 0, 3.2e7);
  if (mg === undefined) return { error: 'microgravity_min_s must be a number of seconds.' };
  exp.needs.microgravity_min_s = mg;
  out.experiment = exp;
  const source = empty(body.source) ? 'app' : String(body.source);
  if (!SOURCES.includes(source)) return { error: `source must be one of ${SOURCES.join(', ')}.` };
  out.source = source;
  out.lead_id = null;
  if (!empty(body.lead_id)) {
    if (!LEAD_RE.test(String(body.lead_id))) return { error: 'lead_id is not a Scout lead id.' };
    out.lead_id = String(body.lead_id);
  }
  return { value: out };
}

function create(body) {
  const v = validate(body);
  if (v.error) return { status: 400, error: v.error };
  const app = { id: `app_${crypto.randomBytes(5).toString('hex')}`, created_at: new Date().toISOString(), status: 'received',
    status_label: 'Received: we will match you to a ride', ...v.value };
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const f = path.join(DIR, `${app.id}.json`);
    fs.writeFileSync(f + '.tmp', JSON.stringify(app, null, 1));
    fs.renameSync(f + '.tmp', f);
  } catch { return { status: 500, error: 'Could not save the application. Please try again.' }; }
  return { value: app };
}

/** The list hides email addresses (shown only to the lab that sent them, in the POST response). */
const masked = (a) => ({ ...a, lab: { ...a.lab, email: a.lab.email ? a.lab.email.replace(/^(.).*(@.*)$/, '$1***$2') : null } });

function list() {
  let files = [];
  try { files = fs.readdirSync(DIR).filter((f) => /^app_[a-f0-9]{10}\.json$/.test(f)); } catch { return []; }
  const apps = [];
  for (const f of files) { try { apps.push(JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))); } catch { /* skip bad file */ } }
  return apps.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(masked);
}

module.exports = { validate, create, list, setDir, ID_RE, SOURCES };
