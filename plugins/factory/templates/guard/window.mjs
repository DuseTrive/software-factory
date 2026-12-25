import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

export const WINDOW = '.factory/unlock.json';
const NEVER = [WINDOW, '.factory/protected.lock', '.factory/config.json', '.factory/baseline.json'];
const MACHINERY = ['.factory/guard/', '.claude/hooks/', '.claude/settings.json', '.githooks/'];

const json = (file) => {
  try {
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
};

const branchIn = (root) => {
  try {
    return execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

const untracked = (root) => {
  const r = spawnSync('git', ['ls-files', '--', `:(icase)${WINDOW}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return r.status === 0 && r.stdout.trim() === '';
};

export function readWindow(root) {
  const none = { open: false, expired: false, branch: '', until: 0, all: false };
  const w = untracked(root) ? json(`${root}/${WINDOW}`) : null;
  const until = Date.parse(w?.until);
  if (!w || typeof w.branch !== 'string' || !w.branch || Number.isNaN(until)) return none;
  const mains = json(`${root}/.factory/config.json`)?.mainBranches ?? ['main', 'master'];
  const current = branchIn(root);
  const live = until > Date.now();
  return { open: live && current === w.branch && !mains.includes(current), expired: !live && current === w.branch, branch: w.branch, until, all: w.all === true };
}

export function windowAllows(root, relPath) {
  const w = readWindow(root);
  if (!w.open) return false;
  const rel = String(relPath).replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  if (NEVER.includes(rel)) return false;
  return w.all || !MACHINERY.some((m) => (m.endsWith('/') ? rel.startsWith(m) : rel === m));
}
