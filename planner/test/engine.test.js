'use strict';
process.env.OA_OFFLINE = '1';
process.env.OPENAI_API_KEY = '';
const test = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../lib/plan');
const EXAMPLE = require('./example-request.json');

const CHECK_IDS = ['duration', 'quality', 'return', 'time_to_lab', 'mass_volume', 'hazard', 'temperature', 'radiation', 'loads', 'vibration', 'schedule', 'budget', 'launch_weather', 'space_weather'];

test('validation rejects bad requests with plain messages', () => {
  assert.match(plan.validateRequest({}).error, /experiment/);
  assert.match(plan.validateRequest({ ...EXAMPLE, experiment: { title: 'x' } }).error, /context/);
  assert.match(plan.validateRequest({ ...EXAMPLE, needs: { ...EXAMPLE.needs, earliest_date: '2027-13-01' } }).error, /YYYY-MM-DD/);
  assert.match(plan.validateRequest({ ...EXAMPLE, needs: { ...EXAMPLE.needs, deadline_date: '2027-01-01' } }).error, /deadline/i);
  assert.match(plan.validateRequest({ ...EXAMPLE, materials: { ...EXAMPLE.materials, mass_g: 'heavy' } }).error, /number/);
  assert.ok(plan.validateRequest(EXAMPLE).value);
});

test('engine end-to-end offline on the Al-4.5Cu example', async () => {
  const v = plan.validateRequest(EXAMPLE).value;
  const p = { plan_id: 'pl_0000test', created_at: new Date().toISOString(), status: 'running', steps: plan.STEPS.map(([id, label]) => ({ id, label, status: 'pending', detail: null })), result: null, error: null };
  await plan.runPlan(p, v, { ai: { apiKey: '' } });
  require('node:fs').rmSync(require('node:path').join(plan.PLAN_DIR, 'pl_0000test.json'), { force: true });
  assert.equal(p.status, 'done');
  assert.ok(p.steps.every((s) => s.status === 'done'), JSON.stringify(p.steps));
  const r = p.result;
  assert.ok(r.options.length >= 3 && r.options.length <= 6, `options ${r.options.length}`);
  assert.equal(r.ai.enabled, false);
  assert.equal(r.recommendation.option_id, 'opt_1');
  assert.ok(r.recommendation.summary.length > 20);
  assert.ok(r.sources.length > 5 && r.sources.every((s) => s.sample === true && s.fetched_at && s.url && s.note));
  assert.ok(r.warnings.some((w) => /sample/i.test(w)));
  assert.deepEqual(r.spec.sample.mass_g, 250);
  assert.equal(r.spec.needs.microgravity_min_s, 600);
  const rejectedIds = r.rejected.map((x) => x.platform_id);
  for (const id of ['drop-tower', 'parabolic-flight', 'suborbital', 'orbital-no-return']) assert.ok(rejectedIds.includes(id), id);
  r.options.forEach((o, i) => {
    assert.equal(o.id, `opt_${i + 1}`); assert.equal(o.rank, i + 1);
    assert.ok(o.score >= 0 && o.score <= 1);
    assert.deepEqual(o.checks.map((c) => c.id), CHECK_IDS);
    for (const c of o.checks) { assert.ok(['pass', 'warn', 'fail'].includes(c.status)); assert.equal(typeof c.detail, 'string'); }
    for (const k of ['site_id', 'site_name', 'city', 'country', 'lat', 'lon', 'vehicle', 'window_start', 'date_source']) assert.ok(o.launch[k] != null, k);
    assert.ok(['launch-library-2', 'cadence-estimate', 'on-demand'].includes(o.launch.date_source));
    assert.ok(['orbit', 'suborbital', 'parabolic', 'drop'].includes(o.profile.kind));
    assert.ok(o.timeline.length >= 5 && o.timeline.some((t) => t.phase === 'liftoff' && t.t_s === 0));
    assert.ok(o.timeline.every((t, j) => j === 0 || t.t_s >= o.timeline[j - 1].t_s));
    if (o.profile.kind === 'orbit') {
      assert.ok(o.conditions.orbital_env && o.conditions.orbital_env.density_kg_m3 > 0);
      for (const ph of ['orbit-insertion', 'experiment-start', 'experiment-end', 'deorbit', 'entry-interface', 'peak-heating', 'parachutes', 'landing', 'sample-to-lab']) assert.ok(o.timeline.some((t) => t.phase === ph), ph);
    } else assert.equal(o.conditions.orbital_env, null);
    assert.ok(['forecast', 'climatology', 'not-applicable'].includes(o.conditions.launch_weather.mode));
    assert.ok(['kp-forecast', '27-day-outlook', 'solar-cycle-forecast', 'not-applicable'].includes(o.conditions.space_weather.mode));
    assert.ok(o.cost.estimate_usd > 0 && o.cost.low_usd <= o.cost.estimate_usd && o.cost.estimate_usd <= o.cost.high_usd);
    assert.match(o.cost.basis, /estimate/i);
    assert.ok(o.durability.items.length >= 5 && o.durability.score >= 0);
    assert.ok(o.ai.headline && o.ai.why && Array.isArray(o.ai.risks) && Array.isArray(o.ai.verify));
    assert.ok(o.landing && o.landing.name);
    // launch weather names the exact Open-Meteo request it used (every weather request shares one source id)
    const lw = o.conditions.launch_weather;
    if (lw.source_id) assert.ok(r.sources.some((s) => s.id === lw.source_id && s.url === lw.source_url && s.name === lw.source_name), `${o.id} weather source`);
  });
  assert.ok(r.options.some((o) => o.launch.date_source === 'launch-library-2' && /Transporter 19|Crew-14|Axiom/.test(o.launch.mission)));
  assert.ok(r.options.every((o) => !o.checks.some((c) => plan && ['duration', 'return', 'mass_volume', 'hazard', 'schedule'].includes(c.id) && c.status === 'fail')));
});
