'use strict';
process.env.OPENAI_API_KEY = '';
const test = require('node:test');
const assert = require('node:assert/strict');
const ai = require('../lib/ai');
const EXAMPLE = require('./example-request.json');

function mockFetch(handler) {
  const calls = [];
  const f = async (url, init) => { const body = JSON.parse(init.body); calls.push({ url, body, headers: init.headers }); return handler(body, calls.length); };
  f.calls = calls; return f;
}
const okResponse = (obj, model = 'gpt-4.1-mini-2025-04-14') => ({ ok: true, status: 200, json: async () => ({ model, choices: [{ message: { content: JSON.stringify(obj), refusal: null } }] }) });

test('without a key: deterministic fallback, ai.enabled=false', async () => {
  const r = await ai.parseExperiment({ experiment: { title: 'Lysozyme crystals', context: 'protein crystal growth' }, materials: { description: 'lysozyme solution' }, needs: {} }, { apiKey: '' });
  assert.equal(r.ai.enabled, false);
  assert.equal(r.spec.material_class, 'protein-crystal');
  assert.ok(r.spec.assumptions.length >= 8);
  assert.ok(r.spec.needs.microgravity_min_s > 86400);
});

test('parseExperiment success: strict json_schema request, user values win, AI fills are listed', async () => {
  const req = { experiment: { title: 'Foam test', context: 'aqueous foam drainage' }, materials: { description: 'SDS foam in a cell', mass_g: 80 }, needs: {} };
  const f = mockFetch(() => okResponse({
    title: 'Foam test', process: 'foam drainage', material_class: 'fluid-foam',
    sample: { mass_g: 999, volume_cm3: 40, dimensions_mm: null, hazard: 'encapsulated', temp_min_c: 5, temp_max_c: 35, radiation_limit_mgy: 500, max_g_load: 12, max_time_to_lab_h: 96, vibration_limit_grms: 9 },
    needs: { microgravity_min_s: 90, max_residual_g: 0.001, return_required: true, power_w: 5 },
    schedule: { earliest_date: null, deadline_date: null }, budget_usd: null, preferred_region: 'any', measurement: '', duration_rationale: 'Drainage reaches steady state in about a minute.', assumptions: ['Assumed a small sealed cell.'],
  }));
  const r = await ai.parseExperiment(req, { apiKey: 'test-key', fetch: f });
  assert.equal(r.ai.enabled, true);
  const sent = f.calls[0].body;
  assert.equal(sent.response_format.type, 'json_schema');
  assert.equal(sent.response_format.json_schema.strict, true);
  assert.ok(sent.max_completion_tokens > 0);
  assert.equal(sent.temperature, undefined);
  assert.equal(r.spec.sample.mass_g, 80, 'user value is authoritative');
  assert.equal(r.spec.sample.volume_cm3, 40);
  assert.equal(r.spec.needs.microgravity_min_s, 90);
  assert.ok(r.spec.assumptions.some((a) => /Sample volume: 40/.test(a)));
  assert.ok(r.spec.assumptions.some((a) => /Minimum microgravity: 90/.test(a)));
  assert.match(r.spec.duration_rationale, /minute/);
});

test('model-not-found retries once with gpt-4o-mini', async () => {
  const f = mockFetch((body, n) => n === 1
    ? { ok: false, status: 404, json: async () => ({ error: { message: 'The model `gpt-x` does not exist', code: 'model_not_found' } }) }
    : okResponse({ summary: 'Pick opt_1.', options: [] }, 'gpt-4o-mini'));
  const r = await ai.explainOptions({ title: 't' }, [fakeOption()], null, { apiKey: 'test-key', fetch: f, model: 'gpt-x' });
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].body.model, 'gpt-4o-mini');
  assert.equal(r.ai.enabled, true);
  assert.equal(r.summary, 'Pick opt_1.');
  assert.ok(r.perOption.opt_1.headline, 'falls back to template for options the model skipped');
});

test('failure: HTTP 500 gives template text and ai.error without leaking the key', async () => {
  const f = mockFetch(() => ({ ok: false, status: 500, json: async () => ({ error: { message: 'server exploded for key sk-abcdefghijklmnop' } }) }));
  const r = await ai.explainOptions({ title: 't' }, [fakeOption()], null, { apiKey: 'sk-abcdefghijklmnop', fetch: f });
  assert.equal(r.ai.enabled, false);
  assert.match(r.ai.error, /OpenAI error/);
  assert.ok(!r.ai.error.includes('sk-abcdefghijklmnop'));
  assert.ok(r.summary.length > 10 && r.perOption.opt_1.why);
  const p = await ai.parseExperiment(EXAMPLE, { apiKey: 'test-key', fetch: async () => { throw new Error('network down'); } });
  assert.equal(p.ai.enabled, false);
  assert.match(p.ai.error, /network down/);
  assert.equal(p.spec.sample.mass_g, 250);
});

test('strict schemas: every property required, additionalProperties false', () => {
  const walk = (s) => {
    if (s.type === 'object' || (Array.isArray(s.type) && s.type.includes('object'))) {
      assert.equal(s.additionalProperties, false);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
      Object.values(s.properties).forEach(walk);
    }
    if (s.items) walk(s.items);
  };
  walk(ai.SPEC_SCHEMA); walk(ai.EXPLAIN_SCHEMA);
});

function fakeOption() {
  return {
    id: 'opt_1', rank: 1, score: 0.7, platform: { id: 'iss', name: 'International Space Station', kind: 'iss', providers: [] },
    launch: { city: 'Cape Canaveral, Florida', site_name: 'SLC-40', vehicle: 'Falcon 9', mission: 'Crew-14', window_start: '2027-03-31T00:00:00Z', date_source: 'launch-library-2', net_precision: 'Month' },
    landing: { name: 'Pacific' }, profile: { kind: 'orbit', altitude_km: 418, microgravity_s: 2800000, residual_g: 1e-5, time_to_lab_h: 48 },
    conditions: { launch_weather: { mode: 'climatology', go_probability: 0.6, worst_factor: 'overcast' }, space_weather: { mode: 'solar-cycle-forecast', kp_expected: 2, risk: 'low' } },
    metrics: { dose_total_mgy: 13, peak_launch_g: 4.5, peak_reentry_g: 5, vibration_grms: 6 },
    cost: { estimate_usd: 370000, low_usd: 180000, high_usd: 700000 },
    checks: [{ id: 'budget', status: 'fail', value: '$370,000', limit: '≤ $150,000', detail: 'Even the low estimate is above your budget.' }],
    compatibility: { summary: 'Meets 13 of 14 requirements; fails budget.' }, shown_despite_failures: false,
  };
}
