import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { git, install, node, project } from './helpers.mjs';

test('raw colours are refused outside the tokens file when one is named', () => {
  const dir = project({ source: ['src/**'], designTokens: { file: 'src/tokens.css' } });
  install(dir);
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'src', 'tokens.css'), ':root { --brand: #3366ff; }\n');
  writeFileSync(join(dir, 'src', 'card.css'), '.card { color: #ff0000; background: var(--brand); }\n');
  const out = node(dir, '.factory/guard/checks.mjs').stdout;
  assert.match(out, /design\/colour src\/card\.css:1/);
  assert.doesNotMatch(out, /design\/colour src\/tokens/);
});

test('a pull request into the main branch must rewrite the README when the project asks for it', () => {
  const dir = project({ readmeOnMerge: true });
  install(dir);
  git(dir, 'checkout', '-q', '-b', 'work');
  writeFileSync(join(dir, 'src', 'extra.py'), 'x = 1\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '--no-verify', '-m', 'change');
  assert.equal(node(dir, '.factory/guard/readme.mjs', '--base', 'main', '--base-name', 'main').status, 1);
  assert.equal(node(dir, '.factory/guard/readme.mjs', '--base', 'main', '--base-name', 'develop').status, 0);
  writeFileSync(join(dir, 'README.md'), '# sample\nrewritten\n');
  git(dir, 'commit', '-q', '--no-verify', '-am', 'readme');
  assert.equal(node(dir, '.factory/guard/readme.mjs', '--base', 'main', '--base-name', 'main').status, 0);
});
