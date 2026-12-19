import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { ROOT, isEntry, loadConfig, run, tail } from './config.mjs';
import { builtin } from './verify.mjs';

export const GATES = ['task', 'pr', 'merge', 'release'];
export const REPORTS = 'docs/reports/gates';

const config = loadConfig();
const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

export function stepsFor(gate) {
  const upTo = GATES.slice(0, GATES.indexOf(gate) + 1);
  return upTo.flatMap((g) => (config.gates[g] ?? []).map((step) => ({ ...step, gate: g })));
}

function runStep(step, seed) {
  const started = Date.now();
  const timeout = (step.timeoutMinutes ?? config.limits.gateStepMinutes) * 60000;
  const result = run(step.run, { timeout, env: { FACTORY_SEED: String(seed), FACTORY_GATE: step.gate } });
  return { ...step, ok: result.ok, seconds: Math.round((Date.now() - started) / 1000), output: tail(result.output, 40) };
}

export function runGate(gate, { seed = randomInt(1, 2 ** 31), only = null } = {}) {
  const findings = builtin({ ci: true });
  const steps = stepsFor(gate).filter((s) => !only || s.name === only);
  const results = steps.map((s) => (s.run ? runStep(s, seed) : { ...s, ok: false, seconds: 0, output: 'No command set. Set it in .factory/config.json (gates) at lock, or remove the step through a change request.' }));
  const failed = results.filter((r) => !r.ok && !r.optional);
  return { gate, seed, findings, results, ok: findings.length === 0 && failed.length === 0 };
}

export function report({ gate, seed, findings, results, ok }) {
  const lines = [
    `# Gate: ${gate}`,
    '',
    `Branch: ${git('rev-parse', '--abbrev-ref', 'HEAD')}. Commit: ${git('rev-parse', '--short', 'HEAD')}. Date: ${new Date().toISOString()}. Seed: ${seed} (replay with --seed ${seed}).`,
    '',
    `Result: ${ok ? 'PASS' : 'FAIL'}`,
    '',
    '| Step | Gate | Result | Seconds |',
    '| --- | --- | --- | --- |',
    `| guard | built in | ${findings.length ? `FAIL (${findings.length})` : 'pass'} | |`,
    ...results.map((r) => `| ${r.name} | ${r.gate} | ${r.ok ? 'pass' : r.optional ? 'fail (optional)' : 'FAIL'} | ${r.seconds} |`),
    '',
  ];
  if (findings.length) lines.push('## guard', '', '```', ...findings.slice(0, 40), '```', '');
  for (const r of results.filter((x) => !x.ok)) lines.push(`## ${r.name}`, '', '```', r.output, '```', '');
  lines.push('## Agent-run checks', '', 'Review, QA walk, monkey session, security review and pentest results are added below by /factory:test.', '');
  return lines.join('\n');
}

if (isEntry(import.meta.url)) {
  const args = process.argv.slice(2);
  const gate = args.find((a) => GATES.includes(a));
  if (!gate) {
    console.error(`usage: gate.mjs <${GATES.join('|')}> [--seed N] [--only <step>] [--no-report]`);
    process.exit(2);
  }
  const seed = args.includes('--seed') ? Number(args[args.indexOf('--seed') + 1]) : undefined;
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
  const result = runGate(gate, { seed, only });
  const text = report(result);
  if (!args.includes('--no-report')) {
    const branch = git('rev-parse', '--abbrev-ref', 'HEAD').replace(/[^\w.-]/g, '-');
    const file = `${REPORTS}/${new Date().toISOString().slice(0, 10)}-${gate}-${branch}.md`;
    mkdirSync(`${ROOT}/${REPORTS}`, { recursive: true });
    writeFileSync(`${ROOT}/${file}`, text);
    console.log(`gate: report written to ${file}`);
  }
  console.log(text.split('\n').slice(0, 30).join('\n'));
  process.exitCode = result.ok ? 0 : 1;
}
