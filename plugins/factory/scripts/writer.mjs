import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { BUILTIN_PROTECTED, matcher } from '../templates/guard/config.mjs';

const SHOWN = 3;
const LOCKS = ['.factory/protected.lock', '.factory/baseline.json', '.github/workflows/factory.yml', ...BUILTIN_PROTECTED.filter((g) => !g.includes('*'))];

function checkIgnore(root, files) {
  const r = spawnSync('git', ['check-ignore', '-z', '-v', '--stdin'], { cwd: root, input: files.join('\0'), encoding: 'utf8' });
  if (r.status !== 0 && r.status !== 1) throw new Error(`factory install: git check-ignore failed: ${r.error?.message ?? r.stderr.trim()}`);
  return r.stdout.split('\0');
}

function assertNoLinks(root, files) {
  for (const file of files) {
    const parts = file.split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i++) {
      const dir = parts.slice(0, i).join('/');
      if (lstatSync(join(root, dir), { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`factory install: ${dir} is a link or junction, so git cannot track the factory files in it. Replace it with a real folder. Nothing was written.`);
    }
  }
}

function assertVisible(root, planned) {
  const files = [...new Set([...planned.filter(matcher(BUILTIN_PROTECTED)), ...LOCKS])];
  assertNoLinks(root, files);
  const out = checkIgnore(root, files);
  const rules = new Map();
  for (let i = 0; i + 3 < out.length; i += 4) {
    const [source, line, pattern, file] = out.slice(i, i + 4);
    if (pattern.startsWith('!')) continue;
    const rule = `${source}:${line}: ${pattern}`;
    rules.set(rule, [...(rules.get(rule) ?? []), file]);
  }
  if (!rules.size) return;
  const list = [...rules].map(([rule, hit]) => `  ${rule}\n    ${hit.slice(0, SHOWN).join(', ')}${hit.length > SHOWN ? ` and ${hit.length - SHOWN} more` : ''}`);
  throw new Error(['factory install: git ignores locked factory files, so they could never be committed. Nothing was written.', ...list, 'Remove or narrow each rule above, then run this again. "!" rules that keep these files visible only work after narrowing a rule that ignores a whole folder, such as ".claude/" to ".claude/*".'].join('\n'));
}

function lineCounts(before, after) {
  const split = (text) => text.split('\n').filter((line, i, all) => line || i < all.length - 1);
  const [a, b] = [split(before), split(after)];
  let row = new Array(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    b.forEach((y, j) => next.push(x === y ? row[j] + 1 : Math.max(next[j], row[j + 1])));
    row = next;
  }
  return { added: b.length - row[b.length], removed: a.length - row[b.length] };
}

export function writer(root, dryRun) {
  const queue = [];
  const changes = [];
  const put = (rel, content, { executable = false } = {}) => queue.push({ rel, content, executable });
  const flush = () => {
    assertVisible(root, queue.map((q) => q.rel));
    for (const { rel, content, executable } of queue) {
      const path = join(root, rel);
      if (!dryRun) {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, content);
        if (executable) chmodSync(path, 0o755);
        continue;
      }
      // WHY: the lock hashes ignore CRLF, so a CRLF checkout is not a change
      const lf = (text) => text.replace(/\r\n/g, '\n');
      const old = existsSync(path) ? lf(readFileSync(path, 'utf8')) : null;
      const mode = executable && old !== null && process.platform !== 'win32' && (statSync(path).mode & 0o113) !== 0o111;
      if (old !== lf(content) || mode) changes.push({ rel, mode, action: old === null ? 'create' : 'change', ...lineCounts(old ?? '', lf(content)) });
    }
  };
  return { put, flush, changes };
}
