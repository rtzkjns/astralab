'use strict';
// Shared fetch-with-cache-and-sample-fallback used by every data source.
const fs = require('node:fs');
const path = require('node:path');
const cache = require('./cache');
const { config, ROOT } = require('./env');

const UA = 'orbit-assay-planner (hackathon demo)';
const SAMPLE_DIR = path.join(ROOT, 'samples');
const SAMPLE_TIME = '2026-12-05T05:52:00.000Z'; // samples saved 2026-12-05 14:52 JST

async function fetchRaw(url, { timeoutMs = 12000, text = false, fetchImpl = globalThis.fetch } = {}) {
  const res = await fetchImpl(url, { headers: { 'User-Agent': UA, Accept: text ? 'text/plain' : 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return text ? res.text() : res.json();
}

function readSample(file, text) {
  const raw = fs.readFileSync(path.join(SAMPLE_DIR, file), 'utf8');
  return text ? raw : JSON.parse(raw);
}

/**
 * Load one source. opts: { id, name, url, cacheKey, ttlMs, sampleFile, text, validate, sampleNote }
 * Returns { data, source } where source = { id, name, url, fetched_at, sample, note }.
 * Order: offline -> sample; fresh cache; live fetch; stale cache; sample.
 */
async function load(opts) {
  const { id, name, url, ttlMs, sampleFile, text = false, validate } = opts;
  const cacheKey = opts.cacheKey || id;
  const base = { id, name, url };
  const sampleResult = (why) => {
    if (!sampleFile) throw new Error(`${name} unavailable: ${why}`);
    return {
      data: readSample(sampleFile, text),
      source: { ...base, fetched_at: SAMPLE_TIME, sample: true, note: `Saved sample (samples/${sampleFile}, 2026-12-05 14:52 JST) used because ${why}.${opts.sampleNote ? ' ' + opts.sampleNote : ''}` },
    };
  };
  if (config().offline) return sampleResult('offline mode is on (OA_OFFLINE=1)');
  const fresh = cache.get(cacheKey, ttlMs);
  if (fresh) return { data: fresh.value, source: { ...base, fetched_at: fresh.saved_at, sample: false, note: 'Live data from the local cache.' } };
  return cache.once(cacheKey, async () => {
    try {
      let data;
      try { data = await fetchRaw(url, { text }); } catch (e) {
        if (!/HTTP 429|HTTP 50[234]/.test(String(e && e.message))) throw e;
        await new Promise((r) => setTimeout(r, 1500)); // one polite retry on rate limit or gateway errors
        data = await fetchRaw(url, { text });
      }
      if (validate && !validate(data)) throw new Error('unexpected response shape');
      const entry = cache.set(cacheKey, data);
      return { data, source: { ...base, fetched_at: entry.saved_at, sample: false, note: 'Live data.' } };
    } catch (err) {
      const msg = err && err.name === 'TimeoutError' ? 'timed out after 12 s' : String(err && err.message || err);
      const stale = cache.get(cacheKey, Infinity);
      if (stale) return { data: stale.value, source: { ...base, fetched_at: stale.saved_at, sample: false, note: `Live fetch failed (${msg}); using the last cached live copy.` } };
      return sampleResult(`the live fetch failed (${msg})`);
    }
  });
}

module.exports = { load, fetchRaw, readSample, UA, SAMPLE_TIME };
