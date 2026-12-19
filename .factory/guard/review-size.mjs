import { execFileSync } from 'node:child_process';
import { ROOT, isEntry, loadConfig, matcher } from './config.mjs';

const config = loadConfig();
const isExcluded = matcher([...config.exclude, 'docs/map/**', '.factory/protected.lock', '.factory/baseline.json']);
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

export function defaultBase() {
  for (const ref of [`origin/${config.baseBranch}`, config.baseBranch]) {
    try {
      git('rev-parse', '--verify', '--quiet', ref);
      return ref;
    } catch {}
  }
  return config.baseBranch;
}

export function diffSize(base) {
  let added = 0;
  let deleted = 0;
  const files = [];
  for (const line of git('diff', '--numstat', `${base}...HEAD`).split('\n').filter(Boolean)) {
    const [a, d, file] = line.split('\t');
    if (a === '-' || isExcluded(file)) continue;
    added += Number(a);
    deleted += Number(d);
    files.push(file);
  }
  return { added, deleted, total: added + deleted, files };
}

if (isEntry(import.meta.url)) {
  const args = process.argv.slice(2);
  const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : defaultBase();
  const size = diffSize(base);
  const limit = config.limits.diffLines;
  const approved = (process.env.PR_LABELS ?? '').split(',').includes(config.largeChangeLabel);
  const summary = `review-size: ${size.total} changed lines (+${size.added} -${size.deleted}) in ${size.files.length} file(s) against ${base}, limit ${limit}`;
  if (size.total > limit && !approved) {
    console.log(`${summary}.\nSplit the change by behaviour into smaller pull requests, or ${config.owner} adds the "${config.largeChangeLabel}" label.`);
    process.exitCode = 1;
  } else console.log(`${summary}${size.total > limit ? ', approved by label' : ''}.`);
}
