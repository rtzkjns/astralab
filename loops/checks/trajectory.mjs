// The trajectory analyst's numbers are recomputed here from first principles. Either Earth radius is
// accepted for the period and speed (6371 km mean or 6378.137 km equatorial); J2 uses the equatorial radius.
import { readJSON, fail, pass, isNum, near, MU, launchAzimuths, angleDiff } from './lib.mjs';

const t = readJSON('out/trajectory.json');
const b = readJSON('booking.json');
const prof = (b.option && b.option.profile) || {};
const site = (b.option && b.option.launch) || {};
const alt = prof.altitude_km;
const inc = prof.inclination_deg;
const days = isNum(prof.mission_duration_s) ? prof.mission_duration_s / 86400 : null;
const P = [];
const o = t.orbit || {};
const g = t.groundTrack || {};
const d = t.deorbit || {};

if (!isNum(alt) || !isNum(inc)) fail(['booking.json has no option.profile.altitude_km or inclination_deg to check against']);
if (!near(o.altitudeKm, alt, 1)) P.push(`orbit.altitudeKm is ${o.altitudeKm} but booking.json option.profile.altitude_km is ${alt}`);
if (!near(o.inclinationDeg, inc, 0.1)) P.push(`orbit.inclinationDeg is ${o.inclinationDeg} but booking.json option.profile.inclination_deg is ${inc}`);

const RADII = [6371.0, 6378.137];
const periodMin = (re) => (2 * Math.PI * Math.sqrt((re + alt) ** 3 / MU)) / 60;
const speed = (re) => Math.sqrt(MU / (re + alt));
if (!RADII.some((re) => near(o.periodMin, periodMin(re), periodMin(re) * 0.003))) P.push(`orbit.periodMin is ${o.periodMin} but Kepler gives ${periodMin(6371).toFixed(2)} min (R 6371 km) or ${periodMin(6378.137).toFixed(2)} min (R 6378.137 km) at ${alt} km`);
if (!RADII.some((re) => near(o.velocityKms, speed(re), speed(re) * 0.005))) P.push(`orbit.velocityKms is ${o.velocityKms} but sqrt(mu/r) gives ${speed(6371).toFixed(3)} or ${speed(6378.137).toFixed(3)} km/s`);
if (days && isNum(o.periodMin)) {
  const n = (days * 1440) / o.periodMin;
  if (!near(o.orbits, n, Math.max(2, n * 0.02))) P.push(`orbit.orbits is ${o.orbits} but ${days} days at ${o.periodMin} min per orbit is about ${Math.floor(n)}`);
}

const az = t.launch && t.launch.azimuthDeg;
if (isNum(site.lat)) {
  const cands = launchAzimuths(site.lat, inc);
  if (!isNum(az) || !cands.some((c) => angleDiff(c, az) <= 1.5)) P.push(`launch.azimuthDeg is ${az} but sin(az) = cos(i)/cos(lat) gives ${cands.map((c) => c.toFixed(1)).join(' or ')} deg for i ${inc}, lat ${site.lat}`);
}

const J2 = 1.08263e-3;
const RE = 6378.137;
const a = RE + alt;
const nRad = Math.sqrt(MU / a ** 3);
const node = -1.5 * nRad * J2 * (RE / a) ** 2 * Math.cos((inc * Math.PI) / 180) * 86400 * (180 / Math.PI);
if (!near(g.nodalRegressionDegPerDay, node, Math.max(0.02, Math.abs(node) * 0.05))) P.push(`groundTrack.nodalRegressionDegPerDay is ${g.nodalRegressionDegPerDay} but -1.5 n J2 (Re/a)^2 cos(i) gives ${node.toFixed(3)} deg/day (J2 1.08263e-3, Re 6378.137 km)`);
const sso = Math.abs(node - 0.9856) < 0.05;
if (g.sunSynchronous !== sso) P.push(`groundTrack.sunSynchronous must be ${sso}: the node moves ${node.toFixed(3)} deg/day and a sun-synchronous orbit needs 0.9856`);
if (isNum(o.periodMin)) {
  const shift = (360 / 1436.068 - node / 1440) * o.periodMin;
  if (!near(g.shiftDegPerOrbit, shift, Math.max(0.3, shift * 0.03))) P.push(`groundTrack.shiftDegPerOrbit is ${g.shiftDegPerOrbit} but the Earth turns about ${shift.toFixed(2)} deg under the orbit in one period`);
}

if (!isNum(d.deltaVms) || d.deltaVms < 30 || d.deltaVms > 400) P.push(`deorbit.deltaVms is ${d.deltaVms}; a deorbit burn from low orbit is tens to a few hundred m/s. Compute it with vis-viva for the entry perigee you assume`);
if (!Array.isArray(t.checks) || t.checks.length < 2 || t.checks.some((c) => typeof c.ok !== 'boolean')) P.push('checks[] must hold at least two rechecks, each with ok true or false');
if (!Array.isArray(t.assumptions) || !t.assumptions.length) P.push('assumptions must list what the numbers rest on');
if (P.length) fail(P);
pass(`period ${o.periodMin} min, ${o.velocityKms} km/s, azimuth ${az}, node ${g.nodalRegressionDegPerDay} deg/day, deorbit ${d.deltaVms} m/s`);
