import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PLUGIN, git, node, project } from './helpers.mjs';

export const { parse, scrub } = await import(pathToFileURL(join(PLUGIN, 'scripts', 'learnings.mjs')));
export const SCRIPT = join(PLUGIN, 'scripts', 'instincts.mjs');
export const SLUG = 'check-before-retry';
export const TEXT = 'Read the failure output before retrying a command';
export const TAGS = 'stack:any,area:testing';

export const temp = () => mkdtempSync(join(tmpdir(), 'factory-home-'));
export function home() {
  const dir = temp();
  Object.assign(process.env, { FACTORY_CLAUDE_HOME: dir, HOME: dir, USERPROFILE: dir });
  return join(dir, 'factory', 'instincts');
}
export const marks = (store) => (existsSync(store) ? readdirSync(store).flatMap((d) => readdirSync(join(store, d)).map((f) => `${d}/${f}`)) : []);
// WHY: identical helper projects made in the same second share a first commit, so each needs its own.
export function fresh() {
  const dir = project();
  git(dir, 'commit', '-q', '--amend', '-m', randomUUID());
  git(dir, 'branch', '-f', 'main', 'HEAD');
  return dir;
}
export const run = (dir, ...args) => {
  const r = node(dir, SCRIPT, ...args, '--project', dir);
  assert.doesNotMatch(r.stderr, /Cannot find module/);
  return r;
};
export const ok = (dir, ...args) => {
  const r = run(dir, ...args);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
export const note = (dir, slug = SLUG, text = TEXT, tags = TAGS) => ok(dir, 'note', slug, '--text', text, '--tags', tags);
export const twice = (dir, slug = SLUG, text = TEXT) => {
  note(dir, slug, text);
  ok(dir, 'note', slug);
};
export const line = (dir, slug = SLUG) => ok(dir, 'list', '--min', '1').split('\n').find((l) => l.includes(slug)) ?? '';
export const confidence = (dir, slug = SLUG) => Number(line(dir, slug).replace(slug, '').match(/\b\d\b/)?.[0] ?? 0);
export const refused = (dir, pattern, slug = SLUG) => {
  const r = run(dir, 'promote', slug);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, pattern);
  assert.equal(parse(r.stdout), null);
};
