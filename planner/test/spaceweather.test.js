'use strict';
process.env.OA_OFFLINE = '1';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../lib/sources/spaceweather');
const { readSample } = require('../lib/source');

test('Kp parsers read the object format (observed uses "Kp", forecast uses "kp")', () => {
  const obs = S.parseKp(readSample('swpc_noaa-planetary-k-index.json'));
  assert.ok(obs.length > 10);
  assert.ok(obs.every((r) => typeof r.kp === 'number' && r.time_tag.endsWith('Z')));
  const fc = S.parseKp(readSample('swpc_noaa-planetary-k-index-forecast.json'));
  assert.ok(fc.some((r) => r.observed === 'predicted'));
  assert.equal(S.parseKp([['time_tag', 'Kp'], ['2026-01-01 00:00:00.000', '3.33']])[0].kp, 3.33);
});

test('GOES protons and X-rays', () => {
  const p = S.parseProtons(readSample('swpc_goes_integral_protons_tail.json'));
  assert.ok(p.pfu > 0 && p.pfu < 10);
  const x = S.parseXrays(readSample('swpc_goes_xrays_tail.json'));
  assert.match(x.cls, /^[ABCMX]\d\.\d$/);
  assert.equal(S.xrayClass(1.2e-6), 'C1.2');
  assert.equal(S.xrayClass(3.4e-5), 'M3.4');
  assert.equal(S.xrayClass(2e-4), 'X2.0');
});

test('27-day outlook text and solar cycle', () => {
  const rows = S.parse27Day(readSample('swpc_27day.txt', true));
  assert.equal(rows.length, 27);
  assert.deepEqual(rows[0], { date: '2026-11-30', f107: 105, ap: 8, kp_max: 3 });
  const cyc = S.parseCycle(readSample('swpc_predicted_solar_cycle_head.json'));
  assert.ok(cyc.length >= 12 && cyc[0].f107 > 50);
});

test('scales and F10.7 90-day mean', () => {
  const s = S.parseScales(readSample('swpc_noaa-scales.json'));
  assert.deepEqual([s.R, s.S, s.G], [0, 0, 0]);
  const f = S.parseF107(readSample('swpc_f107_cm_flux.json'), readSample('swpc_summary_10cm-flux.json'));
  assert.equal(f.f107_now, 122);
  assert.equal(f.f107_90d_mean, 109);
});

test('SpaceWeatherNow shape from samples, and forecast modes by lead time', async () => {
  const sw = await S.getSpaceWeather();
  const n = sw.now;
  assert.equal(n.sample, true);
  for (const k of ['kp_now', 'kp_max_24h', 'solar_wind_kms', 'bz_nt', 'bt_nt', 'proton_10mev_pfu', 'xray_flux_wm2', 'f107_now', 'f107_90d_mean']) assert.equal(typeof n[k], 'number', k);
  assert.ok(Array.isArray(n.kp_forecast) && n.kp_forecast.length > 0);
  assert.equal(n.solar_wind_kms, 476);
  assert.equal(n.outlook27.length, 27);
  assert.equal(n.sources.length, 11);
  const now = Date.parse('2026-12-05T06:00:00Z');
  assert.equal(S.spaceWeatherAt(sw, '2026-12-06T12:00:00Z', now).mode, 'kp-forecast');
  const o = S.spaceWeatherAt(sw, '2026-12-16T12:00:00Z', now);
  assert.equal(o.mode, '27-day-outlook'); assert.equal(o.ap, undefined); assert.equal(o.ap_expected, 15);
  const c = S.spaceWeatherAt(sw, '2027-03-10T12:00:00Z', now);
  assert.equal(c.mode, 'solar-cycle-forecast'); assert.ok(c.f107 > 60);
});
