'use strict';
// Tiny .env loader. Existing process.env values win over the file.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
// Writable data (caches, plans, bookings). Vercel only allows writes under /tmp.
const DATA_DIR = process.env.OA_DATA_DIR || (process.env.VERCEL ? '/tmp/oa-data' : path.join(ROOT, 'data', 'cache'));
let loaded = false;

function loadEnv(file = path.join(ROOT, '.env')) {
  if (loaded) return;
  loaded = true;
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    else val = val.replace(/\s+#.*$/, '');
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}

function config() {
  loadEnv();
  const key = (process.env.OPENAI_API_KEY || '').trim();
  return {
    root: ROOT,
    port: Number(process.env.PORT) || 8787,
    offline: ['1', 'true', 'yes'].includes(String(process.env.OA_OFFLINE || '').toLowerCase()),
    hasKey: key.length > 0,
    model: (process.env.OPENAI_MODEL || '').trim() || 'gpt-4.1-mini',
  };
}

// The key is only read here, at call time, and never stored on shared objects.
function apiKey() { loadEnv(); return (process.env.OPENAI_API_KEY || '').trim(); }

module.exports = { loadEnv, config, apiKey, ROOT, DATA_DIR };
