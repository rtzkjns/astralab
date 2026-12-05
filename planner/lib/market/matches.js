'use strict';
// Matches: a finished plan's engine options mapped to marketplace trips (ride + stay + return, one fare, one ETA).
const { labSummary, stayForPlatform } = require('./labs');
const R = require('./rides');
const { round1k, isoDay } = require('./util');

const FEE_RATE = 0.12;
const flownMassKg = (spec) => (Number(spec?.sample?.mass_g) || 100) / 1000 * 3 + 0.5; // same as lib/engine.js

function pickIssUnit(spec, kg) {
  const tmax = spec?.sample?.temp_max_c, vol = Number(spec?.sample?.volume_cm3) || 0;
  if (tmax != null && tmax <= -40) return 'cold-80';
  if (tmax != null && tmax <= 8) return 'cold-4';
  if ((spec?.needs?.power_w || 0) > 0) return 'powered-locker';
  if (kg <= 1 && vol <= 1000) return '1u-box';
  return 'locker';
}

function findEngineRide(option, rides) {
  if (option.launch.date_source !== 'launch-library-2') return null;
  const t = Date.parse(option.launch.window_start);
  return rides.find((r) => r.mission === option.launch.mission && Math.abs(Date.parse(r.window_start) - t) < 60e3)
    || rides.find((r) => r.mission === option.launch.mission) || null;
}

const RETURN_KIND = { ocean: 'splashdown', land: 'land', airfield: 'same-site', 'same-site': 'same-site', none: 'none' };

function buildMatch(plan, option, rides, preferLab) {
  const spec = plan.result.spec;
  const kind = option.platform.kind;
  const ride = findEngineRide(option, rides);
  const stay = stayForPlatform(kind, spec, preferLab);
  const kg = flownMassKg(spec);
  const cost = option.cost || {};
  const base = cost.estimate_usd || 0;

  // units
  let units = { type: 'campaign-share', count: 1 };
  if (kind === 'iss') units = { type: pickIssUnit(spec, kg), count: 1 };
  else if (kind === 'orbital-return') units = { type: 'capsule-slot', count: Math.max(1, Math.ceil(kg / 2)) };
  else if (kind === 'orbital-no-return') units = { type: 'deploy-slot', count: 1 };
  else if (kind === 'suborbital') units = { type: 'payload-locker', count: 1 };
  let unit = ride ? ride.units.find((u) => u.type === units.type) : null;
  if (ride && (!unit || unit.available < 1)) {
    // the preferred unit is sold out on this ride (illustrative availability): fall back to the ride's main unit, which always has one left
    const main = ride.units.find((u) => u.available > 0);
    if (main) { units.note = `${unit ? unit.label : units.type} is sold out on this ride; using ${main.label}.`; unit = main; units.type = main.type; }
  }
  if (unit) units.label = unit.label;

  // fare components (catalog constants; see DATA_SOURCES.md, Marketplace)
  let rideUsd = 0, stayUsd = 0, returnUsd = 0, basis;
  if (kind === 'iss') {
    rideUsd = unit ? unit.price_usd * units.count : round1k(kg * R.UPMASS_USD_PER_KG);
    returnUsd = option.platform && option.landing && option.landing.kind !== 'none' && (!ride || ride.returns) ? round1k(kg * R.DOWNMASS_USD_PER_KG) : 0;
    stayUsd = stay.price.usd;
    basis = `Ride: ${unit ? `${units.count} x ${unit.label} at the ride's unit price` : `about ${kg.toFixed(2)} kg flown (sample plus cartridge) at $${R.UPMASS_USD_PER_KG.toLocaleString('en-US')}/kg upmass`}. Stay: ${stay.name}, ${stay.price.basis} Return: ${returnUsd ? `about ${kg.toFixed(2)} kg at $${R.DOWNMASS_USD_PER_KG.toLocaleString('en-US')}/kg downmass` : 'none'}.`;
  } else if (kind === 'orbital-return') {
    rideUsd = unit ? unit.price_usd * units.count : round1k(units.count * 2 * R.RIDESHARE_USD_PER_KG);
    stayUsd = base;
    basis = `Ride: ${units.count} return-capsule slot(s) at the catalog rideshare rate. Stay and return: the engine's capsule operator estimate (${cost.basis || 'catalog estimate'}); landing is included.`;
  } else if (kind === 'orbital-no-return') {
    rideUsd = base;
    basis = `Ride: the engine's rideshare deployment estimate (${cost.basis || 'catalog estimate'}). No stay fee and no return.`;
  } else if (kind === 'suborbital') {
    rideUsd = base;
    basis = `Ride: the engine's suborbital locker estimate (${cost.basis || 'catalog estimate'}); the capsule lands on site.`;
  } else {
    stayUsd = base;
    basis = `Stay: the engine's campaign estimate for ${stay.name} (${cost.basis || 'catalog estimate'}); the flight or drop is part of the campaign.`;
  }
  const sub = rideUsd + stayUsd + returnUsd;
  const fee = round1k(sub * FEE_RATE);
  const total = sub + fee;
  const lowR = base ? cost.low_usd / base : 0.7, highR = base ? cost.high_usd / base : 1.6;
  const fare = { ride_usd: rideUsd, stay_usd: stayUsd, return_usd: returnUsd, fee_usd: fee, total_usd: total,
    low_usd: round1k(total * lowR), high_usd: round1k(total * highR), fee_rate: FEE_RATE,
    basis: `${basis} Platform fee: 12% of ride, stay and return. The range scales the total by the engine's cost band. All prices are estimates.`, estimate: true };

  // ETA from the option timeline
  const L = Date.parse(option.launch.window_start);
  const at = (phase) => { const e = (option.timeline || []).find((x) => x.phase === phase); return e ? isoDay(L + e.t_s * 1000) : null; };
  const integ = (option.timeline || []).filter((x) => x.t_s < 0).sort((a, b) => a.t_s - b.t_s)[0];
  const handover = unit ? isoDay(L - unit.handover_days_before * 86400e3) : isoDay(L + (integ ? integ.t_s * 1000 : 0));
  const eta = { handover, launch: isoDay(L), stay_start: at('experiment-start') || isoDay(L), stay_end: at('experiment-end') || isoDay(L),
    back_in_lab: at('sample-to-lab'), launch_estimate: option.launch.date_source !== 'launch-library-2', date_source: option.launch.date_source,
    net_precision: option.launch.net_precision || null };

  const checks = option.checks || [];
  const fit = { passed: checks.filter((c) => c.status === 'pass').length, total: checks.length || 14,
    failed: checks.filter((c) => c.status === 'fail').map((c) => c.id), warn: checks.filter((c) => c.status === 'warn').map((c) => c.id) };
  const land = option.landing || {};
  return {
    option_id: option.id, rank: option.rank,
    headline: (option.ai && option.ai.headline) || `${option.platform.name} from ${option.launch.city}`,
    platform: { id: option.platform.id, name: option.platform.name, kind },
    fit, ride: ride ? summarizeRide(ride) : null, on_demand: option.launch.date_source === 'on-demand',
    launch: { site_name: option.launch.site_name, city: option.launch.city, country: option.launch.country, vehicle: option.launch.vehicle, mission: option.launch.mission, window_start: option.launch.window_start, date_source: option.launch.date_source },
    stay: labSummary(stay),
    return: { kind: RETURN_KIND[land.kind] || 'none', place: land.name || null, lat: land.lat ?? null, lon: land.lon ?? null },
    eta, units, fare, score: option.score, shown_despite_failures: !!option.shown_despite_failures,
    trip_url: `trip.html?plan=${plan.plan_id}&option=${option.id}`, report_url: `report.html?plan=${plan.plan_id}`,
  };
}

const summarizeRide = (r) => ({ ...r });

/** Returns { error, status } or { value: { plan_id, warnings, matches } }. */
async function buildMatches(plan, preferLab) {
  if (!plan) return { status: 404, error: 'No plan with that id.' };
  if (plan.status === 'running') return { status: 409, error: 'The plan is still running. Try again when it is done.' };
  if (plan.status !== 'done' || !plan.result) return { status: 409, error: plan.error || 'The plan did not finish, so there are no matches.' };
  const { rides } = await R.loadRides();
  const matches = plan.result.options.map((o) => buildMatch(plan, o, rides, preferLab));
  const warnings = [...(plan.result.warnings || []), 'Slots, prices and provider acceptance are illustrative; the launches are real.'];
  return { value: { plan_id: plan.plan_id, warnings, matches } };
}

module.exports = { buildMatches, buildMatch, FEE_RATE, summarizeRide };
