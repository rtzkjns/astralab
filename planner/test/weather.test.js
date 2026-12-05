'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../lib/sources/weather');
const { readSample } = require('../lib/source');

const fc = readSample('openmeteo_forecast.json');
const arch = readSample('openmeteo_archive_daily.json');

test('hour criteria flag gusts, upper winds, storms and rain', () => {
  const ok = { gust: 15, upper: 60, cape: 100, lifted_index: 2, precip_prob: 5, precip: 0, cloud_low: 10, visibility: 20000 };
  assert.deepEqual(W.hourFailures(ok, W.CRITERIA.rocket), []);
  assert.deepEqual(W.hourFailures({ ...ok, gust: 35 }, W.CRITERIA.rocket), ['wind gusts']);
  assert.deepEqual(W.hourFailures({ ...ok, upper: 110 }, W.CRITERIA.rocket), ['upper-level winds']);
  assert.deepEqual(W.hourFailures({ ...ok, cape: 1500, lifted_index: -4, precip_prob: 50 }, W.CRITERIA.rocket), ['thunderstorm risk']);
  assert.deepEqual(W.hourFailures({ ...ok, precip: 4 }, W.CRITERIA.rocket), ['heavy rain']);
  assert.deepEqual(W.hourFailures({ ...ok, gust: 25 }, W.CRITERIA.sounding), ['wind gusts']);
  assert.deepEqual(W.hourFailures({ ...ok, visibility: 2000 }, W.CRITERIA.aircraft), ['visibility']);
});

test('forecast window evaluation on the sample (Cape Canaveral)', () => {
  const ev = W.evaluateForecast(fc, '2026-12-06T12:00:00Z', 'rocket', 3);
  assert.equal(ev.mode, 'forecast');
  assert.equal(ev.hours_evaluated, 7);
  assert.ok(ev.go_probability >= 0 && ev.go_probability <= 1);
  assert.equal(typeof ev.values.wind_gust_kt, 'number');
  assert.equal(typeof ev.values.upper_wind_kt, 'number');
  assert.equal(W.evaluateForecast(fc, '2027-01-01T00:00:00Z', 'rocket'), null);
});

test('climatology from the archive sample filters one month over several years', () => {
  const days = W.monthDays(arch, 3);
  assert.ok(days.length >= 120 && days.every((d) => d.date.slice(5, 7) === '03'));
  const ev = W.evaluateClimatology(days, 'rocket');
  assert.equal(ev.mode, 'climatology');
  assert.ok(ev.go_probability > 0.3 && ev.go_probability <= 1, String(ev.go_probability));
  const strict = W.evaluateClimatology(days, 'sounding');
  assert.ok(strict.go_probability <= ev.go_probability);
});
