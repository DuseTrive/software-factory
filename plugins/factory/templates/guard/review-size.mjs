import { execFileSync } from 'node:child_process';
import { ROOT, isEntry, loadConfig, matcher } from './config.mjs';

const config = loadConfig();
const isExcluded = matcher([...config.exclude, 'docs/map/**', '.factory/protected.lock', '.factory/baseline.json']);
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

const isRef = (ref) => {
  try {
    git('show-ref', '--verify', '--quiet', ref);
    return true;
  } catch {
    return false;
  }
};

const mainBase = () => [`refs/remotes/origin/${config.baseBranch}`, `refs/heads/${config.baseBranch}`].find(isRef) ?? config.baseBranch;
// WHY: refs/remotes/<name> goes first so a local branch named origin/x cannot stand in for the remote one
const namedBase = (name) => (name === 'HEAD' ? name : ([`refs/remotes/${name}`, `refs/heads/${name}`, `refs/remotes/origin/${name}`].find(isRef) ?? name));

const distance = (ref) => {
  try {
    return Number(git('rev-list', '--count', `${ref}..HEAD`));
  } catch {
    return Infinity;
  }
};

export function defaultBase() {
  let best = mainBase();
  const current = git('branch', '--show-current').trim();
  const isIntegration = matcher(config.integrationBranches);
  if (!current || current === config.baseBranch || config.mainBranches.includes(current) || isIntegration(current)) return best;
  let nearest = distance(best);
  for (const ref of git('for-each-ref', '--format=%(refname)', 'refs/remotes/origin', 'refs/heads').split('\n').filter(Boolean)) {
    const name = ref.replace(/^refs\/(heads|remotes\/origin)\//, '');
    if (name === current || name === 'HEAD' || !isIntegration(name)) continue;
    const count = distance(ref);
    if (count < nearest) {
      nearest = count;
      best = ref;
    }
  }
  return best;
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
  const base = args.includes('--base') ? namedBase(args[args.indexOf('--base') + 1]) : defaultBase();
  const size = diffSize(base);
  const limit = config.limits.diffLines;
  const approved = (process.env.PR_LABELS ?? '').split(',').includes(config.largeChangeLabel);
  const shown = base.replace(/^refs\/(heads|remotes)\//, '');
  const summary = `review-size: ${size.total} changed lines (+${size.added} -${size.deleted}) in ${size.files.length} file(s) against ${shown}, limit ${limit}`;
  if (size.total > limit && !approved) {
    console.log(`${summary}.\nSplit the change by behaviour into smaller pull requests, or ${config.owner} adds the "${config.largeChangeLabel}" label.`);
    process.exitCode = 1;
  } else console.log(`${summary}${size.total > limit ? ', approved by label' : ''}.`);
}
