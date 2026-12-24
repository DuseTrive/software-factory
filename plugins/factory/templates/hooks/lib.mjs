import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { BUILTIN_PROTECTED, MAX_OUTPUT, loadConfig } from '../../.factory/guard/config.mjs';

export const config = loadConfig();

export async function readInput() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

export function block(message) {
  process.stderr.write(`${message.split('\n').slice(0, MAX_OUTPUT).join('\n')}\n`);
  process.exit(2);
}

export function git(cwd, ...args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

export function nearestDir(path) {
  let dir = path;
  while (dir && !existsSync(dir)) {
    const up = dirname(dir);
    if (up === dir) return process.cwd();
    dir = up;
  }
  if (dir && existsSync(dir) && !lstatSync(dir).isDirectory()) return dirname(dir);
  return dir || process.cwd();
}

export const branchOf = (cwd) => git(cwd, 'rev-parse', '--abbrev-ref', 'HEAD');
export const topOf = (cwd) => git(cwd, 'rev-parse', '--show-toplevel');
export const isMain = (branch) => config.mainBranches.includes(branch);

export function state(session, name) {
  const dir = join(tmpdir(), 'factory-claude-hooks');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${String(session ?? 'none').replace(/[^\w-]/g, '')}-${name}`);
  return {
    get: () => (existsSync(file) ? readFileSync(file, 'utf8') : ''),
    set: (value) => writeFileSync(file, String(value)),
  };
}

export const progressFile = (top, branch) => join(top, '.wrapup', 'progress', `${branch.replace(/[^\w.-]/g, '-')}.md`);

export function readNote(file, maxLines) {
  try {
    if (!lstatSync(file).isFile()) return '';
    return readFileSync(file, 'utf8').slice(0, 65536).split(/\r?\n/).slice(0, maxLines).join('\n').trim();
  } catch {
    return '';
  }
}

export const CHECKPOINT = 'CHECKPOINT: update your progress file now (template in CLAUDE.md), then continue from it. Do not re-read files you have already summarised.';
export const CHANGE = `Do not route around this. Write a change request with /factory:change and ask ${config.owner}.`;
export const lockedHelp = () => `\nLocked paths: ${[...new Set([...BUILTIN_PROTECTED, ...config.protected])].join(', ')}\nYou may: edit other files on a feature branch, or raise a change request (/factory:change).`;
