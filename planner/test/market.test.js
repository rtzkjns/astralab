'use strict';
// Marketplace API, offline on the saved samples: rides classification, labs, matches, bookings.
process.env.OA_OFFLINE = '1';
process.env.OPENAI_API_KEY = '';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('../server');
const { buildRide, classify } = require('../lib/market/rides');
const { LABS } = require('../lib/market/labs');
const EXAMPLE = require('./example-request.json');
const SAMPLE = require('../samples/ll2_upcoming_normal.json');

const raw = (re) => SAMPLE.results.find((r) => re.test(r.name));
const REQUIRED_LABS = ['destiny', 'columbus', 'kibo', 'kibo-ef', 'iss-national-lab', 'msg', 'lsg', 'cold-atom-lab', 'bartolomeo', 'free-flyer', 'suborbital', 'sounding-rocket', 'parabolic', 'drop-tower'];

test('classification: rideshare, ISS crew flights, Starlink and Soyuz', () => {
  const t19 = buildRide(raw(/Transporter 19/));
  assert.equal(t19.bookable, true);
  assert.equal(t19.destination.kind, 'orbit');
  assert.equal(t19.returns, true);
  assert.ok(t19.units.some((u) => u.type === 'capsule-slot' && u.capacity > 0));
  assert.ok(t19.units.every((u) => u.estimate === true && u.price_basis && u.handover_days_before === 60));
  for (const re of [/Crew-14/, /Axiom/]) {
    const r = buildRide(raw(re));
    assert.equal(r.bookable, true, r.mission);
    assert.equal(r.destination.kind, 'iss', r.mission);
    assert.ok(r.units.some((u) => u.type === 'locker'));
    assert.ok(r.units.find((u) => u.type === 'cold-4').handover_days_before === 2);
  }
  const starlink = buildRide(raw(/Starlink/));
  assert.equal(starlink.bookable, false);
  assert.equal(starlink.units.length, 0);
  assert.equal(classify(raw(/Soyuz MS/)), null);
  assert.equal(buildRide(raw(/NROL/)).bookable, false);
});

test('availability is deterministic and every required lab is listed', () => {
  const a = buildRide(raw(/Crew-14/)), b = buildRide(raw(/Crew-14/));
  assert.deepEqual(a.units, b.units);
  assert.equal(a.slots_left, a.units.reduce((s, u) => s + u.available, 0));
  for (const u of a.units) assert.ok(u.available >= 0 && u.available <= u.capacity);
  const ids = LABS.map((l) => l.id);
  for (const id of REQUIRED_LABS) assert.ok(ids.includes(id), `missing lab ${id}`);
  for (const l of LABS) {
    assert.equal(l.price.estimate, true, l.id);
    assert.ok(Array.isArray(l.flown_here), l.id);
    assert.ok(!('rating' in l) && !('reviews' in l), l.id);
  }
});

test('marketplace API: rides, labs, matches, bookings lifecycle and errors', async (t) => {
  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const made = { plans: [], bookings: [] };
  t.after(() => {
    for (const id of made.plans) fs.rmSync(path.join(__dirname, '..', 'data', 'cache', 'plans', `${id}.json`), { force: true });
    for (const id of made.bookings) fs.rmSync(path.join(__dirname, '..', 'data', 'cache', 'bookings', `${id}.json`), { force: true });
    return new Promise((r) => server.close(r));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (p) => { const res = await fetch(base + p); return { status: res.status, body: await res.json() }; };
  const post = async (p, body) => { const res = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }); return { status: res.status, body: await res.json() }; };

  const rides = await get('/api/rides');
  assert.equal(rides.status, 200);
  assert.equal(rides.body.sources[0].id, 'll2');
  assert.equal(rides.body.sources[0].sample, true);
  assert.ok(rides.body.rides.length >= 3 && rides.body.rides.every((r) => r.bookable));
  const nets = rides.body.rides.map((r) => Date.parse(r.net));
  assert.deepEqual(nets, [...nets].sort((x, y) => x - y));
  assert.ok((await get('/api/rides?all=1')).body.total > rides.body.total);
  assert.ok((await get('/api/rides?dest=iss')).body.rides.every((r) => r.destination.kind === 'iss'));
  assert.equal((await get('/api/rides?q=transporter')).body.total, 1);
  assert.equal((await get('/api/rides?has_slots=1&limit=1')).body.rides.length, 1);
  assert.equal((await get('/api/rides?dest=moon')).status, 400);
  assert.equal((await get('/api/rides?from=2027-13-40')).status, 400);
  assert.equal((await get('/api/rides?limit=0')).status, 400);

  const one = await get(`/api/rides/${rides.body.rides[0].id}`);
  assert.equal(one.status, 200);
  assert.ok(one.body.ride && one.body.stays.length && one.body.space_weather && one.body.trajectory);
  assert.equal((await get('/api/rides/ll2-00000000-0000-0000-0000-000000000000')).status, 404);
  assert.equal((await get('/api/rides/..%2F..%2Fserver')).status, 404);

  const labs = await get('/api/labs');
  assert.equal(labs.body.labs.length, LABS.length);
  assert.ok(labs.body.labs.find((l) => l.id === 'kibo').next_ride);
  assert.equal((await get('/api/labs?kind=iss-module')).body.labs.length, 3);
  const kibo = await get('/api/labs/kibo');
  assert.ok(kibo.body.rides.every((r) => r.destination.kind === 'iss'));
  assert.equal((await get('/api/labs/nope')).status, 404);

  // plan, then matches
  const started = await post('/api/plan', EXAMPLE);
  assert.equal(started.status, 202);
  const planId = started.body.plan_id;
  made.plans.push(planId);
  let p;
  for (let i = 0; i < 100; i++) { p = (await get(`/api/plan/${planId}`)).body; if (p.status !== 'running') break; await new Promise((r) => setTimeout(r, 150)); }
  assert.equal(p.status, 'done', p.error);
  const mt = await get(`/api/plan/${planId}/matches?lab=kibo`);
  assert.equal(mt.status, 200);
  assert.equal(mt.body.matches.length, p.result.options.length);
  for (const m of mt.body.matches) {
    const f = m.fare;
    assert.equal(f.fee_usd, Math.round((f.ride_usd + f.stay_usd + f.return_usd) * 0.12 / 1000) * 1000);
    assert.equal(f.total_usd, f.ride_usd + f.stay_usd + f.return_usd + f.fee_usd);
    assert.ok(f.low_usd <= f.total_usd && f.total_usd <= f.high_usd && f.estimate === true);
    assert.equal(m.fit.total, 14);
    assert.equal(m.fit.passed + m.fit.failed.length + m.fit.warn.length, 14);
    assert.ok(m.eta.launch && m.eta.handover <= m.eta.launch);
    assert.equal(m.trip_url, `trip.html?plan=${planId}&option=${m.option_id}`);
    const opt = p.result.options.find((o) => o.id === m.option_id);
    if (opt.launch.date_source === 'launch-library-2') assert.ok(m.ride && m.ride.mission === opt.launch.mission);
    else { assert.equal(m.ride, null); assert.equal(m.eta.launch_estimate, true); }
    if (opt.platform.kind === 'iss') assert.equal(m.stay.id, 'kibo');
  }
  assert.ok(mt.body.matches.some((m) => m.ride));
  assert.equal((await get('/api/plan/pl_deadbeef/matches')).status, 404);

  // bookings: 400s
  assert.equal((await post('/api/bookings', '{nope')).status, 400);
  assert.equal((await post('/api/bookings', [])).status, 400);
  assert.equal((await post('/api/bookings', { option_id: 'opt_1' })).status, 400);
  assert.equal((await post('/api/bookings', { plan_id: 'pl_deadbeef', option_id: 'opt_1' })).status, 400);
  assert.equal((await post('/api/bookings', { plan_id: planId, option_id: 'opt_99' })).status, 400);
  assert.equal((await post('/api/bookings', { plan_id: planId, option_id: 'opt_1', lab: 'x' })).status, 400);

  // lifecycle: create, accept, advance to delivered
  const ridden = mt.body.matches.find((m) => m.ride);
  const c = await post('/api/bookings', { plan_id: planId, option_id: ridden.option_id, stay_id: 'kibo', lab: { name: '<script>x</script>Kyoto Lab' + 'x'.repeat(300), contact: 'lab@example.org' } });
  assert.equal(c.status, 201);
  const bk = c.body;
  made.bookings.push(bk.id);
  assert.match(bk.id, /^bk_[a-f0-9]{6}$/);
  assert.equal(bk.status, 'requested');
  assert.ok(!/[<>]/.test(bk.lab.name) && bk.lab.name.length <= 120);
  assert.equal(bk.host.name, ridden.ride.provider.name);
  assert.equal(bk.milestones.length, 7);
  assert.equal(bk.milestones.find((m) => m.id === 'launched').date, ridden.eta.launch);
  assert.equal(bk.milestones[0].state, 'current');
  const host = await get('/api/host');
  assert.equal(host.body.provider, bk.host.name);
  assert.ok(host.body.requests.some((r) => r.id === bk.id));
  assert.ok(host.body.rides.every((r) => r.fill >= 0 && r.fill <= 1));
  const act = (id, action) => post(`/api/bookings/${id}/action`, { action });
  assert.equal((await act(bk.id, 'accept')).body.status, 'confirmed');
  assert.equal((await act(bk.id, 'accept')).status, 409);
  let last;
  for (const want of ['handover', 'launched', 'in_orbit', 'returning', 'delivered']) { last = await act(bk.id, 'advance'); assert.equal(last.body.status, want); }
  assert.ok(last.body.milestones.slice(0, 6).every((m) => m.state === 'done') && last.body.milestones[6].state === 'current');
  assert.equal((await act(bk.id, 'advance')).status, 409);
  assert.equal((await act(bk.id, 'cancel')).status, 409);
  assert.equal((await act(bk.id, 'fly')).status, 400);
  assert.equal((await act(bk.id, 'reset')).body.status, 'requested');
  // decline and cancel
  const d = await act(bk.id, 'decline');
  assert.equal(d.body.status, 'declined');
  assert.equal(d.body.milestones[0].state, 'done');
  assert.equal((await act(bk.id, 'advance')).status, 409);
  await act(bk.id, 'reset');
  assert.equal((await act(bk.id, 'cancel')).body.status, 'cancelled');
  const listed = await get('/api/bookings');
  assert.ok(listed.body.bookings.some((b) => b.id === bk.id));
  assert.equal((await get(`/api/bookings/${bk.id}`)).body.status, 'cancelled');
  assert.equal((await get('/api/bookings/bk_000000')).status, 404);
  assert.equal((await get('/api/bookings/..%2F..%2Fserver')).status, 404);
  assert.equal((await act('bk_zzzzzz', 'accept')).status, 404);
});
