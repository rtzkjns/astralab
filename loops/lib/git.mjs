// Workspace and worktree management for one run. Each card works on its own branch in its own worktree,
// cut from the run's main branch after its dependencies were merged, so downstream agents
// always start from the upstream agents' output and parallel agents never share files.
import fs from 'node:fs';
import path from 'node:path';
import { sh, copyDir, writeJSON, RUNS, REPO } from './util.mjs';

// Git never walks up out of a run: the ceiling stops it at loops/runs, so a missing .git can never
// make a command land on the shared repo around it.
const git = (cwd, ...args) => {
  if (!fs.existsSync(cwd)) return { code: 1, stdout: '', stderr: `no such directory ${cwd}`, out: `no such directory ${cwd}` };
  return sh('git', args, { cwd, env: { ...process.env, GIT_CEILING_DIRECTORIES: RUNS } });
};

export function initWorkspace(ws, { templateDir, booking, symlink = ['assets', 'vendor'], context = [] }) {
  fs.mkdirSync(ws, { recursive: true });
  git(ws, 'init', '-q', '-b', 'main');
  if (!fs.existsSync(path.join(ws, '.git'))) throw new Error(`git init failed in ${ws}`);
  git(ws, 'config', 'user.name', 'Orbit Assay loops');
  git(ws, 'config', 'user.email', 'loops@localhost');
  git(ws, 'config', 'commit.gpgsign', 'false');
  if (templateDir) copyDir(templateDir, path.join(ws, 'site'), { symlink });
  // read-only context for the agents: repo files copied into context/, because agents only see their worktree
  for (const rel of context) {
    const src = path.resolve(REPO, rel);
    if (!src.startsWith(REPO + path.sep) || !fs.existsSync(src) || !fs.statSync(src).isFile()) continue;
    fs.mkdirSync(path.dirname(path.join(ws, 'context', rel)), { recursive: true });
    fs.copyFileSync(src, path.join(ws, 'context', rel));
  }
  writeJSON(path.join(ws, 'booking.json'), booking);
  fs.writeFileSync(path.join(ws, '.gitignore'), 'node_modules/\n.DS_Store\n');
  git(ws, 'add', '-A');
  git(ws, 'commit', '-q', '-m', 'init: booking and page template');
}
export function addWorktree(ws, wtPath, branch) {
  fs.mkdirSync(path.dirname(wtPath), { recursive: true });
  if (fs.existsSync(wtPath)) removeWorktree(ws, wtPath);
  git(ws, 'branch', '-D', branch);
  const r = git(ws, 'worktree', 'add', '-q', '-b', branch, wtPath, 'main');
  if (r.code !== 0) throw new Error(`worktree add failed: ${r.out}`);
}
export function commitAll(dir, msg) {
  if (!fs.existsSync(path.join(dir, '.git'))) throw new Error(`${dir} is not a run worktree`);
  git(dir, 'add', '-A');
  return git(dir, 'commit', '-q', '-m', msg).code === 0;
}
export const changedFiles = (ws, branch) => git(ws, 'diff', '--name-only', `main...${branch}`).stdout.split('\n').filter(Boolean);
export function merge(ws, branch, msg) {
  const r = git(ws, 'merge', '--no-ff', '-q', '-m', msg, branch);
  if (r.code !== 0) git(ws, 'merge', '--abort');
  return r;
}
export function removeWorktree(ws, wtPath) {
  git(ws, 'worktree', 'remove', '--force', wtPath);
  if (fs.existsSync(wtPath)) fs.rmSync(wtPath, { recursive: true, force: true });
  git(ws, 'worktree', 'prune');
}
export const head = (ws) => git(ws, 'rev-parse', '--short', 'HEAD').stdout.trim();
export const diffRange = (ws, from, to, paths = []) => git(ws, 'diff', `${from}..${to}`, '--', ...paths).stdout;
export function statusFiles(dir) {
  return git(dir, 'status', '--porcelain', '--untracked-files=all').stdout.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '').split(' -> ').pop());
}
export function discard(dir, files) {
  for (const f of files) {
    const tracked = git(dir, 'ls-files', '--error-unmatch', f).code === 0;
    if (tracked) git(dir, 'checkout', '--', f);
    else fs.rmSync(path.join(dir, f), { force: true, recursive: true });
  }
}
