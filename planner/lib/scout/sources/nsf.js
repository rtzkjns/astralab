'use strict';
// NSF Award Search API: awards since 2024 for "microgravity". Titles starting "ISS:" are NSF-CASIS station awards.
// The API returns PI and program officer emails and phone numbers even when not asked: they are dropped here and never stored.
const H = require('./http');

const SAMPLE_FILE = 'scout_nsf.json';
const URL = 'https://api.nsf.gov/services/v1/awards.json?keyword=microgravity&dateStart=01/01/2024&printFields=id,title,awardeeName,awardeeCity,awardeeStateCode,piFirstName,piLastName,fundsObligatedAmt,startDate,expDate,abstractText';
const KEEP = ['id', 'title', 'awardeeName', 'awardeeCity', 'awardeeStateCode', 'piFirstName', 'piLastName', 'fundsObligatedAmt', 'startDate', 'expDate'];

function trimAward(a) {
  const o = {};
  for (const k of KEEP) o[k] = a[k] ?? null;
  o.title = H.scrubEmails(o.title || '');
  o.abstractText = H.scrubEmails(a.abstractText || '').slice(0, 4000);
  return o;
}
const trim = (raw) => ({ results: (raw?.response?.award || []).map(trimAward) });

async function getAwards(opts = {}) {
  let r;
  try {
    r = await H.cached({ key: 'nsf_awards', url: URL, trim, fetchImpl: opts.fetchImpl,
      sample: () => { try { const s = H.readSample(SAMPLE_FILE); return { saved_at: s.saved_at, value: s.value }; } catch { return null; } } });
  } catch (e) { r = { value: { results: [] }, fetched_at: null, sample: false, note: String(e.message) }; }
  return {
    awards: r.value.results || [],
    source: { id: 'nsf-awards', name: 'NSF Award Search', url: 'https://api.nsf.gov/services/v1/awards.json?keyword=microgravity&dateStart=01/01/2024', fetched_at: r.fetched_at, sample: r.sample,
      note: `Awards since 2024 for "microgravity"; contact fields are dropped. ${r.sample ? '(samples/' + SAMPLE_FILE + ') ' : ''}${r.note}` },
  };
}

const awardUrl = (id) => `https://www.nsf.gov/awardsearch/showAward?AWD_ID=${encodeURIComponent(id)}`;
module.exports = { getAwards, trim, trimAward, awardUrl, URL, SAMPLE_FILE };
