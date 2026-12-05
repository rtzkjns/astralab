// Shared helpers for the deterministic checks. A check prints what is wrong in words an agent can act on
// and exits 1, or prints a one-line pass and exits 0. Checks never trust the agent's own report.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

export const cwd = process.cwd();
export function readJSON(rel) {
  const p = path.resolve(cwd, rel);
  if (!fs.existsSync(p)) fail([`${rel} does not exist`]);
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { fail([`${rel} is not valid JSON: ${e.message}`]); }
}
export function loadMissionConfig(rel = 'site/mission.config.js') {
  const p = path.resolve(cwd, rel);
  if (!fs.existsSync(p)) fail([`${rel} does not exist`]);
  const sandbox = { window: {} };
  try { vm.runInNewContext(fs.readFileSync(p, 'utf8'), sandbox, { timeout: 1000 }); } catch (e) { fail([`${rel} does not run: ${e.message}`]); }
  if (!sandbox.window.MISSION) fail([`${rel} must set window.MISSION = {...}`]);
  return sandbox.window.MISSION;
}
export function fail(problems) {
  console.log(`FAIL ${path.basename(process.argv[1])}`);
  for (const p of problems) console.log(`- ${p}`);
  process.exit(1);
}
export function pass(msg) {
  console.log(`PASS ${path.basename(process.argv[1])}: ${msg}`);
  process.exit(0);
}
export const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const near = (a, b, tol) => isNum(a) && isNum(b) && Math.abs(a - b) <= tol;
export const MU = 398600.4418; // km^3/s^2
export const RE = 6371.0; // mean Earth radius, km
export const periodMin = (altKm, re = RE) => (2 * Math.PI * Math.sqrt(Math.pow(re + altKm, 3) / MU)) / 60;
export function launchAzimuths(latDeg, incDeg) {
  const c = Math.cos((incDeg * Math.PI) / 180) / Math.cos((latDeg * Math.PI) / 180);
  if (Math.abs(c) > 1) return [90];
  const a = (Math.asin(c) * 180) / Math.PI;
  return [(a + 360) % 360, (180 - a + 360) % 360];
}
export const angleDiff = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
