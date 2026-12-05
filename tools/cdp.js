// Minimal headless Chrome driver over the DevTools protocol (no dependencies).
// Usage: const s = await openChrome({ width, height }); const p = await s.page(url); ... await s.close();
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openChrome({ width = 1440, height = 900, port = 9333, extra = [] } = {}) {
  const prof = path.join(process.env.OA_SHOT_TMP || require('node:os').tmpdir(), 'oa-chrome-prof-' + port);
  fs.mkdirSync(prof, { recursive: true });
  const proc = spawn(CHROME, [
    '--headless=new', `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist', '--hide-scrollbars', `--window-size=${width},${height}`, '--no-first-run', '--no-default-browser-check', ...extra, 'about:blank',
  ], { stdio: 'ignore' });
  let ver;
  for (let i = 0; i < 100; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await sleep(100); } }
  if (!ver) { proc.kill(); throw new Error('chrome did not start'); }
  return {
    pid: proc.pid,
    async page(url, opts = {}) {
      const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
      const ws = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
      let id = 0; const pending = new Map(); const logs = []; const listeners = [];
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); return; }
        if (m.method === 'Runtime.consoleAPICalled') logs.push(`console.${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
        if (m.method === 'Runtime.exceptionThrown') logs.push(`EXCEPTION: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
        if (m.method === 'Log.entryAdded') logs.push(`log.${m.params.entry.level}: ${m.params.entry.text} ${m.params.entry.url || ''}`);
        if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) logs.push(`HTTP ${m.params.response.status}: ${m.params.response.url}`);
        listeners.forEach((f) => f(m));
      };
      const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
      await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
      if (opts.width) await send('Emulation.setDeviceMetricsOverride', { width: opts.width, height: opts.height || 900, deviceScaleFactor: 1, mobile: false });
      if (opts.reducedMotion) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await send('Page.navigate', { url });
      const evalJs = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
      return {
        send, logs, eval: evalJs,
        async waitFor(expr, timeoutMs = 20000) {
          const t0 = Date.now();
          for (;;) { try { if (await evalJs(expr)) return true; } catch { /* page not ready */ } if (Date.now() - t0 > timeoutMs) return false; await sleep(150); }
        },
        async shot(file, { full = false } = {}) {
          if (!full) {
            const r = await send('Page.captureScreenshot', { format: 'png' });
            fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
            return file;
          }
          const vw = await evalJs('window.innerWidth');
          const vh = await evalJs('window.innerHeight');
          const h = await evalJs('Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight))');
          await send('Emulation.setDeviceMetricsOverride', { width: vw, height: Math.min(h, 16000), deviceScaleFactor: 1, mobile: false });
          await evalJs('window.scrollTo(0, 0)');
          await sleep(400);
          const r = await send('Page.captureScreenshot', { format: 'png' });
          fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
          await send('Emulation.setDeviceMetricsOverride', { width: vw, height: vh, deviceScaleFactor: 1, mobile: false });
          return file;
        },
        // Viewport screenshots while scrolling down the page: prefix-0.png, prefix-1.png, ...
        async segments(prefix, { max = 30, overlap = 60 } = {}) {
          const vh = await evalJs('window.innerHeight');
          const h = await evalJs('Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight))');
          const files = [];
          for (let i = 0, y = 0; i < max; i++) {
            await evalJs(`window.scrollTo({ top: ${y}, behavior: 'instant' })`);
            await sleep(250);
            const r = await send('Page.captureScreenshot', { format: 'png' });
            const f = `${prefix}-${i}.png`;
            fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
            files.push(f);
            if (y + vh >= h) break;
            y += vh - overlap;
          }
          return files;
        },
        async close() { try { await send('Page.close'); } catch { /* ignore */ } ws.close(); },
      };
    },
    async close() { proc.kill('SIGTERM'); await sleep(300); },
  };
}

module.exports = { openChrome, sleep };
