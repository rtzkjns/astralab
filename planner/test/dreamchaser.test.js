'use strict';
process.env.OA_OFFLINE = '1';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../lib/engine');

// Two ISS launches from Cape Canaveral: a Dream Chaser cargo flight and a Dragon cargo flight.
const spec = { schedule: { earliest_date: '2027-01-15', deadline_date: '2027-06-30' } };
const launch = (mission, rocket) => ({ mission_name: mission, name: `${rocket} | ${mission}`, rocket, orbit: 'ISS', lat: 28.5618, lon: -80.577, window_start: '2027-04-10T12:00:00Z', net_precision: 'Day' });
const launches = [launch('Dream Chaser CRS 2 Flight 1', 'Vulcan VC4L'), launch('SpX-35', 'Falcon 9')];
const iss = (cands) => cands.filter((c) => c.platform.kind === 'iss' && c.date_source === 'launch-library-2');

test('a Dream Chaser ISS option lands on the Kennedy runway; Dragon still splashes down', () => {
  const cands = iss(E.buildCandidates(spec, { launches, now: Date.parse('2026-12-05T00:00:00Z') }));
  const dc = cands.find((c) => /Dream Chaser/.test(c.mission));
  const dragon = cands.find((c) => /SpX/.test(c.mission));
  assert.ok(dc && dragon, 'both launches become ISS candidates');
  assert.equal(dc.landing.kind, 'runway');
  assert.match(dc.landing.name, /Kennedy Space Center/);
  assert.ok(Math.abs(dc.landing.lat - 28.615) < 0.01 && Math.abs(dc.landing.lon + 80.695) < 0.01);
  assert.equal(dragon.landing.kind, 'ocean');
  assert.match(dragon.landing.name, /Pacific/);

  const dcTl = E.buildTimeline(dc, 48).timeline;
  const land = dcTl.find((x) => x.phase === 'landing');
  assert.equal(land.label, 'Runway landing at Kennedy Space Center');
  assert.ok(!dcTl.some((x) => /parachute|splash|Dragon/i.test(x.label)), 'no parachutes, splashdown or Dragon in a Dream Chaser timeline');
  const drTl = E.buildTimeline(dragon, 48).timeline;
  assert.equal(drTl.find((x) => x.phase === 'landing').label, 'Splashdown off California');
  assert.ok(drTl.some((x) => x.phase === 'parachutes'));
});
