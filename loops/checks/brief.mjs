// The client brief is short, plain and honest about what is simulated.
import fs from 'node:fs';
import { readJSON, fail, pass } from './lib.mjs';

const P = [];
if (!fs.existsSync('out/client-brief.md')) fail(['out/client-brief.md does not exist']);
const md = fs.readFileSync('out/client-brief.md', 'utf8');
const m = readJSON('out/mission.json');
const words = md.split(/\s+/).filter(Boolean).length;
if (words < 80 || words > 320) P.push(`the brief has ${words} words, keep it between 80 and 320`);
if (!md.includes(m.id)) P.push(`mention the booking id ${m.id}`);
if (!md.includes(m.client)) P.push(`address the client by name: ${m.client}`);
if (/(telemetry|camera|live)/i.test(md) && !/simulat/i.test(md)) P.push('the brief mentions telemetry or cameras, so it must say the page shows simulated data until flight');
const banned = md.match(/\b(guarantee[ds]?|revolutionary|cutting-edge|seamless(ly)?|world-class|game-chang\w*)\b/gi);
if (banned) P.push(`remove sales words: ${[...new Set(banned.map((w) => w.toLowerCase()))].join(', ')}`);
if (P.length) fail(P);
pass(`${words} words, names ${m.client} and ${m.id}`);
