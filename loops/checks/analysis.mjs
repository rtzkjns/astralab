// The analyst's numbers are recomputed here from first principles. The agent cannot pass by asserting them.
import { readJSON, fail, pass, isNum, near, periodMin, launchAzimuths, angleDiff } from './lib.mjs';

const a = readJSON('out/analysis.json');
const m = readJSON('out/mission.json');
const booking = readJSON('booking.json');
const P = [];
const o = a.orbit || {};
const T = periodMin(m.altitudeKm);
if (!isNum(o.periodMin)) P.push('orbit.periodMin must be a number');
else if (!near(o.periodMin, T, T * 0.01)) P.push(`orbit.periodMin is ${o.periodMin} but Kepler gives ${T.toFixed(2)} min for ${m.altitudeKm} km (mu 398600.4418 km^3/s^2, R 6371 km)`);
const N = Math.floor((m.durationDays * 1440) / T);
if (!isNum(o.orbits)) P.push('orbit.orbits must be a number');
else if (!near(o.orbits, N, Math.max(2, N * 0.02))) P.push(`orbit.orbits is ${o.orbits} but ${m.durationDays} days at ${T.toFixed(2)} min per orbit is ${N}`);
const az = a.launch && a.launch.azimuthDeg;
if (isNum(m.inclinationDeg)) {
  const cands = launchAzimuths(m.launch.lat, m.inclinationDeg);
  if (!isNum(az)) P.push('launch.azimuthDeg must be a number');
  else if (!cands.some((c) => angleDiff(c, az) <= 1.5)) P.push(`launch.azimuthDeg is ${az} but sin(az) = cos(i)/cos(lat) gives ${cands.map((c) => c.toFixed(1)).join(' or ')} deg for i ${m.inclinationDeg}, lat ${m.launch.lat}`);
} else if (!(az === null || az === undefined || near(az, 90, 1.5))) P.push('without an inclination, launch.azimuthDeg should be 90 or null');
const e = a.environment || {};
if (!isNum(e.radiationTotalMgy) || e.radiationTotalMgy < 0) P.push('environment.radiationTotalMgy must be a non-negative number');
if (typeof e.within_sample_limits !== 'boolean') P.push('environment.within_sample_limits must be true or false');
const lim = booking.spec && booking.spec.sample && booking.spec.sample.radiation_limit_mgy;
const gmax = booking.spec && booking.spec.sample && booking.spec.sample.max_g_load;
if (isNum(gmax) && isNum(e.reentryPeakG) && e.reentryPeakG > gmax && e.within_sample_limits !== false) P.push(`reentry ${e.reentryPeakG} g is over the sample limit of ${gmax} g, so within_sample_limits must be false and you must ask a blocking question`);
if (isNum(lim) && isNum(e.radiationTotalMgy) && e.radiationTotalMgy > lim && e.within_sample_limits !== false) P.push(`radiation ${e.radiationTotalMgy} mGy is over the sample limit of ${lim} mGy, so within_sample_limits must be false and you must ask a blocking question`);
if (!isNum(e.reentryPeakG) || e.reentryPeakG < 1 || e.reentryPeakG > 15) P.push('environment.reentryPeakG must be a number between 1 and 15');
if (!Array.isArray(a.assumptions) || a.assumptions.length === 0) P.push('assumptions must list what the estimates rest on');
if (P.length) fail(P);
pass(`period ${o.periodMin} min, ${o.orbits} orbits, azimuth ${az}, ${e.radiationTotalMgy} mGy`);
