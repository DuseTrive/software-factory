import { execFileSync } from 'node:child_process';
import { ROOT, isEntry, loadConfig } from './config.mjs';

const config = loadConfig();

export function readmeFinding(base, baseName) {
  if (!config.readmeOnMerge || !config.mainBranches.includes(baseName)) return null;
  const changed = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd: ROOT, encoding: 'utf8' }).split('\n');
  return changed.includes('README.md') ? null : `readme/on-merge: a pull request into ${baseName} rewrites README.md (status, architecture, how to run, security, open items), checked against the code.`;
}

if (isEntry(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = (flag) => args[args.indexOf(flag) + 1];
  const finding = readmeFinding(value('--base'), value('--base-name'));
  if (finding) {
    console.log(finding);
    process.exit(1);
  }
  console.log('readme: ok');
}
