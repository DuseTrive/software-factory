import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { readWindow, windowAllows } from './window.mjs';
import { BUILTIN_PROTECTED, ROOT, isEntry, loadConfig, matcher, relative } from './config.mjs';

export const LOCK = '.factory/protected.lock';
const UNREADABLE = 'unreadable';

const config = loadConfig();
const matches = matcher([...BUILTIN_PROTECTED, ...config.protected]);

export const isProtected = (file, root = ROOT) => matches(relative(file, root));

const sha = (text) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });

function jsonKeyHash(spec, read) {
  const [file, key] = spec.split('#');
  try {
    return sha(JSON.stringify(JSON.parse(read(file))[key] ?? null));
  } catch {
    return 'missing';
  }
}

export function snapshot() {
  const out = {};
  for (const spec of config.protectedJsonKeys) out[spec] = jsonKeyHash(spec, (f) => readFileSync(`${ROOT}/${f}`, 'utf8'));
  const files = git('ls-files', '-z').split('\0').filter(Boolean);
  for (const f of files) {
    if (f === LOCK || !matches(f) || gone(f)) continue;
    try {
      out[f] = sha(readFileSync(`${ROOT}/${f}`, 'utf8'));
    } catch {
      out[f] = UNREADABLE;
    }
  }
  return out;
}

// WHY: under a broken link every file gives ENOENT, so the nearest existing parent must be a real folder.
function gone(file) {
  for (let rel = file; rel !== '.'; rel = posix.dirname(rel)) {
    try {
      const info = lstatSync(`${ROOT}/${rel}`);
      return rel !== file && info.isDirectory();
    } catch (error) {
      if (error.code !== 'ENOENT') return false;
    }
  }
  return true;
}

function relock() {
  const now = snapshot();
  const unreadable = Object.keys(now).filter((k) => now[k] === UNREADABLE);
  if (unreadable.length) {
    console.log(`protected: lock not written, cannot read: ${unreadable.join(', ')}`);
    process.exitCode = 1;
    return;
  }
  let old = {};
  try {
    old = JSON.parse(readFileSync(`${ROOT}/${LOCK}`, 'utf8'));
  } catch {
    console.log('protected: no readable old lock to compare with');
  }
  for (const k of Object.keys(old).filter((k) => !(k in now))) console.log(`protected: removed from the lock: ${k}`);
  writeFileSync(`${ROOT}/${LOCK}`, `${JSON.stringify(now, null, 1)}\n`);
  console.log(`protected: lock written (${Object.keys(now).length} entries). Review the diff, then commit ${LOCK}.`);
}

export function diffLock(lock, now) {
  const keys = [...new Set([...Object.keys(lock), ...Object.keys(now)])].sort();
  return keys.filter((k) => lock[k] !== now[k]).map((k) => `${k}: ${!(k in lock) ? 'added' : !(k in now) ? 'removed' : 'changed'}`);
}

export function changedSince(base) {
  const names = git('diff', '--name-only', '-z', `${base}...HEAD`).split('\0').filter(Boolean);
  const hits = names.filter((f) => matches(f));
  for (const spec of config.protectedJsonKeys) {
    const before = jsonKeyHash(spec, (f) => git('show', `${base}:${f}`));
    const after = jsonKeyHash(spec, (f) => readFileSync(`${ROOT}/${f}`, 'utf8'));
    if (before !== after) hits.push(spec);
  }
  return hits;
}

export function checkLock() {
  if (!existsSync(`${ROOT}/${LOCK}`)) return [`${LOCK} is missing. ${config.owner} runs: node .factory/guard/protected.mjs --relock`];
  return diffLock(JSON.parse(readFileSync(`${ROOT}/${LOCK}`, 'utf8')), snapshot());
}

export function lockReport({ ci = false } = {}) {
  const bad = checkLock();
  const w = readWindow(ROOT);
  const out = { findings: [], notes: [] };
  if (w.expired) out.findings.push('protected/window expired: run ship.mjs to relock');
  const deferred = (l) => w.open && !ci && !l.startsWith(LOCK) && windowAllows(ROOT, l.split(/[:#]/)[0], w);
  if (w.open && !ci) out.notes.push(`unlocked until ${new Date(w.until).toLocaleTimeString()}; ship.mjs will relock`);
  out.findings.push(...bad.filter((l) => !deferred(l)).map((l) => `protected/lock ${l}`));
  return out;
}

if (isEntry(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--relock')) relock();
  else if (args.includes('--base')) {
    const base = args[args.indexOf('--base') + 1];
    const hits = changedSince(base);
    const approved = Boolean(config.approvalLabel) && (process.env.PR_LABELS ?? '').split(',').filter(Boolean).includes(config.approvalLabel);
    if (hits.length && !approved) {
      console.log([`protected: ${hits.length} protected path(s) changed since ${base}. Needs the "${config.approvalLabel}" label (${config.owner} only).`, ...hits.slice(0, 50)].join('\n'));
      process.exitCode = 1;
    } else console.log(hits.length ? `protected: ${hits.length} change(s), approved by label` : 'protected: no protected path changed');
  } else {
    const { findings, notes } = lockReport({ ci: args.includes('--ci') });
    if (findings.length) {
      console.log([`protected: ${findings.length} problem(s) with ${LOCK}. Raise a change request (/factory:change); only ${config.owner} relocks.`, ...findings.slice(0, 50)].join('\n'));
      process.exitCode = 1;
    } else console.log(notes.length ? `protected: ${notes[0]}` : 'protected: ok');
  }
}
