'use strict';
// Open-Meteo forecast (16 days, hourly) and archive climatology (daily, same month over 5 years).
const { load } = require('../source');

const HOURLY = 'temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,cloud_cover,cloud_cover_low,visibility,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cape,lifted_index,freezing_level_height,wind_speed_250hPa,wind_direction_250hPa';
const DAILY = 'wind_speed_10m_max,wind_gusts_10m_max,precipitation_sum,precipitation_hours,cloud_cover_mean,temperature_2m_max,temperature_2m_min';

function forecastUrl(lat, lon) {
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${HOURLY}&wind_speed_unit=kn&forecast_days=16&timezone=UTC`;
}
function archiveUrl(lat, lon, start, end) {
  return `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${start}&end_date=${end}&daily=${DAILY}&wind_speed_unit=kn&timezone=UTC`;
}
const r2 = (x) => Math.round(x * 100) / 100;

async function getForecast(site) {
  const lat = r2(site.lat), lon = r2(site.lon);
  return load({
    id: 'open-meteo-forecast', name: `Open-Meteo forecast, ${site.city || site.name}`,
    url: forecastUrl(lat, lon), cacheKey: `om-forecast-${lat}_${lon}`, ttlMs: 30 * 60e3,
    sampleFile: 'openmeteo_forecast.json',
    sampleNote: site.id === 'ccsfs-slc40' || site.id === 'ksc-lc39a' ? '' : 'The sample was recorded for Cape Canaveral and stands in for this site.',
    validate: (d) => d && d.hourly && Array.isArray(d.hourly.time),
  });
}

/**
 * Climatology for one calendar month over the last 5 complete years. month is 1-12.
 * One small archive request per year (only that month), because Open-Meteo weights requests by days x variables:
 * a single multi-year request is ~100 times heavier and quickly hits the per-minute limit.
 */
async function getClimatology(site, month, now = new Date()) {
  const lat = r2(site.lat), lon = r2(site.lon);
  const endYear = now.getUTCFullYear() - 1, startYear = endYear - 4;
  const mm = String(month).padStart(2, '0');
  const years = []; for (let y = startYear; y <= endYear; y++) years.push(y);
  const name = `Open-Meteo archive climatology, ${site.city || site.name}, month ${mm}, ${startYear}-${endYear}`;
  const results = [];
  for (const y of years) {
    const lastDay = new Date(Date.UTC(y, month, 0)).getUTCDate();
    results.push(await load({
      id: 'open-meteo-archive', name, url: archiveUrl(lat, lon, `${y}-${mm}-01`, `${y}-${mm}-${lastDay}`),
      cacheKey: `om-archive-${lat}_${lon}_${y}-${mm}`, ttlMs: 7 * 86400e3,
      sampleFile: 'openmeteo_archive_daily.json',
      sampleNote: 'The sample was recorded for Cape Canaveral (2021-03 to 2025-03) and stands in for this site and period.',
      validate: (d) => d && d.daily && Array.isArray(d.daily.time),
    }));
    if (results[results.length - 1].source.sample) break; // the sample already spans several years
  }
  const sampleRes = results.find((x) => x.source.sample);
  if (sampleRes) return { data: sampleRes.data, source: sampleRes.source, days: monthDays(sampleRes.data, month) };
  const days = results.flatMap((x) => monthDays(x.data, month));
  const first = results[0].source;
  const source = {
    ...first, url: archiveUrl(lat, lon, `${startYear}-${mm}-01`, `${startYear}-${mm}-${new Date(Date.UTC(startYear, month, 0)).getUTCDate()}`),
    fetched_at: results.map((x) => x.source.fetched_at).sort().pop(),
    note: `${first.note} ${years.length} requests, one per year ${startYear}-${endYear} (URL shows the first; the others change only the dates).`,
  };
  return { data: null, source, days };
}

function monthDays(data, month) {
  const d = data.daily, out = [];
  for (let i = 0; i < d.time.length; i++) {
    if (Number(d.time[i].slice(5, 7)) !== month) continue;
    out.push({
      date: d.time[i], wind_max_kt: d.wind_speed_10m_max[i], gust_max_kt: d.wind_gusts_10m_max[i],
      precip_mm: d.precipitation_sum[i], precip_hours: d.precipitation_hours[i], cloud_mean_pct: d.cloud_cover_mean[i],
      tmax_c: d.temperature_2m_max[i], tmin_c: d.temperature_2m_min[i],
    });
  }
  return out;
}

// Heuristic launch commit criteria per vehicle class (documented in DATA_SOURCES.md).
const CRITERIA = {
  rocket: { gust_kt: 30, upper_kt: 100, cloud_low_pct: 90, rain_mm_h: 2.5, label: 'orbital or suborbital rocket' },
  sounding: { gust_kt: 20, upper_kt: 100, cloud_low_pct: 100, rain_mm_h: 2.5, label: 'unguided sounding rocket' },
  aircraft: { gust_kt: 35, visibility_m: 5000, rain_mm_h: 7.5, label: 'parabolic-flight aircraft' },
};

function thunderstorm(h) {
  return h.cape != null && h.lifted_index != null && h.cape >= 1000 && h.lifted_index <= -2 && ((h.precip_prob ?? 0) >= 30 || (h.precip ?? 0) >= 1);
}

function hourFailures(h, crit) {
  const f = [];
  if (h.gust != null && h.gust > crit.gust_kt) f.push('wind gusts');
  if (crit.upper_kt && h.upper != null && h.upper >= crit.upper_kt) f.push('upper-level winds');
  if (thunderstorm(h)) f.push('thunderstorm risk');
  if (h.precip != null && h.precip >= crit.rain_mm_h) f.push('heavy rain');
  if (crit.cloud_low_pct && crit.cloud_low_pct < 100 && h.cloud_low != null && h.cloud_low >= crit.cloud_low_pct) f.push('low cloud');
  if (crit.visibility_m && h.visibility != null && h.visibility < crit.visibility_m) f.push('visibility');
  return f;
}

const mostCommon = (arr) => {
  const c = new Map(); for (const x of arr) c.set(x, (c.get(x) || 0) + 1);
  let best = null, n = 0; for (const [k, v] of c) if (v > n) { best = k; n = v; }
  return best;
};

/** Evaluate forecast hours within +/- halfWindowH of centerIso. */
function evaluateForecast(data, centerIso, vehicleClass, halfWindowH = 3) {
  const crit = CRITERIA[vehicleClass] || CRITERIA.rocket;
  const H = data.hourly, center = Date.parse(centerIso), hours = [];
  for (let i = 0; i < H.time.length; i++) {
    const t = Date.parse(H.time[i] + 'Z');
    if (Math.abs(t - center) > halfWindowH * 3600e3) continue;
    hours.push({
      gust: H.wind_gusts_10m?.[i], wind: H.wind_speed_10m?.[i], upper: H.wind_speed_250hPa?.[i], cape: H.cape?.[i],
      lifted_index: H.lifted_index?.[i], precip_prob: H.precipitation_probability?.[i], precip: H.precipitation?.[i],
      cloud_low: H.cloud_cover_low?.[i], visibility: H.visibility?.[i], temp: H.temperature_2m?.[i],
    });
  }
  if (!hours.length) return null;
  const fails = hours.map((h) => hourFailures(h, crit));
  const pass = fails.filter((f) => f.length === 0).length;
  const max = (k) => { const v = hours.map((h) => h[k]).filter((x) => x != null); return v.length ? Math.max(...v) : null; };
  const mean = (k) => { const v = hours.map((h) => h[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const rnd = (x, d = 0) => (x == null ? null : +x.toFixed(d));
  return {
    mode: 'forecast', go_probability: +(pass / hours.length).toFixed(2), worst_factor: mostCommon(fails.flat()),
    values: { wind_gust_kt: rnd(max('gust')), wind_speed_kt: rnd(mean('wind')), upper_wind_kt: rnd(max('upper')), cape_jkg: rnd(max('cape')), precip_prob_pct: rnd(max('precip_prob')), cloud_low_pct: rnd(max('cloud_low')), temp_c: rnd(mean('temp'), 1) },
    window_hours: 2 * halfWindowH, hours_evaluated: hours.length, criteria: crit.label,
  };
}

/** Climatology: fraction of historical days in that month that pass daily proxies of the same criteria. */
function evaluateClimatology(days, vehicleClass) {
  const crit = CRITERIA[vehicleClass] || CRITERIA.rocket;
  if (!days.length) return null;
  const fails = days.map((d) => {
    const f = [];
    if (d.gust_max_kt != null && d.gust_max_kt > crit.gust_kt) f.push('wind gusts');
    if (d.precip_mm != null && d.precip_mm >= 10) f.push('heavy rain');
    if (d.precip_hours != null && d.precip_hours > 6) f.push('persistent rain or storms');
    if (crit.cloud_low_pct && crit.cloud_low_pct < 100 && d.cloud_mean_pct != null && d.cloud_mean_pct >= 85) f.push('overcast');
    return f;
  });
  const pass = fails.filter((f) => f.length === 0).length;
  const med = (k) => { const v = days.map((d) => d[k]).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const rnd = (x, d = 0) => (x == null ? null : +x.toFixed(d));
  return {
    mode: 'climatology', go_probability: +(pass / days.length).toFixed(2), worst_factor: mostCommon(fails.flat()),
    values: { wind_gust_kt: rnd(med('gust_max_kt')), wind_speed_kt: rnd(med('wind_max_kt')), upper_wind_kt: null, cape_jkg: null, precip_prob_pct: null, cloud_low_pct: null, cloud_mean_pct: rnd(med('cloud_mean_pct')), precip_mm: rnd(med('precip_mm'), 1), temp_c: rnd((med('tmax_c') + med('tmin_c')) / 2, 1) },
    window_hours: 24, days_evaluated: days.length, criteria: crit.label,
  };
}

module.exports = { getForecast, getClimatology, monthDays, evaluateForecast, evaluateClimatology, hourFailures, thunderstorm, CRITERIA, forecastUrl, archiveUrl };
