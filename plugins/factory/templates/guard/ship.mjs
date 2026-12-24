import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { ROOT, isEntry, loadConfig } from './config.mjs';
import { isProtected } from './protected.mjs';
import { readWindow } from './window.mjs';

const config = loadConfig();
const sh = (cmd, args, inherit = false) => spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
const LOCK_FINDING = 'protected/lock ';
const WINDOW_FINDING = 'protected/window';

export function plan({ pr, files, findings, current, local, dirty = [], window = false }, cfg = config, isLocked = isProtected) {
  const problems = [];
  const have = (pr.labels ?? []).map((l) => l.name);
  const stale = findings.filter((f) => f.startsWith(LOCK_FINDING));
  const windowOpen = findings.some((f) => f.startsWith(WINDOW_FINDING));
  const other = findings.filter((f) => !f.startsWith(LOCK_FINDING) && !f.startsWith(WINDOW_FINDING));
  if (pr.state !== 'OPEN') problems.push(`the pull request is ${pr.state}, not open`);
  if (pr.isDraft) problems.push('the pull request is a draft');
  if (pr.headRefName !== current) problems.push(`you are on "${current}" but the pull request is from "${pr.headRefName}"`);
  if (local && pr.headRefOid && local !== pr.headRefOid) problems.push(`your branch is at ${local.slice(0, 7)} but GitHub has ${pr.headRefOid.slice(0, 7)}. Pull or push first, so what is locked is what was reviewed`);
  const stray = dirty.filter((f) => f !== '.factory/protected.lock' && f !== '.factory/unlock.json');
  if (stray.length) problems.push(`uncommitted changes would be locked unreviewed: ${stray.join(', ')}`);
  if (other.length) problems.push(`the guard has findings that are not the lock:\n    ${other.join('\n    ')}`);
  const labels = [];
  if ((files.some((f) => isLocked(f)) || stale.length) && !have.includes(cfg.approvalLabel)) labels.push(cfg.approvalLabel);
  if ((pr.additions ?? 0) + (pr.deletions ?? 0) > cfg.diffLines && !have.includes(cfg.largeChangeLabel)) labels.push(cfg.largeChangeLabel);
  return { problems, lockedFiles: files.filter((f) => isLocked(f)), relock: stale.length > 0, close: window || windowOpen, stale: stale.map((f) => f.slice(LOCK_FINDING.length)), labels };
}

export const closes = (w, current, now = Date.now()) => !!w.branch && (w.branch === current || w.until <= now);

const fail = (message) => {
  console.error(message);
  process.exitCode = 1;
  return false;
};

function step(label, cmd, args) {
  console.log(`\n> ${label}`);
  return sh(cmd, args, true).status === 0 || fail(`ship: "${label}" failed. Stopped; nothing after it ran.`);
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry-run');
  if (!dry && !(process.stdin.isTTY && process.stdout.isTTY)) return fail(`ship: ${config.owner} runs this in their own terminal. An agent never relocks, labels or merges.`);
  const current = sh('git', ['branch', '--show-current']).stdout.trim();
  const wanted = args.find((a) => /^\d+$/.test(a));
  const view = sh('gh', ['pr', 'view', ...(wanted ? [wanted] : []), '--json', 'number,state,isDraft,title,headRefName,baseRefName,headRefOid,labels,additions,deletions']);
  if (view.status !== 0) return fail(`ship: no pull request found${wanted ? ` for ${wanted}` : ` for ${current}. Ask for one to be opened first`}.\n${view.stderr.trim()}`);
  const pr = JSON.parse(view.stdout);
  const files = sh('gh', ['pr', 'diff', String(pr.number), '--name-only']).stdout.split('\n').filter(Boolean);
  const lines = (script, args) => sh(process.execPath, [script, ...args]).stdout.split('\n');
  const strict = lines('.factory/guard/protected.mjs', ['--ci']).filter((l) => l.startsWith(LOCK_FINDING));
  const findings = [...new Set([...lines('.factory/guard/verify.mjs', []).filter((l) => l && !l.startsWith('verify:')), ...strict])];
  const local = sh('git', ['rev-parse', 'HEAD']).stdout.trim();
  const dirty = sh('git', ['status', '--porcelain']).stdout.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/"/g, ''));
  const p = plan({ pr, files, findings, current, local, dirty, window: closes(readWindow(ROOT), current) });

  console.log(`#${pr.number} ${pr.title}\n${pr.headRefName} -> ${pr.baseRefName}, ${files.length} file(s), +${pr.additions} -${pr.deletions}`);
  if (p.problems.length) return fail(`ship: not going ahead.\n  - ${p.problems.join('\n  - ')}`);
  if (p.lockedFiles.length) console.log(`Locked files in this change (your approval covers these):\n  ${p.lockedFiles.join('\n  ')}`);
  console.log(`Will do, in order:\n  1. ${p.relock ? `relock (locked files changed: ${p.stale.join(', ')}), commit the lock, push` : 'nothing to relock'}${p.close ? ', close the unlock window' : ''}\n  2. ${p.labels.length ? `add the label(s): ${p.labels.join(', ')}` : 'no labels needed'}\n  3. wait for every check to pass\n  4. merge #${pr.number} into ${pr.baseRefName}`);
  if (dry) return console.log('\nship: dry run, nothing done.');

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const typed = (await rl.question(`\nYou have read the changes above. Type ${pr.number} to do all of it: `)).trim();
  rl.close();
  if (typed !== String(pr.number)) return fail('ship: not confirmed. Nothing done.');

  if (p.relock && !(step('relock', process.execPath, ['.factory/guard/protected.mjs', '--relock']) && step('commit the lock', 'git', ['commit', '-m', 'Relock (written by the owner)', '--', '.factory/protected.lock']))) return;
  if (p.close) rmSync(`${ROOT}/.factory/unlock.json`, { force: true });
  if (p.relock && sh('git', ['rev-parse', 'HEAD~1']).stdout.trim() !== pr.headRefOid) return fail('ship: the lock commit is not directly on top of the reviewed head. Stopped before pushing.');
  if (p.relock && !step('push', 'git', ['push', 'origin', current])) return;
  if (p.labels.length && !step('label', 'gh', ['pr', 'edit', String(pr.number), '--add-label', p.labels.join(',')])) return;
  const head = sh('git', ['rev-parse', 'HEAD']).stdout.trim();
  for (let i = 0; i < 24; i++) {
    const seen = sh('gh', ['pr', 'view', String(pr.number), '--json', 'headRefOid', '-q', '.headRefOid']).stdout.trim();
    if (seen === head) break;
    if (i === 23) return fail('ship: GitHub never showed the pushed commit on the pull request. Stopped before merging.');
    await new Promise((r) => setTimeout(r, 5000));
  }
  if (!step('wait for every check', 'gh', ['pr', 'checks', String(pr.number), '--watch', '--interval', '10', '--fail-fast'])) return;
  if (step('merge', 'gh', ['pr', 'merge', String(pr.number), '--merge', '--match-head-commit', head])) console.log(`\nship: #${pr.number} merged.`);
}

if (isEntry(import.meta.url)) await main();
