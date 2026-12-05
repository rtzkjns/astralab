'use strict';
// Launch sites, recovery zones and platforms. Coordinates are real; platform constants are cited estimates.

const SITES = [
  { id: 'ccsfs-slc40', name: 'Space Launch Complex 40, Cape Canaveral', city: 'Cape Canaveral, Florida', country: 'US', region: 'north-america', lat: 28.5619, lon: -80.5774 },
  { id: 'ksc-lc39a', name: 'Launch Complex 39A, Kennedy Space Center', city: 'Merritt Island, Florida', country: 'US', region: 'north-america', lat: 28.6082, lon: -80.6043 },
  { id: 'vsfb-slc4e', name: 'Space Launch Complex 4E, Vandenberg', city: 'Lompoc, California', country: 'US', region: 'north-america', lat: 34.632, lon: -120.611 },
  { id: 'wallops-lc2', name: 'Rocket Lab Launch Complex 2, Wallops', city: 'Chincoteague, Virginia', country: 'US', region: 'north-america', lat: 37.8333, lon: -75.4882 },
  { id: 'mahia-lc1', name: 'Rocket Lab Launch Complex 1, Mahia', city: 'Mahia, New Zealand', country: 'NZ', region: 'asia-pacific', lat: -39.2609, lon: 177.8658 },
  { id: 'kourou-ela4', name: 'Ariane Launch Area 4, Guiana Space Centre', city: 'Kourou, French Guiana', country: 'GF', region: 'europe', lat: 5.2563, lon: -52.7868 },
  { id: 'sriharikota', name: 'Satish Dhawan Space Centre', city: 'Sriharikota, India', country: 'IN', region: 'asia-pacific', lat: 13.733, lon: 80.235 },
  { id: 'tanegashima', name: 'Yoshinobu Launch Complex, Tanegashima', city: 'Tanegashima, Japan', country: 'JP', region: 'asia-pacific', lat: 30.4009, lon: 130.9756 },
  { id: 'esrange', name: 'Esrange Space Center', city: 'Kiruna, Sweden', country: 'SE', region: 'europe', lat: 67.8932, lon: 21.1069 },
  { id: 'white-sands', name: 'White Sands Missile Range', city: 'Las Cruces, New Mexico', country: 'US', region: 'north-america', lat: 32.417, lon: -106.32 },
  { id: 'blue-lso', name: 'Blue Origin Launch Site One', city: 'Van Horn, Texas', country: 'US', region: 'north-america', lat: 31.4229, lon: -104.757 },
  { id: 'bordeaux', name: 'Novespace, Bordeaux-Merignac airport', city: 'Bordeaux, France', country: 'FR', region: 'europe', lat: 44.8283, lon: -0.7156 },
  { id: 'zarm-bremen', name: 'ZARM Drop Tower', city: 'Bremen, Germany', country: 'DE', region: 'europe', lat: 53.11, lon: 8.858 },
];

const ZONES = [
  { id: 'pacific-california', name: 'Pacific Ocean off California (Dragon splashdown)', lat: 32.9, lon: -119.5, kind: 'ocean' },
  { id: 'uttr', name: 'Utah Test and Training Range', lat: 40.5, lon: -113.3, kind: 'land' },
  { id: 'koonibba', name: 'Koonibba Test Range, South Australia', lat: -31.9, lon: 133.4, kind: 'land' },
  { id: 'esrange-range', name: 'Esrange impact range, north of the launch site', lat: 68.25, lon: 21.0, kind: 'land' },
  { id: 'white-sands-range', name: 'White Sands Missile Range recovery area', lat: 33.1, lon: -106.4, kind: 'land' },
  { id: 'blue-lso-landing', name: 'Capsule landing zone, Launch Site One', lat: 31.45, lon: -104.79, kind: 'same-site' },
  { id: 'bordeaux-airfield', name: 'Bordeaux-Merignac airport', lat: 44.8283, lon: -0.7156, kind: 'airfield' },
  { id: 'zarm-catch', name: 'Drop tower deceleration container, Bremen', lat: 53.11, lon: 8.858, kind: 'same-site' },
];

// Notes: every constant below is an estimate from public descriptions; see DATA_SOURCES.md for the basis.
const PLATFORMS = [
  {
    id: 'drop-tower', name: 'Drop tower campaign', kind: 'drop-tower', profile: 'drop',
    providers: ['ZARM Bremen Drop Tower'], sites: ['zarm-bremen'], zone: { 'zarm-bremen': 'zarm-catch' },
    vehicle: 'Drop capsule (catapult mode)', return: true, date_mode: 'on-demand', lead_time_days: 21,
    microgravity_s: 9.3, microgravity_note: '4.7 s in drop mode, 9.3 s with the catapult', runs_per_campaign: 10,
    residual_g: 1e-6, launch_g: 30, reentry_g: 50, vibration_grms: 1, time_to_lab_h: 1,
    max_mass_kg: 150, max_volume_cm3: 400000, payload_temp_c: [18, 28], cd_a_over_m: null, shielding: null,
    cost: { low: 4000, estimate: 12000, high: 30000, unit: 'campaign of about 10 catapult drops', basis: 'Estimate for a short drop campaign; ZARM quotes campaigns individually and publishes no price list.' },
    basis: 'ZARM Bremen Drop Tower: 146 m tube, 4.74 s free fall or about 9.3 s in catapult mode, residual about 1e-6 g, deceleration in a polystyrene-bead container up to about 50 g; catapult launch about 30 g. Values are approximate public figures.',
  },
  {
    id: 'parabolic-flight', name: 'Parabolic flight campaign', kind: 'parabolic-flight', profile: 'parabolic',
    providers: ['Novespace (Air Zero G)', 'Zero Gravity Corporation'], sites: ['bordeaux'], zone: { bordeaux: 'bordeaux-airfield' },
    vehicle: 'Airbus A310 Zero G', return: true, date_mode: 'on-demand', lead_time_days: 90,
    microgravity_s: 22, microgravity_note: 'about 22 s per parabola, 31 parabolas per flight', runs_per_campaign: 31,
    residual_g: 1e-2, launch_g: 1.8, reentry_g: 1.8, vibration_grms: 0.5, time_to_lab_h: 2,
    max_mass_kg: 150, max_volume_cm3: 500000, payload_temp_c: [18, 28], cd_a_over_m: null, shielding: null,
    cost: { low: 30000, estimate: 70000, high: 150000, unit: 'experiment share in one flight campaign', basis: 'Estimate for an experiment share in a commercial parabolic campaign; prices are quoted per campaign and not published as a list.' },
    basis: 'Novespace A310 Zero G: about 22 s of reduced gravity per parabola, 31 parabolas per flight, residual about 1e-2 g, 1.8 g pull-up and pull-out phases. Approximate public figures.',
  },
  {
    id: 'sounding-rocket', name: 'Sounding rocket', kind: 'sounding-rocket', profile: 'suborbital',
    providers: ['SSC Esrange (TEXUS, MASER campaigns)', 'NASA Sounding Rockets Program'], sites: ['esrange', 'white-sands'],
    zone: { esrange: 'esrange-range', 'white-sands': 'white-sands-range' },
    vehicle: { esrange: 'VSB-30 class sounding rocket', 'white-sands': 'Black Brant class sounding rocket' },
    return: true, date_mode: 'cadence', cadence_days: 120, lead_time_days: 180,
    microgravity_s: 360, microgravity_max_s: 780, microgravity_note: 'about 6 min on Esrange-class flights, up to about 13 min on larger vehicles', apogee_km: 260,
    residual_g: 1e-4, launch_g: 13, reentry_g: 20, vibration_grms: 10, time_to_lab_h: 3,
    max_mass_kg: 50, max_volume_cm3: 60000, payload_temp_c: [15, 35], cd_a_over_m: null, shielding: null,
    cost: { low: 250000, estimate: 600000, high: 1500000, unit: 'one experiment module on a campaign', basis: 'Estimate for an experiment module on a sounding rocket campaign; full campaigns cost several million and are usually agency funded.' },
    basis: 'Esrange-class (TEXUS/MASER) flights give about 6 min at about 1e-4 g to about 260 km apogee; larger vehicles up to about 13 min. Launch about 12-15 g, re-entry deceleration about 20 g (estimate), helicopter recovery within hours.',
  },
  {
    id: 'suborbital', name: 'Suborbital capsule', kind: 'suborbital', profile: 'suborbital',
    providers: ['Blue Origin New Shepard'], sites: ['blue-lso'], zone: { 'blue-lso': 'blue-lso-landing' },
    vehicle: 'New Shepard', return: true, date_mode: 'cadence', cadence_days: 75, lead_time_days: 90,
    microgravity_s: 180, microgravity_note: 'about 3 min above the Karman line', apogee_km: 105,
    residual_g: 1e-3, launch_g: 5.5, reentry_g: 5.5, vibration_grms: 4, time_to_lab_h: 3,
    max_mass_kg: 10, max_volume_cm3: 20000, payload_temp_c: [15, 30], cd_a_over_m: null, shielding: null,
    cost: { low: 25000, estimate: 100000, high: 300000, unit: 'payload locker share', basis: 'Estimate across public statements for small to large payload slots; no current public price list.' },
    basis: 'New Shepard: about 3 min of microgravity, apogee about 105 km, launch and re-entry about 5-6 g, capsule lands under parachutes near Launch Site One; payloads back in hours. Residual 1e-3 g is an estimate.',
  },
  {
    id: 'iss', name: 'International Space Station', kind: 'iss', profile: 'orbit',
    providers: ['ISS National Lab', 'NASA commercial ISS access', 'space station implementation partners'],
    sites: ['ccsfs-slc40', 'ksc-lc39a'], zone: { default: 'pacific-california' },
    vehicle: 'Falcon 9 with Cargo Dragon', return: true, date_mode: 'cadence', cadence_days: 90, lead_time_days: 180,
    mission_days: 33, residual_g: 1e-5, residual_range: '1e-6 to 1e-4 g', launch_g: 4.5, reentry_g: 5, vibration_grms: 6, time_to_lab_h: 48,
    max_mass_kg: 20, max_volume_cm3: 50000, payload_temp_c: [18, 27], cd_a_over_m: 0.009, shielding: 1.0, orbit: 'iss',
    cost: { model: 'iss', basis: 'Estimate from NASA commercial ISS pricing as widely reported (about $20,000/kg up, $40,000/kg down, about $130,000 per crew hour) plus an implementation partner fee; verify current prices.' },
    basis: 'ISS: weeks to months at 1e-6 to 1e-4 g (crew activity, docking, reboosts), cabin 18-27 C; launch on a cargo vehicle from Cape Canaveral, return by Dragon splashdown off California, sample to lab 24-72 h after splashdown. Loads are estimates for soft-stowed cargo.',
  },
  {
    id: 'orbital-return', name: 'Free-flyer with return capsule', kind: 'orbital-return', profile: 'orbit',
    providers: ['Varda Space Industries', 'The Exploration Company', 'Atmos Space Cargo', 'Outpost Space'],
    sites: ['vsfb-slc4e', 'ccsfs-slc40'], zone: { 'vsfb-slc4e': 'uttr', 'ccsfs-slc40': 'uttr', alt: 'koonibba' },
    vehicle: 'Falcon 9 rideshare', return: true, date_mode: 'cadence', cadence_days: 120, lead_time_days: 120,
    mission_days: 28, altitude_km: 525, residual_g: 3e-6, residual_range: '1e-6 to 1e-5 g', launch_g: 6, reentry_g: 12, vibration_grms: 7.5, time_to_lab_h: 36,
    max_mass_kg: 10, max_volume_cm3: 15000, payload_temp_c: [5, 35], cd_a_over_m: 0.0075, shielding: 1.2, orbit: 'sso',
    cost: { low: 150000, estimate: 400000, high: 1000000, ref_mass_kg: 2, per_kg_above: 60000, basis: 'Estimate; return-capsule providers publish no price list. Band assumes a small payload share on a rideshare free-flyer.' },
    basis: 'Free-flyer launched on an SSO rideshare from Vandenberg, weeks at 1e-6 to 1e-5 g, re-entry about 10-15 g (estimate), landing in Utah or South Australia, sample to lab 24-48 h.',
  },
  {
    id: 'orbital-no-return', name: 'Rideshare deployment (no return)', kind: 'orbital-no-return', profile: 'orbit',
    providers: ['SpaceX Rideshare', 'Rocket Lab', 'rideshare integrators'],
    sites: ['vsfb-slc4e', 'mahia-lc1', 'wallops-lc2', 'kourou-ela4', 'sriharikota', 'tanegashima'], zone: null,
    vehicle: 'rideshare launcher', return: false, date_mode: 'cadence', cadence_days: 90, lead_time_days: 120,
    mission_days: 180, altitude_km: 525, residual_g: 1e-5, residual_range: '1e-6 to 1e-4 g', launch_g: 6, reentry_g: 0, vibration_grms: 9, time_to_lab_h: null,
    max_mass_kg: 12, max_volume_cm3: 6000, payload_temp_c: [-10, 40], cd_a_over_m: 0.02, shielding: 1.5, orbit: 'sso',
    cost: { low: 40000, estimate: 120000, high: 350000, ref_mass_kg: 6, per_kg_above: 7000, basis: 'Estimate: SpaceX rideshare list pricing has been about $6,000-7,000 per kg to SSO (verify current price) plus a small spacecraft bus and integrator fees.' },
    basis: 'Deployed with a rideshare into SSO; measurements in orbit only, no sample comes back. Hard-mounted rideshare vibration is higher than soft-stowed cargo (estimate).',
  },
];

const siteById = (id) => SITES.find((s) => s.id === id) || null;
const zoneById = (id) => ZONES.find((z) => z.id === id) || null;
const platformById = (id) => PLATFORMS.find((p) => p.id === id) || null;

function nearestSite(lat, lon, maxKm = 25) {
  let best = null, bestD = Infinity;
  for (const s of SITES) {
    const d = haversineKm(lat, lon, s.lat, s.lon);
    if (d < bestD) { best = s; bestD = d; }
  }
  return bestD <= maxKm ? best : null;
}
function haversineKm(a1, o1, a2, o2) {
  const r = Math.PI / 180, dA = (a2 - a1) * r, dO = (o2 - o1) * r;
  const h = Math.sin(dA / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function publicCatalog() {
  return {
    sites: SITES,
    zones: ZONES,
    platforms: PLATFORMS.map((p) => ({
      id: p.id, name: p.name, kind: p.kind, profile: p.profile, providers: p.providers, sites: p.sites, return: p.return,
      microgravity_note: p.microgravity_note || `${p.mission_days} days in orbit`, residual_g: p.residual_g, launch_g: p.launch_g, reentry_g: p.reentry_g,
      vibration_grms: p.vibration_grms, time_to_lab_h: p.time_to_lab_h, max_mass_kg: p.max_mass_kg, max_volume_cm3: p.max_volume_cm3,
      lead_time_days: p.lead_time_days, basis: p.basis, cost_basis: p.cost.basis, estimates: true,
    })),
  };
}

module.exports = { SITES, ZONES, PLATFORMS, siteById, zoneById, platformById, nearestSite, haversineKm, publicCatalog };
