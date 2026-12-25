import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { PLUGIN, install, node, project } from './helpers.mjs';

const INSTALLER = join(PLUGIN, 'scripts', 'install.mjs');
const hook = (file) => ({ type: 'command', command: `node "$CLAUDE_PROJECT_DIR/.claude/hooks/${file}"` });

function withHooks() {
  const dir = project();
  install(dir);
  const path = join(dir, '.claude', 'settings.json');
  const settings = JSON.parse(readFileSync(path, 'utf8'));
  settings.hooks.PreToolUse.push({ matcher: 'Bash', hooks: [hook('mine.mjs')] }, { matcher: 'WebFetch', hooks: [hook('guard-bash.mjs'), hook('audit.mjs')] });
  settings.hooks.Stop.push({ hooks: [hook('verify-gate.mjs.bak.mjs')] });
  writeFileSync(path, JSON.stringify(settings, null, 2));
  return { dir, path };
}
const commands = (path, event) => JSON.parse(readFileSync(path, 'utf8')).hooks[event].map((e) => `${e.matcher ?? ''} ${e.hooks.map((h) => h.command.match(/hooks\/([^"]+)/)[1]).join('+')}`);
const GONE = /hook entry removed: PreToolUse \[WebFetch\]: node "\$CLAUDE_PROJECT_DIR\/\.claude\/hooks\/guard-bash\.mjs"/;

test('a project hook under .claude/hooks survives an install, alone or beside a factory hook', () => {
  const { dir, path } = withHooks();
  install(dir);
  const pre = commands(path, 'PreToolUse');
  assert.ok(pre.includes('Bash mine.mjs') && pre.includes('WebFetch audit.mjs'), pre.join());
  assert.equal(pre.filter((c) => c.includes('guard-bash.mjs')).length, 1);
  assert.ok(commands(path, 'Stop').includes(' verify-gate.mjs.bak.mjs'));
});

test('the dry run and the real install name the removed hook entries that do not come back', () => {
  const { dir } = withHooks();
  for (const flags of [['--dry-run'], []]) {
    const r = node(dir, INSTALLER, '--project', '.', ...flags);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, GONE);
    assert.equal(r.stdout.match(/hook entry removed/g).length, 1);
  }
  assert.doesNotMatch(node(dir, INSTALLER, '--project', '.').stdout, /hook entry removed/);
});
