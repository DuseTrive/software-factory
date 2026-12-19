import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { ROOT, isEntry, loadConfig } from './config.mjs';
import { isProtected } from './protected.mjs';

const config = loadConfig();
const METHODS = { merge: '--merge', squash: '--squash', rebase: '--rebase' };

export function problems(pr, files, { approvalLabel, largeChangeLabel, diffLines }, isLocked = isProtected) {
  const out = [];
  const labels = (pr.labels ?? []).map((l) => l.name);
  if (pr.state !== 'OPEN') out.push(`the pull request is ${pr.state}, not open`);
  if (pr.isDraft) out.push('the pull request is a draft');
  if (files.some((f) => isLocked(f)) && !labels.includes(approvalLabel)) out.push(`it changes a locked path and has no "${approvalLabel}" label`);
  if ((pr.additions ?? 0) + (pr.deletions ?? 0) > diffLines && !labels.includes(largeChangeLabel)) out.push(`it changes more than ${diffLines} lines and has no "${largeChangeLabel}" label`);
  return out;
}

const gh = (args, stdio = 'pipe') => spawnSync('gh', args, { cwd: ROOT, encoding: 'utf8', stdio: stdio === 'pipe' ? ['ignore', 'pipe', 'pipe'] : 'inherit' });

async function main() {
  const args = process.argv.slice(2);
  const pr = args.find((a) => /^\d+$/.test(a));
  const method = METHODS[args[args.indexOf('--method') + 1]] ?? '--merge';
  const dry = args.includes('--dry-run');
  if (!pr) return fail('usage: node .factory/guard/merge.mjs <pr-number> [--method merge|squash|rebase] [--dry-run]');
  if (!dry && !(process.stdin.isTTY && process.stdout.isTTY)) return fail(`merge: ${config.owner} runs this in their own terminal. An agent never merges.`);

  const view = gh(['pr', 'view', pr, '--json', 'state,isDraft,title,headRefName,baseRefName,headRefOid,labels,additions,deletions']);
  if (view.status !== 0) return fail(`merge: cannot read pull request ${pr}: ${view.stderr.trim()}`);
  const info = JSON.parse(view.stdout);
  const files = gh(['pr', 'diff', pr, '--name-only']).stdout.split('\n').filter(Boolean);
  const bad = problems(info, files, config);
  console.log(`#${pr} ${info.title}\n${info.headRefName} -> ${info.baseRefName} at ${info.headRefOid.slice(0, 7)}, ${files.length} file(s), +${info.additions} -${info.deletions}`);
  if (bad.length) return fail(`merge: not merging.\n- ${bad.join('\n- ')}`);

  console.log('Waiting for every check to finish...');
  const checks = gh(['pr', 'checks', pr, '--watch', '--interval', '10', '--fail-fast'], 'inherit');
  if (checks.status !== 0) return fail('merge: checks did not all pass. Not merging.');
  if (dry) return console.log('merge: dry run. Everything is green; nothing was merged.');

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const typed = (await rl.question(`Checks are green. Type ${pr} to merge #${pr} into ${info.baseRefName}: `)).trim();
  rl.close();
  if (typed !== pr) return fail('merge: not confirmed. Nothing merged.');
  const done = gh(['pr', 'merge', pr, method, '--match-head-commit', info.headRefOid], 'inherit');
  if (done.status !== 0) return fail('merge: GitHub refused. The branch may have moved since the checks ran; run this again.');
  console.log(`merge: #${pr} merged.`);
}

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

if (isEntry(import.meta.url)) await main();
