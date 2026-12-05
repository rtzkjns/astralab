'use strict';
// Launch Library 2 upcoming launches (anonymous: ~15 requests/hour, so cached on disk for 6 h).
const { load } = require('../source');

const URL_LL2 = 'https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=100&mode=normal';

function normalize(r) {
  return {
    id: r.id, name: r.name,
    mission_name: r.mission?.name || r.name?.split('|').pop().trim() || null,
    mission_type: r.mission?.type || null,
    orbit: r.mission?.orbit?.abbrev || null,
    rocket: r.rocket?.configuration?.name || null,
    status: r.status?.abbrev || null,
    net: r.net, window_start: r.window_start || r.net, window_end: r.window_end || null,
    net_precision: r.net_precision?.name || null, net_precision_abbrev: r.net_precision?.abbrev || null,
    pad_name: r.pad?.name || null, pad_location: r.pad?.location?.name || null,
    lat: r.pad?.latitude != null ? Number(r.pad.latitude) : null, lon: r.pad?.longitude != null ? Number(r.pad.longitude) : null,
    provider: r.launch_service_provider?.name || null,
  };
}

async function getUpcoming() {
  const res = await load({
    id: 'launch-library-2', name: 'Launch Library 2 upcoming launches (The Space Devs)', url: URL_LL2,
    cacheKey: 'll2-upcoming', ttlMs: 6 * 3600e3, sampleFile: 'll2_upcoming_normal.json',
    validate: (d) => d && Array.isArray(d.results),
  });
  const launches = res.data.results.map(normalize).filter((l) => l.lat != null && l.lon != null && !['Success', 'Failure', 'Partial Failure'].includes(l.status));
  return { launches, source: res.source };
}

const ISS_RE = /\b(CRS|Cygnus|NG-\d+|Dragon|Crew-\d+|Axiom|Ax-\d+|Starliner|HTV|Dream Chaser)\b/i;
const RIDESHARE_RE = /\b(Transporter|Bandwagon)\b/i;

/** Does a launch fit a platform? Returns a short reason string or null. */
function matchReason(l, platformId) {
  const name = `${l.mission_name || ''} ${l.name || ''}`;
  const rideshare = RIDESHARE_RE.test(name) || l.mission_type === 'Dedicated Rideshare';
  switch (platformId) {
    case 'iss':
      if (l.orbit === 'ISS') return 'ISS mission (orbit ISS)';
      if (ISS_RE.test(name)) return 'ISS crew or cargo mission';
      return null;
    case 'orbital-return':
      return rideshare ? 'rideshare that can carry a free-flyer with a return capsule' : null;
    case 'orbital-no-return':
      if (rideshare) return 'rideshare deployment';
      if (/electron/i.test(l.rocket || '') && l.orbit && l.orbit !== 'Sub' && !/HASTE/i.test(l.name || '')) return 'Electron launch (secondary slot not confirmed)';
      return null;
    case 'suborbital':
      return /new shepard/i.test(`${l.rocket} ${l.name}`) ? 'New Shepard flight' : null;
    default:
      return null;
  }
}

/** Plain words for a coarse Launch Library 2 date precision ("Quarter 1" -> "quarter"), or null for a day or better. */
function coarsePrecision(name) {
  const p = String(name || '').toLowerCase();
  if (p.startsWith('quarter')) return 'quarter';
  if (p.includes('half')) return 'half year';
  if (p === 'fiscal year') return 'year';
  return ['week', 'month', 'year'].includes(p) ? p : null;
}

function matchLaunches(launches, platformId) {
  return launches.map((l) => ({ launch: l, reason: matchReason(l, platformId) })).filter((m) => m.reason);
}

module.exports = { getUpcoming, normalize, matchReason, matchLaunches, coarsePrecision, URL_LL2 };
