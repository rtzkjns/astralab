'use strict';
process.env.OA_OFFLINE = '1';
process.env.OPENAI_API_KEY = '';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server');
const EXAMPLE = require('./example-request.json');

test('API smoke: health, conditions, catalog, plan flow, static files, errors', async (t) => {
  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (p) => { const res = await fetch(base + p); return { status: res.status, type: res.headers.get('content-type'), body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }; };

  const h = await get('/api/health');
  assert.equal(h.status, 200);
  assert.deepEqual(h.body, { ok: true, ai: false, model: null, offline: true });

  const c = await get('/api/conditions/now');
  assert.equal(c.status, 200);
  assert.equal(c.body.sample, true);
  assert.equal(typeof c.body.kp_now, 'number');
  assert.ok(Array.isArray(c.body.outlook27));

  const cat = await get('/api/catalog');
  assert.ok(cat.body.sites.length >= 13 && cat.body.zones.length >= 3 && cat.body.platforms.length === 7);

  const bad = await fetch(base + '/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"experiment":{}}' });
  assert.equal(bad.status, 400);
  assert.ok((await bad.json()).error);
  const badJson = await fetch(base + '/api/plan', { method: 'POST', body: '{nope' });
  assert.equal(badJson.status, 400);

  const post = await fetch(base + '/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(EXAMPLE) });
  assert.equal(post.status, 202);
  const { plan_id } = await post.json();
  assert.match(plan_id, /^pl_[a-f0-9]{8}$/);
  let p;
  for (let i = 0; i < 100; i++) {
    p = (await get(`/api/plan/${plan_id}`)).body;
    if (p.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.equal(p.status, 'done', p.error);
  assert.equal(p.steps.length, 7);
  assert.deepEqual(p.steps.map((s) => s.id), ['parse', 'space-weather', 'launches', 'weather', 'physics', 'rank', 'explain']);
  assert.ok(p.result.options.length >= 3 && p.result.options.length <= 6);
  assert.equal(p.result.plan_id, plan_id);
  require('node:fs').rmSync(require('node:path').join(__dirname, '..', 'data', 'cache', 'plans', `${plan_id}.json`), { force: true });

  assert.equal((await get('/api/plan/pl_deadbeef')).status, 404);
  assert.equal((await get('/api/plan/..%2F..%2Fserver')).status, 404);
  assert.equal((await get('/api/nothing')).status, 404);

  const trav = await fetch(base + '/%2e%2e/server.js');
  assert.ok([403, 404].includes(trav.status));
  const trav2 = await fetch(base + '/..%2fCONTRACT.md');
  assert.ok([403, 404].includes(trav2.status));
  const three = await fetch(base + '/vendor/three.min.js', { method: 'HEAD' });
  assert.equal(three.status, 200);
  assert.match(three.headers.get('content-type'), /javascript/);
});
