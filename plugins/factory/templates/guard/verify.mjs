import { existsSync, readFileSync } from 'node:fs';
import { ROOT, isEntry, loadConfig, run, tail } from './config.mjs';
import { checkFiles, sourceFiles } from './checks.mjs';
import { checkMap, writeMap } from './map.mjs';
import { lockReport } from './protected.mjs';

const CORRECTIONS = 'CORRECTIONS.md';
const MAX_OPEN_DAYS = 7;

export function checkCorrections(now = Date.now()) {
  if (!existsSync(`${ROOT}/${CORRECTIONS}`)) return [];
  const rows = readFileSync(`${ROOT}/${CORRECTIONS}`, 'utf8').split(/\r?\n/).filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l));
  return rows
    .map((row) => row.split('|').map((c) => c.trim()))
    .filter((c) => c[4] === 'open' && now - Date.parse(c[1]) > MAX_OPEN_DAYS * 86400000)
    .map((c) => `corrections/open ${c[1]} "${c[2]}" has been open more than ${MAX_OPEN_DAYS} days. Turn it into a rule, test or structure change.`);
}

export function builtin({ ci = false, notes = [] } = {}) {
  if (!ci) writeMap();
  const lock = lockReport({ ci });
  notes.push(...lock.notes);
  return [
    ...lock.findings,
    ...checkFiles(sourceFiles()),
    ...(ci ? checkMap() : []),
    ...checkCorrections(),
  ];
}

if (isEntry(import.meta.url)) {
  const args = process.argv.slice(2);
  const config = loadConfig();
  const notes = [];
  const findings = builtin({ ci: args.includes('--ci'), notes });
  if (findings.length) {
    console.log([`verify: ${findings.length} guard finding(s)`, ...findings.filter((f, i) => i < 55 || f.startsWith('protected/'))].join('\n'));
    process.exit(1);
  }
  for (const n of notes) console.log(`verify: ${n}`);
  const command = args.includes('--full') ? config.commands.verify : args.includes('--fast') ? (config.commands.verifyFast ?? config.commands.verify) : null;
  if (command) {
    const result = run(command);
    if (!result.ok) {
      console.log(`verify: project command failed: ${Array.isArray(command) ? command.join(' ') : command}\n${tail(result.output, 55)}`);
      process.exit(1);
    }
  }
  console.log(`verify: ok${command ? '' : ' (guard only; no project command run)'}`);
}
