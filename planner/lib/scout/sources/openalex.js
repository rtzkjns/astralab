'use strict';
// OpenAlex works (free, no key): papers since 2025 on simulated microgravity and microgravity research topics.
// Each response is trimmed to the fields Scout uses (no raw affiliation strings, no ORCID, no contact details).
const H = require('./http');

const SAMPLE_FILE = 'scout_openalex.json';
const SELECT = 'id,doi,title,publication_date,authorships,cited_by_count,abstract_inverted_index,primary_location,topics';
const QUERIES = [
  'simulated microgravity', 'clinostat', 'random positioning machine', 'microgravity crystallization',
  'microgravity two-phase flow', 'microgravity organoid', 'microgravity bone loss', 'microgravity solidification',
];
const FROM = '2025-01-01';

function urlFor(q) {
  const mailto = (process.env.OA_SCOUT_MAILTO || '').trim();
  // only a generic team address may be configured here, never a personal one
  const m = mailto && /^(team|info|hello|contact|scout|ops)@/i.test(mailto) ? `&mailto=${encodeURIComponent(mailto)}` : '';
  return `https://api.openalex.org/works?search=${encodeURIComponent(q)}&filter=from_publication_date:${FROM}&per-page=25&select=${SELECT}${m}`;
}

function trimWork(w) {
  return {
    id: w.id, doi: w.doi || null, title: H.scrubEmails(w.title || ''), publication_date: w.publication_date || null, cited_by_count: w.cited_by_count || 0,
    authorships: (w.authorships || []).map((a) => ({
      author_position: a.author_position, is_corresponding: !!a.is_corresponding,
      author: { id: a.author?.id || null, display_name: a.author?.display_name || null },
      institutions: (a.institutions || []).slice(0, 2).map((i) => ({ id: i.id || null, display_name: i.display_name || null, country_code: i.country_code || null })),
    })),
    abstract_inverted_index: w.abstract_inverted_index || null,
    primary_location: { landing_page_url: w.primary_location?.landing_page_url || null, source: { display_name: w.primary_location?.source?.display_name || null } },
    topics: (w.topics || []).slice(0, 3).map((t) => ({ display_name: t.display_name, field: t.field?.display_name || null })),
  };
}
const trim = (raw) => ({ count: raw?.meta?.count ?? null, results: (raw?.results || []).map(trimWork) });

/** Rebuilds plain abstract text from OpenAlex's abstract_inverted_index. */
function rebuildAbstract(inv) {
  if (!inv || typeof inv !== 'object') return '';
  const words = [];
  for (const [w, positions] of Object.entries(inv)) for (const p of positions) words[p] = w;
  return H.scrubEmails(words.filter((x) => x !== undefined).join(' '));
}

function sampleFor(q) {
  try {
    const s = H.readSample(SAMPLE_FILE);
    const e = s.queries.find((x) => x.query === q);
    return e ? { saved_at: s.saved_at, value: e.value } : null;
  } catch { return null; }
}

/** Returns { works: [work + { query }], source }. */
async function getWorks(opts = {}) {
  const res = await H.pool(QUERIES, 2, (q) => H.cached({ key: `openalex_${q}`, url: urlFor(q), trim, sample: () => sampleFor(q), fetchImpl: opts.fetchImpl })
    .catch((e) => ({ value: { results: [] }, fetched_at: null, sample: false, note: String(e.message), failed: true })));
  const works = [];
  res.forEach((r, i) => { for (const w of r.value.results || []) works.push({ ...w, query: QUERIES[i] }); });
  const anySample = res.some((r) => r.sample);
  const times = res.map((r) => r.fetched_at).filter(Boolean).sort();
  return {
    works,
    source: { id: 'openalex', name: 'OpenAlex works', url: 'https://api.openalex.org/works', fetched_at: times[0] || null, sample: anySample,
      note: `${QUERIES.length} searches since ${FROM} (${QUERIES.join('; ')}). ${anySample ? 'Saved sample (samples/' + SAMPLE_FILE + ') used for at least one search: ' + (res.find((r) => r.sample) || {}).note : res[0].note}` },
  };
}

module.exports = { getWorks, trim, trimWork, rebuildAbstract, urlFor, QUERIES, SAMPLE_FILE };
