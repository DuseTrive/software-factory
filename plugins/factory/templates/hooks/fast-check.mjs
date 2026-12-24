import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, posix, relative, resolve } from 'node:path';
import { run, tail } from '../../.factory/guard/config.mjs';
import { checkText, isChecked, readBaseline } from '../../.factory/guard/checks.mjs';
import { block, config, nearestDir, readInput, topOf } from './lib.mjs';

const input = await readInput();
const target = input.tool_input?.file_path;
if (!target) process.exit(0);
const file = isAbsolute(target) ? target : resolve(input.cwd ?? process.cwd(), target);
const top = topOf(nearestDir(file));
if (!top || !existsSync(file)) process.exit(0);
const rel = relative(realpathSync.native(top), realpathSync.native(file)).replace(/\\/g, '/');
if (!isChecked(rel)) process.exit(0);

const findings = checkText(rel, readFileSync(file, 'utf8'), readBaseline());
if (findings.length) block(`fast-check on ${rel}: fix this now.\n${findings.join('\n')}`);

function packageName(manifest) {
  let table = '';
  let found = null;
  for (const line of readFileSync(manifest, 'utf8').split(/\r?\n/)) {
    table = line.match(/^\s*\[+([^\]]+)\]+\s*(#.*)?$/)?.[1].trim() ?? table;
    if (table !== 'package') continue;
    found = '';
    const name = line.match(/^\s*name\s*=\s*(["'])(.*?)\1/)?.[2];
    if (name) return name;
  }
  return found;
}

const outside = (path) => isAbsolute(path) || path.split(/[\\/]/)[0] === '..';

function crateName() {
  if (outside(rel)) return '';
  for (let dir = rel; dir !== '.';) {
    dir = posix.dirname(dir);
    const manifest = join(top, dir, 'Cargo.toml');
    if (!existsSync(manifest) || outside(relative(realpathSync.native(top), realpathSync.native(manifest)))) continue;
    const name = packageName(manifest);
    if (name !== null) return name;
  }
  return '';
}

const safe = (value) => /^[\w ./@+-]+$/.test(value) && !value.startsWith('-');

const template = config.commands.fileCheck;
if (template) {
  const values = { file: rel, dir: posix.dirname(rel) };
  if ([template].flat().some((part) => part.includes('{crate}'))) {
    values.crate = crateName();
    if (!values.crate) {
      console.log(`fast-check on ${rel}: skipped, no Cargo.toml with a package name above it.`);
      process.exit(0);
    }
  }
  if (!Object.values(values).every(safe)) block(`fast-check on ${rel}: this file name, folder or crate name has characters a command line could act on (a shell is involved for the string form, and for .cmd tools on Windows). Rename it.`);
  const fill = (text, quote) => text.replace(/\{(file|dir|crate)\}/g, (all, key) => (key in values ? quote(values[key]) : all));
  const command = Array.isArray(template) ? template.map((part) => fill(part, String)) : fill(template, JSON.stringify);
  const result = run(command, { cwd: top, timeout: 120000 });
  if (!result.ok) block(`fast-check on ${rel}: fix this now.\n${tail(result.output, 50)}`);
}
