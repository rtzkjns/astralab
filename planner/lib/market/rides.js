'use strict';
// Rides: real upcoming launches (Launch Library 2, same 6 h cache as the engine) classified into bookable rides.
// Units, capacity and availability are illustrative and deterministic from a hash of the launch id.
// Prices come from the engine's catalog constants (lib/catalog.js) and are estimates.
const { load } = require('../source');
const { URL_LL2 } = require('../sources/launches');
const C = require('../catalog');
const W = require('../sources/weather');
const { hashRand, intIn, round1k, DAY_MS, iso2 } = require('./util');

// Catalog price constants (see lib/catalog.js platform "iss" cost basis and DATA_SOURCES.md).
const UPMASS_USD_PER_KG = 20000;    // NASA commercial ISS pricing as widely reported
const DOWNMASS_USD_PER_KG = 40000;
const CREW_HOUR_USD = 130000;
const RIDESHARE_USD_PER_KG = 7000;  // upper end of the SpaceX rideshare list price to SSO quoted in the catalog
const P_RETURN = C.platformById('orbital-return');
const P_NORETURN = C.platformById('orbital-no-return');
const P_SUB = C.platformById('suborbital');

const PROVIDER_COUNTRY = {
  SpaceX: 'US', 'Rocket Lab': 'US', 'Blue Origin': 'US', 'United Launch Alliance': 'US', 'Northrop Grumman': 'US', 'Firefly Aerospace': 'US',
  'Sierra Space': 'US', 'Astra Space': 'US', Arianespace: 'FR', 'Avio S.p.A': 'IT', 'Mitsubishi Heavy Industries': 'JP', 'Japan Aerospace Exploration Agency': 'JP',
  'Space One': 'JP', 'Indian Space Research Organization': 'IN', 'Skyroot Aerospace': 'IN', 'China Aerospace Science and Technology Corporation': 'CN',
  'Russian Federal Space Agency (ROSCOSMOS)': 'RU', 'European Space Agency': 'FR', Latitude: 'FR', 'Orienspace Technology': 'CN', 'i-Space': 'CN', 'Deep Blue Aerospace': 'CN',
};

const ISS_RE = /\b(CRS|SpX-\d+|Dragon|Cygnus|NG-\d+|Dream Chaser|HTV|HTV-X|Crew-\d+|Axiom|Ax-\d+|Starliner)\b/i;
const EXCLUDE_ISS_RE = /\b(Progress|Soyuz)\b/i;
const RIDESHARE_RE = /\b(Transporter|Bandwagon)\b/i;

/** Classify one raw Launch Library 2 launch. Returns { kind, vehicle_family } or null when it is not a ride. */
function classify(r) {
  const name = `${r.name || ''} ${r.mission?.name || ''}`;
  const orbit = r.mission?.orbit?.abbrev || null;
  const rocket = r.rocket?.configuration?.name || '';
  if (EXCLUDE_ISS_RE.test(name) || /soyuz/i.test(rocket)) return null;
  if (orbit === 'ISS' || ISS_RE.test(name)) {
    let craft = 'cargo-dragon';
    if (/Crew-\d+|Axiom|Ax-\d+/i.test(name)) craft = 'crew-dragon';
    else if (/Starliner/i.test(name)) craft = 'starliner';
    else if (/Cygnus|NG-\d+/i.test(name)) craft = 'cygnus';
    else if (/HTV/i.test(name)) craft = 'htv-x';
    else if (/Dream Chaser/i.test(name)) craft = 'dream-chaser';
    return { kind: 'iss', craft };
  }
  if (RIDESHARE_RE.test(name) || r.mission?.type === 'Dedicated Rideshare') return { kind: 'orbit', craft: 'rideshare' };
  if (/new shepard/i.test(`${rocket} ${r.name}`)) return { kind: 'suborbital', craft: 'new-shepard' };
  return null;
}

const RETURNS = {
  'cargo-dragon': [true, 'Cargo Dragon splashes down off California about 30 days after launch'],
  'crew-dragon': [true, 'Crew Dragon comes back with the crew; return mass for experiments is limited'],
  starliner: [true, 'Starliner lands under parachutes in the western US; return mass is limited'],
  'dream-chaser': [true, 'Dream Chaser lands on the runway at Kennedy Space Center'],
  cygnus: [false, 'Cygnus burns up on re-entry: no return, up-only or disposal'],
  'htv-x': [false, 'HTV-X burns up on re-entry: no return'],
  rideshare: [true, 'Return through a free-flyer operator: the capsule lands in Utah or South Australia weeks later; deploy-only slots do not return'],
  'new-shepard': [true, 'Same site: the capsule lands near the pad minutes after launch'],
};

function issUnits(c, u, returns) {
  const crew = c.craft === 'crew-dragon' || c.craft === 'starliner';
  const ret = returns ? ' Return downmass is priced in the trip fare.' : '';
  const units = [
    { type: 'locker', label: 'Middeck locker', cap: crew ? [2, 4] : [8, 16], kg: 5, crewH: 0, hand: 30,
      conditions: 'about 57 L and up to about 25 kg per locker, ambient 18-27 °C' },
    { type: 'powered-locker', label: 'Powered locker', cap: crew ? [0, 1] : [2, 6], kg: 5, crewH: 0.5, hand: 30,
      conditions: 'middeck locker with 28 V power and data during transit' },
    { type: 'cold-4', label: 'Cold stowage +4 °C', cap: crew ? [1, 2] : [3, 8], kg: 2, crewH: 0.25, hand: 2,
      conditions: 'refrigerated at about +4 °C, late load about 2 days before launch' },
    { type: 'cold-80', label: 'Cold stowage −80 °C', cap: crew ? [0, 1] : [2, 5], kg: 2, crewH: 0.5, hand: 2,
      conditions: 'frozen at about −80 °C, late load about 2 days before launch' },
    { type: '1u-box', label: '1U box (10 cm cube)', cap: crew ? [2, 6] : [10, 24], kg: 1, crewH: 0, hand: 30,
      conditions: '10 x 10 x 10 cm, up to about 1 kg, ambient' },
  ];
  return units.map((x, i) => {
    const price = round1k(x.kg * UPMASS_USD_PER_KG + x.crewH * CREW_HOUR_USD);
    const basis = `about ${x.kg} kg at the catalog upmass rate ($${UPMASS_USD_PER_KG.toLocaleString('en-US')}/kg)${x.crewH ? ` plus ${x.crewH} crew hour at about $${CREW_HOUR_USD.toLocaleString('en-US')}/h for handling` : ''}, estimate.${ret}`;
    return mkUnit(x, intIn(u(i), x.cap[0], x.cap[1]), u(i + 8), price, basis, i === 0);
  });
}

function orbitUnits(u) {
  const cap = P_RETURN.cost;
  const units = [
    { type: 'capsule-slot', label: `Return-capsule slot (up to ${cap.ref_mass_kg} kg)`, cap: [3, 10], hand: 60,
      conditions: `inside a free-flyer capsule, ${P_RETURN.payload_temp_c[0]}-${P_RETURN.payload_temp_c[1]} °C, lands in Utah or South Australia`,
      price: cap.ref_mass_kg * RIDESHARE_USD_PER_KG, basis: `rideshare share of ${cap.ref_mass_kg} kg at about $${RIDESHARE_USD_PER_KG.toLocaleString('en-US')}/kg (catalog rideshare rate), estimate. The capsule operator fee is priced as the stay.` },
    { type: 'deploy-slot', label: `Deploy-only slot (up to ${P_NORETURN.cost.ref_mass_kg} kg, no return)`, cap: [4, 12], hand: 60,
      conditions: 'hard-mounted on the rideshare dispenser, deployed into SSO, no return',
      price: P_NORETURN.cost.estimate, basis: `catalog estimate for a ${P_NORETURN.cost.ref_mass_kg} kg rideshare deployment including a small bus and integrator fees, estimate` },
  ];
  return units.map((x, i) => mkUnit(x, intIn(u(i), x.cap[0], x.cap[1]), u(i + 8), round1k(x.price), x.basis, i === 0));
}

function subUnits(u) {
  const x = { type: 'payload-locker', label: 'Payload locker', hand: 7, conditions: `up to about ${P_SUB.max_mass_kg} kg, ${P_SUB.payload_temp_c[0]}-${P_SUB.payload_temp_c[1]} °C, about 3 min of microgravity` };
  return [mkUnit(x, intIn(u(0), 6, 12), u(8), P_SUB.cost.estimate, `catalog estimate for a suborbital payload locker share (${P_SUB.cost.low.toLocaleString('en-US')}-${P_SUB.cost.high.toLocaleString('en-US')} USD band), estimate`, true)];
}

function mkUnit(x, capacity, uAvail, price, basis, main = false) {
  // availability: 15-85% of capacity left; about one secondary unit type in six is sold out (the main unit never is)
  const available = !main && uAvail < 0.16 ? 0 : Math.max(main ? 1 : 0, Math.min(capacity, Math.round(capacity * (0.15 + 0.7 * uAvail))));
  return { type: x.type, label: x.label, capacity, available: capacity ? available : 0, price_usd: price, price_basis: basis,
    handover_days_before: x.hand, conditions: x.conditions, estimate: true };
}

const DEST = {
  iss: (r) => ({ kind: 'iss', label: 'International Space Station', orbit: 'ISS' }),
  orbit: (r) => ({ kind: 'orbit', label: r.mission?.orbit?.name || 'Low Earth orbit', orbit: r.mission?.orbit?.abbrev || 'LEO' }),
  suborbital: () => ({ kind: 'suborbital', label: 'Suborbital, above the Karman line', orbit: 'Sub' }),
};

/** Build a Ride from one raw Launch Library 2 result. */
function buildRide(r) {
  const c = classify(r);
  const id = `ll2-${r.id}`;
  const lat = r.pad?.latitude != null ? Number(r.pad.latitude) : null, lon = r.pad?.longitude != null ? Number(r.pad.longitude) : null;
  const site = lat != null ? C.nearestSite(lat, lon, 25) : null;
  const locName = r.pad?.location?.name || '';
  const padCountry = iso2(r.pad?.country_code || r.pad?.location?.country_code);
  const provName = r.launch_service_provider?.name || 'Unknown provider';
  const ride = {
    id, ll2_id: r.id, mission: r.mission?.name || String(r.name || '').split('|').pop().trim(), mission_type: r.mission?.type || null,
    provider: { name: provName, country: PROVIDER_COUNTRY[provName] || padCountry, type: r.launch_service_provider?.type || null },
    vehicle: r.rocket?.configuration?.name || null,
    pad: { name: r.pad?.name || null, site: locName.split(',')[0] || null, city: site ? site.city : locName || null, country: padCountry, lat, lon },
    net: r.net, window_start: r.window_start || r.net, window_end: r.window_end || null,
    net_precision: r.net_precision?.name || null,
    status: { abbrev: r.status?.abbrev || null, name: r.status?.name || null },
    destination: c ? DEST[c.kind](r) : { kind: 'other', label: r.mission?.orbit?.name || 'Not offered for experiments', orbit: r.mission?.orbit?.abbrev || null },
    returns: false, return_note: null, bookable: !!c, units: [], from_price_usd: null, slots_left: 0, tags: [],
    weather: null, units_source: c ? 'illustrative' : null,
    ll2_url: r.url || null,
  };
  if (!c) { ride.return_note = 'No experiment slots on this launch in this demo.'; return ride; }
  const u = hashRand(r.id);
  const [returns, note] = RETURNS[c.craft];
  ride.returns = returns; ride.return_note = note; ride.craft = c.craft;
  ride.units = c.kind === 'iss' ? issUnits(c, u, returns) : c.kind === 'orbit' ? orbitUnits(u) : subUnits(u);
  const open = ride.units.filter((x) => x.available > 0);
  ride.slots_left = open.reduce((a, x) => a + x.available, 0);
  ride.from_price_usd = open.length ? Math.min(...open.map((x) => x.price_usd)) : null;
  const tags = [];
  if (returns) tags.push('returns');
  tags.push(c.kind === 'suborbital' ? 'sub' : c.kind);
  if (open.some((x) => x.type.startsWith('cold'))) tags.push('cold');
  if (c.craft === 'crew-dragon' || c.craft === 'starliner') tags.push('crew');
  ride.tags = tags;
  return ride;
}

// ---------- loading (no extra Launch Library 2 calls: same cache key, URL and TTL as lib/sources/launches.js) ----------

let memo = { key: null, rides: null, source: null };

async function loadRides() {
  const res = await load({
    id: 'launch-library-2', name: 'Launch Library 2 upcoming launches (The Space Devs)', url: URL_LL2,
    cacheKey: 'll2-upcoming', ttlMs: 6 * 3600e3, sampleFile: 'll2_upcoming_normal.json',
    validate: (d) => d && Array.isArray(d.results),
  });
  const key = `${res.source.fetched_at}|${res.source.sample}`;
  if (memo.key !== key) {
    const cutoff = Date.now() - DAY_MS;
    const rides = res.data.results
      .filter((r) => r.pad && r.pad.latitude != null && !['Success', 'Failure', 'Partial Failure'].includes(r.status?.abbrev))
      .map(buildRide)
      .filter((x) => !(Date.parse(x.net) < cutoff))
      .sort((a, b) => Date.parse(a.net) - Date.parse(b.net));
    memo = { key, rides, source: res.source };
  }
  const src = res.source;
  return { rides: memo.rides, source: { id: 'll2', name: src.name, url: src.url, fetched_at: src.fetched_at, sample: src.sample, note: src.note } };
}

// ---------- weather (near-term rides only, one cached forecast request per pad) ----------

function weatherSite(ride) {
  const lat = ride.pad.lat, lon = ride.pad.lon;
  const s = C.nearestSite(lat, lon, 25);
  return s || { id: `pad-${lat}-${lon}`, name: ride.pad.site || 'launch pad', city: ride.pad.city || ride.pad.site, lat, lon };
}
const near = (ride, days = 16) => { const t = Date.parse(ride.net); return Number.isFinite(t) && t - Date.now() <= days * DAY_MS && t >= Date.now() - 3600e3; };
const preciseEnough = (ride) => ['Minute', 'Second', 'Hour', 'Day'].includes(ride.net_precision) || ride.net_precision == null;

async function forecastFor(ride) {
  const f = await W.getForecast(weatherSite(ride));
  const ev = W.evaluateForecast(f.data, ride.net, 'rocket', 3);
  if (!ev) return null;
  return { ...ev, fetched_at: f.source.fetched_at, source_id: f.source.id, source_name: f.source.name, source_url: f.source.url, sample: f.source.sample };
}

/** Adds the short weather summary to near-term rides. Waits at most budgetMs; slow pads fill the cache for the next call. */
async function attachListWeather(rides, budgetMs = 2500) {
  const targets = rides.filter((r) => r.bookable && near(r) && preciseEnough(r));
  const byPad = new Map();
  for (const r of targets) {
    const k = `${r.pad.lat},${r.pad.lon}`;
    if (!byPad.has(k)) byPad.set(k, W.getForecast(weatherSite(r)).catch(() => null));
  }
  const timeout = new Promise((res) => setTimeout(() => res('timeout'), budgetMs).unref());
  const out = new Map();
  await Promise.race([Promise.all([...byPad.values()]), timeout]);
  for (const r of targets) {
    const p = byPad.get(`${r.pad.lat},${r.pad.lon}`);
    const settled = await Promise.race([p, Promise.resolve('pending')]);
    if (!settled || settled === 'pending') continue;
    const ev = W.evaluateForecast(settled.data, r.net, 'rocket', 3);
    if (ev) out.set(r.id, { go_probability: ev.go_probability, worst_factor: ev.worst_factor, mode: 'forecast', sample: settled.source.sample, source: 'Open-Meteo' });
  }
  return out;
}

// ---------- query ----------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function parseQuery(sp) {
  const dest = sp.get('dest') || 'all';
  if (!['iss', 'orbit', 'suborbital', 'all'].includes(dest)) return { error: 'dest must be iss, orbit, suborbital or all.' };
  const from = sp.get('from') || null, to = sp.get('to') || null;
  for (const [k, v] of [['from', from], ['to', to]]) if (v && (!DATE_RE.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z')))) return { error: `${k} must be a date in the form YYYY-MM-DD.` };
  let limit = 200;
  if (sp.get('limit') != null && sp.get('limit') !== '') {
    limit = Number(sp.get('limit'));
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) return { error: 'limit must be a whole number between 1 and 200.' };
  }
  const flag = (k) => ['1', 'true', 'yes'].includes(String(sp.get(k) || '').toLowerCase());
  return { value: { dest, from, to, limit, returns: flag('returns'), has_slots: flag('has_slots'), all: flag('all'), q: String(sp.get('q') || '').trim().toLowerCase().slice(0, 100) } };
}

function filterRides(rides, f) {
  return rides.filter((r) => {
    if (!f.all && !r.bookable) return false;
    if (f.dest !== 'all' && r.destination.kind !== f.dest) return false;
    if (f.returns && !r.returns) return false;
    if (f.has_slots && !(r.slots_left > 0)) return false;
    const day = String(r.net || '').slice(0, 10);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (f.q) {
      const hay = `${r.mission} ${r.provider.name} ${r.vehicle} ${r.pad.name} ${r.pad.site} ${r.pad.city} ${r.destination.label} ${r.mission_type}`.toLowerCase();
      if (!f.q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

async function listRides(sp) {
  const q = parseQuery(sp);
  if (q.error) return { error: q.error };
  const { rides, source } = await loadRides();
  const hits = filterRides(rides, q.value);
  const page = hits.slice(0, q.value.limit).map((r) => ({ ...r }));
  const wx = await attachListWeather(page);
  for (const r of page) r.weather = wx.get(r.id) || null;
  const sources = [source];
  if (wx.size) {
    const any = [...wx.values()][0];
    sources.push({ id: 'open-meteo-forecast', name: 'Open-Meteo forecast (launch weather within 16 days)', url: 'https://open-meteo.com/', fetched_at: null, sample: !!any.sample });
  }
  return { value: { updated_at: source.fetched_at, total: hits.length, sources, rides: page,
    note: 'Launches are real (Launch Library 2). Slots, capacity, availability and prices are illustrative estimates.' } };
}

async function findRide(id) {
  const { rides, source } = await loadRides();
  return { ride: rides.find((r) => r.id === id || r.ll2_id === id) || null, rides, source };
}

module.exports = { classify, buildRide, loadRides, listRides, attachListWeather, findRide, filterRides, parseQuery, forecastFor, weatherSite, near,
  UPMASS_USD_PER_KG, DOWNMASS_USD_PER_KG, CREW_HOUR_USD, RIDESHARE_USD_PER_KG };
