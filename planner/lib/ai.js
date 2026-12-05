'use strict';
// OpenAI structured outputs (Chat Completions, json_schema strict) with deterministic fallbacks.
// The model never computes numbers: it fills spec gaps (listed as assumptions) and explains engine output.
const { apiKey: envKey, config } = require('./env');
const { coarsePrecision } = require('./sources/launches');

const URL_CHAT = 'https://api.openai.com/v1/chat/completions';
const FALLBACK_MODEL = 'gpt-4o-mini';
const CLASSES = ['metal-alloy', 'semiconductor-crystal', 'protein-crystal', 'polymer', 'glass-optical', 'fluid-foam', 'biological', 'other'];
const HAZARDS = ['none', 'encapsulated', 'hazardous'];
const REGIONS = ['any', 'north-america', 'europe', 'asia-pacific'];

const numOrNull = { type: ['number', 'null'] };
const SPEC_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['title', 'process', 'material_class', 'sample', 'needs', 'schedule', 'budget_usd', 'preferred_region', 'measurement', 'duration_rationale', 'assumptions'],
  properties: {
    title: { type: 'string' }, process: { type: 'string' }, material_class: { type: 'string', enum: CLASSES },
    sample: {
      type: 'object', additionalProperties: false,
      required: ['mass_g', 'volume_cm3', 'dimensions_mm', 'hazard', 'temp_min_c', 'temp_max_c', 'radiation_limit_mgy', 'max_g_load', 'max_time_to_lab_h', 'vibration_limit_grms'],
      properties: {
        mass_g: numOrNull, volume_cm3: numOrNull, dimensions_mm: { type: ['string', 'null'] }, hazard: { type: 'string', enum: HAZARDS },
        temp_min_c: numOrNull, temp_max_c: numOrNull, radiation_limit_mgy: numOrNull, max_g_load: numOrNull, max_time_to_lab_h: numOrNull, vibration_limit_grms: numOrNull,
      },
    },
    needs: {
      type: 'object', additionalProperties: false, required: ['microgravity_min_s', 'max_residual_g', 'return_required', 'power_w'],
      properties: { microgravity_min_s: numOrNull, max_residual_g: numOrNull, return_required: { type: 'boolean' }, power_w: numOrNull },
    },
    schedule: { type: 'object', additionalProperties: false, required: ['earliest_date', 'deadline_date'], properties: { earliest_date: { type: ['string', 'null'] }, deadline_date: { type: ['string', 'null'] } } },
    budget_usd: numOrNull, preferred_region: { type: 'string', enum: REGIONS }, measurement: { type: 'string' },
    duration_rationale: { type: 'string' }, assumptions: { type: 'array', items: { type: 'string' } },
  },
};

const EXPLAIN_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['summary', 'options'],
  properties: {
    summary: { type: 'string' },
    options: {
      type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['option_id', 'headline', 'why', 'risks', 'verify'],
        properties: { option_id: { type: 'string' }, headline: { type: 'string' }, why: { type: 'string' }, risks: { type: 'array', items: { type: 'string' } }, verify: { type: 'array', items: { type: 'string' } } },
      },
    },
  },
};

const scrub = (s) => String(s || '').replace(/sk-[^\s"',)]+/g, '[redacted]').replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').slice(0, 300);

async function chat({ messages, name, schema, maxTokens, opts = {} }) {
  const key = opts.apiKey !== undefined ? opts.apiKey : envKey();
  if (!key) throw new Error('no OpenAI API key configured');
  const fetchImpl = opts.fetch || globalThis.fetch;
  let model = opts.model || config().model;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res, body;
    try {
      res = await fetchImpl(URL_CHAT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages, response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } }, max_completion_tokens: maxTokens }),
        signal: AbortSignal.timeout(opts.timeoutMs || 45000),
      });
      body = await res.json().catch(() => null);
    } catch (e) {
      throw new Error(e && e.name === 'TimeoutError' ? 'OpenAI request timed out after 45 s' : `OpenAI request failed: ${scrub(e && e.message)}`);
    }
    if (!res.ok) {
      const msg = body?.error?.message || `HTTP ${res.status}`;
      const code = body?.error?.code || body?.error?.type || '';
      const retryable = (code === 'model_not_found' || code === 'unsupported_parameter' || code === 'unsupported_value' || /model .*(does not exist|not found|not supported)|unsupported parameter|not supported with this model/i.test(msg)) && [400, 404].includes(res.status);
      if (attempt === 0 && retryable && model !== FALLBACK_MODEL) { model = FALLBACK_MODEL; continue; }
      throw new Error(`OpenAI error: ${scrub(msg)}`);
    }
    const msg = body?.choices?.[0]?.message;
    if (!msg) throw new Error('OpenAI returned no choices');
    if (msg.refusal) throw new Error(`OpenAI refused: ${scrub(msg.refusal)}`);
    try { return { data: JSON.parse(msg.content), model: body.model || model }; } catch { throw new Error('OpenAI returned text that is not valid JSON'); }
  }
  throw new Error('OpenAI request failed');
}

// ---------- rules-based spec parser (fallback, and the base the AI output is merged into) ----------

const DEFAULTS = {
  'metal-alloy': { temp: [-40, 60], rad: 1000, g: 15, ttl: 168, vib: 10, res: 1e-4, hazard: 'encapsulated' },
  'semiconductor-crystal': { temp: [-20, 50], rad: 200, g: 15, ttl: 168, vib: 10, res: 1e-5, hazard: 'encapsulated' },
  'protein-crystal': { temp: [4, 22], rad: 100, g: 10, ttl: 72, vib: 8, res: 1e-4, hazard: 'none' },
  polymer: { temp: [-20, 40], rad: 500, g: 15, ttl: 168, vib: 10, res: 1e-3, hazard: 'none' },
  'glass-optical': { temp: [-40, 60], rad: 100, g: 15, ttl: 168, vib: 10, res: 1e-4, hazard: 'encapsulated' },
  'fluid-foam': { temp: [-10, 40], rad: 500, g: 15, ttl: 168, vib: 10, res: 1e-3, hazard: 'encapsulated' },
  biological: { temp: [4, 37], rad: 10, g: 8, ttl: 24, vib: 6, res: 1e-3, hazard: 'encapsulated' },
  other: { temp: [-20, 40], rad: 100, g: 15, ttl: 168, vib: 10, res: 1e-4, hazard: 'none' },
};

function classify(text) {
  const t = text.toLowerCase();
  if (/\b(living cells?|cells|cell cultures?|cell lines?|stem cells?|tissues?|bacteria|bacterial|yeast|organoids?|microb\w*|plants?|seeds?|spheroids?)\b/.test(t)) return 'biological';
  if (/protein|lysozyme|enzyme|antibod|insulin/.test(t)) return 'protein-crystal';
  if (/semiconductor|gaas|\bsi\b|silicon|germanium|insb|cdte|cdznte|perovskite/.test(t)) return 'semiconductor-crystal';
  if (/foam|emulsion|bubble|droplet|colloid|capillary flow|fluid physics|two-phase/.test(t)) return 'fluid-foam';
  if (/zblan|optical fib|fiber optic|fibre optic|fluoride glass|chalcogenide|optical glass|glass (melt|forming|fiber|fibre|preform)/.test(t)) return 'glass-optical';
  if (/polymer|resin|epoxy|plastic|hydrogel|elastomer/.test(t)) return 'polymer';
  if (/alloy|metal|solidif|\bal-|aluminum|aluminium|copper|\bcu\b|nickel|steel|titanium|superalloy|eutectic|dendrit/.test(t)) return 'metal-alloy';
  if (/fluid|liquid/.test(t)) return 'fluid-foam';
  return 'other';
}

function parseDims(s) {
  const n = String(s || '').match(/\d+(\.\d+)?/g);
  return n ? n.map(Number) : [];
}

function defaultDuration(cls, text, dims) {
  const t = text.toLowerCase();
  if (cls === 'protein-crystal') return { s: 14 * 86400, why: 'protein crystals nucleate and grow over days, so one to two weeks is typical' };
  if (cls === 'biological') return { s: 14 * 86400, why: 'cell and tissue responses to microgravity develop over days to weeks' };
  if (/solidif|crystal growth|bridgman|float zone|directional/.test(t)) {
    const len = dims.length ? Math.max(...dims) : 60;
    const grow = Math.min(30, len * 0.4);
    return { s: Math.round(grow / 0.05 / 60) * 60, why: `at a typical microgravity growth rate of about 0.05 mm/s, growing ${Math.round(grow)} mm of convection-free microstructure takes about ${Math.round(grow / 0.05 / 60)} min` };
  }
  if (cls === 'protein-crystal') return { s: 14 * 86400, why: 'protein crystals nucleate and grow over days, so one to two weeks is typical' };
  if (cls === 'biological') return { s: 14 * 86400, why: 'cell and tissue responses to microgravity develop over days to weeks' };
  if (cls === 'fluid-foam') return { s: 120, why: 'foam drainage and coarsening without buoyancy are visible within one to two minutes' };
  if (/combust|flame/.test(t)) return { s: 10, why: 'flame spread and soot formation develop within seconds' };
  return { s: 300, why: 'without process details a few minutes of microgravity is a neutral starting point' };
}

function rationaleFor(spec, request, userGaveDuration, d) {
  const proc = spec.process || 'the process';
  if (userGaveDuration) {
    const sAsked = spec.needs.microgravity_min_s;
    if (/solidif|directional/i.test(proc)) {
      const mm = Math.round(sAsked * 0.05);
      return `You asked for at least ${sAsked} s; at a typical growth rate of about 0.05 mm/s (an assumption) that grows about ${mm} mm of microstructure without buoyancy-driven convection, enough to compare with a ground reference.`;
    }
    return `You asked for at least ${sAsked} s of microgravity; we take that as the requirement for ${proc}.`;
  }
  return `For ${proc}, ${d.why}, so we assumed at least ${d.s} s.`;
}

const gave = (v) => v !== undefined && v !== null && v !== '' && !(typeof v === 'number' && Number.isNaN(v));
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);

function fallbackSpec(request, now = new Date()) {
  const e = request.experiment || {}, m = request.materials || {}, n = request.needs || {};
  const text = [e.title, e.context, e.process, m.description, n.notes].filter(Boolean).join(' ');
  const cls = classify(text);
  const D = DEFAULTS[cls];
  const dims = parseDims(m.dimensions_mm);
  const dur = defaultDuration(cls, text, dims);
  const assumptions = [];
  const pick = (v, def, label, unit = '') => { if (gave(v)) return v; if (def !== null && def !== undefined) assumptions.push(`${label}: ${def}${unit} (not given; default for ${cls.replace('-', ' ')} samples)`); return def; };
  const today = now.toISOString().slice(0, 10);
  const earliest = gave(n.earliest_date) ? n.earliest_date : addDays(today, 60);
  if (!gave(n.earliest_date)) assumptions.push(`Earliest date: ${earliest} (not given; today plus 60 days)`);
  const deadline = gave(n.deadline_date) ? n.deadline_date : addDays(earliest, 365);
  if (!gave(n.deadline_date)) assumptions.push(`Deadline: ${deadline} (not given; earliest date plus one year)`);
  const process = gave(e.process) ? e.process : (/solidif/i.test(text) ? 'directional solidification' : /crystal/i.test(text) ? 'crystal growth' : 'microgravity processing');
  if (!gave(e.process)) assumptions.push(`Process: ${process} (inferred from your description)`);
  assumptions.push(`Material class: ${cls} (inferred from your description)`);
  const spec = {
    title: e.title || 'Untitled experiment', process, material_class: cls,
    sample: {
      mass_g: pick(m.mass_g, 100, 'Sample mass', ' g'), volume_cm3: pick(m.volume_cm3, 50, 'Sample volume', ' cm³'),
      dimensions_mm: gave(m.dimensions_mm) ? m.dimensions_mm : null,
      hazard: pick(m.hazard, D.hazard, 'Hazard class'),
      temp_min_c: pick(m.temp_min_c, D.temp[0], 'Minimum temperature', ' °C'), temp_max_c: pick(m.temp_max_c, D.temp[1], 'Maximum temperature', ' °C'),
      radiation_limit_mgy: pick(m.radiation_limit_mgy, D.rad, 'Radiation limit', ' mGy'), max_g_load: pick(m.max_g_load, D.g, 'Maximum g load', ' g'),
      max_time_to_lab_h: pick(n.max_time_to_lab_h, D.ttl, 'Maximum time to lab', ' h'), vibration_limit_grms: pick(n.vibration_limit_grms, D.vib, 'Vibration limit', ' grms'),
    },
    needs: {
      microgravity_min_s: gave(n.microgravity_min_s) ? n.microgravity_min_s : dur.s,
      max_residual_g: pick(n.max_residual_g, D.res, 'Maximum residual acceleration', ' g'),
      return_required: gave(n.return_required) ? !!n.return_required : true,
      power_w: gave(n.power_w) ? n.power_w : null,
    },
    schedule: { earliest_date: earliest, deadline_date: deadline },
    budget_usd: gave(n.budget_usd) ? n.budget_usd : null,
    preferred_region: gave(n.preferred_region) ? n.preferred_region : 'any',
    measurement: e.measurement || '',
    duration_rationale: '', assumptions,
  };
  if (!gave(n.microgravity_min_s)) assumptions.push(`Minimum microgravity: ${dur.s} s (not given; ${dur.why})`);
  if (!gave(n.return_required)) assumptions.push('Sample return: required (not given; materials samples are usually analysed on the ground)');
  spec.duration_rationale = rationaleFor(spec, request, gave(n.microgravity_min_s), dur);
  return spec;
}

// Safety limits the AI may fill. A model asked for "conservative" values tends to pick the strictest
// number it can think of (1 g, 0.02 grms), which no launch meets and which fails checks the user never set.
// When the user gave no value, an AI value stricter than half the class default is reset to the class default.
const LIMIT_GUARDS = [
  { path: ['sample', 'max_g_load'], src: 'materials', key: 'max_g_load', def: 'g', label: 'Maximum g load', unit: ' g', text: /g[- ]?loads?|peak (load|acceleration)|\bshock\b/i, note: /g[- ]?load|\bload\b|acceleration|shock/i },
  { path: ['sample', 'vibration_limit_grms'], src: 'needs', key: 'vibration_limit_grms', def: 'vib', label: 'Vibration limit', unit: ' grms', text: /vibrat|grms/i, note: /vibrat|grms/i },
  { path: ['sample', 'radiation_limit_mgy'], src: 'materials', key: 'radiation_limit_mgy', def: 'rad', label: 'Radiation limit', unit: ' mGy', text: /radiation|\bdose\b|\bm?gy\b/i, note: /radiation|\bdose\b|mgy/i },
];
const FRAGILE = /fragile|delicate|(load|shock|vibration|radiation)[- ]sensitive|sensitive to (loads?|shock|vibration|radiation)/i;

function guardLimits(out, request, filled) {
  const D = DEFAULTS[out.material_class] || DEFAULTS.other;
  const e = request.experiment || {}, m = request.materials || {}, n = request.needs || {};
  const text = [e.title, e.context, e.process, e.measurement, m.description, n.notes].filter(Boolean).join(' ');
  const done = [];
  for (const g of LIMIT_GUARDS) {
    const userVal = (g.src === 'materials' ? m : n)[g.key];
    if (gave(userVal)) continue; // the user's number is never changed
    if (FRAGILE.test(text) || g.text.test(text)) continue; // the user wrote about this limit in words; trust the AI reading
    const [a, b] = g.path, def = D[g.def], cur = out[a][b];
    if (typeof cur !== 'number' || !(cur < def / 2)) continue;
    out[a][b] = def;
    const i = filled.findIndex((f) => f.key === g.label);
    const entry = { key: g.label, text: `${g.label}: ${def}${g.unit} (not given; typical for ${out.material_class} samples)` };
    if (i >= 0) filled[i] = entry; else filled.push(entry);
    done.push(g);
  }
  return done;
}

// Merge AI output into the rules-based spec. User values always win; every AI-filled value is listed.
function mergeSpec(base, ai, request) {
  const m = request.materials || {}, n = request.needs || {}, e = request.experiment || {};
  const out = JSON.parse(JSON.stringify(base));
  const filled = [];
  const take = (path, userVal, aiVal, label, unit = '', ok = (v) => v != null) => {
    if (gave(userVal) || !ok(aiVal)) return;
    const [a, b] = path;
    const cur = b ? out[a][b] : out[a];
    if (cur === aiVal) return;
    if (b) out[a][b] = aiVal; else out[a] = aiVal;
    filled.push({ key: label, text: `${label}: ${aiVal}${unit} (not given; inferred by the AI from your description)` });
  };
  const pos = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (CLASSES.includes(ai.material_class)) out.material_class = ai.material_class;
  if (!gave(e.process) && ai.process) { out.process = ai.process; filled.push({ key: 'Process', text: `Process: ${ai.process} (inferred by the AI from your description)` }); }
  const S = ai.sample || {}, N = ai.needs || {};
  take(['sample', 'mass_g'], m.mass_g, S.mass_g, 'Sample mass', ' g', pos);
  take(['sample', 'volume_cm3'], m.volume_cm3, S.volume_cm3, 'Sample volume', ' cm³', pos);
  take(['sample', 'hazard'], m.hazard, S.hazard, 'Hazard class', '', (v) => HAZARDS.includes(v));
  take(['sample', 'temp_min_c'], m.temp_min_c, S.temp_min_c, 'Minimum temperature', ' °C', (v) => typeof v === 'number');
  take(['sample', 'temp_max_c'], m.temp_max_c, S.temp_max_c, 'Maximum temperature', ' °C', (v) => typeof v === 'number');
  take(['sample', 'radiation_limit_mgy'], m.radiation_limit_mgy, S.radiation_limit_mgy, 'Radiation limit', ' mGy', pos);
  take(['sample', 'max_g_load'], m.max_g_load, S.max_g_load, 'Maximum g load', ' g', pos);
  take(['sample', 'max_time_to_lab_h'], n.max_time_to_lab_h, S.max_time_to_lab_h, 'Maximum time to lab', ' h', pos);
  take(['sample', 'vibration_limit_grms'], n.vibration_limit_grms, S.vibration_limit_grms, 'Vibration limit', ' grms', pos);
  take(['needs', 'microgravity_min_s'], n.microgravity_min_s, N.microgravity_min_s, 'Minimum microgravity', ' s', (v) => pos(v) && v > 0);
  take(['needs', 'max_residual_g'], n.max_residual_g, N.max_residual_g, 'Maximum residual acceleration', ' g', (v) => pos(v) && v > 0 && v < 1);
  if (!gave(n.return_required) && typeof N.return_required === 'boolean' && N.return_required !== out.needs.return_required) { out.needs.return_required = N.return_required; filled.push({ key: 'Sample return', text: `Sample return: ${N.return_required ? 'required' : 'not required'} (inferred by the AI)` }); }
  if (out.sample.temp_min_c > out.sample.temp_max_c) { out.sample.temp_min_c = base.sample.temp_min_c; out.sample.temp_max_c = base.sample.temp_max_c; }
  const guarded = guardLimits(out, request, filled);
  // Base assumptions for fields the AI did not override, then AI-filled values, then AI notes.
  const overridden = new Set(filled.map((f) => f.key));
  const baseKept = base.assumptions.filter((a) => !overridden.has(a.split(':')[0]) && !/^Material class/.test(a));
  const extra = (Array.isArray(ai.assumptions) ? ai.assumptions : []).map(String).filter((s) => s && s.length < 300)
    .filter((s) => !guarded.some((g) => g.note.test(s))).slice(0, 6);
  out.assumptions = [`Material class: ${out.material_class} (inferred from your description)`, ...baseKept, ...filled.map((f) => f.text), ...extra.map((s) => `AI note: ${s}`)];
  if (typeof ai.duration_rationale === 'string' && ai.duration_rationale.trim()) out.duration_rationale = ai.duration_rationale.trim();
  return out;
}

async function parseExperiment(request, opts = {}) {
  const base = fallbackSpec(request, opts.now || new Date());
  const hasKey = opts.apiKey !== undefined ? !!opts.apiKey : !!envKey();
  if (!hasKey) return { spec: base, ai: { enabled: false, model: null, error: null } };
  try {
    const { data, model } = await chat({
      name: 'experiment_spec', schema: SPEC_SCHEMA, maxTokens: 4000, opts,
      messages: [
        { role: 'system', content: 'You turn a materials lab\'s microgravity experiment request into a structured spec. Rules: values the user gave are authoritative, copy them exactly. Only fill missing values, with typical engineering values for the material and process, and list every value you filled in assumptions as a plain sentence. Safety limits (max_g_load, vibration_limit_grms, radiation_limit_mgy) that the user left out get the TYPICAL tolerance of an encapsulated sample of that material class and process flown as soft-stowed cargo (for example about 8-15 g peak load, 6-10 grms vibration, and a radiation limit of tens to hundreds of mGy for non-living samples); a sealed sample in a padded cartridge tolerates normal launch and landing. Never make a missing limit stricter than real launch environments unless the user\'s text says the sample is fragile or sensitive to loads, vibration or radiation. Use null where you cannot infer a value. duration_rationale: one sentence explaining the minimum microgravity duration from the process physics (for example growth rate times length, diffusion or settling time). Never invent prices, launch dates or vehicles.' },
        { role: 'user', content: JSON.stringify({ today: new Date().toISOString().slice(0, 10), request }) },
      ],
    });
    return { spec: mergeSpec(base, data, request), ai: { enabled: true, model, error: null } };
  } catch (err) {
    return { spec: base, ai: { enabled: false, model: null, error: scrub(err.message) } };
  }
}

// ---------- explanations ----------

const monthYear = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const usd = (x) => `$${Math.round(x).toLocaleString('en-US')}`;

function templateOption(o) {
  const L = o.launch, pr = o.profile, lw = o.conditions.launch_weather;
  const headline = `${o.platform.name} from ${L.city}${L.mission ? ` on ${L.mission}` : ''}, ${monthYear(L.window_start)}`;
  const mg = pr.kind === 'orbit' ? `${Math.round(pr.microgravity_s / 86400)} days` : `${pr.microgravity_s} s per run`;
  const parts = [`${mg} of microgravity at about ${pr.residual_g >= 0.01 ? pr.residual_g : Number(pr.residual_g).toExponential(0)} g`];
  if (pr.time_to_lab_h != null && o.platform.kind !== 'orbital-no-return') parts.push(`sample back in your lab about ${pr.time_to_lab_h} h after landing`);
  parts.push(`estimated cost ${usd(o.cost.estimate_usd)} (estimate, range ${usd(o.cost.low_usd)} to ${usd(o.cost.high_usd)})`);
  if (lw.go_probability != null) parts.push(`${Math.round(lw.go_probability * 100)}% launch-weather go from ${lw.mode === 'forecast' ? 'the forecast' : 'historical weather for that month'}`);
  const why = `${o.compatibility.summary} It offers ${parts.join(', ')}.`;
  const risks = o.checks.filter((c) => c.status !== 'pass').sort((a, b) => (a.status === 'fail' ? -1 : 1) - (b.status === 'fail' ? -1 : 1)).slice(0, 4).map((c) => c.detail);
  const verify = [];
  if (L.date_source === 'launch-library-2') verify.push(`Ask the provider for a payload slot on ${L.mission || 'this launch'}${coarsePrecision(L.net_precision) ? `; the listed date is only known to the ${coarsePrecision(L.net_precision)}` : ''}.`);
  else if (L.date_source === 'cadence-estimate') verify.push('Ask the provider for the next real flight date; this window is a cadence estimate.');
  else verify.push('Book the campaign dates with the facility.');
  verify.push(`Get a written price quote; ${usd(o.cost.estimate_usd)} is an estimate.`);
  verify.push(`Qualify the cartridge to ${Math.max(o.metrics.peak_launch_g || 0, o.metrics.peak_reentry_g || 0)} g and ${o.metrics.vibration_grms} grms with the provider's real load spectra.`);
  if (pr.kind === 'orbit') verify.push('Confirm the dose with a mission-specific radiation analysis.');
  return { headline, why, risks, verify };
}

function templateSummary(options) {
  const o = options[0];
  if (!o) return 'No platform fits these requirements.';
  const t = templateOption(o);
  const risk = t.risks[0] ? ` Main thing to watch: ${t.risks[0].charAt(0).toLowerCase()}${t.risks[0].slice(1)}` : ' No requirement is at risk.';
  const lead = o.shown_despite_failures ? `No option meets every hard requirement; the closest is ${t.headline}` : `We recommend ${t.headline}`;
  return `${lead} (score ${o.score}). ${o.compatibility.summary}${risk} All costs are estimates.`;
}

function compactOption(o) {
  return {
    option_id: o.id, rank: o.rank, score: o.score, platform: o.platform.name, providers: o.platform.providers,
    launch: { city: o.launch.city, site: o.launch.site_name, vehicle: o.launch.vehicle, mission: o.launch.mission, window_start: o.launch.window_start, date_source: o.launch.date_source, net_precision: o.launch.net_precision },
    landing: o.landing.name, profile: { kind: o.profile.kind, altitude_km: o.profile.altitude_km, microgravity_s: o.profile.microgravity_s, residual_g: o.profile.residual_g, time_to_lab_h: o.profile.time_to_lab_h },
    launch_weather: { mode: o.conditions.launch_weather.mode, go_probability: o.conditions.launch_weather.go_probability, worst_factor: o.conditions.launch_weather.worst_factor },
    space_weather: { mode: o.conditions.space_weather.mode, kp_expected: o.conditions.space_weather.kp_expected, risk: o.conditions.space_weather.risk },
    metrics: o.metrics, cost_estimate: { estimate_usd: o.cost.estimate_usd, low_usd: o.cost.low_usd, high_usd: o.cost.high_usd, note: 'estimate' },
    checks: o.checks.map((c) => ({ id: c.id, status: c.status, value: c.value, limit: c.limit, detail: c.detail })),
    shown_despite_failures: o.shown_despite_failures,
  };
}

async function explainOptions(spec, options, spaceWeatherNow, opts = {}) {
  const fallback = () => ({ summary: templateSummary(options), perOption: Object.fromEntries(options.map((o) => [o.id, templateOption(o)])) });
  const hasKey = opts.apiKey !== undefined ? !!opts.apiKey : !!envKey();
  if (!hasKey || !options.length) return { ...fallback(), ai: { enabled: false, model: null, error: null } };
  try {
    const sw = spaceWeatherNow ? { kp_now: spaceWeatherNow.kp_now, f107_now: spaceWeatherNow.f107_now, proton_10mev_pfu: spaceWeatherNow.proton_10mev_pfu, xray_class: spaceWeatherNow.xray_class, sample: spaceWeatherNow.sample } : null;
    const { data, model } = await chat({
      name: 'decision_package', schema: EXPLAIN_SCHEMA, maxTokens: 6000, opts,
      messages: [
        { role: 'system', content: 'You explain flight options for a materials lab in plain, short sentences from the lab\'s side. The options were computed by a deterministic engine and are already ranked; recommend option opt_1 unless it is marked shown_despite_failures. Use only numbers that appear in the JSON, never invent or recompute numbers, dates, prices or vehicles. Call cost figures estimates, and call cadence-estimate dates estimates. summary: 2-3 sentences recommending one option and naming its main risk. For every option give headline (under 12 words), why (1-2 sentences), risks (0-4 items taken from warn or fail checks), verify (2-4 concrete things to confirm with providers). No marketing language.' },
        { role: 'user', content: JSON.stringify({ spec: { title: spec.title, process: spec.process, material_class: spec.material_class, sample: spec.sample, needs: spec.needs, budget_usd: spec.budget_usd, schedule: spec.schedule }, space_weather_now: sw, options: options.map(compactOption) }) },
      ],
    });
    const fb = fallback();
    const perOption = {};
    for (const o of options) {
      const a = (data.options || []).find((x) => x.option_id === o.id);
      perOption[o.id] = a && a.headline && a.why
        ? { headline: a.headline, why: a.why, risks: (a.risks || []).slice(0, 4), verify: (a.verify || []).slice(0, 4) }
        : fb.perOption[o.id];
    }
    return { summary: data.summary || fb.summary, perOption, ai: { enabled: true, model, error: null } };
  } catch (err) {
    return { ...fallback(), ai: { enabled: false, model: null, error: scrub(err.message) } };
  }
}

module.exports = { parseExperiment, explainOptions, fallbackSpec, mergeSpec, templateOption, templateSummary, classify, SPEC_SCHEMA, EXPLAIN_SCHEMA, URL_CHAT, FALLBACK_MODEL, scrub };
