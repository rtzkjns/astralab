'use strict';
// Plan runner: validation, step progress, in-memory + disk store, concurrent runs.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ROOT, config } = require('./env');
const ai = require('./ai');
const engine = require('./engine');
const { getSpaceWeather } = require('./sources/spaceweather');
const { getUpcoming } = require('./sources/launches');
const { getIss } = require('./sources/tle');

const PLAN_DIR = path.join(require('./env').DATA_DIR, 'plans');
const STEPS = [
  ['parse', 'Reading your experiment'],
  ['space-weather', 'Reading space weather (NOAA SWPC)'],
  ['launches', 'Matching upcoming launches (Launch Library 2)'],
  ['weather', 'Checking launch weather at candidate sites (Open-Meteo)'],
  ['physics', 'Computing orbit, dose, loads and lifetime'],
  ['rank', 'Scoring compatibility, durability and cost'],
  ['explain', 'Writing the decision package'],
];
const plans = new Map();
const ID_RE = /^pl_[a-f0-9]{8}$/;

// ---------- validation ----------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function validDate(s) { return DATE_RE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s; }
const empty = (v) => v === undefined || v === null || v === '';

/** Returns { error } or { value } with numbers coerced and empty strings turned into null. */
function validateRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'The request body must be a JSON object with experiment, materials and needs.' };
  const e = body.experiment, m = body.materials || {}, n = body.needs || {};
  if (!e || typeof e !== 'object') return { error: 'Please describe the experiment (experiment.title and experiment.context).' };
  if (!empty(m) && typeof m !== 'object') return { error: 'materials must be an object.' };
  if (typeof n !== 'object') return { error: 'needs must be an object.' };
  const str = (v, max) => (empty(v) ? null : String(v).trim().slice(0, max));
  const out = {
    experiment: { title: str(e.title, 200), context: str(e.context, 4000), process: str(e.process, 300), measurement: str(e.measurement, 1000) },
    materials: { description: str(m.description, 2000), dimensions_mm: str(m.dimensions_mm, 100) },
    needs: { notes: str(n.notes, 2000) },
  };
  if (!out.experiment.title) return { error: 'The experiment title is required.' };
  if (!out.experiment.context) return { error: 'The experiment context is required: say what you want to learn and why.' };
  if (!out.materials.description) return { error: 'The materials description is required.' };
  const nums = [
    ['materials', 'mass_g', 'Sample mass', 0, 1e6], ['materials', 'volume_cm3', 'Sample volume', 0, 1e7],
    ['materials', 'temp_min_c', 'Minimum temperature', -273, 2000], ['materials', 'temp_max_c', 'Maximum temperature', -273, 2000],
    ['materials', 'radiation_limit_mgy', 'Radiation limit', 0, 1e6], ['materials', 'max_g_load', 'Maximum g load', 0, 1000],
    ['needs', 'microgravity_min_s', 'Minimum microgravity time', 0, 3.2e7], ['needs', 'max_residual_g', 'Maximum residual acceleration', 0, 1],
    ['needs', 'max_time_to_lab_h', 'Maximum time to lab', 0, 1e5], ['needs', 'vibration_limit_grms', 'Vibration limit', 0, 1000],
    ['needs', 'power_w', 'Power', 0, 1e5], ['needs', 'budget_usd', 'Budget', 0, 1e10],
  ];
  for (const [grp, key, label, min, max] of nums) {
    const src = grp === 'materials' ? m : n;
    const v = src[key];
    if (empty(v)) { out[grp][key] = null; continue; }
    const x = Number(v);
    if (!Number.isFinite(x)) return { error: `${label} must be a number.` };
    if (x < min || x > max) return { error: `${label} must be between ${min} and ${max}.` };
    out[grp][key] = x;
  }
  if (out.materials.temp_min_c != null && out.materials.temp_max_c != null && out.materials.temp_min_c > out.materials.temp_max_c) return { error: 'The minimum temperature must not be above the maximum temperature.' };
  const hz = empty(m.hazard) ? null : String(m.hazard);
  if (hz && !['none', 'encapsulated', 'hazardous'].includes(hz)) return { error: 'Hazard must be none, encapsulated or hazardous.' };
  out.materials.hazard = hz;
  const reg = empty(n.preferred_region) ? null : String(n.preferred_region);
  if (reg && !['any', 'north-america', 'europe', 'asia-pacific'].includes(reg)) return { error: 'Preferred region must be any, north-america, europe or asia-pacific.' };
  out.needs.preferred_region = reg;
  if (empty(n.return_required)) out.needs.return_required = null;
  else if (typeof n.return_required === 'boolean') out.needs.return_required = n.return_required;
  else if (['true', 'false'].includes(String(n.return_required))) out.needs.return_required = String(n.return_required) === 'true';
  else return { error: 'return_required must be true or false.' };
  for (const k of ['earliest_date', 'deadline_date']) {
    const v = n[k];
    if (empty(v)) { out.needs[k] = null; continue; }
    if (!validDate(String(v))) return { error: `${k === 'earliest_date' ? 'The earliest date' : 'The deadline'} must be a date in the form YYYY-MM-DD.` };
    out.needs[k] = String(v);
  }
  if (out.needs.earliest_date && out.needs.deadline_date && out.needs.deadline_date < out.needs.earliest_date) return { error: 'The deadline must be on or after the earliest date.' };
  const today = new Date().toISOString().slice(0, 10);
  if (out.needs.deadline_date && out.needs.deadline_date < today) return { error: 'The deadline is in the past.' };
  return { value: out };
}

// ---------- store ----------
function save(plan) {
  try {
    fs.mkdirSync(PLAN_DIR, { recursive: true });
    const f = path.join(PLAN_DIR, `${plan.plan_id}.json`);
    fs.writeFileSync(f + '.tmp', JSON.stringify(plan));
    fs.renameSync(f + '.tmp', f);
  } catch { /* best effort */ }
}

function getPlan(id) {
  if (!ID_RE.test(String(id))) return null;
  if (plans.has(id)) return plans.get(id);
  try {
    const p = JSON.parse(fs.readFileSync(path.join(PLAN_DIR, `${id}.json`), 'utf8'));
    if (p.status === 'running') { p.status = 'error'; p.error = 'This plan was interrupted when the server restarted. Please run it again.'; }
    plans.set(id, p);
    return p;
  } catch { return null; }
}

function newId() { let id; do { id = 'pl_' + crypto.randomBytes(4).toString('hex'); } while (plans.has(id)); return id; }

const running = new Map();
/** Waits until a started plan has finished (used on Vercel, where work after the response is frozen). */
function waitPlan(id) { return running.get(id) || Promise.resolve(); }

/** Starts a plan in the background. Returns the plan id. */
function startPlan(request, opts = {}) {
  const plan_id = newId();
  const plan = { plan_id, status: 'running', created_at: new Date().toISOString(), steps: STEPS.map(([id, label]) => ({ id, label, status: 'pending', detail: null })), result: null, error: null };
  plans.set(plan_id, plan);
  save(plan);
  const job = runPlan(plan, request, opts).catch((err) => {
    plan.status = 'error';
    plan.error = `The plan could not be completed: ${ai.scrub(err && err.message)}`;
    for (const s of plan.steps) if (s.status === 'running') { s.status = 'error'; s.detail = plan.error; }
    save(plan);
  }).finally(() => running.delete(plan_id));
  running.set(plan_id, job);
  return plan_id;
}

async function runPlan(plan, request, opts = {}) {
  const step = (id) => plan.steps.find((s) => s.id === id);
  const begin = (id) => { step(id).status = 'running'; save(plan); };
  const done = (id, detail, status = 'done') => { const s = step(id); s.status = status; s.detail = detail; save(plan); };
  const sources = [], warnings = [];
  const addSource = (s) => { if (s && !sources.some((x) => x.id === s.id && x.url === s.url)) sources.push(s); };
  const now = Date.now();
  const aiOpts = opts.ai || {};

  begin('parse');
  const parsed = await ai.parseExperiment(request, aiOpts);
  const spec = parsed.spec;
  const aiState = { ...parsed.ai };
  done('parse', `${parsed.ai.enabled ? `Structured by ${parsed.ai.model}` : parsed.ai.error ? 'AI unavailable, used the rules-based parser' : 'No OpenAI key, used the rules-based parser'}: ${spec.material_class}, ${spec.process}, ${spec.assumptions.length} assumptions.`);
  if (parsed.ai.error) warnings.push(`AI parsing failed (${parsed.ai.error}); the rules-based parser was used.`);

  begin('space-weather');
  const sw = await getSpaceWeather();
  sw.sources.forEach(addSource);
  warnings.push(...sw.warnings);
  done('space-weather', `Kp ${sw.now.kp_now ?? 'n/a'}, F10.7 ${sw.now.f107_now ?? 'n/a'} sfu, X-ray ${sw.now.xray_class ?? 'n/a'}, >=10 MeV protons ${sw.now.proton_10mev_pfu ?? 'n/a'} pfu${sw.now.sample ? ' (sample data)' : ''}.`);

  begin('launches');
  const [ll, tle] = await Promise.all([getUpcoming(), getIss().catch(() => ({ iss: null, source: null }))]);
  addSource(ll.source); addSource(tle.source);
  if (ll.source.sample) warnings.push('Launch schedule uses the saved Launch Library 2 sample (2026-12-05), not a live fetch.');
  if (tle.source && tle.source.sample) warnings.push('ISS orbit uses saved CelesTrak elements (2026-12-04 epoch).');
  const cands = engine.buildCandidates(spec, { launches: ll.launches, now, warnings });
  const listed = cands.filter((c) => c.date_source === 'launch-library-2');
  done('launches', `${ll.launches.length} upcoming launches read; ${listed.length} fit your dates and platforms${listed.length ? ` (${[...new Set(listed.map((c) => c.mission))].slice(0, 4).join(', ')})` : ''}.`);

  begin('weather');
  await engine.attachWeather(cands, { now, sources, warnings });
  const nForecast = cands.filter((c) => c.launch_weather.mode === 'forecast').length;
  const nClim = cands.filter((c) => c.launch_weather.mode === 'climatology').length;
  const wSample = sources.some((s) => s.id.startsWith('open-meteo') && s.sample);
  if (wSample) warnings.push('Launch weather uses the saved Open-Meteo sample for Cape Canaveral as a stand-in, not live data for each site.');
  done('weather', `${nForecast} windows from the forecast, ${nClim} from climatology over the last 5 years${wSample ? ' (sample data)' : ''}.`);

  begin('physics');
  engine.computeEnvironment(cands, { sw, iss: tle.iss, now, spec });
  done('physics', `${cands.length} candidate flights computed${tle.iss ? `; ISS at ${tle.iss.altitude_km} km, ${tle.iss.inclination_deg} deg from CelesTrak` : ''}.`);

  begin('rank');
  const { options, rejected } = engine.rankOptions(cands, spec);
  if (options.some((o) => o.shown_despite_failures)) warnings.push('Fewer than three platforms meet your hard requirements; some options are shown with their failures visible.');
  warnings.push('Costs, loads, vibration and platform constants are estimates; confirm them with providers.');
  done('rank', `${options.length} options kept, ${rejected.length} platforms rejected.`);

  begin('explain');
  const ex = await ai.explainOptions(spec, options, sw.now, aiOpts);
  for (const o of options) o.ai = ex.perOption[o.id];
  aiState.enabled = !!(parsed.ai.enabled || ex.ai.enabled);
  aiState.model = ex.ai.model || parsed.ai.model || null;
  if (ex.ai.error) { aiState.error = aiState.error || ex.ai.error; warnings.push(`AI explanation failed (${ex.ai.error}); template text was used.`); }
  done('explain', ex.ai.enabled ? `Explained by ${ex.ai.model}.` : ex.ai.error ? 'AI unavailable, used template explanations.' : 'No OpenAI key, used template explanations.');

  plan.result = {
    plan_id: plan.plan_id, created_at: plan.created_at,
    input: request, spec, space_weather_now: sw.now,
    options, rejected,
    recommendation: { option_id: options[0] ? options[0].id : null, summary: ex.summary },
    ai: { enabled: aiState.enabled, model: aiState.model || null, error: aiState.error || null },
    sources, warnings: [...new Set(warnings)],
    scoring: { weights: engine.WEIGHTS, note: 'score = weighted sum of the parts, times 0.9 per failed check; +0.03 for the preferred region.' },
  };
  plan.status = 'done';
  save(plan);
  return plan;
}

module.exports = { validateRequest, startPlan, runPlan, getPlan, waitPlan, STEPS, plans, PLAN_DIR };
