// out/mission.json is the machine-readable half of the booking spec. It must be complete and match the booking.
import { readJSON, fail, pass, isStr, isNum, near } from './lib.mjs';

const m = readJSON(process.argv[2] || 'out/mission.json');
const booking = readJSON('booking.json');
const opt = booking.option || {};
const P = [];
for (const k of ['id', 'sampleId', 'craftId', 'client', 'experiment', 'platform', 'launchUtc']) if (!isStr(m[k])) P.push(`${k} must be a non-empty string`);
if (isStr(m.id) && m.id !== booking.booking_id) P.push(`id is "${m.id}" but the booking is ${booking.booking_id}`);
if (isStr(m.client) && booking.lab && m.client !== booking.lab.name) P.push(`client is "${m.client}" but the booking's lab is "${booking.lab.name}"`);
if (!isStr(m.provider)) P.push('provider must name the flight provider from booking.json');
else if (booking.provider && m.provider !== booking.provider.name) P.push(`provider is "${m.provider}" but the booking says "${booking.provider.name}"`);
if (isStr(m.launchUtc) && Number.isNaN(Date.parse(m.launchUtc))) P.push('launchUtc must be an ISO date');
for (const side of ['launch', 'landing']) {
  const s = m[side];
  if (!s || !isStr(s.name) || !isNum(s.lat) || !isNum(s.lon)) { P.push(`${side} needs name, lat and lon`); continue; }
  const o = opt[side];
  if (o && (!near(s.lat, o.lat, 0.05) || !near(s.lon, o.lon, 0.05))) P.push(`${side} is at ${s.lat}, ${s.lon} but the chosen option says ${o.lat}, ${o.lon}`);
}
if (m.landing && !['ocean', 'land'].includes(m.landing.kind)) P.push('landing.kind must be "ocean" or "land"');
if (opt.landing && opt.landing.kind && m.landing && m.landing.kind !== opt.landing.kind) P.push(`landing.kind is "${m.landing && m.landing.kind}" but the option says "${opt.landing.kind}"`);
const prof = opt.profile || {};
if (!isNum(m.durationDays) || m.durationDays <= 0) P.push('durationDays must be a positive number');
else if (isNum(prof.mission_duration_s) && !near(m.durationDays, prof.mission_duration_s / 86400, prof.mission_duration_s / 86400 * 0.02)) P.push(`durationDays is ${m.durationDays} but the option flies ${(prof.mission_duration_s / 86400).toFixed(2)} days`);
if (!isNum(m.altitudeKm)) P.push('altitudeKm must be a number');
else if (isNum(prof.altitude_km) && !near(m.altitudeKm, prof.altitude_km, 1)) P.push(`altitudeKm is ${m.altitudeKm} but the option says ${prof.altitude_km}`);
if (!(m.inclinationDeg === null || isNum(m.inclinationDeg))) P.push('inclinationDeg must be a number or null');
const pr = m.process || {};
for (const k of ['camera', 'heating', 'active', 'cooling', 'ready', 'complete', 'rateLabel', 'rateUnit']) if (!isStr(pr[k])) P.push(`process.${k} must be a non-empty string`);
if (!isNum(pr.zoneTempC)) P.push('process.zoneTempC must be a number');
if (!isNum(pr.rate) || pr.rate <= 0) P.push('process.rate must be a positive number');
if (!Array.isArray(m.results) || m.results.length < 1 || m.results.length > 4) P.push('results must list 1 to 4 measurements');
else m.results.forEach((r, i) => {
  if (!isStr(r.name) || !isNum(r.flight) || !isNum(r.ground) || typeof r.unit !== 'string' || !isStr(r.note)) P.push(`results[${i}] needs name, flight, ground, unit and note`);
});
if (P.length) fail(P);
pass(`${m.id} for ${m.client}, ${m.launch.name} to ${m.landing.name}, ${m.durationDays} d at ${m.altitudeKm} km`);
