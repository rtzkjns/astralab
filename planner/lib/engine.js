'use strict';
// Deterministic engine: candidate windows, conditions, physics, checks, durability, cost, score, timeline.
const C = require('./catalog');
const P = require('./physics');
const W = require('./sources/weather');
const { spaceWeatherAt } = require('./sources/spaceweather');
const { matchLaunches, coarsePrecision } = require('./sources/launches');

const DAY = 86400;
const HARD = ['duration', 'return', 'mass_volume', 'hazard', 'schedule'];
const WEIGHTS = { compatibility: 0.30, durability: 0.20, cost: 0.20, launch_weather: 0.10, schedule: 0.10, space_weather: 0.10 };
const STATUS_SCORE = { pass: 1, warn: 0.6, fail: 0 };

const r = (x, d = 0) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(d));
const sig = (x, n = 2) => (x == null || !Number.isFinite(x) ? null : +x.toPrecision(n));
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

function fmtDuration(s) {
  if (s == null) return 'n/a';
  if (s < 120) return `${r(s, s < 10 ? 1 : 0)} s`;
  if (s < 7200) return `${r(s / 60)} min`;
  if (s < 2 * DAY) return `${r(s / 3600)} h`;
  return `${r(s / DAY)} d`;
}
const fmtG = (g) => (g == null ? 'n/a' : g >= 0.01 ? `${r(g, 2)} g` : `${g.toExponential(0).replace('e', 'e')} g`);
const fmtUsd = (x) => (x == null ? 'n/a' : `$${Math.round(x).toLocaleString('en-US')}`);
const fmtMgy = (x) => (x == null ? 'n/a' : x < 0.1 ? `${r(x, 3)} mGy` : `${r(x, 1)} mGy`);

// ---------- candidates ----------

function vehicleFor(p, site) { return typeof p.vehicle === 'string' ? p.vehicle : (p.vehicle[site.id] || Object.values(p.vehicle)[0]); }
function landingFor(p, site) {
  if (!p.return || !p.zone) return { name: 'No return: the payload stays in orbit and later burns up on re-entry', lat: null, lon: null, kind: 'none' };
  const z = C.zoneById(p.zone[site.id] || p.zone.default);
  return { name: z.name, lat: z.lat, lon: z.lon, kind: z.kind };
}

// Dream Chaser (Sierra Space) is the one ISS cargo vehicle that comes home on a runway: it lands at the
// Launch and Landing Facility at Kennedy Space Center instead of splashing down off California.
const KSC_RUNWAY = { name: 'Runway landing at Kennedy Space Center (Launch and Landing Facility)', lat: 28.615, lon: -80.695, kind: 'runway' };
const isDreamChaser = (c) => c.platform.kind === 'iss' && /dream\s*chaser/i.test(`${c.mission || ''} ${c.vehicle || ''}`);

function buildCandidates(spec, { launches = [], now = Date.now(), warnings = [] } = {}) {
  const earliest = Date.parse(spec.schedule.earliest_date + 'T00:00:00Z');
  const deadline = Date.parse(spec.schedule.deadline_date + 'T23:59:59Z');
  const out = [];
  for (const p of C.PLATFORMS) {
    const ready = Math.max(earliest, now + p.lead_time_days * DAY * 1000);
    const mk = (site, extra) => ({ platform: p, site, landing: landingFor(p, site), vehicle: vehicleFor(p, site), mission: null, window_end: null, net_precision: null, match_reason: null, orbit_abbrev: null, ...extra });
    if (p.date_mode === 'on-demand') {
      for (const id of p.sites) {
        const site = C.siteById(id);
        const start = ready <= deadline ? ready : ready;
        const d = new Date(start); d.setUTCHours(9, 0, 0, 0);
        out.push(mk(site, { window_start: d.toISOString(), date_source: 'on-demand', lead_ok: ready <= deadline }));
      }
      continue;
    }
    const matched = matchLaunches(launches, p.id).map((m) => {
      const site = C.nearestSite(m.launch.lat, m.launch.lon, 25);
      const allowed = site && (p.sites.includes(site.id) || (p.id === 'iss' && site.id === 'tanegashima'));
      return allowed ? { ...m, site } : null;
    }).filter(Boolean);
    const inRange = matched.filter((m) => { const t = Date.parse(m.launch.window_start); return t >= earliest && t <= deadline; });
    inRange.sort((a, b) => {
      const la = Date.parse(a.launch.window_start) >= now + p.lead_time_days * DAY * 1000, lb = Date.parse(b.launch.window_start) >= now + p.lead_time_days * DAY * 1000;
      if (la !== lb) return la ? -1 : 1;
      return Date.parse(a.launch.window_start) - Date.parse(b.launch.window_start);
    });
    const taken = inRange.slice(0, 3);
    for (const m of taken) {
      const l = m.launch;
      out.push(mk(m.site, {
        window_start: new Date(l.window_start).toISOString(), window_end: l.window_end ? new Date(l.window_end).toISOString() : null,
        date_source: 'launch-library-2', net_precision: l.net_precision, net_precision_abbrev: l.net_precision_abbrev,
        mission: l.mission_name, vehicle: l.rocket || vehicleFor(p, m.site), match_reason: m.reason, orbit_abbrev: l.orbit,
        lead_ok: Date.parse(l.window_start) >= now + p.lead_time_days * DAY * 1000, ll2_status: l.status,
      }));
    }
    if (!taken.some((c) => c.lead_ok)) {
      const sites = p.id === 'sounding-rocket' ? p.sites : [p.sites[0]];
      for (const id of sites) {
        const site = C.siteById(id);
        let t = ready + (p.cadence_days / 2) * DAY * 1000;
        if (ready <= deadline && t > deadline) t = deadline - 12 * 3600e3;
        const d = new Date(t); d.setUTCHours(15, 0, 0, 0);
        out.push(mk(site, { window_start: d.toISOString(), date_source: 'cadence-estimate', lead_ok: ready <= deadline }));
      }
    }
  }
  for (const c of out) if (isDreamChaser(c)) c.landing = { ...KSC_RUNWAY };
  if (out.some((c) => c.date_source === 'cadence-estimate')) warnings.push('Some windows are cadence estimates (no matching launch in Launch Library 2 for your dates); they are not booked flights.');
  return out;
}

// ---------- launch weather ----------

function vehicleClass(p) { return p.kind === 'parabolic-flight' ? 'aircraft' : p.kind === 'sounding-rocket' ? 'sounding' : p.kind === 'drop-tower' ? null : 'rocket'; }

async function attachWeather(cands, { now = Date.now(), sources = [], warnings = [] } = {}) {
  const addSource = (s) => { if (s && !sources.some((x) => x.id === s.id && x.url === s.url)) sources.push(s); };
  // Small worker pool: Open-Meteo rate-limits bursts, and many candidates share a site (served from cache).
  const queue = [...cands];
  const worker = async () => { while (queue.length) await one(queue.shift()); };
  const one = async (c) => {
    const cls = vehicleClass(c.platform);
    if (!cls) { c.launch_weather = { mode: 'not-applicable', go_probability: null, worst_factor: null, values: null, window_hours: null, fetched_at: null, source_id: null, note: 'Indoor drop tower: weather does not matter.' }; return; }
    const t = Date.parse(c.window_start);
    let ev = null, src = null;
    try {
      if (t - now <= 15 * DAY * 1000 && t >= now - 3600e3) {
        const f = await W.getForecast(c.site);
        ev = W.evaluateForecast(f.data, c.window_start, cls, 3);
        src = f.source;
      }
      if (!ev) {
        const month = new Date(t).getUTCMonth() + 1;
        const clim = await W.getClimatology(c.site, month, new Date(now));
        ev = W.evaluateClimatology(clim.days, cls);
        src = clim.source;
      }
    } catch (e) {
      warnings.push(`Weather for ${c.site.city} could not be loaded (${e.message}).`);
    }
    addSource(src);
    c.launch_weather = ev
      ? { ...ev, fetched_at: src.fetched_at, source_id: src.id, source_name: src.name, source_url: src.url, sample: src.sample }
      : { mode: 'climatology', go_probability: null, worst_factor: null, values: null, window_hours: null, fetched_at: null, source_id: null, note: 'Weather unavailable.' };
  };
  await Promise.all([worker(), worker(), worker()]);
  return cands;
}

// ---------- physics, timeline ----------

function orbitGeometry(c, iss) {
  const p = c.platform;
  if (p.orbit === 'iss') return { alt: iss ? iss.altitude_km : 417, inc: iss ? iss.inclination_deg : 51.64, from: iss ? 'CelesTrak GP elements' : 'nominal ISS orbit' };
  const alt = p.altitude_km;
  const sso = c.orbit_abbrev === 'SSO' || (!c.orbit_abbrev && c.site.id === 'vsfb-slc4e') || (c.orbit_abbrev === 'PO');
  if (sso) return { alt, inc: r(P.ssoInclinationDeg(alt), 2), from: 'sun-synchronous orbit' };
  return { alt, inc: Math.max(45, Math.ceil(Math.abs(c.site.lat))), from: 'mid-inclination rideshare orbit (estimate)' };
}

function buildTimeline(c, ttlH) {
  const p = c.platform, T = [];
  const add = (t_s, phase, label) => T.push({ t_s: Math.round(t_s * 10) / 10, phase, label });
  const lab = (t) => add(t + ttlH * 3600, 'sample-to-lab', `Sample back in your lab (about ${ttlH} h after landing)`);
  let mg = 0, total = 0;
  if (p.kind === 'iss') {
    const md = p.mission_days * DAY;
    const dc = isDreamChaser(c), craft = dc ? 'Dream Chaser' : 'Dragon';
    add(-14 * DAY, 'integration', 'Cartridge sealed and handed to the cargo integrator');
    add(-1 * DAY, 'late-load', 'Late load into the cargo vehicle');
    add(0, 'liftoff', 'Liftoff'); add(72, 'max-q', 'Max-Q'); add(155, 'meco', 'Main engine cutoff and stage separation');
    add(530, 'orbit-insertion', `Second-stage cutoff, ${craft} in orbit`);
    add(1.4 * DAY, 'docking', 'Docks with the ISS'); add(2 * DAY, 'experiment-start', 'Experiment installed and started');
    add(md - 2 * DAY, 'experiment-end', 'Experiment complete, sample stowed'); add(md - 1 * DAY, 'undocking', `${craft} undocks`);
    const splash = md - 1 * DAY + 20 * 3600;
    add(splash - 2700, 'deorbit', 'Deorbit burn'); add(splash - 720, 'entry-interface', 'Entry interface');
    add(splash - 560, 'peak-heating', 'Peak heating');
    if (dc) add(splash, 'landing', 'Runway landing at Kennedy Space Center');
    else { add(splash - 300, 'parachutes', 'Parachutes deploy'); add(splash, 'landing', 'Splashdown off California'); }
    lab(splash);
    mg = splash - 2700 - 530; total = mg;
  } else if (p.kind === 'orbital-return') {
    const md = p.mission_days * DAY;
    add(-30 * DAY, 'integration', 'Cartridge integrated into the return capsule');
    add(0, 'liftoff', 'Liftoff'); add(72, 'max-q', 'Max-Q'); add(155, 'meco', 'Main engine cutoff and stage separation');
    add(3000, 'orbit-insertion', 'Free-flyer deployed from the rideshare');
    add(1 * DAY, 'experiment-start', 'Spacecraft checked out, experiment started');
    add(md - 2 * DAY, 'experiment-end', 'Experiment complete');
    const deorbit = md;
    add(deorbit, 'deorbit', 'Deorbit burn'); add(deorbit + 1500, 'entry-interface', 'Entry interface');
    add(deorbit + 1620, 'peak-heating', `Peak heating and deceleration (about ${p.reentry_g} g)`);
    add(deorbit + 1920, 'parachutes', 'Parachutes deploy'); add(deorbit + 2280, 'landing', `Capsule lands (${c.landing.name})`); lab(deorbit + 2280);
    mg = deorbit - 3000; total = mg;
  } else if (p.kind === 'orbital-no-return') {
    const md = p.mission_days * DAY;
    add(-30 * DAY, 'integration', 'Payload integrated with the rideshare dispenser');
    add(0, 'liftoff', 'Liftoff'); add(72, 'max-q', 'Max-Q'); add(155, 'meco', 'Main engine cutoff and stage separation');
    add(3000, 'orbit-insertion', 'Payload deployed into orbit');
    add(2 * DAY, 'experiment-start', 'Experiment started'); add(md, 'experiment-end', 'Measurements complete');
    add(md + 3600, 'data-downlink', 'Final data downlinked; no sample returns');
    mg = md - 3000; total = mg;
  } else if (p.kind === 'suborbital') {
    add(-1 * DAY, 'integration', 'Payload locker loaded'); add(0, 'liftoff', 'Liftoff'); add(60, 'max-q', 'Max-Q');
    add(142, 'meco', 'Booster engine cutoff'); add(152, 'separation', 'Capsule separates');
    add(165, 'experiment-start', 'Microgravity begins'); add(255, 'apogee', `Apogee about ${p.apogee_km} km`);
    add(345, 'experiment-end', 'Microgravity ends'); add(390, 'peak-deceleration', `Peak deceleration about ${p.reentry_g} g`);
    add(480, 'parachutes', 'Parachutes deploy'); add(620, 'landing', 'Capsule touches down'); lab(620);
    mg = 180; total = 180;
  } else if (p.kind === 'sounding-rocket') {
    add(-3 * DAY, 'integration', 'Experiment module integrated into the payload'); add(0, 'liftoff', 'Liftoff');
    add(44, 'meco', 'Motor burnout'); add(58, 'despin', 'Payload despun'); add(64, 'separation', 'Payload separates from the motor');
    add(75, 'experiment-start', 'Microgravity begins'); add(255, 'apogee', `Apogee about ${p.apogee_km} km`);
    add(435, 'experiment-end', 'Microgravity ends'); add(470, 'peak-deceleration', `Re-entry, about ${p.reentry_g} g`);
    add(560, 'parachutes', 'Parachutes deploy'); add(900, 'landing', 'Payload lands in the recovery area');
    add(900 + 5400, 'recovery', 'Helicopter recovery'); lab(900);
    mg = 360; total = 360;
  } else if (p.kind === 'parabolic-flight') {
    add(-1 * DAY, 'integration', 'Experiment rack loaded on the aircraft'); add(0, 'liftoff', 'Takeoff');
    add(1200, 'cruise', 'Climb to the test area'); add(1500, 'pull-up', 'First pull-up at about 1.8 g');
    add(1520, 'experiment-start', 'First parabola: about 22 s of reduced gravity'); add(1542, 'experiment-end', 'First parabola ends');
    add(1562, 'pull-out', 'Pull-out at about 1.8 g'); add(7020, 'parabola-series', 'Last of 31 parabolas');
    add(9000, 'landing', 'Landing at Bordeaux'); lab(9000);
    mg = 22; total = 22 * 31;
  } else if (p.kind === 'drop-tower') {
    add(-3 * 3600, 'integration', 'Experiment integrated and capsule sealed'); add(-2 * 3600, 'evacuation', 'Drop tube pumped down to near vacuum');
    add(0, 'liftoff', `Catapult launch, about ${p.launch_g} g`); add(0.3, 'experiment-start', 'Free fall begins');
    add(4.65, 'apex', 'Apex at the top of the tube'); add(9.3, 'experiment-end', 'Free fall ends');
    add(9.4, 'peak-deceleration', `Capsule decelerated in the bead container, up to about ${p.reentry_g} g`);
    add(12, 'landing', 'Capsule at rest'); add(3000, 'recovery', 'Tube re-flooded and capsule retrieved'); lab(600);
    mg = 9.3; total = 9.3 * p.runs_per_campaign;
  }
  T.sort((a, b) => a.t_s - b.t_s);
  const end = T.filter((e) => e.phase !== 'sample-to-lab' && e.phase !== 'recovery').pop();
  return { timeline: T, microgravity_s: mg, microgravity_total_s: total, mission_duration_s: end.t_s };
}

function computeEnvironment(cands, { sw, iss, now = Date.now(), spec } = {}) {
  for (const c of cands) {
    const p = c.platform;
    const swAt = (p.kind === 'drop-tower' || p.kind === 'parabolic-flight')
      ? { mode: 'not-applicable', kp_expected: null, ap_expected: null, f107: null, risk: 'low', note: 'Ground or aircraft platform: space weather does not affect it.' }
      : spaceWeatherAt(sw, c.window_start, now);
    if (p.profile === 'suborbital' && swAt.mode !== 'not-applicable') swAt.note += ' The flight lasts minutes, so space weather mainly affects range tracking and communications.';
    c.space_weather = swAt;
    const ttl = p.time_to_lab_h;
    const tl = buildTimeline(c, ttl ?? 0);
    c.timeline = tl.timeline;
    const sub = P.subsolarPoint(c.window_start);
    if (p.profile === 'orbit') {
      const g = orbitGeometry(c, iss);
      const f107 = swAt.f107 ?? sw.now.f107_90d_mean ?? 120;
      const fEff = sw.now.f107_90d_mean && swAt.mode !== 'solar-cycle-forecast' ? (f107 + sw.now.f107_90d_mean) / 2 : f107;
      const ap = swAt.ap_expected ?? 7;
      const period = P.orbitPeriodMin(g.alt);
      const beta = P.typicalBetaDeg(g.inc);
      const ecl = P.eclipseFraction(g.alt, beta);
      const th = P.thermalBoundsC(g.alt);
      const drag = P.dragResidualG(g.alt, p.cd_a_over_m, fEff, ap);
      const doseRate = P.doseRateMgyPerDay(g.alt, g.inc, fEff, p.shielding);
      const lifetime = P.orbitalLifetimeDays(g.alt, p.cd_a_over_m, fEff, ap);
      const opd = P.orbitsPerDay(g.alt);
      const days = tl.mission_duration_s / DAY;
      c.profile = {
        kind: 'orbit', altitude_km: r(g.alt, 1), inclination_deg: r(g.inc, 2), period_min: r(period, 2),
        microgravity_s: Math.round(tl.microgravity_s), microgravity_total_s: Math.round(tl.microgravity_total_s),
        residual_g: sig(Math.max(p.residual_g, drag)), residual_range: p.residual_range, mission_duration_s: Math.round(tl.mission_duration_s),
        time_to_lab_h: ttl, orbit_basis: g.from, subsolar_at_launch: sub,
      };
      c.orbital_env = {
        density_kg_m3: sig(P.density(g.alt, fEff, ap)), drag_residual_g: sig(drag), eclipse_fraction: r(ecl, 3),
        eclipse_fraction_worst: r(P.eclipseFraction(g.alt, 0), 3), beta_typical_deg: beta,
        sunlit_min_per_orbit: r(period * (1 - ecl), 1), thermal_min_c: th.min, thermal_max_c: th.max,
        dose_mgy_per_day: r(doseRate, 3), saa_crossings_per_day: P.saaCrossingsPerDay(g.alt, g.inc), orbits_per_day: r(opd, 2),
        f107_used: r(fEff, 1), ap_used: ap,
      };
      c.metrics = {
        dose_total_mgy: r(doseRate * Math.min(days, p.mission_days), 2), peak_launch_g: p.launch_g, peak_reentry_g: p.reentry_g || null,
        vibration_grms: p.vibration_grms, orbital_lifetime_days: lifetime, thermal_cycles: ecl > 0 ? Math.round(opd * Math.min(days, p.mission_days)) : 0,
      };
    } else {
      const kind = p.profile;
      const alt = kind === 'drop' ? 0.12 : kind === 'parabolic' ? 8.5 : p.apogee_km;
      c.profile = {
        kind, altitude_km: alt, inclination_deg: null, period_min: null,
        microgravity_s: tl.microgravity_s, microgravity_total_s: r(tl.microgravity_total_s, 1), residual_g: p.residual_g,
        mission_duration_s: r(tl.mission_duration_s, 1), time_to_lab_h: ttl,
        parabolas: kind === 'parabolic' ? p.runs_per_campaign : undefined, drops: kind === 'drop' ? p.runs_per_campaign : undefined,
        microgravity_note: p.microgravity_note, subsolar_at_launch: sub,
      };
      c.orbital_env = null;
      const dose = kind === 'suborbital' ? 0.35 * (tl.microgravity_s * 2 / DAY) : kind === 'parabolic' ? 0.01 : 0;
      c.metrics = { dose_total_mgy: r(dose, 4), peak_launch_g: p.launch_g, peak_reentry_g: p.reentry_g, vibration_grms: p.vibration_grms, orbital_lifetime_days: null, thermal_cycles: 0 };
    }
    c.cost = computeCost(p, spec, c.profile);
  }
  return cands;
}

// ---------- cost ----------

function flownMassKg(spec) { return (Number(spec.sample.mass_g) || 100) / 1000 * 3 + 0.5; }

function computeCost(p, spec, profile) {
  const kg = flownMassKg(spec);
  let low, est, high, basis;
  if (p.cost.model === 'iss') {
    const up = 20000 * kg, down = p.return ? 40000 * kg : 0;
    low = up + down + 0.5 * 130000 + 50000; est = up + down + 1.5 * 130000 + 100000; high = up + down + 3 * 130000 + 250000;
    basis = `${p.cost.basis} Assumes ${r(kg, 2)} kg flown (sample plus cartridge, an estimate), 0.5-3 crew hours and a $50k-$250k partner fee.`;
  } else {
    const extra = p.cost.ref_mass_kg ? Math.max(0, kg - p.cost.ref_mass_kg) * p.cost.per_kg_above : 0;
    low = p.cost.low + extra; est = p.cost.estimate + extra; high = p.cost.high + extra;
    basis = `${p.cost.basis} Unit: ${p.cost.unit || `payload share up to ${p.cost.ref_mass_kg} kg`}.${extra ? ` Includes ${fmtUsd(extra)} for mass above the reference.` : ''}`;
  }
  const mgMin = (profile.microgravity_total_s || profile.microgravity_s) / 60;
  return { estimate_usd: Math.round(est / 1000) * 1000, low_usd: Math.round(low / 1000) * 1000, high_usd: Math.round(high / 1000) * 1000, basis, per_microgravity_minute_usd: mgMin > 0 ? r(est / mgMin, 2) : null, is_estimate: true };
}

// ---------- checks, durability, score ----------

function ratioStatus(value, limit, warnFrac = 0.8) {
  if (limit == null || value == null) return 'pass';
  if (value <= warnFrac * limit) return 'pass';
  if (value <= limit) return 'warn';
  return 'fail';
}

function buildChecks(c, spec) {
  const p = c.platform, pr = c.profile, m = c.metrics, s = spec.sample, n = spec.needs;
  const out = [];
  const add = (id, label, status, value, limit, detail) => out.push({ id, label, status, value, limit, detail });

  // duration
  const need = n.microgravity_min_s;
  if (need == null) add('duration', 'Microgravity duration', 'pass', fmtDuration(pr.microgravity_s), 'not set', 'No minimum duration given.');
  else if (pr.microgravity_s >= need) add('duration', 'Microgravity duration', 'pass', fmtDuration(pr.microgravity_s), `≥ ${fmtDuration(need)}`, `Each run gives ${fmtDuration(pr.microgravity_s)} of continuous microgravity, enough for the ${fmtDuration(need)} you need.`);
  else if (p.microgravity_max_s && p.microgravity_max_s >= need) add('duration', 'Microgravity duration', 'warn', fmtDuration(pr.microgravity_s), `≥ ${fmtDuration(need)}`, `Standard flights give ${fmtDuration(pr.microgravity_s)}; reaching ${fmtDuration(need)} needs a larger vehicle (up to ${fmtDuration(p.microgravity_max_s)}), which flies rarely.`);
  else add('duration', 'Microgravity duration', 'fail', fmtDuration(pr.microgravity_s), `≥ ${fmtDuration(need)}`, `Only ${fmtDuration(pr.microgravity_s)} of continuous microgravity per run, short of the ${fmtDuration(need)} you need.`);

  // quality
  const q = n.max_residual_g;
  const qs = q == null ? 'pass' : pr.residual_g <= q ? 'pass' : pr.residual_g <= 10 * q ? 'warn' : 'fail';
  add('quality', 'Microgravity quality', qs, fmtG(pr.residual_g), q == null ? 'not set' : `≤ ${fmtG(q)}`,
    q == null ? 'No residual-acceleration limit given.' : qs === 'pass' ? `Residual acceleration of about ${fmtG(pr.residual_g)}${pr.residual_range ? ` (range ${pr.residual_range})` : ''} is within your limit.` : `Residual acceleration of about ${fmtG(pr.residual_g)} is above your ${fmtG(q)} limit.`);

  // return
  if (!n.return_required) add('return', 'Sample return', 'pass', p.return ? 'returns' : 'no return', 'not required', 'You do not need the sample back.');
  else add('return', 'Sample return', p.return ? 'pass' : 'fail', p.return ? 'returns' : 'no return', 'required', p.return ? `The sample comes back (${c.landing.name}).` : 'This platform does not bring samples back.');

  // time to lab
  const tl = s.max_time_to_lab_h;
  if (!p.return || pr.time_to_lab_h == null) add('time_to_lab', 'Time to lab', 'pass', 'n/a', tl == null ? 'not set' : `≤ ${tl} h`, 'Not applicable: no sample comes back.');
  else {
    const st = tl == null ? 'pass' : pr.time_to_lab_h <= tl ? 'pass' : pr.time_to_lab_h <= 1.5 * tl ? 'warn' : 'fail';
    add('time_to_lab', 'Time to lab', st, `${pr.time_to_lab_h} h`, tl == null ? 'not set' : `≤ ${tl} h`, `Typical hand-over is about ${pr.time_to_lab_h} h after landing (estimate).`);
  }

  // mass and volume
  const mkg = s.mass_g != null ? s.mass_g / 1000 : null, vol = s.volume_cm3;
  const mvFail = (mkg != null && mkg > p.max_mass_kg) || (vol != null && vol > p.max_volume_cm3);
  add('mass_volume', 'Mass and volume', mvFail ? 'fail' : 'pass', `${s.mass_g ?? '?'} g, ${vol ?? '?'} cm³`, `≤ ${p.max_mass_kg} kg, ≤ ${p.max_volume_cm3.toLocaleString('en-US')} cm³`,
    mvFail ? 'The sample exceeds the typical experiment slot on this platform (estimate).' : 'Fits a typical experiment slot on this platform (estimate).');

  // hazard
  const hz = s.hazard || 'none';
  add('hazard', 'Hazard and containment', hz === 'hazardous' ? 'warn' : 'pass', hz, 'safety review', hz === 'hazardous'
    ? (p.kind === 'iss' || p.kind === 'parabolic-flight' ? 'Hazardous material near crew needs multiple containment levels and a full safety review.' : 'Hazardous material needs containment and a range safety review.')
    : hz === 'encapsulated' ? 'Encapsulated sample: standard containment review.' : 'No special hazard declared.');

  // temperature
  const [pmin, pmax] = p.payload_temp_c;
  let ts = 'pass', tdet = `Payload bay is about ${pmin} to ${pmax} °C (estimate), inside your range.`;
  if (s.temp_min_c != null || s.temp_max_c != null) {
    const lo = s.temp_min_c ?? -Infinity, hi = s.temp_max_c ?? Infinity;
    const over = Math.max(0, lo - pmin, pmax - hi);
    if (over > 10) { ts = 'fail'; tdet = `Payload bay runs about ${pmin} to ${pmax} °C (estimate), more than 10 °C outside your range; active thermal control would be needed.`; }
    else if (over > 0) { ts = 'warn'; tdet = `Payload bay runs about ${pmin} to ${pmax} °C (estimate), slightly outside your range; add insulation or a heater.`; }
  }
  add('temperature', 'Temperature', ts, `${pmin} to ${pmax} °C`, `${s.temp_min_c ?? '?'} to ${s.temp_max_c ?? '?'} °C`, tdet);

  // radiation
  const rl = s.radiation_limit_mgy, dose = m.dose_total_mgy;
  const rs = ratioStatus(dose, rl, 0.5);
  add('radiation', 'Radiation dose', rs, fmtMgy(dose), rl == null ? 'not set' : `≤ ${rl} mGy`,
    pr.kind === 'orbit'
      ? `About ${fmtMgy(dose)} over ${r(Math.min(pr.mission_duration_s / DAY, p.mission_days))} days at ${c.orbital_env.dose_mgy_per_day} mGy/day (estimate from altitude, inclination and solar activity)${rl == null ? '' : rs === 'pass' ? `, well under your ${rl} mGy limit` : rs === 'warn' ? `, more than half of your ${rl} mGy limit` : `, above your ${rl} mGy limit`}.`
      : 'Negligible on this short flight (estimate).');

  // loads
  const peak = Math.max(m.peak_launch_g || 0, m.peak_reentry_g || 0);
  const ls = ratioStatus(peak, s.max_g_load);
  add('loads', 'Peak g load', ls, `${peak} g`, s.max_g_load == null ? 'not set' : `≤ ${s.max_g_load} g`, `Launch about ${m.peak_launch_g} g${m.peak_reentry_g ? `, re-entry or landing about ${m.peak_reentry_g} g` : ''} (estimates).`);

  // vibration
  const vs = ratioStatus(m.vibration_grms, s.vibration_limit_grms);
  add('vibration', 'Vibration', vs, `${m.vibration_grms} grms`, s.vibration_limit_grms == null ? 'not set' : `≤ ${s.vibration_limit_grms} grms`, `Typical random vibration for this platform is about ${m.vibration_grms} grms (estimate).`);

  // schedule
  const t = Date.parse(c.window_start);
  const e = Date.parse(spec.schedule.earliest_date + 'T00:00:00Z'), d = Date.parse(spec.schedule.deadline_date + 'T23:59:59Z');
  let ss, sdet;
  if (t < e || t > d) { ss = 'fail'; sdet = `The first realistic window (${isoDay(t)}) is outside your dates.`; }
  else if (c.date_source === 'cadence-estimate') { ss = 'warn'; sdet = `No matching launch is listed for your dates; ${isoDay(t)} is a cadence estimate, not a booked flight.`; }
  else if (!c.lead_ok) { ss = 'warn'; sdet = `Window ${isoDay(t)} leaves less than the usual ${p.lead_time_days} days to integrate a payload.`; }
  else if (c.date_source === 'launch-library-2' && ['M', 'Q1', 'Q2', 'Q3', 'Q4', 'Y', 'H1', 'H2'].includes(c.net_precision_abbrev)) { ss = 'warn'; sdet = `Listed launch, but the date is only known to the ${coarsePrecision(c.net_precision) || 'month'}.`; }
  else { ss = 'pass'; sdet = c.date_source === 'on-demand' ? `Campaign can be scheduled on demand from ${isoDay(t)}.` : `Listed launch on ${isoDay(t)}, inside your dates.`; }
  add('schedule', 'Schedule', ss, isoDay(t), `${spec.schedule.earliest_date} to ${spec.schedule.deadline_date}`, sdet);

  // budget
  const b = spec.budget_usd;
  const bs = b == null ? 'pass' : c.cost.estimate_usd <= b ? 'pass' : c.cost.low_usd <= b ? 'warn' : 'fail';
  add('budget', 'Budget', bs, fmtUsd(c.cost.estimate_usd), b == null ? 'not set' : `≤ ${fmtUsd(b)}`, b == null ? 'No budget given.' : bs === 'pass' ? 'Estimated cost fits your budget.' : bs === 'warn' ? `Only the low end of the estimate (${fmtUsd(c.cost.low_usd)}) fits your budget.` : `Even the low estimate (${fmtUsd(c.cost.low_usd)}) is above your budget.`);

  // launch weather
  const lw = c.launch_weather;
  if (lw.mode === 'not-applicable' || lw.go_probability == null) add('launch_weather', 'Launch weather', 'pass', 'n/a', '≥ 70% go', lw.note || 'Not applicable.');
  else {
    const gp = lw.go_probability;
    const st = gp >= 0.7 ? 'pass' : gp >= 0.4 ? 'warn' : 'fail';
    add('launch_weather', 'Launch weather', st, `${Math.round(gp * 100)}% go`, '≥ 70% go', `${lw.mode === 'forecast' ? 'Forecast' : 'Historical'} weather at ${c.site.city}${lw.worst_factor ? `; main constraint: ${lw.worst_factor}` : ''}.`);
  }

  // space weather
  const sw = c.space_weather;
  if (sw.mode === 'not-applicable') add('space_weather', 'Space weather', 'pass', 'n/a', 'Kp < 4', sw.note);
  else add('space_weather', 'Space weather', sw.risk === 'high' ? 'fail' : sw.risk === 'moderate' ? 'warn' : 'pass', `Kp ${sw.kp_expected}`, 'Kp < 4', sw.note);
  return out;
}

function buildDurability(c, spec) {
  const p = c.platform, m = c.metrics, s = spec.sample, pr = c.profile;
  const items = [];
  items.push({ label: 'Total dose', value: fmtMgy(m.dose_total_mgy), limit: s.radiation_limit_mgy != null ? `${s.radiation_limit_mgy} mGy` : 'not set', status: ratioStatus(m.dose_total_mgy, s.radiation_limit_mgy, 0.5) });
  const peak = Math.max(m.peak_launch_g || 0, m.peak_reentry_g || 0);
  items.push({ label: 'Peak g load', value: `${peak} g`, limit: s.max_g_load != null ? `${s.max_g_load} g` : 'not set', status: ratioStatus(peak, s.max_g_load) });
  items.push({ label: 'Vibration', value: `${m.vibration_grms} grms`, limit: s.vibration_limit_grms != null ? `${s.vibration_limit_grms} grms` : 'not set', status: ratioStatus(m.vibration_grms, s.vibration_limit_grms) });
  const tc = c.checks.find((x) => x.id === 'temperature');
  items.push({ label: 'Thermal range', value: tc.value, limit: tc.limit, status: tc.status });
  const tt = c.checks.find((x) => x.id === 'time_to_lab');
  items.push({ label: 'Time to lab', value: tt.value, limit: tt.limit, status: tt.status });
  if (pr.kind === 'orbit') {
    const life = m.orbital_lifetime_days, need = p.mission_days;
    items.push({ label: 'Orbital lifetime margin', value: life >= 9125 ? '> 25 years' : `${life} d`, limit: `≥ ${2 * need} d (2x mission)`, status: life >= 2 * need ? 'pass' : life >= need ? 'warn' : 'fail' });
  }
  const score = items.reduce((a, i) => a + STATUS_SCORE[i.status], 0) / items.length;
  const bad = items.filter((i) => i.status !== 'pass').map((i) => i.label.toLowerCase());
  return { score: r(score, 2), summary: bad.length ? `Margins are tight or exceeded on ${bad.join(', ')}.` : 'The sample stays within every limit you gave, with margin.', items };
}

function scheduleScore(c) {
  if (c.date_source === 'on-demand') return 0.9;
  if (c.date_source === 'cadence-estimate') return 0.55;
  const coarse = ['M', 'Q1', 'Q2', 'Q3', 'Q4', 'Y', 'H1', 'H2'].includes(c.net_precision_abbrev);
  return (coarse ? 0.8 : 1) * (c.lead_ok ? 1 : 0.8);
}

function scoreCandidate(c, spec) {
  const checks = c.checks;
  const compat = checks.reduce((a, k) => a + STATUS_SCORE[k.status], 0) / checks.length;
  const b = spec.budget_usd;
  const costScore = b ? Math.min(1, b / c.cost.estimate_usd) : 1 / (1 + c.cost.estimate_usd / 1e6);
  const lw = c.launch_weather.go_probability == null ? 1 : c.launch_weather.go_probability;
  const swScore = { low: 1, moderate: 0.8, high: 0.5 }[c.space_weather.risk] ?? 1;
  let score = WEIGHTS.compatibility * compat + WEIGHTS.durability * c.durability.score + WEIGHTS.cost * costScore + WEIGHTS.launch_weather * lw + WEIGHTS.schedule * scheduleScore(c) + WEIGHTS.space_weather * swScore;
  if (spec.preferred_region && spec.preferred_region !== 'any' && c.site.region === spec.preferred_region) score += 0.03;
  const fails = checks.filter((k) => k.status === 'fail').length;
  score *= Math.pow(0.9, fails);
  return { score: r(Math.min(1, score), 3), compat: r(compat, 2), parts: { compatibility: r(compat, 2), durability: c.durability.score, cost: r(costScore, 2), launch_weather: r(lw, 2), schedule: r(scheduleScore(c), 2), space_weather: swScore } };
}

function compatSummary(checks) {
  const passN = checks.filter((k) => k.status === 'pass').length;
  const warn = checks.filter((k) => k.status === 'warn').map((k) => k.label.toLowerCase());
  const fail = checks.filter((k) => k.status === 'fail').map((k) => k.label.toLowerCase());
  let s = `Meets ${passN} of ${checks.length} requirements`;
  if (warn.length) s += `; watch ${warn.join(', ')}`;
  if (fail.length) s += `; fails ${fail.join(', ')}`;
  return s + '.';
}

function toOption(c) {
  const p = c.platform;
  return {
    id: null, rank: null, score: c.score,
    platform: { id: p.id, name: p.name, kind: p.kind, providers: p.providers },
    launch: {
      site_id: c.site.id, site_name: c.site.name, city: c.site.city, country: c.site.country, lat: c.site.lat, lon: c.site.lon,
      vehicle: c.vehicle, mission: c.mission, window_start: c.window_start, window_end: c.window_end, date_source: c.date_source,
      net_precision: c.net_precision, match_reason: c.match_reason,
    },
    landing: c.landing,
    profile: c.profile,
    timeline: c.timeline,
    conditions: { launch_weather: c.launch_weather, space_weather: c.space_weather, orbital_env: c.orbital_env },
    metrics: c.metrics,
    checks: c.checks,
    compatibility: { score: c.compat, summary: compatSummary(c.checks) },
    durability: c.durability,
    cost: c.cost,
    score_parts: c.score_parts,
    shown_despite_failures: !!c.shown_despite_failures,
    ai: { headline: '', why: '', risks: [], verify: [] },
  };
}

function rankOptions(cands, spec) {
  for (const c of cands) {
    c.checks = buildChecks(c, spec);
    c.durability = buildDurability(c, spec);
    const s = scoreCandidate(c, spec);
    c.score = s.score; c.compat = s.compat; c.score_parts = s.parts;
    c.hardFails = c.checks.filter((k) => HARD.includes(k.id) && k.status === 'fail');
  }
  const sorted = [...cands].sort((a, b) => b.score - a.score);
  const feasible = sorted.filter((c) => !c.hardFails.length);
  const rejected = [];
  for (const p of C.PLATFORMS) {
    const mine = sorted.filter((c) => c.platform.id === p.id);
    if (mine.length && mine.every((c) => c.hardFails.length)) {
      const best = mine[0];
      rejected.push({ platform_id: p.id, platform_name: p.name, reason: best.hardFails.map((k) => k.detail).join(' ') });
    }
  }
  const picked = [], perPlatform = new Map(), seen = new Set();
  const key = (c) => `${c.platform.id}|${c.site.id}|${c.window_start}`;
  const take = (c) => { picked.push(c); seen.add(key(c)); perPlatform.set(c.platform.id, (perPlatform.get(c.platform.id) || 0) + 1); };
  for (const c of feasible) { if (picked.length >= 6) break; if (seen.has(key(c))) continue; if ((perPlatform.get(c.platform.id) || 0) >= 2) continue; take(c); }
  for (const c of feasible) { if (picked.length >= 3) break; if (!seen.has(key(c))) take(c); }
  if (picked.length < 3) {
    const rest = sorted.filter((c) => c.hardFails.length && !seen.has(key(c)));
    for (const c of rest) { if (picked.length >= 3) break; if ((perPlatform.get(c.platform.id) || 0) >= 1) continue; c.shown_despite_failures = true; take(c); }
    for (const c of rest) { if (picked.length >= 3) break; if (!seen.has(key(c))) { c.shown_despite_failures = true; take(c); } }
  }
  picked.sort((a, b) => (a.shown_despite_failures - b.shown_despite_failures) || (b.score - a.score));
  const options = picked.map(toOption);
  options.forEach((o, i) => { o.id = `opt_${i + 1}`; o.rank = i + 1; });
  return { options, rejected };
}

/** Convenience: run every engine stage. ctx: { sw, launches, iss, now, sources, warnings } */
async function runAll(spec, ctx) {
  const now = ctx.now || Date.now();
  const cands = buildCandidates(spec, { launches: ctx.launches, now, warnings: ctx.warnings });
  await attachWeather(cands, { now, sources: ctx.sources, warnings: ctx.warnings });
  computeEnvironment(cands, { sw: ctx.sw, iss: ctx.iss, now, spec });
  return rankOptions(cands, spec);
}

module.exports = { buildCandidates, attachWeather, computeEnvironment, rankOptions, runAll, buildChecks, computeCost, buildTimeline, fmtDuration, WEIGHTS, HARD };
