import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { privateTerms, scrub } from './learnings.mjs';

const USAGE = 'usage: instincts.mjs note <slug> [--text <one line> --tags a,b] | against <slug> | list [--min 1-5] | promote <slug>, each with --project <dir>';
const NEEDED = 2;

const stop = (message, code = 1) => {
  console.error(message);
  process.exit(code);
};
const arg = (name) => {
  const at = process.argv.indexOf(name);
  return at === -1 ? null : (process.argv[at + 1] ?? '');
};

function read(file) {
  if (!existsSync(file)) return {};
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch (error) {
    stop(`instincts: cannot read ${file}, left as it is: ${error.message}`);
  }
  return stop(`instincts: cannot read ${file}, left as it is: not a JSON object`);
}
const entry = (store, slug) => (Object.hasOwn(store, slug) ? store[slug] : undefined);

function write(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const draft = `${file}.${process.pid}.tmp`;
  writeFileSync(draft, `${JSON.stringify(data, null, 2)}\n`);
  renameSync(draft, file);
}

const git = (cwd, ...args) => {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

function identity(project) {
  const remote = git(project, 'config', '--get', 'remote.origin.url');
  const common = git(project, 'rev-parse', '--git-common-dir');
  const id = remote
    ? remote.toLowerCase().replace(/^[a-z+]+:\/\//, '').replace(/^[^/@]*@/, '').replace(':', '/').replace(/\/+$/, '').replace(/\.git$/, '')
    : realpathSync.native(common ? resolve(project, common) : project);
  return createHash('sha256').update(id).digest('hex');
}

const draftLesson = (slug, { text, tags }) => {
  const date = new Date().toISOString().slice(0, 10);
  return ['---', `id: ${date}-${slug}`, `title: ${text}`, `date: ${date}`, `tags: [${tags.join(', ')}]`, '---', 'Problem: this habit is not followed unless it is written down.', `Fix: ${text}`, 'Enforced by: review.', ''].join('\n');
};
const isPrivate = (project, slug) => scrub(draftLesson(slug, { text: 'x', tags: ['area:x'] }), privateTerms(project)).length > 0;

function noted(old, slug) {
  const text = arg('--text') ?? old?.text;
  const tags = arg('--tags')?.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean) ?? old?.tags;
  if (!text?.trim() || /[\r\n]/.test(text) || !tags?.length) stop(USAGE, 2);
  return { text: text.trim(), tags, confidence: Math.min((old?.confidence ?? 0) + 1, 5) };
}

function change({ command, slug, project, file, sharedFile }) {
  const habits = read(file);
  const shared = read(sharedFile);
  const old = entry(habits, slug);
  if (command === 'against' && !old) stop(`instincts: no habit "${slug}" in this project`);
  const habit = command === 'note' ? noted(old, slug) : { ...old, confidence: old.confidence - 1 };
  if (habit.confidence) habits[slug] = habit;
  else delete habits[slug];

  const me = identity(project);
  const seen = (entry(shared, slug) ?? []).filter((hash) => hash !== me);
  if (habit.confidence >= NEEDED && !isPrivate(project, slug)) seen.push(me);
  if (seen.length) shared[slug] = seen;
  else delete shared[slug];

  write(file, habits);
  write(sharedFile, shared);
  console.log(`instincts: ${slug} is at ${habit.confidence}`);
}

function list(habits) {
  const min = Number(arg('--min') ?? NEEDED);
  if (!Number.isInteger(min) || min < 1 || min > 5) stop(USAGE, 2);
  const lines = Object.entries(habits)
    .filter(([, h]) => h.confidence >= min)
    .sort(([, a], [, b]) => b.confidence - a.confidence)
    .map(([slug, h]) => `${h.confidence} ${slug}: ${h.text}`);
  console.log(lines.join('\n') || 'instincts: nothing to show');
}

function promote({ slug, project, file, sharedFile }) {
  const habit = entry(read(file), slug);
  if (!habit) stop(`instincts: no habit "${slug}" in this project`);
  if (isPrivate(project, slug)) stop(`instincts: "${slug}" names something private, it stays in this project`);
  const count = entry(read(sharedFile), slug)?.length ?? 0;
  if (count < NEEDED) stop(`instincts: "${slug}" is at confidence ${NEEDED} or more in ${count} project(s), ${NEEDED} are needed`);
  const draft = draftLesson(slug, habit);
  const problems = scrub(draft, privateTerms(project));
  if (problems.length) stop(['instincts: the draft lesson is refused', ...problems.map((p) => `- ${p}`)].join('\n'));
  process.stdout.write(draft);
}

const [command, slug] = process.argv.slice(2);
const dir = arg('--project');
if (!['note', 'against', 'list', 'promote'].includes(command) || !dir) stop(USAGE, 2);
if (command !== 'list' && !/^[a-z0-9-]{3,60}$/.test(slug ?? '')) stop(USAGE, 2);
const project = resolve(dir);
const file = join(project, '.wrapup', 'instincts.json');
const sharedFile = join(process.env.FACTORY_CLAUDE_HOME || join(homedir(), '.claude'), 'factory', 'instincts.json');
if (command === 'list') list(read(file));
else if (command === 'promote') promote({ slug, project, file, sharedFile });
else change({ command, slug, project, file, sharedFile });
