/* Mission configuration for the client mission page.
   In a booking loop the page builder agent writes this file from out/mission.json and out/analysis.json.
   Every field is optional; missing fields fall back to the AL-0417 defaults in main.js. */
window.MISSION = {
  id: 'AL-0417',
  sampleId: 'AL-0417',
  craftId: 'OA-07',
  client: 'Helios Materials',
  provider: 'Kite Orbital',
  experiment: 'Al–4.5Cu directional solidification',
  platform: 'Free-flyer, capsule return',
  launch: { name: 'Space Coast, Florida', lat: 28.5, lon: -80.6, azimuthDeg: 90 },
  landing: { name: 'Gulf of Mexico', lat: 27.4, lon: -85.6, kind: 'ocean' },
  durationDays: 14,
  altitudeKm: 500,
  launchUtc: '2027-03-14T23:42:00Z',
  process: {
    camera: 'Furnace, inside the cartridge',
    heating: 'Furnace heating',
    active: 'Solidifying',
    cooling: 'Cooling',
    ready: 'Furnace at temperature',
    complete: 'Solidification complete',
    zoneTempC: 655,
    rateLabel: 'Growth',
    rate: 3.0,
    rateUnit: 'µm/s',
  },
  results: [
    { name: 'Porosity', flight: 0.6, ground: 2.8, unit: '%', note: '4.7× lower in flight' },
    { name: 'Mean grain size', flight: 290, ground: 410, unit: 'µm', note: '29% finer in flight' },
    { name: 'Copper segregation index', flight: 0.12, ground: 0.31, unit: '', note: '61% lower in flight' },
  ],
  resultsNote: 'Illustrative data. Mission, telemetry and camera feeds on this page are simulated.',
  accent: null,
};
