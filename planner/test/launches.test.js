'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib/sources/launches');
const { readSample } = require('../lib/source');

const launches = readSample('ll2_upcoming_normal.json').results.map(L.normalize);

test('normalize keeps pad coordinates, mission and precision', () => {
  const t19 = launches.find((l) => /Transporter 19/.test(l.mission_name));
  assert.ok(t19);
  assert.equal(t19.mission_type, 'Dedicated Rideshare');
  assert.equal(t19.orbit, 'SSO');
  assert.equal(t19.lat, 34.632);
  assert.equal(t19.net_precision, 'Month');
  assert.equal(t19.rocket, 'Falcon 9');
});

test('ISS matching finds Crew-14 and Axiom, not Starlink', () => {
  const names = L.matchLaunches(launches, 'iss').map((m) => m.launch.mission_name);
  assert.ok(names.includes('Crew-14'));
  assert.ok(names.some((n) => /Axiom/.test(n)));
  assert.ok(!names.some((n) => /Starlink|Amazon/.test(n)));
});

test('orbital-return matches rideshares; no-return adds Electron', () => {
  const ret = L.matchLaunches(launches, 'orbital-return').map((m) => m.launch.mission_name);
  assert.deepEqual(ret, ['Transporter 19 (Dedicated SSO Rideshare)']);
  const nr = L.matchLaunches(launches, 'orbital-no-return');
  assert.ok(nr.some((m) => /Electron/.test(m.launch.rocket)));
  assert.ok(!nr.some((m) => /HASTE/.test(m.launch.name)));
});

test('suborbital: no New Shepard in the sample, so no match', () => {
  assert.equal(L.matchLaunches(launches, 'suborbital').length, 0);
});

test('coarse date precision in plain words', () => {
  assert.equal(L.coarsePrecision('Month'), 'month');
  assert.equal(L.coarsePrecision('Quarter 1'), 'quarter');
  assert.equal(L.coarsePrecision('Year Half 1'), 'half year');
  assert.equal(L.coarsePrecision('Minute'), null);
  assert.equal(L.coarsePrecision(null), null);
});
