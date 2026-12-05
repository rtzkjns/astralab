'use strict';
// Marketplace API routes: rides, labs, matches, bookings, host. Mounted by server.js; returns false when no route matched.
const R = require('./rides');
const L = require('./labs');
const M = require('./matches');
const B = require('./bookings');
const W = require('../sources/weather');
const P = require('../physics');
const C = require('../catalog');
const { getSpaceWeather, spaceWeatherAt } = require('../sources/spaceweather');
const { getIss } = require('../sources/tle');
const plan = require('../plan');

const withTimeout = (p, ms, fallback = null) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms).unref())]);
const reaches = (lab, ride) => ride.bookable && lab.reached_by.includes(ride.destination.kind);

function nextRideFor(lab, rides) {
  const cands = rides.filter((r) => reaches(lab, r));
  return cands.find((r) => r.slots_left > 0) || cands[0] || null;
}
function labWithNext(lab, rides) { return { ...lab, next_ride: nextRideFor(lab, rides) }; }

async function rideDetail(ride, rides) {
  const now = Date.now();
  const t = Date.parse(ride.net);
  let weather = null;
  {
    const site = R.weatherSite(ride);
    weather = await withTimeout((async () => {
      try {
        if (t - now <= 15 * 86400e3 && t >= now - 3600e3) { const f = await R.forecastFor(ride); if (f) return f; }
        const clim = await W.getClimatology(site, new Date(t).getUTCMonth() + 1, new Date(now));
        const ev = W.evaluateClimatology(clim.days, 'rocket');
        return ev ? { ...ev, fetched_at: clim.source.fetched_at, source_id: clim.source.id, source_name: clim.source.name, source_url: clim.source.url, sample: clim.source.sample } : null;
      } catch { return null; }
    })(), 6000);
  }
  let space_weather = null;
  try {
    const sw = await withTimeout(getSpaceWeather(), 6000);
    if (sw) {
      const s = spaceWeatherAt(sw, ride.net, now);
      space_weather = { ...s, source: 'NOAA SWPC', sample: !!sw.now.sample };
    }
  } catch { /* leave null */ }
  let trajectory = null;
  if (ride.destination.kind === 'iss') {
    const tle = await withTimeout(getIss().catch(() => null), 4000);
    const iss = tle && tle.iss;
    trajectory = { inclination_deg: iss ? iss.inclination_deg : 51.64, altitude_km: iss ? iss.altitude_km : 417, basis: iss ? `ISS orbit from CelesTrak GP elements${tle.source.sample ? ' (saved sample)' : ''}` : 'nominal ISS orbit' };
  } else if (ride.destination.kind === 'orbit') {
    const alt = C.platformById('orbital-return').altitude_km;
    const sso = ['SSO', 'PO'].includes(ride.destination.orbit);
    trajectory = { inclination_deg: sso ? +P.ssoInclinationDeg(alt).toFixed(2) : null, altitude_km: alt, basis: sso ? 'sun-synchronous orbit at the catalog free-flyer altitude (estimate)' : 'catalog rideshare altitude (estimate)' };
  } else if (ride.destination.kind === 'suborbital') {
    trajectory = { inclination_deg: null, altitude_km: C.platformById('suborbital').apogee_km, basis: 'catalog apogee (estimate)' };
  }
  const stays = L.LABS.filter((l) => reaches(l, ride)).map(L.labSummary);
  const similar = rides.filter((r) => r.id !== ride.id && r.bookable && r.destination.kind === ride.destination.kind).slice(0, 4);
  return { ride, weather, space_weather, stays, trajectory, similar };
}

function hostView(sp, rides) {
  const all = B.list();
  const live = (b) => !['declined', 'cancelled'].includes(b.status);
  const providers = [...new Set([...rides.filter((r) => r.bookable).map((r) => r.provider.name), ...all.map((b) => b.host.name)])];
  const asked = String(sp.get('provider') || '').slice(0, 120);
  const waiting = all.find((b) => b.status === 'requested');
  const provider = providers.includes(asked) ? asked : waiting ? waiting.host.name : providers[0] || null;
  const mine = all.filter((b) => b.host.name === provider);
  const theirRides = rides.filter((r) => r.bookable && r.provider.name === provider).map((r) => {
    const cap = r.units.reduce((a, u) => a + u.capacity, 0);
    const viaBookings = mine.filter((b) => live(b) && b.match.ride && b.match.ride.id === r.id).reduce((a, b) => a + (b.match.units?.count || 1), 0);
    const booked = Math.min(cap, cap - r.slots_left + viaBookings);
    return { ...r, booked_units: booked, fill: cap ? +(booked / cap).toFixed(2) : 0 };
  });
  const earned = mine.filter((b) => B.ORDER.indexOf(b.status) >= 1).reduce((a, b) => a + (b.match.fare.total_usd - b.match.fare.fee_usd), 0);
  return { providers, provider, rides: theirRides, requests: mine, earnings_usd: earned, estimate: true,
    note: 'Illustrative: fill mixes a deterministic demo baseline with bookings made here. Providers shown are not partners.' };
}

/** Returns true when a marketplace route handled the request. */
async function handle(req, res, url, { sendJson, fail, readBody }) {
  const p = url.pathname, m = req.method, sp = url.searchParams;
  const getOnly = () => (m !== 'GET' && m !== 'HEAD' ? (fail(res, 405, 'Use GET.', req), false) : true);

  if (p === '/api/rides') {
    if (!getOnly()) return true;
    const out = await R.listRides(sp);
    if (out.error) return fail(res, 400, out.error, req), true;
    return sendJson(res, 200, out.value, req), true;
  }
  let mm = p.match(/^\/api\/rides\/([^/]+)$/);
  if (mm) {
    if (!getOnly()) return true;
    const id = decodeURIComponent(mm[1]);
    if (!/^(ll2-)?[0-9a-f-]{36}$/.test(id)) return fail(res, 404, 'No ride with that id.', req), true;
    const { ride, rides } = await R.findRide(id);
    if (!ride) return fail(res, 404, 'No ride with that id.', req), true;
    return sendJson(res, 200, await rideDetail(ride, rides), req), true;
  }
  if (p === '/api/labs') {
    if (!getOnly()) return true;
    const kind = sp.get('kind');
    if (kind && !L.KINDS.includes(kind)) return fail(res, 400, `kind must be one of ${L.KINDS.join(', ')}.`, req), true;
    const { rides } = await R.loadRides();
    return sendJson(res, 200, { labs: L.LABS.filter((l) => !kind || l.kind === kind).map((l) => labWithNext(l, rides)),
      note: 'Facts are public descriptions; hosts are generic labels; prices are estimates; no ratings or reviews.' }, req), true;
  }
  mm = p.match(/^\/api\/labs\/([^/]+)$/);
  if (mm) {
    if (!getOnly()) return true;
    const lab = L.labById(decodeURIComponent(mm[1]));
    if (!lab) return fail(res, 404, 'No lab with that id.', req), true;
    const { rides } = await R.loadRides();
    return sendJson(res, 200, { lab: labWithNext(lab, rides), rides: rides.filter((r) => reaches(lab, r)).slice(0, 8) }, req), true;
  }
  mm = p.match(/^\/api\/plan\/([^/]+)\/matches$/);
  if (mm) {
    if (!getOnly()) return true;
    const lab = sp.get('lab');
    const out = await M.buildMatches(plan.getPlan(mm[1]), lab && L.labById(lab) ? lab : null);
    if (out.error) return fail(res, out.status, out.error, req), true;
    return sendJson(res, 200, out.value, req), true;
  }
  if (p === '/api/bookings') {
    if (m === 'GET' || m === 'HEAD') return sendJson(res, 200, { bookings: B.list() }, req), true;
    if (m !== 'POST') return fail(res, 405, 'Use GET or POST.', req), true;
    let body;
    try { body = JSON.parse(await readBody(req, 16 * 1024) || 'null'); } catch (e) { return fail(res, e.status || 400, e.status ? e.message : 'The request body is not valid JSON.', req), true; }
    const out = await B.create(body, { getPlan: plan.getPlan, matchesFor: (pl, stay) => M.buildMatches(pl, stay) });
    if (out.error) return fail(res, out.status, out.error, req), true;
    return sendJson(res, 201, out.value, req), true;
  }
  mm = p.match(/^\/api\/bookings\/([^/]+)$/);
  if (mm) {
    if (!getOnly()) return true;
    const b = B.load(mm[1]);
    if (!b) return fail(res, 404, 'No booking with that id.', req), true;
    return sendJson(res, 200, b, req), true;
  }
  mm = p.match(/^\/api\/bookings\/([^/]+)\/action$/);
  if (mm) {
    if (m !== 'POST') return fail(res, 405, 'Use POST.', req), true;
    if (!B.ID_RE.test(mm[1])) return fail(res, 404, 'No booking with that id.', req), true;
    let body;
    try { body = JSON.parse(await readBody(req, 4 * 1024) || 'null'); } catch (e) { return fail(res, e.status || 400, e.status ? e.message : 'The request body is not valid JSON.', req), true; }
    const out = B.act(mm[1], body);
    if (out.error) return fail(res, out.status, out.error, req), true;
    return sendJson(res, 200, out.value, req), true;
  }
  if (p === '/api/host') {
    if (!getOnly()) return true;
    const { rides } = await R.loadRides();
    return sendJson(res, 200, hostView(sp, rides), req), true;
  }
  return false;
}

module.exports = { handle, rideDetail, hostView };
