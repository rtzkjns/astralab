// Release notes say what ships and cite where each part came from.
import fs from 'node:fs';
import { readJSON, fail, pass } from './lib.mjs';

if (!fs.existsSync('out/release-notes.md')) fail(['out/release-notes.md does not exist']);
const md = fs.readFileSync('out/release-notes.md', 'utf8');
const m = readJSON('out/mission.json');
const P = [];
if (!md.includes(m.id)) P.push(`mention ${m.id}`);
for (const f of ['spec/mission.spec.md', 'out/analysis.json', 'site/mission.config.js', 'out/client-brief.md']) if (!md.includes(f)) P.push(`cite ${f}`);
const words = md.split(/\s+/).filter(Boolean).length;
if (words > 260) P.push(`${words} words is too long, keep it under 260`);
if (P.length) fail(P);
pass(`release notes for ${m.id}, ${words} words`);
