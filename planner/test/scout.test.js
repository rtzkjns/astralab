'use strict';
// Scout and applications, offline on the saved samples (samples/scout_*.json and the Launch Library 2 sample).
process.env.OA_OFFLINE = '1';
process.env.OPENAI_API_KEY = '';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const C = require('../lib/scout/classify');
const LD = require('../lib/scout/leads');
const PV = require('../lib/scout/providers');
const ST = require('../lib/scout/state');
const S = require('../lib/scout');
const APPS = require('../lib/clients/applications');
const { rebuildAbstract } = require('../lib/scout/sources/openalex');
const { createServer } = require('../server');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-scout-'));
ST.setFile(path.join(TMP, 'state.json'));
APPS.setDir(path.join(TMP, 'applications'));
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

test('classification on known titles', () => {
  const cases = [
    ['Directional solidification of Al-Cu alloys in microgravity', 'materials'],
    ['Protein crystallization under microgravity conditions', 'crystallization'],
    ['An Aging Alveolar Lung Model in Microgravity using organ-on-a-chip', 'tissue-chips'],
    ['Flow boiling and two-phase flow in microgravity', 'fluids'],
    ['Flame spread over thin solid fuels in microgravity', 'combustion'],
    ['Osteoblast response to simulated microgravity in a clinostat', 'cell-biology'],
    ['Bose-Einstein condensates with cold atoms in microgravity', 'physics'],
  ];
  for (const [t, cls] of cases) assert.equal(C.classify(t, '').experiment_class, cls, t);
  assert.equal(C.needsFor('combustion', '').platform, 'drop-tower');
  assert.equal(C.needsFor('cell-biology', '').needs.return_required, true);
  assert.equal(C.signalsFromText('cells cultured on a random positioning machine').uses_simulated_microgravity, true);
});

test('abstract rebuilt from the inverted index', () => {
  assert.equal(rebuildAbstract({ microgravity: [1], In: [0], cells: [2] }), 'In microgravity cells');
});

test('dedupe: the same lab from two sources becomes one lead', () => {
  const work = { id: 'W1', title: 'Lung organ chips in simulated microgravity', publication_date: '2026-03-01', query: 'x',
    authorships: [{ author_position: 'first', author: { display_name: 'A Student' }, institutions: [{ display_name: 'Other U' }] },
      { author_position: 'last', author: { display_name: 'Y. Shrike Zhang' }, institutions: [{ display_name: "Brigham and Women's Hospital", country_code: 'US' }] }],
    abstract_inverted_index: null, primary_location: {} };
  const project = { appl_id: '1', contact_pi: { first_name: 'Y. Shrike', middle_name: '', last_name: 'Zhang' }, organization: { org_name: "BRIGHAM AND WOMEN'S HOSPITAL", org_country: 'UNITED STATES' },
    award_amount: 3504482, project_title: 'An Aging Alveolar Lung Model in Microgravity', abstract_text: 'organ chip microgravity', project_start_date: '2025-09-30', project_end_date: '2028-08-31' };
  const labs = LD.collect({ works: [work, { ...work, query: 'y' }], projects: [project], awards: [] });
  assert.equal(labs.length, 1);
  assert.equal(labs[0].evidence.length, 2, 'the same paper from two searches counts once');
  assert.match(labs[0].id, /^lab_[a-f0-9]{10}$/);
});

test('leads from the samples: deterministic score, parts add up, no emails', async () => {
  const a = await S.build({ force: true });
  const b = await S.build({ force: true });
  assert.ok(a.leads.length >= 50, `found ${a.leads.length} labs`);
  assert.deepEqual(a.leads.map((l) => [l.id, l.score]), b.leads.map((l) => [l.id, l.score]));
  for (const l of a.leads) {
    const p = l.score_parts;
    assert.equal(l.score, p.intent + p.funding + p.recency + p.fit, l.id);
    assert.ok(p.intent <= 35 && p.funding <= 25 && p.recency <= 15 && p.fit <= 25 && l.score <= 100);
    assert.ok(C.CLASSES.includes(l.experiment_class));
    assert.ok(l.evidence.length && l.evidence.every((e) => /^https?:\/\//.test(e.url)), l.id);
    assert.equal(l.outreach.label, 'AI draft');
    assert.equal(l.outreach.invite_url, `/app/?invite=${l.id}`);
    assert.ok(l.fit.est_total_usd > 0 && l.fit.estimate === true);
    if (l.fit.ride) assert.ok(l.outreach.body.includes(l.fit.ride.mission));
    assert.ok(l.fit.why.length >= 3);
  }
  for (let i = 1; i < a.leads.length; i++) assert.ok(a.leads[i - 1].score >= a.leads[i].score);
  assert.doesNotMatch(JSON.stringify(a.leads), EMAIL);
  assert.doesNotMatch(JSON.stringify(a.providers), EMAIL);
  const now = Date.parse('2026-12-05T00:00:00Z');
  const sig = { uses_simulated_microgravity: true, spaceflight_mention: true, flew_before: false, funding_usd: 1e6, latest: '2026-06-01' };
  assert.deepEqual(LD.scoreLead({ signals: sig, fitInfo: { platform: 'parabolic' }, cls: 'fluids' }, now), LD.scoreLead({ signals: sig, fitInfo: { platform: 'parabolic' }, cls: 'fluids' }, now));
});

test('for-ride ranking fits the ride destination and return', async () => {
  const all = await S.getAll();
  for (const ride of all.rides.filter((r) => r.bookable)) {
    const out = await S.forRide(ride.id);
    for (const l of out.leads) {
      assert.equal(C.PLATFORM_DEST[l.fit.platform], ride.destination.kind, `${l.id} on ${ride.mission}`);
      if (l.needs.return_required) assert.equal(ride.returns, true);
      assert.equal(l.fit.ride.id, ride.id);
    }
    for (let i = 1; i < out.leads.length; i++) assert.ok(out.leads[i - 1].score >= out.leads[i].score);
  }
  const orbit = all.rides.find((r) => r.bookable && r.destination.kind === 'orbit');
  assert.ok((await S.forRide(orbit.id)).leads.length > 0);
});

test('provider demand counts match the lab leads', async () => {
  const all = await S.getAll();
  const provs = PV.buildProviders(all.rides, all.leads);
  const tango = provs.find((p) => p.id === 'prov_space-tango');
  const iss = all.leads.filter((l) => l.fit.platform === 'iss');
  assert.equal(tango.demand.matching_labs, iss.length);
  assert.equal(tango.demand.est_value_usd, iss.reduce((a, l) => a + l.fit.est_total_usd, 0));
  for (const p of provs.filter((x) => x.type === 'launch')) {
    assert.equal(p.demand.matching_labs, all.leads.filter((l) => l.fit.ride && l.fit.ride.provider.name === p.name).length);
    assert.ok(p.capacity.rides_next_6_months >= 0);
  }
  assert.ok(provs.every((p) => p.outreach.label === 'AI draft' && /^prov_[a-z0-9-]+$/.test(p.id)));
});

test('action state machine', () => {
  const id = 'lab_0123456789';
  assert.equal(ST.act(id, { action: 'mark_sent' }).status, 409, 'cannot send before approval');
  assert.equal(ST.act(id, { action: 'approve', outreach: { subject: 'Hi <b>there</b>', body: 'Body text' } }).value.status, 'approved');
  assert.equal(ST.get(id).outreach.subject, 'Hi there');
  assert.equal(ST.act(id, { action: 'mark_sent' }).value.status, 'sent');
  assert.equal(ST.act(id, { action: 'mark_replied' }).value.status, 'replied');
  assert.equal(ST.act(id, { action: 'reject' }).status, 409);
  assert.equal(ST.act(id, { action: 'reset' }).value.status, 'new');
  assert.equal(ST.act(id, { action: 'reject' }).value.status, 'rejected');
  assert.equal(ST.act(id, { action: 'approve' }).status, 409, 'rejected leads stay rejected');
  assert.equal(ST.act(id, { action: 'fly' }).status, 400);
  assert.equal(ST.act('../etc', { action: 'approve' }).status, 404);
  assert.ok(JSON.parse(fs.readFileSync(path.join(TMP, 'state.json'), 'utf8'))[id]);
});

test('application validation and sanitising', () => {
  assert.match(APPS.validate(null).error, /JSON object/);
  assert.match(APPS.validate({ lab: { institution: 'X' } }).error, /name/);
  assert.match(APPS.validate({ lab: { name: 'A' } }).error, /institution/);
  assert.match(APPS.validate({ lab: { name: 'A', institution: 'B', email: 'not-an-email' } }).error, /email/);
  assert.match(APPS.validate({ lab: { name: 'A', institution: 'B' }, source: 'spam' }).error, /source/);
  assert.match(APPS.validate({ lab: { name: 'A', institution: 'B' }, lead_id: '../x' }).error, /lead_id/);
  const ok = APPS.validate({ lab: { name: '<script>x</script>Ann Lee', institution: 'U'.repeat(500), role: 'PI' },
    experiment: { experiment: { title: 'Cells' }, needs: { return_required: 'true', deadline_date: '2027-06-30' } }, source: 'invite', lead_id: 'lab_0123456789' });
  assert.equal(ok.value.lab.name, 'x Ann Lee');
  assert.equal(ok.value.lab.institution.length, 200);
  assert.equal(ok.value.experiment.needs.return_required, true);
  const created = APPS.create({ lab: { name: 'Ann Lee', institution: 'Kyoto U', role: 'PI', email: 'ann@example.org' }, experiment: { title: 'Cells' } });
  assert.equal(created.value.status, 'received');
  const listed = APPS.list().find((a) => a.id === created.value.id);
  assert.equal(listed.lab.email, 'a***@example.org');
});

test('HTTP routes', async () => {
  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const j = async (p, opts) => { const r = await fetch(base + p, opts); return { status: r.status, body: await r.json() }; };
  try {
    const sum = await j('/api/scout/summary');
    assert.equal(sum.status, 200);
    assert.ok(sum.body.labs_found > 0 && sum.body.pipeline.new >= 0);
    const labs = await j('/api/scout/labs?limit=5&min_score=10');
    assert.equal(labs.body.leads.length, 5);
    assert.ok(labs.body.sources.every((s) => s.sample === true));
    assert.equal((await j('/api/scout/labs?class=nope')).status, 400);
    const one = await j(`/api/scout/labs/${labs.body.leads[0].id}`);
    assert.equal(one.status, 200);
    assert.ok(one.body.plan_request.experiment.title);
    assert.equal((await j('/api/scout/labs/lab_zzz')).status, 404);
    const rides = await j('/api/rides?has_slots=1&limit=1');
    const fr = await j(`/api/scout/for-ride/${rides.body.rides[0].id}`);
    assert.equal(fr.status, 200);
    assert.equal(fr.body.ride.id, rides.body.rides[0].id);
    assert.equal((await j('/api/scout/providers')).status, 200);
    const act = await j(`/api/scout/leads/${labs.body.leads[0].id}/action`, { method: 'POST', body: JSON.stringify({ action: 'approve' }) });
    assert.equal(act.body.status, 'approved');
    const app = await j('/api/applications', { method: 'POST', body: JSON.stringify({ lab: { name: 'Ann', institution: 'Kyoto U', role: 'PI' }, source: 'app' }) });
    assert.equal(app.status, 201);
    assert.equal((await j('/api/applications', { method: 'POST', body: '{bad' })).status, 400);
    assert.ok((await j('/api/applications')).body.applications.length >= 1);
    assert.equal((await j('/api/scout/nope')).status, 404);
  } finally { server.close(); }
});

test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
