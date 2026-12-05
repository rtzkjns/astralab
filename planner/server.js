'use strict';
// Orbit Assay Planner: zero-dependency Node 24 server (static public/ + JSON API).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { config, loadEnv } = require('./lib/env');
const { publicCatalog } = require('./lib/catalog');
const { getSpaceWeather } = require('./lib/sources/spaceweather');
const plan = require('./lib/plan');
const market = require('./lib/market');
const scout = require('./lib/scout/routes');

loadEnv();
const PUBLIC = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
  '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.mp4': 'video/mp4', '.webm': 'video/webm',
};

function sendJson(res, status, obj, req) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body), 'X-Content-Type-Options': 'nosniff' });
  res.end(req && req.method === 'HEAD' ? undefined : body);
}
const fail = (res, status, msg, req) => sendJson(res, status, { error: msg }, req);

function readBody(req, limit = 100 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('The request body is too large.'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return fail(res, 400, 'Bad path.', req); }
  if (rel.includes('\0')) return fail(res, 400, 'Bad path.', req);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(PUBLIC, '.' + path.posix.normalize('/' + rel));
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return fail(res, 403, 'Forbidden.', req);
  if (path.basename(file).startsWith('.')) return fail(res, 404, 'Not found.', req);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      if (!err && st.isDirectory()) {
        // build the redirect from the resolved path, never from the raw request (a raw "//host/..." would be an open redirect)
        const relDir = path.relative(PUBLIC, file).split(path.sep).filter(Boolean).map(encodeURIComponent).join('/');
        res.writeHead(301, { Location: '/' + (relDir ? relDir + '/' : '') });
        return res.end();
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    // App files revalidate on every load (so an edit shows up at once); the fixed vendor and texture files may be cached.
    const relFile = path.relative(PUBLIC, file).split(path.sep).join('/');
    const fixed = relFile.startsWith('vendor/') || relFile.startsWith('assets/');
    const lastModified = new Date(Math.floor(st.mtimeMs / 1000) * 1000).toUTCString();
    const headers = { 'Content-Type': type, 'Cache-Control': fixed ? 'public, max-age=3600' : 'no-cache', 'Last-Modified': lastModified, 'X-Content-Type-Options': 'nosniff' };
    const ims = Date.parse(req.headers['if-modified-since'] || '');
    if (Number.isFinite(ims) && ims >= Date.parse(lastModified)) { res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

async function handleApi(req, res, pathname, url) {
  const cfg = config();
  const m = req.method;
  if (pathname === '/api/health') {
    if (m !== 'GET' && m !== 'HEAD') return fail(res, 405, 'Use GET.', req);
    return sendJson(res, 200, { ok: true, ai: cfg.hasKey, model: cfg.hasKey ? cfg.model : null, offline: cfg.offline }, req);
  }
  if (pathname === '/api/conditions/now') {
    if (m !== 'GET' && m !== 'HEAD') return fail(res, 405, 'Use GET.', req);
    const sw = await getSpaceWeather();
    return sendJson(res, 200, { ...sw.now, source_details: sw.sources, warnings: sw.warnings }, req);
  }
  if (pathname === '/api/catalog') {
    if (m !== 'GET' && m !== 'HEAD') return fail(res, 405, 'Use GET.', req);
    return sendJson(res, 200, publicCatalog(), req);
  }
  if (pathname === '/api/plan') {
    if (m !== 'POST') return fail(res, 405, 'Use POST to start a plan.', req);
    let body;
    try { body = JSON.parse(await readBody(req) || 'null'); } catch (e) { return fail(res, e.status || 400, e.status ? e.message : 'The request body is not valid JSON.', req); }
    const v = plan.validateRequest(body);
    if (v.error) return fail(res, 400, v.error, req);
    const plan_id = plan.startPlan(v.value);
    if (process.env.VERCEL) await plan.waitPlan(plan_id);
    return sendJson(res, 202, { plan_id }, req);
  }
  const pm = pathname.match(/^\/api\/plan\/([^/]+)$/);
  if (pm) {
    if (m !== 'GET' && m !== 'HEAD') return fail(res, 405, 'Use GET.', req);
    const p = plan.getPlan(pm[1]);
    if (!p) return fail(res, 404, 'No plan with that id.', req);
    return sendJson(res, 200, { plan_id: p.plan_id, status: p.status, steps: p.steps, result: p.result, error: p.error }, req);
  }
  // marketplace routes (rides, labs, matches, bookings, host): see MARKET.md
  if (await market.handle(req, res, url || new URL(pathname, 'http://localhost'), { sendJson, fail, readBody })) return;
  // Scout (reverse marketing) and lab applications: see SCOUT.md
  if (await scout.handle(req, res, url || new URL(pathname, 'http://localhost'))) return;
  return fail(res, 404, 'Unknown API route.', req);
}

function createServer() {
  return http.createServer(async (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { return fail(res, 400, 'Bad request.', req); }
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url.pathname, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Method not allowed.', req);
      return serveStatic(req, res, url.pathname);
    } catch (err) {
      console.error('request failed:', err && err.message);
      if (!res.headersSent) fail(res, 500, 'Something went wrong on the server.', req);
      else res.end();
    }
  });
}

if (require.main === module) {
  const cfg = config();
  const server = createServer();
  server.listen(cfg.port, () => {
    console.log(`Orbit Assay Planner on http://localhost:${cfg.port}  (AI: ${cfg.hasKey ? cfg.model : 'off, template fallback'}; data: ${cfg.offline ? 'offline samples' : 'live with sample fallback'})`);
  });
}

module.exports = { createServer };
