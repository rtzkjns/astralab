// Scripted stand-in for an agent, used with --mock to exercise the loops without spending tokens.
// It speaks the same stream-json as `claude -p` and writes plausible outputs. Two deliberate mistakes
// show the loops closing: the analyst's first period is wrong (a check catches it) and the page
// builder's first accent colour clashes (the evaluator sends it back).
import fs from 'node:fs';
import path from 'node:path';

const [role, cardId, iterStr] = process.argv.slice(2);
const iter = Number(iterStr) || 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (text) => console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } }));
const tool = (name, input) => console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } }));
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
function write(f, body) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`);
}
function finish(report, handoff) {
  write(`.loops/${cardId}/report.json`, { status: 'done', questions: [], risks: [], ...report });
  write(`.loops/${cardId}/handoff.md`, handoff);
  console.log(JSON.stringify({ type: 'result', is_error: false, total_cost_usd: 0, num_turns: 4, result: `DONE ${cardId}` }));
}
const MU = 398600.4418;
const period = (alt) => (2 * Math.PI * Math.sqrt(Math.pow(6371 + alt, 3) / MU)) / 60;
function azimuth(lat, inc) {
  const c = Math.cos((inc * Math.PI) / 180) / Math.cos((lat * Math.PI) / 180);
  if (Math.abs(c) > 1) return 90;
  return Math.round((180 - (Math.asin(c) * 180) / Math.PI) * 10) / 10;
}

async function main() {
  await sleep(500);
  if (role === 'booking-spec-writer') {
    tool('Read', { file_path: 'booking.json' });
    const o = read('booking.json');
    await sleep(900);
    const opt = o.option;
    const m = {
      id: o.booking_id, sampleId: `${o.booking_id}-A`, craftId: 'OA-08', client: o.lab.name, provider: o.provider.name,
      experiment: 'Al–4.5Cu directional solidification', platform: opt.platform.name,
      launch: { name: opt.launch.city || opt.launch.site_name, lat: opt.launch.lat, lon: opt.launch.lon },
      landing: { name: opt.landing.name, lat: opt.landing.lat, lon: opt.landing.lon, kind: opt.landing.kind === 'land' ? 'land' : 'ocean' },
      launchUtc: opt.launch.window_start, durationDays: opt.profile.mission_duration_s / 86400,
      altitudeKm: opt.profile.altitude_km, inclinationDeg: opt.profile.inclination_deg,
      process: { camera: 'Furnace, inside the cartridge', heating: 'Furnace heating', active: 'Solidifying', cooling: 'Cooling', ready: 'Furnace at temperature', complete: 'Solidification complete', zoneTempC: 655, rateLabel: 'Growth', rate: 3.0, rateUnit: 'µm/s' },
      results: [
        { name: 'Porosity', flight: 0.7, ground: 2.8, unit: '%', note: 'predicted 3 to 5× lower in flight' },
        { name: 'Mean grain size', flight: 300, ground: 410, unit: 'µm', note: 'predicted 20 to 30% finer' },
        { name: 'Copper segregation index', flight: 0.14, ground: 0.31, unit: '', note: 'predicted about half' },
      ],
    };
    tool('Write', { file_path: 'out/mission.json' });
    write('out/mission.json', m);
    await sleep(700);
    tool('Write', { file_path: 'spec/mission.spec.md' });
    write('spec/mission.spec.md', `# Mission spec ${m.id}\n\n## Client and sample\n${m.client}: ${m.experiment}, sample ${m.sampleId}.\n\n## Flight\n${m.platform} from ${m.launch.name} on ${m.launchUtc.slice(0, 10)}, ${m.durationDays} days at ${m.altitudeKm} km, landing at ${m.landing.name}.\n\n## What the client sees\nA mission page with the craft on the globe, three onboard cameras and cartridge telemetry, all simulated until flight, and predicted results at the end.\n\n## Acceptance\n- The page names ${m.client} and ${m.id}.\n- Launch, landing and orbit match the chosen option.\n- Results are labelled as predictions.\n`);
    await sleep(500);
    tool('Bash', { command: 'node $LOOPS/checks/mission-json.mjs out/mission.json' });
    await sleep(600);
    return finish({ summary: `Spec for ${m.id}: ${m.platform}, ${m.launch.name} to ${m.landing.name}, ${m.durationDays} days.`, outputs: ['spec/mission.spec.md', 'out/mission.json'] },
      `Spec in spec/mission.spec.md, machine fields in out/mission.json. ${m.id} for ${m.client}; launch ${m.launch.name} (${m.launch.lat}, ${m.launch.lon}); landing ${m.landing.name}, kind ${m.landing.kind}; ${m.durationDays} d at ${m.altitudeKm} km, inclination ${m.inclinationDeg}.`);
  }
  if (role === 'flight-analyst') {
    tool('Read', { file_path: 'out/mission.json' });
    const m = read('out/mission.json');
    await sleep(900);
    const T = period(m.altitudeKm);
    const pMin = iter === 1 ? Math.round(T * 0.94 * 100) / 100 : Math.round(T * 100) / 100; // first try: wrong radius
    const a = {
      orbit: { altitudeKm: m.altitudeKm, inclinationDeg: m.inclinationDeg, periodMin: pMin, orbits: Math.floor((m.durationDays * 1440) / pMin), velocityKms: 7.6 },
      launch: { azimuthDeg: azimuth(m.launch.lat, m.inclinationDeg) },
      environment: { residualG: 1e-6, microgravityHours: Math.round(m.durationDays * 24 - 2), radiationMgyPerDay: 0.42, radiationTotalMgy: Math.round(0.42 * m.durationDays * 10) / 10, within_sample_limits: true, reentryPeakG: 6.5 },
      assumptions: ['circular orbit, mean Earth radius 6371 km', 'dose rate typical of a 500 km sun-synchronous orbit at solar maximum', 'ballistic-lifting capsule entry'],
    };
    tool('Write', { file_path: 'out/analysis.json' });
    write('out/analysis.json', a);
    await sleep(700);
    return finish({ summary: `Period ${pMin} min, ${a.orbit.orbits} orbits, launch azimuth ${a.launch.azimuthDeg}°, ${a.environment.radiationTotalMgy} mGy total.`, outputs: ['out/analysis.json'] },
      `out/analysis.json: period ${pMin} min, ${a.orbit.orbits} orbits, launch azimuth ${a.launch.azimuthDeg} deg, dose ${a.environment.radiationTotalMgy} mGy (limit 50), reentry peak ${a.environment.reentryPeakG} g.`);
  }
  if (role === 'lab-liaison') {
    const m = read('out/mission.json');
    tool('Read', { file_path: 'spec/mission.spec.md' });
    await sleep(1100);
    tool('Write', { file_path: 'out/client-brief.md' });
    write('out/client-brief.md', `# ${m.id}: your sample's flight\n\nHello ${m.client} team,\n\nYour cartridge flies on a ${m.platform.toLowerCase()} from ${m.launch.name} for ${m.durationDays} days at ${m.altitudeKm} km, then lands at ${m.landing.name}. While it is in orbit the furnace solidifies your Al–4.5Cu sample without convection, and a matching sample is cast on the ground at the same time.\n\nYour mission page follows the flight from launch to landing: where the craft is, three onboard camera views and the cartridge telemetry. Until launch these are simulated, so you can see what the page will show.\n\nAfter landing, the sample reaches your lab within two days. The results page compares flight and ground on porosity, grain size and copper segregation. The figures shown today are predictions from ground analogues, not measurements.\n\nQuestions go to your mission contact.\n`);
    await sleep(600);
    return finish({ summary: `Client brief for ${m.id}, plain language, says what is simulated.`, outputs: ['out/client-brief.md'] }, `Brief in out/client-brief.md, about 160 words, names ${m.client} and ${m.id}, says the page is simulated until launch and results are predictions.`);
  }
  if (role === 'page-builder') {
    const m = read('out/mission.json');
    const a = read('out/analysis.json');
    tool('Read', { file_path: 'site/mission.config.js' });
    await sleep(900);
    const cfg = { ...m, launch: { ...m.launch, azimuthDeg: a.launch.azimuthDeg }, resultsNote: 'Predicted results from ground analogues. Mission, telemetry and camera feeds on this page are simulated.', accent: iter === 1 ? '#7cff6b' : null };
    delete cfg.inclinationDeg;
    tool('Write', { file_path: 'site/mission.config.js' });
    write('site/mission.config.js', `/* Mission page config for ${m.id}, written by the page builder from out/mission.json and out/analysis.json. */\nwindow.MISSION = ${JSON.stringify(cfg, null, 2)};\n`);
    await sleep(600);
    tool('Bash', { command: 'node $LOOPS/checks/config-matches.mjs' });
    await sleep(700);
    return finish({ summary: `Config for ${m.id} written${iter === 1 ? ' with a green accent' : ', accent removed'}.`, outputs: ['site/mission.config.js'] }, `site/mission.config.js carries ${m.id}; launch azimuth ${a.launch.azimuthDeg} from the analysis; landing kind ${m.landing.kind}.`);
  }
  if (role === 'page-evaluator' || role === 'brief-reviewer') {
    await sleep(800);
    let verdict = 'pass';
    let feedback = [];
    if (role === 'page-evaluator') {
      tool('Read', { file_path: '.loops/page/shots/p0.45.png' });
      const src = fs.readFileSync('site/mission.config.js', 'utf8');
      if (/"accent":\s*"#/.test(src)) { verdict = 'fail'; feedback = ['The green accent (#7cff6b) fights the flight blue of the trajectory and the gold landing marker. Set accent to null.']; }
    } else tool('Read', { file_path: 'out/client-brief.md' });
    await sleep(900);
    return finish({ summary: verdict === 'pass' ? 'Meets the acceptance criteria.' : 'Rejected: accent colour.', verdict, score: verdict === 'pass' ? 8 : 5, feedback, outputs: [] }, verdict === 'pass' ? 'Passed.' : `Sent back: ${feedback[0]}`);
  }
  if (role === 'manifest-writer') {
    const b = read('booking.json');
    tool('Read', { file_path: 'booking.json' });
    await sleep(1000);
    const s = b.spec.sample;
    const integ = b.option.timeline.find((t) => t.phase === 'integration');
    const handover = new Date(Date.parse(b.option.launch.window_start) + integ.t_s * 1000).toISOString();
    tool('Write', { file_path: 'out/manifest.json' });
    write('out/manifest.json', {
      booking: b.booking_id, provider: b.provider.name, slot: b.provider.slot,
      payload: { name: 'Sealed gradient furnace cartridge, Al-4.5Cu', massKg: s.mass_g / 1000, dimensionsMm: s.dimensions_mm.split(/\s*x\s*/).map(Number), powerW: b.spec.needs.power_w, hazard: s.hazard, thermalRangeC: [s.temp_min_c, s.temp_max_c], maxGLoad: s.max_g_load, radiationLimitMgy: s.radiation_limit_mgy },
      handover: { date: handover, site: b.option.launch.site_name, daysBeforeLaunch: -integ.t_s / 86400 },
      return: { site: b.option.landing.name, timeToLabH: b.option.profile.time_to_lab_h },
      contacts: { lab: `${b.lab.name}, ${b.lab.team}` },
    });
    await sleep(600);
    return finish({ summary: `Manifest for ${b.provider.name}: ${s.mass_g} g cartridge, handover ${handover.slice(0, 10)}.`, outputs: ['out/manifest.json'] }, `out/manifest.json: ${s.mass_g / 1000} kg, ${s.dimensions_mm} mm, ${b.spec.needs.power_w} W, handover ${handover.slice(0, 10)} at ${b.option.launch.site_name}.`);
  }
  if (role === 'release-manager') {
    const m = read('out/mission.json');
    tool('Read', { file_path: '.loops/qa/report.json' });
    await sleep(900);
    tool('Write', { file_path: 'out/release-notes.md' });
    write('out/release-notes.md', `# Release ${m.id}\n\nFor the lab, ${m.client}: the mission page and the brief. For the provider, ${m.provider}: the cargo manifest.\n\n- Spec: spec/mission.spec.md and out/mission.json\n- Orbit and sample limits: out/analysis.json\n- Page config: site/mission.config.js, checked against both\n- Brief: out/client-brief.md\n- Manifest: out/manifest.json\n\nQA passed the page and the brief. Telemetry and camera feeds are simulated and labelled.\n`);
    await sleep(500);
    return finish({ summary: `Release notes for ${m.id}; ready to deploy.`, outputs: ['out/release-notes.md'] }, 'out/release-notes.md lists what ships and where each part came from.');
  }
  say(`No mock for role ${role}`);
  return finish({ summary: `Mock for ${role} did nothing.`, outputs: [] }, '');
}
main();
