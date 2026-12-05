// The page config must carry the spec and the analysis exactly; the page shows what was agreed, nothing else.
import { readJSON, loadMissionConfig, fail, pass, isNum, near } from './lib.mjs';

const C = loadMissionConfig();
const m = readJSON('out/mission.json');
const a = readJSON('out/analysis.json');
const P = [];
const same = (k, x, y) => { if (JSON.stringify(x) !== JSON.stringify(y)) P.push(`${k} is ${JSON.stringify(x)} in the config but ${JSON.stringify(y)} in out/mission.json`); };
for (const k of ['id', 'sampleId', 'craftId', 'client', 'provider', 'experiment', 'platform', 'launchUtc', 'durationDays', 'altitudeKm']) same(k, C[k], m[k]);
for (const k of ['name', 'lat', 'lon']) { same(`launch.${k}`, C.launch && C.launch[k], m.launch[k]); same(`landing.${k}`, C.landing && C.landing[k], m.landing[k]); }
same('landing.kind', C.landing && C.landing.kind, m.landing.kind);
for (const k of Object.keys(m.process || {})) same(`process.${k}`, C.process && C.process[k], m.process[k]);
if (!Array.isArray(C.results) || C.results.length !== m.results.length) P.push(`results must have the same ${m.results.length} entries as out/mission.json`);
else C.results.forEach((r, i) => same(`results[${i}].name`, r.name, m.results[i].name));
const az = a.launch && a.launch.azimuthDeg;
if (isNum(az) && !near(C.launch && C.launch.azimuthDeg, az, 0.5)) P.push(`launch.azimuthDeg must be ${az} from out/analysis.json`);
if (typeof C.resultsNote !== 'string' || !/simulated/i.test(C.resultsNote)) P.push('resultsNote must say that the mission, telemetry and camera feeds are simulated');
if (/https?:\/\//.test(JSON.stringify(C))) P.push('the config must not load anything from the web');
if (P.length) fail(P);
pass(`config matches ${m.id} and the analysis`);
