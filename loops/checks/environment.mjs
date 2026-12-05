// The environment envelope is checked against the booking: every phase has sourced numbers, the worst
// cases are not below the planner's own metrics, and the margins against the sample's limits add up.
import { readJSON, fail, pass, isNum, isStr, near } from './lib.mjs';

const e = readJSON('out/environment.json');
const b = readJSON('booking.json');
const s = (b.spec && b.spec.sample) || {};
const m = (b.option && b.option.metrics) || {};
const P = [];

const phases = Array.isArray(e.phases) ? e.phases : [];
if (phases.length < 4) P.push(`phases has ${phases.length} entries; cover handover, launch, orbit, reentry, landing and transport to the lab`);
phases.forEach((ph, i) => {
  const tag = `phases[${i}]${ph && ph.name ? ` (${ph.name})` : ''}`;
  const t = (ph && ph.temp_c) || {};
  if (!isStr(ph && ph.name)) P.push(`${tag} needs a name`);
  if (!isNum(t.min) || !isNum(t.max) || t.min > t.max) P.push(`${tag} temp_c needs numbers with min <= max`);
  if (!isStr(t.source)) P.push(`${tag} temp_c needs a source`);
  if (!isNum(ph.accel_g && ph.accel_g.max) || !isStr(ph.accel_g && ph.accel_g.source)) P.push(`${tag} accel_g needs max and source`);
  if (!isNum(ph.vibration_grms && ph.vibration_grms.max) || !isStr(ph.vibration_grms && ph.vibration_grms.source)) P.push(`${tag} vibration_grms needs max and source`);
});
const pick = (f, agg, empty) => (phases.length ? agg(...phases.map(f)) : empty);
const worst = {
  accel_g: pick((p) => (p.accel_g && p.accel_g.max) || 0, Math.max, NaN),
  vibration_grms: pick((p) => (p.vibration_grms && p.vibration_grms.max) || 0, Math.max, NaN),
  temp_max_c: pick((p) => (p.temp_c && isNum(p.temp_c.max) ? p.temp_c.max : -Infinity), Math.max, NaN),
  temp_min_c: pick((p) => (p.temp_c && isNum(p.temp_c.min) ? p.temp_c.min : Infinity), Math.min, NaN),
};
const peakG = Math.max(m.peak_launch_g || 0, m.peak_reentry_g || 0);
if (peakG && worst.accel_g < peakG * 0.95) P.push(`the worst acceleration over all phases is ${worst.accel_g} g but the planner's metrics give ${peakG} g (option.metrics); do not understate it`);
if (isNum(m.vibration_grms) && worst.vibration_grms < m.vibration_grms * 0.95) P.push(`the worst vibration is ${worst.vibration_grms} grms but the planner's metrics give ${m.vibration_grms} grms`);

const margins = Array.isArray(e.margins) ? e.margins : [];
const LIMITS = [
  ['radiation_mgy', s.radiation_limit_mgy, 'upper'],
  ['accel_g', s.max_g_load, 'upper'],
  ['vibration_grms', s.vibration_limit_grms, 'upper'],
  ['temp_max_c', s.temp_max_c, 'upper'],
  ['temp_min_c', s.temp_min_c, 'lower'],
];
let negative = false;
for (const [v, limit, kind] of LIMITS) {
  if (!isNum(limit)) continue;
  const x = margins.find((y) => y && y.variable === v);
  if (!x) { P.push(`margins needs an entry for ${v} (limit ${limit} from spec.sample)`); continue; }
  if (!near(x.limit, limit, Math.abs(limit) * 0.001 + 1e-9)) P.push(`margins ${v}: limit is ${x.limit} but spec.sample gives ${limit}`);
  const w = worst[v];
  if (isNum(w) && Number.isFinite(w) && !near(x.worst, w, Math.max(0.01, Math.abs(w) * 0.01))) P.push(`margins ${v}: worst is ${x.worst} but the phases give ${w}`);
  if (v === 'radiation_mgy' && isNum(m.dose_total_mgy) && !(isNum(x.worst) && x.worst >= m.dose_total_mgy * 0.9)) P.push(`margins radiation_mgy: worst ${x.worst} mGy is below the planner's dose of ${m.dose_total_mgy} mGy (option.metrics.dose_total_mgy)`);
  const want = kind === 'upper' ? x.limit - x.worst : x.worst - x.limit;
  if (!isNum(x.margin) || !near(x.margin, want, Math.max(0.01, Math.abs(want) * 0.01))) P.push(`margins ${v}: margin is ${x.margin} but ${kind === 'upper' ? 'limit - worst' : 'worst - limit'} is ${Number.isFinite(want) ? +want.toFixed(3) : want}`);
  if (Number.isFinite(want) && want < 0) negative = true;
}
if (typeof e.within_limits !== 'boolean') P.push('within_limits must be true or false');
else if (e.within_limits === negative) P.push(`within_limits is ${e.within_limits} but the margins say ${!negative}${negative ? '; ask the lab a blocking question with options' : ''}`);

const tel = Array.isArray(e.telemetry) ? e.telemetry : [];
if (tel.length < 3) P.push('telemetry needs at least 3 fields, for example cartridge temperature, acceleration and radiation');
tel.forEach((f, i) => {
  if (!isStr(f.field) || !isStr(f.unit) || !isNum(f.hz) || !Array.isArray(f.yellow) || !Array.isArray(f.red)) P.push(`telemetry[${i}] needs field, unit, hz, yellow [low, high] and red [low, high]`);
});
if (!Array.isArray(e.assumptions) || !e.assumptions.length) P.push('assumptions must list what the envelope rests on');
if (P.length) fail(P);
pass(`${phases.length} phases, worst ${worst.accel_g} g, ${worst.vibration_grms} grms, ${worst.temp_min_c} to ${worst.temp_max_c} C, within limits: ${e.within_limits}`);
