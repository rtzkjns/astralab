'use strict';
// Memory + disk cache under data/cache with TTL, plus in-flight de-duplication.
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('./env');

const DIR = path.join(ROOT, 'data', 'cache');
const mem = new Map();
const inflight = new Map();

function fileFor(key) {
  const safe = String(key).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 180);
  return path.join(DIR, safe + '.json');
}

// Returns { value, saved_at } or null. maxAgeMs = Infinity returns stale entries too.
function get(key, maxAgeMs) {
  let entry = mem.get(key);
  if (!entry) {
    try { entry = JSON.parse(fs.readFileSync(fileFor(key), 'utf8')); mem.set(key, entry); } catch { entry = null; }
  }
  if (!entry) return null;
  if (Date.now() - Date.parse(entry.saved_at) > maxAgeMs) return null;
  return entry;
}

function set(key, value) {
  const entry = { saved_at: new Date().toISOString(), value };
  mem.set(key, entry);
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const f = fileFor(key);
    fs.writeFileSync(f + '.tmp', JSON.stringify(entry));
    fs.renameSync(f + '.tmp', f);
  } catch { /* disk cache is best effort */ }
  return entry;
}

// Runs fn once per key at a time; concurrent callers share the same promise.
function once(key, fn) {
  if (inflight.has(key)) return inflight.get(key);
  const p = Promise.resolve().then(fn).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

module.exports = { get, set, once, DIR };
