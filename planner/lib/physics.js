'use strict';
// Orbital environment physics. Every function is deterministic and documented in DATA_SOURCES.md.

const MU = 398600.4418;      // km^3/s^2, Earth gravitational parameter (WGS-84)
const RE = 6378.137;         // km, Earth equatorial radius (WGS-84)
const G0 = 9.80665;          // m/s^2
const SIGMA = 5.670374e-8;   // W/m^2/K^4
const SOLAR_CONST = 1361;    // W/m^2
const EARTH_IR = 237;        // W/m^2, mean outgoing longwave at top of atmosphere
const ALBEDO = 0.3;

function orbitPeriodMin(altKm) { const a = RE + altKm; return 2 * Math.PI * Math.sqrt(a ** 3 / MU) / 60; }
function orbitVelocityKms(altKm) { return Math.sqrt(MU / (RE + altKm)); }
function orbitsPerDay(altKm) { return 1440 / orbitPeriodMin(altKm); }
function altitudeFromMeanMotion(revPerDay) { const n = revPerDay * 2 * Math.PI / 86400; return Math.cbrt(MU / (n * n)) - RE; }
// Sun-synchronous inclination for a circular orbit (J2 nodal precession = 0.9856 deg/day).
function ssoInclinationDeg(altKm) { return Math.acos(-Math.pow((RE + altKm) / 12352.5, 3.5)) * 180 / Math.PI; }

// Vallado, Fundamentals of Astrodynamics and Applications (4th ed.), Table 8-4:
// exponential atmosphere base densities (CIRA-72 / US Standard Atmosphere 1976), mean solar activity.
const DENSITY_TABLE = [
  [100, 5.297e-7], [110, 9.661e-8], [120, 2.438e-8], [130, 8.484e-9], [140, 3.845e-9], [150, 2.070e-9],
  [180, 5.464e-10], [200, 2.789e-10], [250, 7.248e-11], [300, 2.418e-11], [350, 9.518e-12], [400, 3.725e-12],
  [450, 1.585e-12], [500, 6.967e-13], [600, 1.454e-13], [700, 3.614e-14], [800, 1.170e-14], [900, 5.245e-15], [1000, 3.019e-15],
];
const F107_REF = 150; // the table approximates mean solar activity
const AP_REF = 7;

function densityMean(altKm) {
  const t = DENSITY_TABLE;
  if (altKm <= t[0][0]) return t[0][1];
  if (altKm >= t[t.length - 1][0]) return t[t.length - 1][1];
  for (let i = 0; i < t.length - 1; i++) {
    const [h0, r0] = t[i], [h1, r1] = t[i + 1];
    if (altKm >= h0 && altKm <= h1) {
      const f = (altKm - h0) / (h1 - h0);
      return Math.exp(Math.log(r0) + f * (Math.log(r1) - Math.log(r0)));
    }
  }
  return t[t.length - 1][1];
}

// Solar-activity exponent: grows with altitude so that density changes by roughly x2-3 at 200 km,
// x10 at 400 km and x30+ at 600 km between solar minimum (F10.7 ~70) and maximum (~230).
function solarExponent(altKm) { return Math.min(3.2, Math.max(0.3, 0.5 + (altKm - 150) * 0.0055)); }

/** Thermospheric density (kg/m^3) scaled for F10.7 (sfu) and Ap. */
function density(altKm, f107 = F107_REF, ap = AP_REF) {
  const f = Math.max(60, Math.min(300, Number(f107) || F107_REF));
  const solar = Math.pow(f / F107_REF, solarExponent(altKm));
  const geo = Math.min(3, Math.max(0.8, 1 + 0.012 * ((Number(ap) || AP_REF) - AP_REF) * Math.min(1.5, altKm / 400)));
  return densityMean(altKm) * solar * geo;
}

/** Drag residual acceleration, in g: a = 0.5 rho v^2 (Cd A / m). */
function dragResidualG(altKm, cdAOverM, f107, ap) {
  const v = orbitVelocityKms(altKm) * 1000;
  return 0.5 * density(altKm, f107, ap) * v * v * cdAOverM / G0;
}

/** Orbital lifetime (days) by integrating da/dt = -sqrt(mu a) rho (Cd A/m) down to 120 km in 1-day steps. */
function orbitalLifetimeDays(altKm, cdAOverM, f107, ap, maxDays = 9125) {
  const muSI = MU * 1e9;
  let a = (RE + altKm) * 1000;
  const floor = (RE + 120) * 1000;
  let days = 0;
  while (a > floor && days < maxDays) {
    // 1-day step, split into sub-steps when decay is fast so the last days are not overshot.
    let remaining = 86400;
    while (remaining > 0 && a > floor) {
      const h = a / 1000 - RE;
      const rate = Math.sqrt(muSI * a) * density(h, f107, ap) * cdAOverM; // m/s
      const dt = Math.min(remaining, Math.max(60, 2000 / Math.max(rate, 1e-12)));
      a -= rate * dt;
      remaining -= dt;
    }
    days += 1;
  }
  return days;
}

/** Eclipse fraction of a circular orbit for a given beta angle (deg). */
function eclipseFraction(altKm, betaDeg = 0) {
  const r = RE + altKm;
  const beta = Math.abs(betaDeg) * Math.PI / 180;
  const betaStar = Math.asin(RE / r);
  if (beta >= betaStar) return 0;
  const x = Math.sqrt(altKm * altKm + 2 * RE * altKm) / (r * Math.cos(beta));
  return Math.acos(Math.min(1, x)) / Math.PI;
}

// Typical beta angle by orbit type (seasonal mean magnitude, an estimate used for "typical" values).
function typicalBetaDeg(inclinationDeg) {
  if (inclinationDeg > 95) return 22;      // SSO with mid-morning node
  if (inclinationDeg > 45) return 25;      // ISS-like
  return 20;                               // low inclination
}

/** Unprotected exterior equilibrium bounds (estimate): sun-facing plate (hot), isothermal sphere in eclipse (cold). */
function thermalBoundsC(altKm, absorptivity = 0.6, emissivity = 0.8) {
  const F = 0.5 * (1 - Math.sqrt(1 - Math.pow(RE / (RE + altKm), 2))); // sphere view factor to Earth
  const hot = Math.pow((absorptivity * (SOLAR_CONST + ALBEDO * SOLAR_CONST * F) + emissivity * EARTH_IR * F) / (emissivity * SIGMA), 0.25);
  const cold = Math.pow((EARTH_IR * F) / SIGMA, 0.25);
  return { min: Math.round(cold - 273.15), max: Math.round(hot - 273.15) };
}

/**
 * LEO absorbed dose estimate in mGy/day behind ISS-like shielding.
 * Anchor: ~0.35 mGy/day at 410 km, 51.6 deg, moderate activity (ISS dosimetry reports ~0.3-0.5 mGy/day).
 */
function doseRateMgyPerDay(altKm, inclinationDeg, f107 = 120, shieldingFactor = 1) {
  const alt = Math.max(150, Math.min(1000, altKm));
  const altitude = Math.pow(alt / 410, 2.8);                          // trapped protons (SAA) rise steeply with altitude
  const incl = 0.7 + 0.3 * Math.min(90, Math.abs(inclinationDeg)) / 51.6; // more GCR at high latitude
  const solar = Math.min(1.3, Math.max(0.85, 1 + 0.25 * (150 - (Number(f107) || 120)) / 100)); // GCR anti-correlated with activity
  return 0.35 * altitude * incl * solar * shieldingFactor;
}

// Rough SAA passes per day: about a third of LEO orbits cross the anomaly (estimate).
function saaCrossingsPerDay(altKm, inclinationDeg) {
  const share = Math.abs(inclinationDeg) < 20 ? 0.25 : 0.35;
  return Math.round(orbitsPerDay(altKm) * share);
}

/** Subsolar point for a UTC time (NOAA low-precision solar position; ~0.1 deg). */
function subsolarPoint(date) {
  const d = new Date(date);
  const jd = d.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * Math.PI / 180;
  const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * Math.PI / 180;
  const eps = (23.439 - 0.0000004 * n) * Math.PI / 180;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const gmst = (280.46061837 + 360.98564736629 * n) % 360;
  let lon = (ra * 180 / Math.PI) - gmst;
  lon = ((lon + 540) % 360) - 180;
  return { lat: +(decl * 180 / Math.PI).toFixed(3), lon: +lon.toFixed(3) };
}

// Kp to Ap conversion (standard 3-hour equivalent amplitude table).
const KP_AP = [[0, 0], [0.33, 2], [0.67, 3], [1, 4], [1.33, 5], [1.67, 6], [2, 7], [2.33, 9], [2.67, 12], [3, 15], [3.33, 18], [3.67, 22], [4, 27], [4.33, 32], [4.67, 39], [5, 48], [5.33, 56], [5.67, 67], [6, 80], [6.33, 94], [6.67, 111], [7, 132], [7.33, 154], [7.67, 179], [8, 207], [8.33, 236], [8.67, 300], [9, 400]];
function kpToAp(kp) {
  const k = Math.max(0, Math.min(9, Number(kp) || 0));
  for (let i = 0; i < KP_AP.length - 1; i++) {
    const [k0, a0] = KP_AP[i], [k1, a1] = KP_AP[i + 1];
    if (k >= k0 && k <= k1) return Math.round(a0 + (a1 - a0) * (k - k0) / (k1 - k0));
  }
  return 400;
}
function apToKp(ap) {
  const a = Math.max(0, Number(ap) || 0);
  for (let i = 0; i < KP_AP.length - 1; i++) {
    const [k0, a0] = KP_AP[i], [k1, a1] = KP_AP[i + 1];
    if (a >= a0 && a <= a1) return +(k0 + (k1 - k0) * (a - a0) / (a1 - a0)).toFixed(2);
  }
  return 9;
}

module.exports = {
  MU, RE, G0, DENSITY_TABLE, F107_REF,
  orbitPeriodMin, orbitVelocityKms, orbitsPerDay, altitudeFromMeanMotion, ssoInclinationDeg,
  densityMean, density, solarExponent, dragResidualG, orbitalLifetimeDays,
  eclipseFraction, typicalBetaDeg, thermalBoundsC, doseRateMgyPerDay, saaCrossingsPerDay,
  subsolarPoint, kpToAp, apToKp,
};
