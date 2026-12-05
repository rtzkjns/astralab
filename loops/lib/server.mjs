// Local control pane: the board, the inbox and the ledger of a run, with approve and send-back buttons.
// Binds to 127.0.0.1 only. Files are served from the run's workspace with a path check.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { LOOPS, readText } from './util.mjs';
import { runPaths, loadBoard, loadInbox, readLedger, listRuns, decide } from './store.mjs';

const TYPES = { '.png': 'image/png', '.md': 'text/plain; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript' };

export function serve({ port = 4317, runId = null } = {}) {
  const pick = (u) => u.searchParams.get('run') || runId || (listRuns()[0] && listRuns()[0].id);
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(readText(path.join(LOOPS, 'pane', 'index.html')));
      }
      if (req.method === 'GET' && u.pathname === '/api/state') {
        const id = pick(u);
        if (!id || !loadBoard(id)) return json(res, 404, { error: 'no runs yet' });
        return json(res, 200, { board: loadBoard(id), inbox: loadInbox(id), ledger: readLedger(id, 120), runs: listRuns().slice(0, 12) });
      }
      if (req.method === 'GET' && u.pathname === '/api/file') {
        const id = pick(u);
        const ws = runPaths(id).workspace;
        const abs = path.resolve(ws, u.searchParams.get('path') || '');
        if (!abs.startsWith(ws + path.sep) || !TYPES[path.extname(abs)] || !fs.existsSync(abs)) return json(res, 404, { error: 'not found' });
        res.writeHead(200, { 'content-type': TYPES[path.extname(abs)], 'cache-control': 'no-store' });
        return fs.createReadStream(abs).pipe(res);
      }
      if (req.method === 'POST' && u.pathname === '/api/decide') {
        let body = '';
        req.on('data', (d) => { body += d; if (body.length > 1e5) req.destroy(); });
        req.on('end', () => {
          try {
            const { run, id, approve, answer } = JSON.parse(body || '{}');
            const rid = run || pick(u);
            if (!rid || !id || !loadInbox(rid).some((i) => i.id === id && i.status === 'open')) return json(res, 400, { error: 'no such open item' });
            decide(rid, id, !!approve, String(answer || '').slice(0, 1000));
            return json(res, 200, { ok: true });
          } catch (e) { return json(res, 400, { error: String(e.message || e) }); }
        });
        return undefined;
      }
      return json(res, 404, { error: 'not found' });
    } catch (e) { return json(res, 500, { error: String(e.message || e) }); }
  });
  server.listen(port, '127.0.0.1');
  return server;
}
