import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { run, tail } from '../../.factory/guard/config.mjs';
import { checkText, isChecked, readBaseline } from '../../.factory/guard/checks.mjs';
import { block, config, nearestDir, readInput, topOf } from './lib.mjs';

const input = await readInput();
const target = input.tool_input?.file_path;
if (!target) process.exit(0);
const file = isAbsolute(target) ? target : resolve(input.cwd ?? process.cwd(), target);
const top = topOf(nearestDir(file));
if (!top || !existsSync(file)) process.exit(0);
const rel = relative(top, file).replace(/\\/g, '/');
if (!isChecked(rel)) process.exit(0);

const findings = checkText(rel, readFileSync(file, 'utf8'), readBaseline());
if (findings.length) block(`fast-check on ${rel}: fix this now.\n${findings.join('\n')}`);

const template = config.commands.fileCheck;
if (template) {
  if (!Array.isArray(template) && !/^[\w ./@+-]+$/.test(rel) || rel.startsWith('-')) block(`fast-check on ${rel}: the string form of commands.fileCheck cannot take this file name safely. Ask the owner to make fileCheck an argument list (["tool", "--flag", "{file}"]).`);
  const command = Array.isArray(template) ? template.map((part) => part.replaceAll('{file}', rel)) : template.replaceAll('{file}', JSON.stringify(rel));
  const result = run(command, { cwd: top, timeout: 120000 });
  if (!result.ok) block(`fast-check on ${rel}: fix this now.\n${tail(result.output, 50)}`);
}
