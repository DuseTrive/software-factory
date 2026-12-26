import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SHIPPED = join(HERE, '..', 'learnings');
const NAMESPACES = ['stack', 'setup', 'area', 'phase', 'os'];
const MAX_BODY = 1200;
const MAX_TITLE = 200;
const GENERIC = new Set(['src', 'lib', 'app', 'api', 'web', 'test', 'tests', 'docs', 'main', 'index', 'core', 'utils', 'config', 'server', 'client', 'shared', 'common', 'scripts', 'tools', 'build', 'package', 'readme', 'project', 'module', 'types', 'models', 'services', 'components', 'hooks', 'guard', 'factory', 'claude', 'owner']);

export function parse(text) {
  const m = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].trim();
  }
  const tags = (meta.tags ?? '').replace(/^\[|\]$/g, '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  return { id: meta.id ?? '', title: meta.title ?? '', date: meta.date ?? '', tags, body: m[2].trim() };
}

export function load(dir = SHIPPED) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'INDEX.md').sort().map((f) => parse(readFileSync(join(dir, f), 'utf8'))).filter(Boolean);
}

export function find(lessons, wanted, { any = false } = {}) {
  const tags = wanted.map((t) => t.toLowerCase());
  const hit = (lesson) => {
    const has = (t) => lesson.tags.includes(t) || (t.includes(':') && lesson.tags.includes(`${t.split(':')[0]}:any`));
    return any ? tags.some(has) : tags.every(has);
  };
  return lessons.filter(hit);
}

const git = (cwd, ...args) => {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};
const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
};

export function privateTerms(project) {
  const root = resolve(project);
  const config = readJson(join(root, '.factory', 'config.json'));
  const remote = git(root, 'config', '--get', 'remote.origin.url').replace(/\.git$/, '').split(/[/:]/).slice(-2);
  const OWN = /^(\.factory|\.claude|\.githooks|\.github|\.wrapup|docs\/factory|docs\/map)\/|^(CLAUDE|CORRECTIONS|README|LICENSE)\b/;
  const files = git(root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter((f) => f && !OWN.test(f));
  const brief = existsSync(join(root, 'docs/factory/01-brief.md')) ? readFileSync(join(root, 'docs/factory/01-brief.md'), 'utf8') : '';
  const identity = clean([
    basename(root),
    ...remote,
    config.owner,
    ...(config.privateTerms ?? []),
    readJson(join(root, 'package.json')).name,
    brief.match(/^#\s+(.+)$/m)?.[1],
    git(root, 'config', 'user.name'),
    git(root, 'config', 'user.email'),
  ]);
  const names = files.map((f) => basename(f).replace(/\.[^.]+$/, '')).filter((n) => n.length >= 6);
  const written = clean([...names, ...files.filter((f) => f.includes('/'))]).filter((t) => !identity.includes(t));
  return Object.assign([...identity, ...written], { files: new Set(written) });
}

const clean = (terms) => [...new Set(terms.filter((t) => typeof t === 'string').map((t) => t.trim().toLowerCase()).filter((t) => t.length >= 3 && !GENERIC.has(t)))];

const PATTERNS = [
  ['code block', /```|~~~/],
  ['URL', /\bhttps?:\/\/|\bwww\./i],
  ['email address', /[\w.+-]+@[\w-]+\.[\w.-]+/],
  ['IP address', /\b\d{1,3}(\.\d{1,3}){3}\b/],
  ['GUID', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i],
  ['token-like string', /(?<![A-Za-z0-9+/_])(?=[A-Za-z0-9+/_]*\d)(?=[A-Za-z0-9+/_]*[A-Za-z])[A-Za-z0-9+/_]{24,}(?![A-Za-z0-9+/_])/],
  ['absolute or home path', /(^|\s)([A-Za-z]:\\|~\/|\/(home|Users|mnt|var|etc)\/)/],
  ['long inline code', /`[^`\n]{61,}`/],
];

const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;
const fold = (s, gap = '') => s.normalize('NFKD').toLowerCase().replace(INVISIBLE, gap).replace(/\p{M}/gu, '');
const WORD = /[\p{Script=Latin}\p{Nd}]+|[^\P{L}\p{Script=Latin}]+/gu;
const NEIGHBOUR = /[\p{Script=Latin}\p{Nd}]/u;

function joined(folded) {
  const starts = new Map();
  const ends = new Map();
  let letters = '';
  for (const { 0: word, index } of folded.matchAll(WORD)) {
    starts.set(letters.length, index);
    letters += word;
    ends.set(letters.length, index + word.length);
  }
  return { letters, starts, ends };
}

function first(haystack, needle, bounded) {
  for (let at = haystack.indexOf(needle); needle && at !== -1; at = haystack.indexOf(needle, at + 1)) if (bounded(at, at + needle.length)) return [at, at + needle.length];
  return null;
}

// WHY: indexOf over the joined words, not a regex with optional separators, so long terms cannot backtrack.
function named(folded, terms) {
  const { letters, starts, ends } = joined(folded);
  const alone = (from, to) => !NEIGHBOUR.test(folded.charAt(from - 1)) && !NEIGHBOUR.test(folded.charAt(to));
  const loosely = (whole) => {
    const squashed = (whole.match(WORD) ?? []).join('');
    if (squashed.length < 3) return null;
    const hit = first(letters, squashed, (from, to) => starts.has(from) && ends.has(to));
    return hit && [starts.get(hit[0]), ends.get(hit[1])];
  };
  return terms.flatMap((term) => {
    const whole = fold(term);
    const hit = first(folded, whole, alone) ?? (terms.files?.has(term) ? null : loosely(whole));
    return hit ? [[term, folded.slice(...hit).replace(/\s+/g, ' ')]] : [];
  });
}

export function scrub(text, terms) {
  const lesson = parse(text);
  if (!lesson) return ['missing frontmatter (id, title, date, tags)'];
  const problems = [];
  const header = text.replace(/\r\n/g, '\n').split('\n---\n')[0].split('\n').slice(1);
  if (header.some((line) => !/^(id|title|date|tags):/.test(line))) problems.push('frontmatter may hold only id, title, date and tags');
  if (new Set(header.map((line) => line.split(':')[0])).size < header.length) problems.push('frontmatter repeats a key');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lesson.date)) problems.push('date must be YYYY-MM-DD');
  if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9-]{3,60}$/.test(lesson.id)) problems.push('id must be YYYY-MM-DD-short-slug');
  if (!lesson.title) problems.push('title is empty');
  if (lesson.title.length > MAX_TITLE) problems.push(`title is ${lesson.title.length} characters, limit ${MAX_TITLE}`);
  if (!lesson.tags.length) problems.push('at least one tag is required');
  for (const tag of lesson.tags) if (!NAMESPACES.includes(tag.split(':')[0]) || !/^[a-z]+:[a-z0-9.+#-]+$/.test(tag)) problems.push(`tag "${tag}" must be <${NAMESPACES.join('|')}>:<value>`);
  if (lesson.body.length > MAX_BODY) problems.push(`body is ${lesson.body.length} characters, limit ${MAX_BODY}`);
  const bare = text.replace(INVISIBLE, '');
  for (const [label, re] of PATTERNS) if (re.test(text) || re.test(bare)) problems.push(`contains a ${label}`);
  const found = new Map(['', ' '].flatMap((gap) => named(fold(text, gap), terms)));
  for (const [term, words] of found) problems.push(`names something from the project: "${term}" (matched "${words}")`);
  return problems;
}

export function writeIndex(dir) {
  const lessons = load(dir);
  const byTag = new Map();
  for (const l of lessons) for (const t of l.tags) byTag.set(t, [...(byTag.get(t) ?? []), l.id]);
  const out = ['# Learnings index', '', 'Generated by `scripts/learnings.mjs index`. Pull lessons with `learnings.mjs find --tags <a,b>`.', '', '| Tag | Lessons |', '| --- | --- |', ...[...byTag.keys()].sort().map((t) => `| \`${t}\` | ${byTag.get(t).join(', ')} |`), '', '| Id | Title | Tags |', '| --- | --- | --- |', ...lessons.map((l) => `| ${l.id} | ${l.title} | ${l.tags.join(' ')} |`), ''];
  writeFileSync(join(dir, 'INDEX.md'), out.join('\n'));
  return lessons.length;
}

const arg = (name) => {
  const at = process.argv.indexOf(name);
  return at === -1 ? null : process.argv[at + 1];
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = process.argv[2];
  const repoDir = arg('--repo') ? join(resolve(arg('--repo')), 'plugins', 'factory', 'learnings') : SHIPPED;
  if (command === 'find') {
    const hits = find(load(repoDir), (arg('--tags') ?? '').split(',').filter(Boolean), { any: process.argv.includes('--any') });
    console.log(hits.length ? hits.map((l) => `## ${l.title}\n(${l.id}; ${l.tags.join(' ')})\n${l.body}`).join('\n\n') : 'learnings: no lesson matches those tags');
  } else if (command === 'tags') {
    const counts = {};
    for (const l of load(repoDir)) for (const t of l.tags) counts[t] = (counts[t] ?? 0) + 1;
    console.log(Object.keys(counts).sort().map((t) => `${t} (${counts[t]})`).join('\n') || 'learnings: none yet');
  } else if (command === 'index') {
    console.log(`learnings: indexed ${writeIndex(repoDir)} lesson(s)`);
  } else if (command === 'check' || command === 'add') {
    const file = process.argv[3];
    const project = arg('--project');
    if (!file || !project) {
      console.error(`usage: learnings.mjs ${command} <lesson.md> --project <project dir>${command === 'add' ? ' --repo <factory clone>' : ''}`);
      process.exit(2);
    }
    const text = readFileSync(file, 'utf8');
    const problems = scrub(text, privateTerms(project));
    if (problems.length) {
      console.error(['learnings: refused. A lesson must be general and carry nothing from the project.', ...problems.map((p) => `- ${p}`)].join('\n'));
      process.exit(1);
    }
    if (command === 'add') {
      if (!arg('--repo')) {
        console.error('learnings: add needs --repo <factory clone>');
        process.exit(2);
      }
      mkdirSync(repoDir, { recursive: true });
      const target = join(repoDir, `${parse(text).id}.md`);
      if (existsSync(target)) {
        console.error(`learnings: ${basename(target)} already exists`);
        process.exit(1);
      }
      writeFileSync(target, text);
      writeIndex(repoDir);
      console.log(`learnings: added ${basename(target)} and rebuilt INDEX.md`);
    } else console.log('learnings: clean');
  } else {
    console.error('usage: learnings.mjs find --tags a,b [--any] | tags | index | check <file> --project <dir> | add <file> --project <dir> --repo <clone>');
    process.exit(2);
  }
}
