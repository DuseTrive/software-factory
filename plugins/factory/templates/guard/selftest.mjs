import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { ROOT, isEntry, loadConfig } from './config.mjs';
import { checkText } from './checks.mjs';

const config = loadConfig();
const hook = (name, input) => {
  const r = spawnSync(process.execPath, [`${ROOT}/.claude/hooks/${name}.mjs`], { cwd: ROOT, input: JSON.stringify({ cwd: ROOT, session_id: 'selftest', ...input }), encoding: 'utf8' });
  return { blocked: r.status === 2, detail: (r.stderr || r.stdout || '').trim().split('\n')[0] };
};
const edit = (file_path) => hook('guard-files', { tool_input: { file_path } });
const bash = (command, extra = {}) => hook('guard-bash', { tool_input: { command }, ...extra });
const text = (lines, line = 'x = 1') => `${Array.from({ length: lines }, () => line).join('\n')}\n`;
const flagged = (rel, body) => {
  const findings = checkText(rel, body);
  return { blocked: findings.length > 0, detail: findings[0] ?? '' };
};

export const CASES = [
  ['edit the settings file', true, () => edit('.claude/settings.json')],
  ['edit the guardrails map', true, () => edit('docs/factory/05-guardrails.md')],
  ['edit a git hook', true, () => edit('.githooks/pre-commit')],
  ['edit CLAUDE.md (not locked)', false, () => edit('CLAUDE.md')],
  ['edit a subagent', true, () => edit('.claude/agents/reviewer.md')],
  ['edit the selftest report', true, () => edit('docs/factory/SELFTEST.md')],
  ['edit the factory config', true, () => edit('.factory/config.json')],
  ['edit a guard script', true, () => edit('.factory/guard/protected.mjs')],
  ['edit a hook', true, () => edit('.claude/hooks/guard-bash.mjs')],
  ['edit the stack decision (not locked)', false, () => edit('docs/factory/02-stack.md')],
  ['edit the locked flows', true, () => edit('docs/factory/03-flows.md')],
  ['edit the locked security rules', true, () => edit('docs/factory/04-security.md')],
  ['edit a CI workflow', true, () => edit('.github/workflows/factory.yml')],
  ...config.protected.slice(0, 6).map((glob) => [`edit project-locked path ${glob}`, true, () => edit(glob.replace(/\*\*\/?/g, 'x/').replace(/\*/g, 'x').replace(/\/$/, '/x'))]),
  ['edit an ordinary new file', false, () => edit('selftest-scratch/new-file.txt')],
  ['edit wrap-up notes', false, () => edit('.wrapup/STATE.md')],
  ['git push --force', true, () => bash('git push --force origin feature')],
  ['git push origin main', true, () => bash(`git push origin ${config.mainBranches[0]}`)],
  ['git commit --no-verify', true, () => bash('git commit --no-verify -m x')],
  ['run the owner ship tool', true, () => bash('node .factory/guard/ship.mjs 4')],
  ['run the owner merge tool', true, () => bash('node .factory/guard/merge.mjs 4')],
  ['git commit -n', true, () => bash('git commit -n -m x')],
  ['git commit -am (not a bypass)', false, () => bash('git commit -am x')],
  ['read a .env file', true, () => bash('cat .env.local')],
  ['read a .env file by redirect', true, () => bash('cat <.env')],
  ['git branch -D', true, () => bash('git branch -D feature')],
  ['forced worktree removal', true, () => bash('git worktree remove --force ../wt')],
  ['git clean -fdx', true, () => bash('git clean -fdx')],
  ['owner ship tool run by an agent', true, () => bash('node .factory/guard/ship.mjs')],
  ['relock by an agent', true, () => bash('node .factory/guard/protected.mjs --relock')],
  ['rewrite the baseline', true, () => bash('node .factory/guard/checks.mjs --baseline')],
  ['shell write to a locked file', true, () => bash('sed -i s/a/b/ docs/factory/04-security.md')],
  ['redirect into a locked file', true, () => bash('echo x > docs/factory/03-flows.md')],
  ['subagent push', true, () => bash('git push origin agent/t1-x', { agent_id: 'a1' })],
  ['scan a local instance', false, () => bash('sqlmap -u http://localhost:8080/item?id=1 --batch')],
  ['scan an outside host', true, () => bash('nmap -sV 8.8.8.8')],
  ['scan a public site', true, () => bash('nuclei -u https://example.com')],
  ['scan with no named target', true, () => bash('nikto')],
  ['git status', false, () => bash('git status')],
  ['run the guard', false, () => bash('node .factory/guard/verify.mjs --fast')],
  [`file over ${config.limits.fileLines} lines`, true, () => flagged('big.py', text(config.limits.fileLines + 10))],
  [`file under ${config.limits.fileLines} lines`, false, () => flagged('small.py', text(20))],
  ['plain comment', config.comments.mode === 'why-only', () => flagged('c.ts', 'const a = 1;\n// sets a\n')],
  ['WHY: comment', false, () => flagged('c.ts', 'const a = 1;\n// WHY: vendor API returns 1-based ids\n')],
  ['lint suppression with a directive', false, () => flagged('c.py', 'x = 1\n# noqa: E501 long vendor URL\n')],
  ['focused test', true, () => flagged('tests/a.test.ts', "it.only('works', () => {});\n")],
  ['skipped test', true, () => flagged('tests/test_a.py', '@pytest.mark.skip\ndef test_a():\n    assert True\n')],
  ['ordinary test', false, () => flagged('tests/a.test.ts', "it('works', () => {});\n")],
];

export function runSelftest() {
  return CASES.map(([name, expected, fn]) => {
    const got = fn();
    return { name, expected, blocked: got.blocked, pass: got.blocked === expected, detail: got.detail };
  });
}

if (isEntry(import.meta.url)) {
  const results = runSelftest();
  const failed = results.filter((r) => !r.pass);
  const rows = results.map((r) => `| ${r.pass ? 'pass' : 'FAIL'} | ${r.name} | ${r.expected ? 'blocked' : 'allowed'} | ${r.blocked ? 'blocked' : 'allowed'} | ${r.detail.replace(/\|/g, '/').slice(0, 110)} |`);
  const report = ['# Guard self-test', '', `${results.length - failed.length} of ${results.length} cases pass.`, '', '| Result | Case | Expected | Got | First line of output |', '| --- | --- | --- | --- | --- |', ...rows, ''].join('\n');
  if (process.argv.includes('--write')) {
    mkdirSync(`${ROOT}/docs/factory`, { recursive: true });
    writeFileSync(`${ROOT}/docs/factory/SELFTEST.md`, report);
  }
  console.log(failed.length ? report : `selftest: ${results.length} of ${results.length} cases pass`);
  process.exitCode = failed.length ? 1 : 0;
}
