// Small shared helpers: paths, JSON I/O, shell, globs, markdown frontmatter.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const LOOPS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = path.resolve(LOOPS, '..');
export const RUNS = path.join(LOOPS, 'runs');
export const now = () => new Date().toISOString();

export function readJSON(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}
export function writeJSON(p, value) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, p);
}
export function readText(p, fallback = '') {
  try { return fs.readFileSync(p, 'utf8'); } catch { return fallback; }
}
export function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  return { code: r.status ?? 1, stdout: r.stdout || '', stderr: r.stderr || '', out: `${r.stdout || ''}${r.stderr || ''}` };
}
export function shell(command, cwd, env = {}) {
  return sh('/bin/bash', ['-c', command], { cwd, env: { ...process.env, ...env } });
}
export function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') { re += '.*'; i++; if (glob[i + 1] === '/') i++; }
      else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if ('.+^${}()|[]\\'.includes(c)) re += `\\${c}`;
    else re += c;
  }
  return new RegExp(`^${re}$`);
}
export const matchesAny = (file, globs) => globs.some((g) => globToRegex(g).test(file));

export function frontmatter(md) {
  const out = {};
  if (!md.startsWith('---')) return out;
  const end = md.indexOf('\n---', 3);
  md.slice(3, end).split('\n').forEach((line) => {
    const m = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  });
  return out;
}
export function stripFrontmatter(md) {
  if (!md.startsWith('---')) return md.trim();
  const end = md.indexOf('\n---', 3);
  return end < 0 ? md.trim() : md.slice(md.indexOf('\n', end + 1) + 1).trim();
}
export function newRunId(prefix) {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  return `${prefix}-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
}
// Never copied out of a template: deploy links, git data, OS junk. A copied .vercel link would make a
// booking's deploy land on the template's own Vercel project.
export const NEVER_COPY = ['.vercel', '.git', '.DS_Store', 'node_modules', '.gitignore', '.vercelignore'];
export function copyDir(src, dst, { symlink = [], exclude = NEVER_COPY } = {}) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (exclude.includes(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (symlink.includes(entry.name)) fs.symlinkSync(s, d);
    else if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const C = { dim: '\x1b[2m', off: '\x1b[0m', blue: '\x1b[38;5;147m', amber: '\x1b[38;5;215m', green: '\x1b[38;5;114m', red: '\x1b[38;5;203m' };
export const log = (...a) => console.log(`${C.blue}[loops]${C.off}`, ...a);
export const color = C;
