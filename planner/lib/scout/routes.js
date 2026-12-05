'use strict';
// Scout and application routes (SCOUT.md). handle(req, res, url) returns true when it handled the request.
const S = require('./index');
const ST = require('./state');
const APPS = require('../clients/applications');

function send(res, status, obj, req) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body), 'X-Content-Type-Options': 'nosniff' });
  res.end(req && req.method === 'HEAD' ? undefined : body);
}
const fail = (res, status, msg, req) => send(res, status, { error: msg }, req);

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; let over = false; const chunks = [];
    // Over the limit: stop keeping data and answer 413 at once (the rest is discarded and the connection closes after the reply).
    req.on('data', (c) => { if (over) return; size += c.length; if (size > limit) { over = true; chunks.length = 0; reject(Object.assign(new Error('The request body is too large.'), { status: 413 })); } else chunks.push(c); });
    req.on('end', () => { if (over) return; try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null')); } catch { reject(Object.assign(new Error('The request body is not valid JSON.'), { status: 400 })); } });
    req.on('error', reject);
  });
}

async function handle(req, res, url) {
  const p = url.pathname, m = req.method;
  if (!p.startsWith('/api/scout/') && p !== '/api/applications') return false;
  const isGet = m === 'GET' || m === 'HEAD';
  try {
    if (p === '/api/scout/summary') {
      if (!isGet) return fail(res, 405, 'Use GET.', req), true;
      return send(res, 200, await S.summary(), req), true;
    }
    if (p === '/api/scout/labs') {
      if (!isGet) return fail(res, 405, 'Use GET.', req), true;
      const out = await S.listLabs(url.searchParams);
      if (out.error) return fail(res, 400, out.error, req), true;
      return send(res, 200, out.value, req), true;
    }
    let mm = p.match(/^\/api\/scout\/labs\/([^/]+)$/);
    if (mm) {
      if (!isGet) return fail(res, 405, 'Use GET.', req), true;
      const id = decodeURIComponent(mm[1]);
      const out = /^lab_[a-f0-9]{10}$/.test(id) ? await S.labDetail(id) : null;
      if (!out) return fail(res, 404, 'No lab lead with that id.', req), true;
      return send(res, 200, out, req), true;
    }
    mm = p.match(/^\/api\/scout\/for-ride\/([^/]+)$/);
    if (mm) {
      if (!isGet) return fail(res, 405, 'Use GET.', req), true;
      const id = decodeURIComponent(mm[1]);
      const out = /^(ll2-)?[0-9a-f-]{36}$/.test(id) ? await S.forRide(id) : null;
      if (!out) return fail(res, 404, 'No ride with that id.', req), true;
      return send(res, 200, out, req), true;
    }
    if (p === '/api/scout/providers') {
      if (!isGet) return fail(res, 405, 'Use GET.', req), true;
      return send(res, 200, await S.providers(), req), true;
    }
    mm = p.match(/^\/api\/scout\/leads\/([^/]+)\/action$/);
    if (mm) {
      if (m !== 'POST') return fail(res, 405, 'Use POST.', req), true;
      const id = decodeURIComponent(mm[1]);
      if (!ST.ID_RE.test(id)) return fail(res, 404, 'No lead with that id.', req), true;
      const lead = await S.findLead(id);
      if (!lead) return fail(res, 404, 'No lead with that id.', req), true;
      const body = await readJson(req, 16 * 1024);
      const out = ST.act(id, body);
      if (out.error) return fail(res, out.status, out.error, req), true;
      return send(res, 200, ST.apply(lead), req), true;
    }
    if (p === '/api/applications') {
      if (isGet) return send(res, 200, { applications: APPS.list(), note: 'Email addresses are masked in this list.' }, req), true;
      if (m !== 'POST') return fail(res, 405, 'Use GET or POST.', req), true;
      const body = await readJson(req, 16 * 1024);
      const out = APPS.create(body);
      if (out.error) return fail(res, out.status, out.error, req), true;
      return send(res, 201, out.value, req), true;
    }
    return fail(res, 404, 'Unknown Scout route.', req), true;
  } catch (e) {
    if (e && e.status) return fail(res, e.status, e.message, req), true;
    console.error('scout route failed:', e && e.message);
    if (!res.headersSent) fail(res, 500, 'Something went wrong in Scout.', req);
    return true;
  }
}

module.exports = { handle };
