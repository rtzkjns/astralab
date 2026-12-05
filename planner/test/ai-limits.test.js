'use strict';
// Safety limits the AI fills: never stricter than half the class default unless the user asked for it.
process.env.OPENAI_API_KEY = '';
const test = require('node:test');
const assert = require('node:assert/strict');
const ai = require('../lib/ai');

const okResponse = (obj) => ({ ok: true, status: 200, json: async () => ({ model: 'gpt-4.1-mini-2025-04-14', choices: [{ message: { content: JSON.stringify(obj), refusal: null } }] }) });
const aiAnswer = (sample, notes = []) => ({
  title: 'Al-Cu solidification', process: 'directional solidification', material_class: 'metal-alloy',
  sample: { mass_g: null, volume_cm3: null, dimensions_mm: null, hazard: 'encapsulated', temp_min_c: null, temp_max_c: null, radiation_limit_mgy: null, max_g_load: null, max_time_to_lab_h: null, vibration_limit_grms: null, ...sample },
  needs: { microgravity_min_s: 360, max_residual_g: 0.0001, return_required: true, power_w: null },
  schedule: { earliest_date: null, deadline_date: null }, budget_usd: null, preferred_region: 'any', measurement: '', duration_rationale: '', assumptions: notes,
});
const request = (materials = {}, needs = {}, context = 'Directional solidification of an Al-Cu alloy rod to study dendrite spacing.') =>
  ({ experiment: { title: 'Al-Cu solidification', context }, materials: { description: 'Al-4wt%Cu alloy rod in a sealed cartridge', ...materials }, needs: { ...needs } });

test('AI-filled 1 g and 0.02 grms are reset to the metal-alloy defaults and explained', async () => {
  const fetch = async () => okResponse(aiAnswer({ max_g_load: 1, vibration_limit_grms: 0.02, radiation_limit_mgy: 1 }, ['Max g load set to 1 g to protect the sample.', 'Assumed a sealed cartridge.']));
  const r = await ai.parseExperiment(request(), { apiKey: 'test-key', fetch });
  assert.equal(r.ai.enabled, true);
  assert.equal(r.spec.sample.max_g_load, 15);
  assert.equal(r.spec.sample.vibration_limit_grms, 10);
  assert.equal(r.spec.sample.radiation_limit_mgy, 1000);
  assert.ok(r.spec.assumptions.includes('Maximum g load: 15 g (not given; typical for metal-alloy samples)'));
  assert.ok(r.spec.assumptions.includes('Vibration limit: 10 grms (not given; typical for metal-alloy samples)'));
  assert.ok(!r.spec.assumptions.some((a) => /: 1 g|0\.02 grms/.test(a)), 'the strict AI values are not listed');
  assert.ok(!r.spec.assumptions.some((a) => /AI note: Max g load/.test(a)), 'AI note about the replaced limit is dropped');
  assert.ok(r.spec.assumptions.some((a) => /AI note: Assumed a sealed cartridge/.test(a)), 'unrelated AI notes stay');
});

test('a user-given 2 g stays 2 g even though it is strict', async () => {
  const fetch = async () => okResponse(aiAnswer({ max_g_load: 1, vibration_limit_grms: 0.02 }));
  const r = await ai.parseExperiment(request({ max_g_load: 2 }, { vibration_limit_grms: 0.5 }), { apiKey: 'test-key', fetch });
  assert.equal(r.spec.sample.max_g_load, 2);
  assert.equal(r.spec.sample.vibration_limit_grms, 0.5);
});

test('AI values near the default are kept as the AI gave them', async () => {
  const fetch = async () => okResponse(aiAnswer({ max_g_load: 12, vibration_limit_grms: 6, radiation_limit_mgy: 600 }));
  const r = await ai.parseExperiment(request(), { apiKey: 'test-key', fetch });
  assert.equal(r.spec.sample.max_g_load, 12);
  assert.equal(r.spec.sample.vibration_limit_grms, 6);
  assert.equal(r.spec.sample.radiation_limit_mgy, 600);
});

test('a sample the user calls fragile keeps the stricter AI limits', async () => {
  const fetch = async () => okResponse(aiAnswer({ max_g_load: 3, vibration_limit_grms: 1 }));
  const r = await ai.parseExperiment(request({}, {}, 'Thin fragile alloy foils, directional solidification.'), { apiKey: 'test-key', fetch });
  assert.equal(r.spec.sample.max_g_load, 3);
  assert.equal(r.spec.sample.vibration_limit_grms, 1);
});

test('the system prompt asks for typical tolerances, not the strictest values', async () => {
  let sent;
  const fetch = async (url, init) => { sent = JSON.parse(init.body); return okResponse(aiAnswer({})); };
  await ai.parseExperiment(request(), { apiKey: 'test-key', fetch });
  const sys = sent.messages[0].content;
  assert.match(sys, /TYPICAL tolerance/);
  assert.match(sys, /soft-stowed/);
  assert.doesNotMatch(sys, /conservative/);
});
