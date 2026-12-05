'use strict';
// CelesTrak GP elements for the ISS: altitude from mean motion, inclination.
const { load } = require('../source');
const { altitudeFromMeanMotion, orbitPeriodMin } = require('../physics');

const URL_ISS = 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json';

function parseGp(rows) {
  const r = Array.isArray(rows) ? rows[0] : rows;
  if (!r || !r.MEAN_MOTION) return null;
  const alt = altitudeFromMeanMotion(Number(r.MEAN_MOTION));
  return {
    name: r.OBJECT_NAME, epoch: r.EPOCH.endsWith('Z') ? r.EPOCH : r.EPOCH + 'Z', mean_motion_rev_day: Number(r.MEAN_MOTION),
    inclination_deg: +Number(r.INCLINATION).toFixed(2), eccentricity: Number(r.ECCENTRICITY),
    altitude_km: +alt.toFixed(1), period_min: +orbitPeriodMin(alt).toFixed(2),
  };
}

async function getIss() {
  const res = await load({
    id: 'celestrak-iss', name: 'CelesTrak GP elements, ISS (NORAD 25544)', url: URL_ISS, cacheKey: 'celestrak-iss',
    ttlMs: 2 * 3600e3, sampleFile: 'celestrak_iss_gp.json', validate: (d) => Array.isArray(d) && d[0] && d[0].MEAN_MOTION,
  });
  return { iss: parseGp(res.data), source: res.source };
}

module.exports = { getIss, parseGp, URL_ISS };
