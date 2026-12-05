'use strict';
// Stays: where an experiment lives while it runs. Facts are conservative public descriptions; hosts are generic labels;
// prices are estimates from the engine's catalog constants; "flown_here" lists only well-documented past experiments.
const C = require('../catalog');
const { round1k } = require('./util');

const CREW_HOUR_USD = 130000;  // catalog ISS cost basis
const PARTNER_FEE_USD = 100000; // mid value of the engine's $50k-$250k implementation partner fee
const ISS = C.platformById('iss');
const RET = C.platformById('orbital-return');
const SUB = C.platformById('suborbital');
const SR = C.platformById('sounding-rocket');
const PF = C.platformById('parabolic-flight');
const DT = C.platformById('drop-tower');

const HOSTS = {
  nasa: { name: 'NASA and ISS National Lab partners', kind: 'agency' },
  esa: { name: 'ESA and partners', kind: 'agency' },
  jaxa: { name: 'JAXA and partners', kind: 'agency' },
  casis: { name: 'ISS National Lab (CASIS) and implementation partners', kind: 'access route' },
  ext: { name: 'ESA and a commercial platform operator', kind: 'agency' },
  ff: { name: 'Free-flyer capsule operator', kind: 'operator' },
  sub: { name: 'Suborbital capsule operator', kind: 'operator' },
  sr: { name: 'Sounding rocket campaign operator', kind: 'operator' },
  pf: { name: 'Parabolic flight operator', kind: 'operator' },
  dt: { name: 'Drop tower facility', kind: 'facility' },
};

const issPrice = (crewH, fee = PARTNER_FEE_USD, unit = 'per locker, 30 days') => ({
  usd: round1k(crewH * CREW_HOUR_USD + fee), unit,
  basis: `${crewH} crew hour${crewH === 1 ? '' : 's'} at about $${CREW_HOUR_USD.toLocaleString('en-US')}/h plus an implementation partner fee of about $${fee.toLocaleString('en-US')} (catalog ISS cost basis). Ride up and return are priced on the ride. Estimate.`,
  estimate: true,
});
const catPrice = (p, unit, extra = '') => ({ usd: p.cost.estimate, unit, basis: `${p.cost.basis}${extra} Estimate.`, low_usd: p.cost.low, high_usd: p.cost.high, estimate: true });

const ISS_RULES = [
  'Hazard level must pass the payload safety review (toxicity, containment levels, pressure, batteries)',
  'Sealed containment for liquids and powders inside the cabin',
  'Mass, volume and power inside the agreed unit; no unplanned crew time',
  'Hand over by the ride cutoff; late load only for cold stowage',
];
const issSpecs = (extra = {}) => ({
  microgravity_g: ISS.residual_range, max_duration: 'weeks to months (catalog mission about ' + ISS.mission_days + ' days per cargo cycle)',
  temperature_c: ISS.payload_temp_c, power: '28 V and 120 V DC through standard racks', data: 'Ethernet and downlink through station systems',
  crew_time: 'scheduled in advance, hours per experiment', vacuum_exposure: false, unit: 'locker', ...extra,
});

const LABS = [
  {
    id: 'destiny', name: 'Destiny', subtitle: 'U.S. Laboratory module', kind: 'iss-module', host: HOSTS.nasa, location: 'ISS, U.S. segment',
    summary: 'NASA\'s primary research module on the station, in orbit since 2001. Standard racks host fluids, combustion and materials work, microscopes and an Earth-facing science window.',
    pressurized: true, specs: issSpecs(),
    facilities: [
      { name: 'Microgravity Science Glovebox', what: 'Sealed work volume for materials, fluids and combustion experiments' },
      { name: 'Combustion Integrated Rack', what: 'Chamber for flame and combustion studies' },
      { name: 'Fluids Integrated Rack with the Light Microscopy Module', what: 'Fluid physics and colloid studies under a microscope' },
      { name: 'Window Observational Research Facility', what: 'Rack at the module\'s Earth-facing optical window' },
    ],
    amenities: ['Glovebox', 'Microscopes', 'Crew time', 'Cold stowage', 'Return on Dragon'],
    house_rules: ISS_RULES,
    flown_here: [{ name: 'Flame Extinguishment Experiment (FLEX)', year: 2009, note: 'Droplet combustion in the Combustion Integrated Rack; it observed so-called cool flames.' }],
    price: issPrice(1.5), reached_by: ['iss'], image: 'module',
  },
  {
    id: 'columbus', name: 'Columbus', subtitle: 'ESA European laboratory', kind: 'iss-module', host: HOSTS.esa, location: 'ISS, European segment',
    summary: 'ESA\'s laboratory module, attached to the station in 2008. Racks cover fluid science, biology and human physiology, with external platforms for space exposure.',
    pressurized: true, specs: issSpecs(),
    facilities: [
      { name: 'Fluid Science Laboratory', what: 'Rack for fluid physics experiments' },
      { name: 'Biolab', what: 'Biology rack with incubator and centrifuge' },
      { name: 'European Physiology Modules', what: 'Human physiology research rack' },
      { name: 'European Drawer Rack', what: 'Flexible drawers for smaller payloads' },
      { name: 'External payload facility and Bartolomeo', what: 'Mounting points outside the module for exposure experiments' },
    ],
    amenities: ['Fluid physics rack', 'Biology incubator', 'Crew time', 'External exposure', 'Return on Dragon'],
    house_rules: ISS_RULES,
    flown_here: [
      { name: 'GeoFlow', year: 2008, note: 'Convection in a spherical shell as a model of the Earth\'s mantle, in the Fluid Science Laboratory.' },
      { name: 'SOLAR', year: 2008, note: 'Solar spectral irradiance instruments on the Columbus external platform, until 2017.' },
    ],
    price: issPrice(1.5), reached_by: ['iss'], image: 'module',
  },
  {
    id: 'kibo', name: 'Kibo', subtitle: 'JAXA Japanese Experiment Module', kind: 'iss-module', host: HOSTS.jaxa, location: 'ISS, Japanese segment',
    summary: 'The largest single laboratory module on the station, in orbit since 2008. Pressurized lab with a glovebox and furnaces, its own airlock and robotic arm, and an exposed platform outside.',
    pressurized: true, specs: issSpecs(),
    facilities: [
      { name: 'Life Sciences Glovebox', what: 'Sealed work volume for biology and life science experiments' },
      { name: 'Cell Biology Experiment Facility', what: 'Incubator with a centrifuge for cells and small organisms' },
      { name: 'Electrostatic Levitation Furnace', what: 'Container-free melting of high-temperature materials' },
      { name: 'Airlock and robotic arm', what: 'Moves payloads to the exposed facility and deploys small satellites' },
    ],
    amenities: ['Glovebox', 'Furnace', 'Airlock', 'Crew time', 'Cold stowage', 'Return on Dragon'],
    house_rules: ISS_RULES,
    flown_here: [
      { name: 'JAXA Mouse Habitat Unit', year: 2016, note: 'Mouse studies with an on-board centrifuge for an artificial-gravity control group.' },
      { name: 'CubeSat deployment through the Kibo airlock (J-SSOD)', year: 2012, note: 'Small satellites deployed from the station.' },
    ],
    price: issPrice(1.5), reached_by: ['iss'], image: 'module',
  },
  {
    id: 'kibo-ef', name: 'Kibo Exposed Facility', subtitle: 'JAXA external platform', kind: 'iss-facility', host: HOSTS.jaxa, location: 'ISS, outside Kibo',
    summary: 'An open porch outside Kibo, in place since 2009. Payloads are moved through the airlock or by robotic arm and sit in vacuum, sunlight and radiation.',
    pressurized: false, specs: { ...issSpecs({ vacuum_exposure: true, unit: 'external payload site', temperature_c: null, crew_time: 'robotic installation, little crew time' }) },
    facilities: [{ name: 'Payload attachment sites', what: 'Standard interfaces with power, data and thermal control' }],
    amenities: ['Vacuum exposure', 'Sun and radiation exposure', 'Robotic install', 'Power and data'],
    house_rules: ['External payloads ride up unpressurized and must pass structural and EVA-safety reviews', 'Thermal control and outgassing within the platform limits', 'No sample return unless arranged with the airlock'],
    flown_here: [
      { name: 'MAXI (Monitor of All-sky X-ray Image)', year: 2009, note: 'X-ray sky monitor on the exposed facility.' },
      { name: 'CALET (Calorimetric Electron Telescope)', year: 2015, note: 'Cosmic-ray electron telescope.' },
    ],
    price: issPrice(0.5, 250000, 'per external site, 30 days'), reached_by: ['iss'], image: 'platform',
  },
  {
    id: 'iss-national-lab', name: 'ISS National Lab', subtitle: 'U.S. segment access route, managed by CASIS', kind: 'iss-facility', host: HOSTS.casis, location: 'ISS, U.S. segment (an access route, not a module)',
    summary: 'A designation for U.S. station resources that commercial companies, universities and researchers can use. The Center for the Advancement of Science in Space (CASIS) manages it under an agreement with NASA; experiments run in the U.S. modules through implementation partners.',
    pressurized: true, specs: issSpecs(),
    facilities: [
      { name: 'Implementation partners', what: 'Companies that build hardware, integrate payloads and operate them on the station' },
      { name: 'U.S. segment racks', what: 'Destiny and other U.S. resources allocated to National Lab projects' },
    ],
    amenities: ['Commercial access', 'Implementation partners', 'Crew time', 'Return on Dragon'],
    house_rules: [...ISS_RULES, 'Project selection and resource allocation through the National Lab process'],
    flown_here: [{ name: 'Merck pembrolizumab crystallization (PCG-5)', year: 2017, note: 'Protein crystal growth of a monoclonal antibody, flown through the ISS National Lab.' }],
    price: issPrice(1.5, PARTNER_FEE_USD, 'per locker, 30 days, through a partner'), reached_by: ['iss'], image: 'route',
  },
  {
    id: 'msg', name: 'Microgravity Science Glovebox', subtitle: 'Sealed workbench in Destiny', kind: 'iss-facility', host: HOSTS.nasa, location: 'ISS, Destiny',
    summary: 'A sealed work volume where crew handle materials, fluids and combustion experiments through glove ports, with containment, power, video and data. Moved from Columbus to Destiny in 2015.',
    pressurized: true, specs: issSpecs({ unit: 'glovebox session' }),
    facilities: [{ name: 'Glovebox work volume', what: 'Negative-pressure containment with glove ports, power, video and data' }],
    amenities: ['Containment', 'Video', 'Crew time', 'Return on Dragon'],
    house_rules: [...ISS_RULES, 'Containment level agreed in advance; cleanup plan for spills'],
    flown_here: [{ name: 'InSPACE (magnetorheological fluids)', year: 2004, note: 'Structure of paramagnetic colloids in magnetic fields, run in the glovebox.' }],
    price: issPrice(3, PARTNER_FEE_USD, 'per glovebox campaign, 30 days'), reached_by: ['iss'], image: 'glovebox',
  },
  {
    id: 'lsg', name: 'Life Sciences Glovebox', subtitle: 'Biology workbench in Kibo', kind: 'iss-facility', host: HOSTS.jaxa, location: 'ISS, Kibo',
    summary: 'A large sealed glovebox for biology and life science, with room for two crew members to work at once.',
    pressurized: true, specs: issSpecs({ unit: 'glovebox session' }),
    facilities: [{ name: 'Glovebox work volume', what: 'Sealed volume for cell cultures, tissues and small organisms' }],
    amenities: ['Containment', 'Biology', 'Crew time', 'Cold stowage', 'Return on Dragon'],
    house_rules: [...ISS_RULES, 'Biological containment level agreed in advance'],
    flown_here: [],
    price: issPrice(3, PARTNER_FEE_USD, 'per glovebox campaign, 30 days'), reached_by: ['iss'], image: 'glovebox',
  },
  {
    id: 'cold-atom-lab', name: 'Cold Atom Lab', subtitle: 'Ultracold quantum gas facility', kind: 'iss-facility', host: HOSTS.nasa, location: 'ISS, U.S. segment',
    summary: 'A NASA facility, launched in 2018 and operated from the ground, that cools atoms to a fraction of a degree above absolute zero to make ultracold quantum gases in microgravity.',
    pressurized: true, specs: issSpecs({ unit: 'science campaign', crew_time: 'operated from the ground; crew only for maintenance', power: 'facility power' }),
    facilities: [{ name: 'Atom chip and laser system', what: 'Makes Bose-Einstein condensates and other ultracold gases' }],
    amenities: ['Ground operated', 'Quantum gases', 'Data downlink'],
    house_rules: ['Science time through peer-reviewed campaigns', 'No physical samples: experiments are configurations and data'],
    flown_here: [{ name: 'First Bose-Einstein condensates in Earth orbit', year: 2018, note: 'Results published in Nature in 2020.' }],
    price: issPrice(0.5, PARTNER_FEE_USD, 'per campaign, 30 days'), reached_by: ['iss'], image: 'atom',
  },
  {
    id: 'bartolomeo', name: 'Bartolomeo', subtitle: 'External platform on Columbus', kind: 'iss-facility', host: HOSTS.ext, location: 'ISS, outside Columbus',
    summary: 'A commercial external platform on Columbus, installed in 2020, with slots for payloads that need open space, Earth view or the space environment.',
    pressurized: false, specs: { ...issSpecs({ vacuum_exposure: true, unit: 'external slot', temperature_c: null, crew_time: 'robotic installation, little crew time' }) },
    facilities: [{ name: 'Payload slots', what: 'Standard slots with power and data, Earth-facing and sky-facing views' }],
    amenities: ['Vacuum exposure', 'Earth view', 'Robotic install', 'Power and data'],
    house_rules: ['External payloads ride up unpressurized and must pass structural and EVA-safety reviews', 'Thermal and outgassing limits of the platform', 'Usually no sample return'],
    flown_here: [],
    price: issPrice(0.5, 250000, 'per external slot, 30 days'), reached_by: ['iss'], image: 'platform',
  },
  {
    id: 'free-flyer', name: 'Return-capsule free-flyer', subtitle: 'Weeks in orbit, then a capsule landing', kind: 'free-flyer', host: HOSTS.ff, location: 'Sun-synchronous orbit, landing in Utah or South Australia',
    summary: `A small spacecraft launched on an SSO rideshare that runs the experiment for weeks and brings it back in a capsule. Catalog figures: about ${RET.mission_days} days at ${RET.residual_range}, re-entry about ${RET.reentry_g} g.`,
    pressurized: false,
    specs: { microgravity_g: RET.residual_range, max_duration: `about ${RET.mission_days} days`, temperature_c: RET.payload_temp_c, power: 'from the spacecraft bus', data: 'downlink through the operator', crew_time: 'none: automated', vacuum_exposure: false, unit: `capsule slot up to ${RET.cost.ref_mass_kg} kg`, max_mass_kg: RET.max_mass_kg },
    facilities: [{ name: 'Return capsule', what: 'Heat-shielded capsule with parachutes; sample in the lab 24-48 h after landing' }],
    amenities: ['Automated', 'Sample return', 'Long duration', 'No crew time'],
    house_rules: ['Experiment must run automatically', `Re-entry loads about ${RET.reentry_g} g`, `Mass up to about ${RET.max_mass_kg} kg`, 'Hand over about 60 days before launch'],
    flown_here: [{ name: 'Ritonavir crystal growth on a return-capsule free-flyer (W-1 mission)', year: 2024, note: 'Launched on a rideshare in 2023; the capsule landed in Utah in 2024.' }],
    price: catPrice(RET, `capsule operator fee, up to ${RET.cost.ref_mass_kg} kg`, ' The rideshare launch is priced on the ride.'), reached_by: ['orbit'], image: 'capsule',
  },
  {
    id: 'suborbital', name: 'Suborbital capsule', subtitle: 'New Shepard-class flight', kind: 'suborbital', host: HOSTS.sub, location: 'West Texas, same-site landing',
    summary: `A few minutes above the Karman line in a capsule that lands near the pad. Catalog figures: ${SUB.microgravity_note}, apogee about ${SUB.apogee_km} km, about ${SUB.launch_g} g.`,
    pressurized: true,
    specs: { microgravity_g: String(SUB.residual_g), max_duration: SUB.microgravity_note, temperature_c: SUB.payload_temp_c, power: 'limited locker power', data: 'logged on board', crew_time: 'none', vacuum_exposure: false, unit: 'payload locker', max_mass_kg: SUB.max_mass_kg },
    facilities: [{ name: 'Payload lockers', what: 'Standard lockers in the capsule' }],
    amenities: ['Fast turnaround', 'Same-day return', 'No crew time'],
    house_rules: [`Up to about ${SUB.max_mass_kg} kg per locker`, 'Hand over about 7 days before launch', 'Battery and pressure safety review'],
    flown_here: [],
    price: catPrice(SUB, SUB.cost.unit, ' Booked as the ride; this listing shows the same price.'), reached_by: ['suborbital'], image: 'capsule',
  },
  {
    id: 'sounding-rocket', name: 'Sounding rocket', subtitle: 'Esrange microgravity campaigns', kind: 'sounding-rocket', host: HOSTS.sr, location: 'Esrange Space Center, Kiruna, Sweden',
    summary: `Minutes of high-quality microgravity on a rocket that does not reach orbit; the payload lands by parachute and is recovered by helicopter. Catalog figures: ${SR.microgravity_note}.`,
    pressurized: false,
    specs: { microgravity_g: String(SR.residual_g), max_duration: SR.microgravity_note, temperature_c: SR.payload_temp_c, power: 'module power', data: 'telemetry and video in flight', crew_time: 'none', vacuum_exposure: false, unit: 'experiment module', max_mass_kg: SR.max_mass_kg },
    facilities: [{ name: 'Experiment modules', what: 'Pressurized modules with power, telemetry and video' }],
    amenities: ['Live telemetry', 'Recovery in hours', 'High quality microgravity'],
    house_rules: [`Launch about ${SR.launch_g} g and re-entry about ${SR.reentry_g} g`, 'Campaign dates set by the range', 'Hand over months before the campaign'],
    flown_here: [
      { name: 'TEXUS programme', year: 1977, note: 'Microgravity research flights from Esrange since 1977.' },
      { name: 'MAIUS-1', year: 2017, note: 'First Bose-Einstein condensate made in space.' },
    ],
    price: catPrice(SR, SR.cost.unit), reached_by: [], campaign: 'campaigns a few times a year (catalog cadence about ' + SR.cadence_days + ' days)', image: 'rocket',
  },
  {
    id: 'parabolic', name: 'Parabolic flight', subtitle: 'Bordeaux campaigns', kind: 'parabolic', host: HOSTS.pf, location: 'Bordeaux-Merignac airport, France',
    summary: `An aircraft flies arcs that give repeated short periods of reduced gravity, with researchers on board. Catalog figures: ${PF.microgravity_note}.`,
    pressurized: true,
    specs: { microgravity_g: String(PF.residual_g), max_duration: PF.microgravity_note, temperature_c: PF.payload_temp_c, power: 'aircraft power', data: 'local', crew_time: 'your own researchers fly with the rack', vacuum_exposure: false, unit: 'experiment rack', max_mass_kg: PF.max_mass_kg },
    facilities: [{ name: 'Cabin racks', what: 'Experiment racks bolted into the cabin, operated by your team' }],
    amenities: ['Hands-on', 'Repeatable', 'Same-day return'],
    house_rules: ['Rack must pass the aircraft safety review', 'About 1.8 g pull-up and pull-out phases', 'Researchers pass a medical check'],
    flown_here: [],
    price: catPrice(PF, PF.cost.unit), reached_by: [], campaign: 'on demand, campaigns scheduled about ' + PF.lead_time_days + ' days ahead', image: 'plane',
  },
  {
    id: 'drop-tower', name: 'Drop tower', subtitle: 'ZARM Bremen', kind: 'drop-tower', host: HOSTS.dt, location: 'ZARM, Bremen, Germany',
    summary: `Seconds of very clean free fall in an evacuated tube. Catalog figures: ${DT.microgravity_note}, residual about ${DT.residual_g} g.`,
    pressurized: true,
    specs: { microgravity_g: String(DT.residual_g), max_duration: DT.microgravity_note, temperature_c: DT.payload_temp_c, power: 'capsule batteries', data: 'logged in the capsule', crew_time: 'none', vacuum_exposure: false, unit: 'drop campaign', max_mass_kg: DT.max_mass_kg },
    facilities: [{ name: 'Drop capsule', what: 'Capsule with batteries, cameras and data logging' }],
    amenities: ['Very clean microgravity', 'Several drops a day', 'Same-day results'],
    house_rules: [`Deceleration up to about ${DT.reentry_g} g`, 'Experiment fits the capsule', 'Campaign booked weeks ahead'],
    flown_here: [{ name: 'QUANTUS Bose-Einstein condensate in free fall', year: 2010, note: 'Published in Science in 2010.' }],
    price: catPrice(DT, DT.cost.unit), reached_by: [], campaign: 'on demand, about ' + DT.lead_time_days + ' days lead time', image: 'tower',
  },
];

const KINDS = ['iss-module', 'iss-facility', 'free-flyer', 'suborbital', 'sounding-rocket', 'parabolic', 'drop-tower'];
const labById = (id) => LABS.find((l) => l.id === id) || null;

function labSummary(l) {
  return { id: l.id, name: l.name, subtitle: l.subtitle, kind: l.kind, host: l.host, location: l.location, pressurized: l.pressurized, price: l.price, reached_by: l.reached_by, image: l.image };
}

/** Which listing an engine platform lives in. preferId wins when it is reachable by that platform. */
function stayForPlatform(platformKind, spec, preferId) {
  const pref = preferId && labById(preferId);
  const reach = { iss: 'iss', 'orbital-return': 'orbit', 'orbital-no-return': 'orbit', suborbital: 'suborbital' }[platformKind];
  if (pref && reach && pref.reached_by.includes(reach)) return pref;
  if (pref && !reach && ({ 'sounding-rocket': 'sounding-rocket', 'parabolic-flight': 'parabolic', 'drop-tower': 'drop-tower' }[platformKind] === pref.id)) return pref;
  switch (platformKind) {
    case 'iss': {
      const mc = spec && spec.material_class;
      if (mc === 'biological') return labById('lsg');
      if (mc === 'protein-crystal') return labById('kibo');
      if (mc === 'fluid-foam') return labById('columbus');
      if (['metal-alloy', 'semiconductor-crystal', 'glass-optical'].includes(mc)) return labById('msg');
      return labById('destiny');
    }
    case 'orbital-return': case 'orbital-no-return': return labById('free-flyer');
    case 'suborbital': return labById('suborbital');
    case 'sounding-rocket': return labById('sounding-rocket');
    case 'parabolic-flight': return labById('parabolic');
    case 'drop-tower': return labById('drop-tower');
    default: return labById('destiny');
  }
}

module.exports = { LABS, KINDS, labById, labSummary, stayForPlatform, HOSTS, CREW_HOUR_USD, PARTNER_FEE_USD };
