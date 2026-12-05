'use strict';
// Small shared helpers for the marketplace: deterministic hashing, rounding, dates, text cleaning.
const crypto = require('node:crypto');

/** Deterministic pseudo-random numbers in [0, 1) from a string id (same id, same numbers, every reload). */
function hashRand(id) {
  const h = crypto.createHash('sha256').update(String(id)).digest();
  return (i) => h[i % h.length] / 256;
}
const intIn = (u, lo, hi) => lo + Math.floor(u * (hi - lo + 1));
const round1k = (x) => Math.round(x / 1000) * 1000;
const DAY_MS = 86400e3;
const isoDay = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null);
const addDays = (iso, d) => { const t = Date.parse(iso); return Number.isFinite(t) ? isoDay(t + d * DAY_MS) : null; };

/** Plain text, no control characters or angle brackets, trimmed and length-limited. */
function cleanText(v, max) {
  if (v === undefined || v === null) return '';
  return String(v).replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

const ISO3 = { USA: 'US', CHN: 'CN', GUF: 'GF', NZL: 'NZ', SWE: 'SE', KOR: 'KR', IND: 'IN', OMN: 'OM', JPN: 'JP', KAZ: 'KZ', RUS: 'RU', FRA: 'FR', DEU: 'DE', GBR: 'GB', ITA: 'IT', AUS: 'AU', NOR: 'NO', ISR: 'IL', IRN: 'IR', PRK: 'KP', BRA: 'BR', CAN: 'CA', ESP: 'ES', PRT: 'PT', MHL: 'MH', KIR: 'KI' };
const iso2 = (c) => (!c ? null : c.length === 2 ? c.toUpperCase() : ISO3[c.toUpperCase()] || null);

module.exports = { hashRand, intIn, round1k, DAY_MS, isoDay, addDays, cleanText, iso2 };
