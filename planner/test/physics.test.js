'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../lib/physics');

test('circular orbit at 400 km: period ~92.6 min, velocity ~7.67 km/s', () => {
  assert.ok(Math.abs(P.orbitPeriodMin(400) - 92.6) < 0.2, String(P.orbitPeriodMin(400)));
  assert.ok(Math.abs(P.orbitVelocityKms(400) - 7.67) < 0.01);
  assert.ok(Math.abs(P.orbitsPerDay(400) - 15.55) < 0.05);
});

test('ISS altitude from CelesTrak mean motion is ~418 km', () => {
  const alt = P.altitudeFromMeanMotion(15.49715844);
  assert.ok(alt > 405 && alt < 430, String(alt));
});

test('sun-synchronous inclination at 525 km is ~97.5 deg', () => {
  assert.ok(Math.abs(P.ssoInclinationDeg(525) - 97.5) < 0.2);
  assert.ok(Math.abs(P.ssoInclinationDeg(800) - 98.6) < 0.2);
});

test('density table: exact nodes, monotonic, solar scaling', () => {
  assert.ok(Math.abs(P.densityMean(400) / 3.725e-12 - 1) < 1e-9);
  assert.ok(P.densityMean(420) < P.densityMean(400) && P.densityMean(420) > P.densityMean(450));
  assert.ok(Math.abs(P.density(400, 150, 7) - 3.725e-12) < 1e-16);
  const ratio = P.density(400, 230, 7) / P.density(400, 70, 7);
  assert.ok(ratio > 6 && ratio < 15, `solar max/min ratio at 400 km ${ratio}`);
  assert.ok(P.density(400, 150, 50) > P.density(400, 150, 7));
});

test('drag residual and lifetime are physically sensible', () => {
  const g = P.dragResidualG(400, 0.009, 150, 7);
  assert.ok(g > 1e-8 && g < 1e-6, String(g));
  const l300 = P.orbitalLifetimeDays(300, 0.01, 150, 7), l400 = P.orbitalLifetimeDays(400, 0.01, 150, 7), l500 = P.orbitalLifetimeDays(500, 0.01, 150, 7);
  assert.ok(l300 < l400 && l400 < l500);
  assert.ok(l300 > 10 && l300 < 200, `300 km ${l300} d`);
  assert.ok(l400 > 150 && l400 < 1500, `400 km ${l400} d`);
});

test('eclipse fraction: ~0.39 at 400 km beta 0, zero above beta*', () => {
  assert.ok(Math.abs(P.eclipseFraction(400, 0) - 0.39) < 0.01);
  assert.equal(P.eclipseFraction(400, 75), 0);
  assert.ok(P.eclipseFraction(400, 40) < P.eclipseFraction(400, 0));
});

test('dose anchored on ISS dosimetry (0.3-0.5 mGy/day near 400 km)', () => {
  const d = P.doseRateMgyPerDay(410, 51.6, 120);
  assert.ok(d >= 0.3 && d <= 0.5, String(d));
  assert.ok(P.doseRateMgyPerDay(525, 97.5, 120) > d);
});

test('subsolar point at solstices', () => {
  const dec = P.subsolarPoint('2026-12-21T12:00:00Z');
  assert.ok(Math.abs(dec.lat + 23.44) < 0.1 && Math.abs(dec.lon) < 2);
  const jun = P.subsolarPoint('2026-06-21T12:00:00Z');
  assert.ok(Math.abs(jun.lat - 23.44) < 0.1);
});

test('Kp/Ap conversion', () => {
  assert.equal(P.kpToAp(3), 15);
  assert.equal(P.kpToAp(5), 48);
  assert.equal(P.apToKp(7), 2);
});
