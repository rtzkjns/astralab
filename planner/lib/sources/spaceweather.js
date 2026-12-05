'use strict';
// NOAA SWPC feeds: Kp, scales, solar wind, F10.7, GOES protons and X-rays, 27-day outlook, solar-cycle forecast.
const { load } = require('../source');
const { kpToAp } = require('../physics');

const BASE = 'https://services.swpc.noaa.gov/';
const FEEDS = {
  kp: { path: 'products/noaa-planetary-k-index.json', sample: 'swpc_noaa-planetary-k-index.json', name: 'NOAA SWPC planetary K-index (observed)' },
  kpf: { path: 'products/noaa-planetary-k-index-forecast.json', sample: 'swpc_noaa-planetary-k-index-forecast.json', name: 'NOAA SWPC planetary K-index forecast' },
  scales: { path: 'products/noaa-scales.json', sample: 'swpc_noaa-scales.json', name: 'NOAA space weather scales (R, S, G)' },
  wind: { path: 'products/summary/solar-wind-speed.json', sample: 'swpc_summary_solar-wind-speed.json', name: 'NOAA SWPC solar wind speed summary' },
  mag: { path: 'products/summary/solar-wind-mag-field.json', sample: 'swpc_summary_solar-wind-mag-field.json', name: 'NOAA SWPC interplanetary magnetic field summary' },
  flux10: { path: 'products/summary/10cm-flux.json', sample: 'swpc_summary_10cm-flux.json', name: 'NOAA SWPC 10.7 cm radio flux summary' },
  f107: { path: 'json/f107_cm_flux.json', sample: 'swpc_f107_cm_flux.json', name: 'NOAA SWPC F10.7 flux with 90-day mean' },
  protons: { path: 'json/goes/primary/integral-protons-1-day.json', sample: 'swpc_goes_integral_protons_tail.json', name: 'GOES primary integral protons (1 day)' },
  xrays: { path: 'json/goes/primary/xrays-1-day.json', sample: 'swpc_goes_xrays_tail.json', name: 'GOES primary X-ray flux (1 day)' },
  outlook: { path: 'text/27-day-outlook.txt', sample: 'swpc_27day.txt', name: 'NOAA SWPC 27-day space weather outlook', text: true, slow: true },
  cycle: { path: 'json/solar-cycle/predicted-solar-cycle.json', sample: 'swpc_predicted_solar_cycle_head.json', name: 'NOAA SWPC predicted solar cycle', slow: true },
};

async function loadFeed(key) {
  const f = FEEDS[key];
  return load({
    id: `swpc-${key}`, name: f.name, url: BASE + f.path, cacheKey: `swpc-${key}`,
    ttlMs: f.slow ? 6 * 3600e3 : 10 * 60e3, sampleFile: f.sample, text: !!f.text,
    validate: f.text ? (d) => typeof d === 'string' && d.includes('Outlook') : (d) => d && typeof d === 'object',
  });
}

const iso = (t) => (t ? (t.endsWith('Z') ? t : t + 'Z').replace(/(\.\d+)?Z$/, 'Z') : null);
const num = (x) => (x == null || x === '' || Number.isNaN(Number(x)) ? null : Number(x));

// Observed Kp file uses "Kp"; the forecast file uses "kp". Accept both and the old array-of-arrays form.
function parseKp(rows) {
  if (!Array.isArray(rows)) return [];
  if (Array.isArray(rows[0])) {
    const head = rows[0]; const ti = head.indexOf('time_tag'); const ki = head.findIndex((h) => /kp/i.test(h)); const oi = head.indexOf('observed');
    return rows.slice(1).map((r) => ({ time_tag: iso(r[ti]), kp: num(r[ki]), observed: oi >= 0 ? r[oi] : 'observed' })).filter((r) => r.kp != null);
  }
  return rows.map((r) => ({ time_tag: iso(r.time_tag), kp: num(r.kp ?? r.Kp), observed: r.observed || 'observed', noaa_scale: r.noaa_scale ?? null })).filter((r) => r.kp != null && r.time_tag);
}

function parseScales(obj) {
  const cur = obj && obj['0'];
  const s = (x) => (x && x.Scale != null ? Number(x.Scale) : 0);
  const out = { R: s(cur?.R), S: s(cur?.S), G: s(cur?.G) };
  // next three days: probabilities and predicted G level
  out.forecast = ['1', '2', '3'].filter((k) => obj?.[k]).map((k) => ({ date: obj[k].DateStamp, G: s(obj[k].G), R_minor_prob: num(obj[k].R?.MinorProb), R_major_prob: num(obj[k].R?.MajorProb), S_prob: num(obj[k].S?.Prob) }));
  return out;
}

function latestByEnergy(rows, energy) {
  const r = (rows || []).filter((x) => x.energy === energy && x.flux != null);
  r.sort((a, b) => Date.parse(a.time_tag) - Date.parse(b.time_tag));
  return r.length ? r[r.length - 1] : null;
}
function parseProtons(rows) { const r = latestByEnergy(rows, '>=10 MeV'); return r ? { pfu: r.flux, time_tag: iso(r.time_tag) } : null; }
function xrayClass(flux) {
  if (!(flux > 0)) return null;
  const bands = [['X', 1e-4], ['M', 1e-5], ['C', 1e-6], ['B', 1e-7], ['A', 1e-8]];
  for (const [L, b] of bands) if (flux >= b) return `${L}${(flux / b).toFixed(1)}`;
  return `A${(flux / 1e-8).toFixed(1)}`;
}
function parseXrays(rows) { const r = latestByEnergy(rows, '0.1-0.8nm'); return r ? { flux: r.flux, cls: xrayClass(r.flux), time_tag: iso(r.time_tag) } : null; }

const MONTHS = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
function parse27Day(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^\s*(\d{4})\s+([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d+)\s+(\d+)\s+(\d+)\s*$/);
    if (m && MONTHS[m[2]]) out.push({ date: `${m[1]}-${MONTHS[m[2]]}-${m[3].padStart(2, '0')}`, f107: +m[4], ap: +m[5], kp_max: +m[6] });
  }
  return out;
}
function parseCycle(rows) {
  return (rows || []).map((r) => ({ month: r['time-tag'], f107: num(r['predicted_f10.7']), f107_low: num(r['low_f10.7']), f107_high: num(r['high_f10.7']), ssn: num(r.predicted_ssn) })).filter((r) => r.month && r.f107 != null);
}

function parseF107(rows, summary) {
  const list = Array.isArray(rows) ? rows : [];
  const now = num(summary?.[0]?.flux) ?? num(list[0]?.flux);
  const withMean = list.find((r) => r.ninety_day_mean != null);
  return { f107_now: now, f107_90d_mean: withMean ? num(withMean.ninety_day_mean) : null };
}

/** Fetch every feed and build SpaceWeatherNow plus internal data for forecasting at a date. */
async function getSpaceWeather() {
  const keys = Object.keys(FEEDS);
  const results = await Promise.all(keys.map((k) => loadFeed(k).catch((e) => ({ error: e, data: null, source: null }))));
  const by = Object.fromEntries(keys.map((k, i) => [k, results[i]]));
  const sources = results.map((r) => r.source).filter(Boolean);
  const observed = parseKp(by.kp.data);
  const fc = parseKp(by.kpf.data);
  const lastObs = observed[observed.length - 1] || fc.filter((r) => r.observed === 'observed').pop() || null;
  const lastT = lastObs ? Date.parse(lastObs.time_tag) : Date.now();
  const last24 = observed.filter((r) => Date.parse(r.time_tag) > lastT - 24 * 3600e3);
  const predicted = fc.filter((r) => r.observed !== 'observed');
  const protons = parseProtons(by.protons.data);
  const xr = parseXrays(by.xrays.data);
  const f = parseF107(by.f107.data, by.flux10.data);
  const outlook27 = parse27Day(by.outlook.data);
  const cycle = parseCycle(by.cycle.data);
  const now = {
    fetched_at: sources.map((s) => s.fetched_at).sort().pop() || new Date().toISOString(),
    sample: sources.some((s) => s.sample),
    kp_now: lastObs ? lastObs.kp : null,
    kp_max_24h: last24.length ? Math.max(...last24.map((r) => r.kp)) : null,
    kp_forecast: predicted.map((r) => ({ time_tag: r.time_tag, kp: r.kp, observed: r.observed })),
    solar_wind_kms: num(by.wind.data?.[0]?.proton_speed),
    bz_nt: num(by.mag.data?.[0]?.bz_gsm),
    bt_nt: num(by.mag.data?.[0]?.bt),
    proton_10mev_pfu: protons ? +protons.pfu.toFixed(3) : null,
    xray_flux_wm2: xr ? xr.flux : null,
    xray_class: xr ? xr.cls : null,
    f107_now: f.f107_now, f107_90d_mean: f.f107_90d_mean,
    scales: by.scales.data ? (({ R, S, G }) => ({ R, S, G }))(parseScales(by.scales.data)) : { R: 0, S: 0, G: 0 },
    outlook27,
    sources: sources.map((s) => s.id),
  };
  const warnings = [];
  if (now.sample) warnings.push('Space weather uses saved sample data for at least one NOAA feed (see sources).');
  if (now.proton_10mev_pfu != null && now.proton_10mev_pfu >= 10) warnings.push(`GOES >=10 MeV proton flux is ${now.proton_10mev_pfu} pfu (S1 or higher): a solar radiation storm is in progress; radiation estimates for launches in the next days are low.`);
  return { now, cycle, sources, warnings };
}

/** Space weather expected at a UTC date. */
function spaceWeatherAt(sw, dateIso, nowMs = Date.now()) {
  const t = Date.parse(dateIso);
  const days = (t - nowMs) / 86400e3;
  const day = new Date(t).toISOString().slice(0, 10);
  const n = sw.now;
  const risk = (kp, extra) => (extra || kp >= 6 ? 'high' : kp >= 4 ? 'moderate' : 'low');
  const protonStorm = n.proton_10mev_pfu != null && n.proton_10mev_pfu >= 10;
  if (days <= 3) {
    const sameDay = n.kp_forecast.filter((r) => r.time_tag.slice(0, 10) === day);
    if (sameDay.length || days < 0) {
      const kp = sameDay.length ? Math.max(...sameDay.map((r) => r.kp)) : (n.kp_max_24h ?? n.kp_now ?? 2);
      return { mode: 'kp-forecast', kp_expected: kp, ap_expected: kpToAp(kp), f107: n.f107_now, risk: risk(kp, protonStorm && days < 2), note: `Highest 3-hour Kp NOAA forecasts for ${day}.${protonStorm ? ' A proton event is in progress now.' : ''}` };
    }
  }
  if (days <= 27) {
    const row = n.outlook27.find((r) => r.date === day);
    if (row) return { mode: '27-day-outlook', kp_expected: row.kp_max, ap_expected: row.ap, f107: row.f107, risk: risk(row.kp_max), note: `NOAA 27-day outlook row for ${day}: F10.7 ${row.f107}, Ap ${row.ap}, largest Kp ${row.kp_max}.` };
  }
  const month = day.slice(0, 7);
  const c = sw.cycle.find((r) => r.month === month) || sw.cycle[sw.cycle.length - 1];
  const f107 = c ? c.f107 : (n.f107_90d_mean ?? 120);
  return {
    mode: 'solar-cycle-forecast', kp_expected: 2, ap_expected: 7, f107: +f107.toFixed(1), risk: 'low',
    note: c ? `NOAA predicted solar cycle gives monthly F10.7 ${c.f107} for ${c.month}${c.month !== month ? ' (last month available)' : ''} (range ${c.f107_low}-${c.f107_high}). Storms cannot be forecast this far out; Kp 2 / Ap 7 is a quiet-time climatological assumption.` : 'No solar-cycle forecast available; F10.7 uses the 90-day mean.',
  };
}

module.exports = { getSpaceWeather, spaceWeatherAt, parseKp, parseScales, parseProtons, parseXrays, xrayClass, parse27Day, parseCycle, parseF107, FEEDS, BASE };
