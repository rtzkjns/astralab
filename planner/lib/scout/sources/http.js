'use strict';
// Scout fetch helper: disk cache under data/cache/scout/ (12 h), 15 s timeout, generic User-Agent,
// at most 3 requests in parallel per source, saved-sample fallback (flagged) when offline or on failure.
// No personal email is ever sent: OpenAlex gets a mailto only when OA_SCOUT_MAILTO holds a generic address.
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, config } = require('../../env');

const UA = 'orbit-assay-scout (hackathon demo)';
const DIR = path.join(require('../../env').DATA_DIR, 'scout');
const SAMPLE_DIR = path.join(ROOT, 'samples');
const TTL_MS = 12 * 3600e3;
const TIMEOUT_MS = 15000;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** Removes anything that looks like an email address from free text. */
const scrubEmails = (s) => (typeof s === 'string' ? s.replace(EMAIL_RE, '[address removed]') : s);

function cacheFile(key) { return path.join(DIR, String(key).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120) + '.json'); }
function readCache(key, maxAgeMs) {
  try {
    const e = JSON.parse(fs.readFileSync(cacheFile(key), 'utf8'));
    if (Date.now() - Date.parse(e.saved_at) > maxAgeMs) return null;
    return e;
  } catch { return null; }
}
function writeCache(key, value) {
  const e = { saved_at: new Date().toISOString(), value };
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const f = cacheFile(key);
    fs.writeFileSync(f + '.tmp', JSON.stringify(e));
    fs.renameSync(f + '.tmp', f);
  } catch { /* best effort */ }
  return e;
}

let sampleMemo = new Map();
function readSample(file) {
  if (!sampleMemo.has(file)) sampleMemo.set(file, JSON.parse(fs.readFileSync(path.join(SAMPLE_DIR, file), 'utf8')));
  return sampleMemo.get(file);
}

async function fetchJson(url, { method = 'GET', body = null, fetchImpl = globalThis.fetch } = {}) {
  const headers = { 'User-Agent': UA, Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetchImpl(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

/** Runs async fns with at most `limit` in flight. */
async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const inflight = new Map();
const failures = new Map(); // key -> { at, msg }: back off 10 min after a failed live fetch
const RETRY_AFTER_MS = 10 * 60e3;
/**
 * Loads one cached request. opts: { key, url, method, body, trim(raw) -> value, sample() -> value|null, sampleNote }
 * Returns { value, fetched_at, sample, note }.
 */
async function cached(opts) {
  const { key, trim, sample } = opts;
  const fromSample = (why) => {
    const v = sample();
    if (v == null) throw new Error(`no saved sample for ${key} (${why})`);
    return { value: v.value, fetched_at: v.saved_at, sample: true, note: `Saved sample used because ${why}.` };
  };
  if (config().offline) return fromSample('offline mode is on (OA_OFFLINE=1)');
  const fresh = readCache(key, TTL_MS);
  if (fresh) return { value: fresh.value, fetched_at: fresh.saved_at, sample: false, note: 'Live data from the 12 h cache.' };
  if (inflight.has(key)) return inflight.get(key);
  const failedAt = failures.get(key);
  if (failedAt && Date.now() - failedAt.at < RETRY_AFTER_MS) {
    // a recent live fetch failed: do not hammer the API, serve the last copy or the sample until the back-off ends
    const stale = readCache(key, Infinity);
    if (stale) return { value: stale.value, fetched_at: stale.saved_at, sample: false, note: `Live fetch failed recently (${failedAt.msg}); using the last cached copy.` };
    return fromSample(`the live fetch failed recently (${failedAt.msg})`);
  }
  const p = (async () => {
    try {
      const go = () => fetchJson(opts.url, { method: opts.method, body: opts.body, fetchImpl: opts.fetchImpl });
      let raw;
      try { raw = await go(); } catch (e) {
        if (!/HTTP 429|HTTP 50[234]/.test(String(e && e.message))) throw e;
        await new Promise((r) => setTimeout(r, 1500 + Math.floor(Math.random() * 1000))); // one polite retry on rate limits
        raw = await go();
      }
      failures.delete(key);
      const e = writeCache(key, trim(raw));
      return { value: e.value, fetched_at: e.saved_at, sample: false, note: 'Live data.' };
    } catch (err) {
      const msg = err && err.name === 'TimeoutError' ? 'timed out after 15 s' : String((err && err.message) || err);
      failures.set(key, { at: Date.now(), msg });
      const stale = readCache(key, Infinity);
      if (stale) return { value: stale.value, fetched_at: stale.saved_at, sample: false, note: `Live fetch failed (${msg}); using the last cached copy.` };
      return fromSample(`the live fetch failed (${msg})`);
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

module.exports = { UA, DIR, TTL_MS, TIMEOUT_MS, EMAIL_RE, scrubEmails, cached, pool, fetchJson, readSample, readCache, writeCache };
