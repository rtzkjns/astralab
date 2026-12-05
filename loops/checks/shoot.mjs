// Headless screenshots of the built page at chosen mission points (?p=0..1). Fails on page errors or blank renders.
// Usage: node shoot.mjs <siteDir> <outDir> [p ...]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [siteDir = 'site', outDir = '.loops/shots', ...pts] = process.argv.slice(2);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!fs.existsSync(CHROME)) { console.log('SKIP shoot.mjs: Chrome not found (set CHROME to its path)'); process.exit(0); }
const index = path.resolve(siteDir, 'index.html');
if (!fs.existsSync(index)) { console.log(`FAIL shoot.mjs\n- ${siteDir}/index.html does not exist`); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'loops-chrome-'));
const problems = [];
const shots = [];
for (const p of pts.length ? pts : ['0.03', '0.45', '0.97']) {
  const out = path.resolve(outDir, `p${p}.png`);
  fs.rmSync(out, { force: true });
  const r = spawnSync(CHROME, ['--headless=new', `--user-data-dir=${prof}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist', '--hide-scrollbars', '--window-size=1440,900', '--virtual-time-budget=12000', '--enable-logging=stderr', '--v=0',
    `--screenshot=${out}`, `file://${index}?p=${p}`], { encoding: 'utf8', timeout: 120000 });
  const errs = (r.stderr || '').split('\n').filter((l) => /Uncaught|SyntaxError|TypeError|ReferenceError|RangeError/.test(l)).slice(0, 3);
  if (errs.length) problems.push(`page errors at p=${p}: ${errs.map((e) => e.replace(/^.*CONSOLE[^\]]*\]\s*/, '').slice(0, 220)).join(' | ')}`);
  if (!fs.existsSync(out) || fs.statSync(out).size < 30000) { problems.push(`no usable screenshot at p=${p}`); continue; }
  spawnSync('sips', ['-Z', '1100', out], { encoding: 'utf8' });
  shots.push(path.relative(process.cwd(), out));
}
fs.rmSync(prof, { recursive: true, force: true });
if (problems.length) { console.log('FAIL shoot.mjs'); problems.forEach((p) => console.log(`- ${p}`)); process.exit(1); }
console.log(`PASS shoot.mjs: ${shots.join(', ')}`);
