'use strict';
// Provider leads: launch providers from the marketplace rides (Launch Library 2 cache) plus a curated host catalog
// (names and public websites only; no claim of partnership). Capacity comes from the rides; demand is the lab leads we hold.
const crypto = require('node:crypto');
const C = require('./classify');
const { rideSummary, money } = require('./leads');
const { DAY_MS } = require('../market/util');

// type -> lab platform(s) whose demand this host type can serve, and the ride destination that counts as its capacity
const TYPE_INFO = {
  'iss-partner': { platforms: ['iss'], dest: 'iss', label: 'ISS implementation partner' },
  capsule: { platforms: ['orbital-return'], dest: 'orbit', label: 'return-capsule operator' },
  suborbital: { platforms: ['suborbital'], dest: 'suborbital', label: 'suborbital flight operator' },
  parabolic: { platforms: ['parabolic'], dest: null, label: 'parabolic flight operator' },
  'sounding-rocket': { platforms: ['sounding-rocket'], dest: null, label: 'sounding rocket operator' },
  'drop-tower': { platforms: ['drop-tower'], dest: null, label: 'drop tower facility' },
};

// Curated host catalog: public names and websites only (each website checked reachable on 2026-12-05).
const HOSTS = [
  { name: 'Space Tango', type: 'iss-partner', website: 'https://spacetango.com' },
  { name: 'Redwire', type: 'iss-partner', website: 'https://redwirespace.com' },
  { id: 'bioserve', name: 'BioServe Space Technologies (University of Colorado Boulder)', type: 'iss-partner', website: 'https://bioserve.colorado.edu' },
  { name: 'Varda Space Industries', type: 'capsule', website: 'https://varda.com' },
  { name: 'The Exploration Company', type: 'capsule', website: 'https://exploration.space' },
  { name: 'Atmos Space Cargo', type: 'capsule', website: 'https://atmos-space-cargo.com' },
  { name: 'Outpost Space', type: 'capsule', website: 'https://outpost.space' },
  { name: 'Blue Origin (New Shepard)', type: 'suborbital', website: 'https://www.blueorigin.com' },
  { name: 'Virgin Galactic', type: 'suborbital', website: 'https://www.virgingalactic.com' },
  { name: 'Novespace (Air Zero G)', type: 'parabolic', website: 'https://www.airzerog.com' },
  { name: 'Zero Gravity Corporation', type: 'parabolic', website: 'https://www.gozerog.com' },
  { name: 'SSC Swedish Space Corporation (Esrange)', type: 'sounding-rocket', website: 'https://sscspace.com' },
  { name: 'ZARM Drop Tower Bremen', type: 'drop-tower', website: 'https://www.zarm.uni-bremen.de' },
];

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 8);

function scoreProvider(matching, value, rides6) {
  const demand = Math.min(50, matching * 3);
  const val = value > 0 ? Math.round(30 * Math.max(0, Math.min(1, Math.log10(value / 1e5) / Math.log10(5e7 / 1e5)))) : 0;
  const cap = rides6 == null ? 10 : Math.min(20, rides6 * 5);
  return { score: demand + val + cap, score_parts: { demand, value: val, capacity: cap } };
}

function outreachFor(p) {
  const what = p.type === 'launch' ? `experiment slots on your upcoming launches${p.capacity.next_ride ? ` such as ${p.capacity.next_ride.mission}` : ''}` : `${TYPE_INFO[p.type].label} capacity`;
  const body = [
    `Hello ${p.name} team,`,
    '',
    `Orbit Assay is a marketplace for space experiments. Our Scout reads public grants and papers and currently holds ${p.demand.matching_labs} lab lead${p.demand.matching_labs === 1 ? '' : 's'} whose experiments fit ${what}, worth about ${money(p.demand.est_value_usd)} in estimated trips (estimates from our catalog constants, not quotes).`,
    '',
    'We would like to list your capacity so these labs can request and book it, with you accepting or declining each request. Would a short call be useful?',
    '',
    'Best regards,',
    '[Your name], Orbit Assay',
  ].join('\n');
  return { subject: `${p.demand.matching_labs} labs that need ${p.type === 'launch' ? 'a ride' : TYPE_INFO[p.type].label + ' time'}`, body, label: 'AI draft', invite_url: '/host.html', generated_by: 'template' };
}

/** Builds provider leads from rides and lab leads. */
function buildProviders(rides, labLeads, now = Date.now()) {
  const horizon = now + 183 * DAY_MS;
  const bookable = rides.filter((r) => r.bookable && Date.parse(r.net) > now);
  const out = [];
  const launchNames = [...new Set(bookable.map((r) => r.provider.name))];
  for (const name of launchNames) {
    const theirs = bookable.filter((r) => r.provider.name === name);
    const next = theirs.find((r) => r.slots_left > 0) || null;
    const labs = labLeads.filter((l) => l.fit.ride && l.fit.ride.provider.name === name);
    const p = {
      kind: 'provider', id: `prov_${slug(name)}`, name, type: 'launch', website: null,
      evidence: theirs.slice(0, 4).map((r) => ({ type: 'launch', source: 'Launch Library 2', title: r.mission, date: r.net.slice(0, 10), url: r.ll2_url || null })),
      capacity: { rides_next_6_months: theirs.filter((r) => Date.parse(r.net) <= horizon).length, next_ride: rideSummary(next), basis: 'real upcoming launches; slot counts are illustrative' },
      demand: { matching_labs: labs.length, est_value_usd: labs.reduce((a, l) => a + l.fit.est_total_usd, 0), basis: 'lab leads whose next matched ride is on this provider' },
      status: 'new',
    };
    out.push(p);
  }
  for (const h of HOSTS) {
    const info = TYPE_INFO[h.type];
    const theirs = info.dest ? bookable.filter((r) => r.destination.kind === info.dest && (h.type !== 'capsule' || r.returns)) : [];
    const labs = labLeads.filter((l) => info.platforms.includes(l.fit.platform));
    out.push({
      kind: 'provider', id: `prov_${h.id || slug(h.name)}`, name: h.name, type: h.type, website: h.website,
      evidence: [{ type: 'website', source: 'public website', title: h.name, date: null, url: h.website }],
      capacity: info.dest
        ? { rides_next_6_months: theirs.filter((r) => Date.parse(r.net) <= horizon).length, next_ride: rideSummary(theirs.find((r) => r.slots_left > 0) || null), basis: `upcoming ${info.dest === 'iss' ? 'ISS' : info.dest} rides in the schedule that this host type can use` }
        : { rides_next_6_months: null, next_ride: null, basis: 'campaigns on demand, no launch needed' },
      demand: { matching_labs: labs.length, est_value_usd: labs.reduce((a, l) => a + l.fit.est_total_usd, 0), basis: `lab leads whose best platform is ${info.platforms.join(', ')}` },
      status: 'new', note: 'Listed from public information; not a partner.',
    });
  }
  for (const p of out) {
    Object.assign(p, scoreProvider(p.demand.matching_labs, p.demand.est_value_usd, p.capacity.rides_next_6_months));
    p.outreach = outreachFor(p);
  }
  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

module.exports = { buildProviders, HOSTS, TYPE_INFO, scoreProvider };
