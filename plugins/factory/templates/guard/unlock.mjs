import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT, isEntry, loadConfig } from './config.mjs';
import { WINDOW } from './window.mjs';

const fail = (message) => {
  console.error(`unlock: ${message}`);
  process.exitCode = 1;
};

if (isEntry(import.meta.url)) {
  const args = process.argv.slice(2);
  const given = args.includes('--minutes') ? args[args.indexOf('--minutes') + 1] : '30';
  const minutes = /^\d+$/.test(given ?? '') ? Number(given) : 0;
  const r = spawnSync('git', ['branch', '--show-current'], { cwd: ROOT, encoding: 'utf8' });
  const branch = r.status === 0 ? r.stdout.trim() : '';
  const listed = spawnSync('git', ['ls-files', '--', `:(icase)${WINDOW}`], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) fail('this is not a git repository.');
  else if (!branch) fail('no branch is checked out. Switch to a feature branch.');
  else if (loadConfig(ROOT).mainBranches.includes(branch)) fail(`${branch} is a main branch. Switch to a feature branch in a worktree.`);
  else if (minutes < 1 || minutes > 120) fail('--minutes must be a whole number from 1 to 120.');
  else if (listed.status !== 0) fail('cannot read the git index (git ls-files failed). Fix the repository first.');
  else if (listed.stdout.trim() !== '') fail(`${WINDOW} is tracked or staged in git. Remove it from version control first: git rm --cached ${WINDOW}`);
  else {
    const ex = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-path', 'info/exclude'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
    if (ex && !(existsSync(ex) && readFileSync(ex, 'utf8').split(/\r?\n/).includes(WINDOW))) appendFileSync(ex, `\n${WINDOW}\n`);
    const all = args.includes('--all');
    writeFileSync(`${ROOT}/${WINDOW}`, `${JSON.stringify({ branch, until: new Date(Date.now() + minutes * 60000).toISOString(), all })}\n`);
    console.log(`Unlocked on ${branch} for ${minutes} min${all ? ' (guard machinery included)' : ''}. Edit the core, commit, then run ship.mjs (it relocks).`);
  }
}
