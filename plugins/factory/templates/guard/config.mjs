import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

export const ROOT = (process.env.FACTORY_ROOT || fileURLToPath(new URL('../..', import.meta.url))).replace(/\\/g, '/').replace(/\/$/, '');
export const MAX_OUTPUT = 60;

const DEFAULTS = {
  owner: 'the owner',
  baseBranch: 'main',
  integrationBranches: [],
  mainBranches: ['main', 'master'],
  agentBranchPrefix: 'agent/',
  approvalLabel: 'factory-change-approved',
  largeChangeLabel: 'large-change-approved',
  source: ['src/**'],
  tests: ['**/*.test.*', '**/*.spec.*', '**/test_*.py', '**/*_test.py', '**/*_test.go', '**/*Test.java', '**/*Tests.cs', '**/*.Tests.ps1', '**/tests/**', '**/test/**', '**/__tests__/**', '**/spec/**'],
  exclude: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/vendor/**', '**/*.min.*', '**/*.lock', '**/*-lock.json'],
  protected: [],
  protectedJsonKeys: [],
  limits: { fileLines: 250, fileWarn: 200, functionLines: 50, checkpointEvery: 100, maxParallelAgents: 4, verifyBlocks: 3, diffLines: 400, gateStepMinutes: 30 },
  comments: { mode: 'why-only', maxWhyPerFile: 3, allow: [] },
  commands: { verify: null, verifyFast: null, fileCheck: null, serve: null },
  gates: { task: [], pr: [], merge: [], release: [] },
  pentest: { scopeHosts: ['localhost', '127.0.0.1', '::1', '*.localhost', '*.test'] },
  designTokens: { file: null, include: ['**/*.css', '**/*.scss', '**/*.less', '**/*.tsx', '**/*.jsx', '**/*.vue', '**/*.svelte'] },
  readmeOnMerge: false,
  secrets: { denyRead: ['**/.env*', '**/*.pem', '**/*.pfx', '**/*.key', '**/secrets/**'] },
};

export const BUILTIN_PROTECTED = [
  '.claude/settings.json',
  '.claude/hooks/**',
  '.claude/agents/**',
  '.factory/**',
  'docs/factory/03-flows.md',
  'docs/factory/04-security.md',
  'docs/factory/05-guardrails.md',
  'docs/factory/SELFTEST.md',
  '.githooks/**',
  '.github/workflows/**',
];

export const POLICY_ROOT = (process.env.FACTORY_POLICY_ROOT || ROOT).replace(/\\/g, '/').replace(/\/$/, '');

export function loadConfig(root = POLICY_ROOT) {
  const file = `${root}/.factory/config.json`;
  const given = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const merged = { ...DEFAULTS, ...given };
  for (const key of ['limits', 'comments', 'commands', 'secrets', 'gates', 'pentest', 'designTokens']) merged[key] = { ...DEFAULTS[key], ...(given[key] ?? {}) };
  return merged;
}

export function toRegex(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') {
        out += '(?:.*/)?';
        i += 2;
      } else {
        out += '.*';
        i += 1;
      }
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`, 'i');
}

export const matcher = (globs) => {
  const patterns = globs.map(toRegex);
  return (rel) => patterns.some((re) => re.test(rel));
};

export function canon(p) {
  try {
    return realpathSync.native(p);
  } catch {
    const up = dirname(p);
    return up === p ? p : join(canon(up), basename(p));
  }
}

export function relative(file, root = ROOT) {
  const norm = (isAbsolute(file) ? canon(file) : file).replace(/\\/g, '/');
  const inWorktree = norm.match(/\/\.claude\/worktrees\/[^/]+\/(.*)$/);
  if (inWorktree) return inWorktree[1];
  const base = (isAbsolute(root) ? canon(root) : root).replace(/\\/g, '/').replace(/\/$/, '');
  const rel = base && norm.toLowerCase().startsWith(`${base.toLowerCase()}/`) ? norm.slice(base.length + 1) : norm;
  return rel.replace(/^\.\//, '');
}

const NEEDS_SHELL = /^(npm|npx|pnpm|yarn|bun|gradlew|mvnw)$|\.(cmd|bat)$/i;

const GIT_STATE = /^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY|NAMESPACE|ALTERNATE_OBJECT_DIRECTORIES)$/;

export function run(command, { cwd = ROOT, timeout = 540000, env = {} } = {}) {
  const viaShell = typeof command === 'string';
  const [program, ...args] = viaShell ? [command] : command;
  const shell = viaShell || (process.platform === 'win32' && NEEDS_SHELL.test(program));
  const r = spawnSync(program, args, { cwd, encoding: 'utf8', timeout, shell, env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !GIT_STATE.test(k))), ...env }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? r.error.message : ''}`.trim();
  return { ok: r.status === 0, output };
}

export const tail = (text, lines = MAX_OUTPUT) => text.split('\n').slice(-lines).join('\n');
export const isEntry = (url) => Boolean(process.argv[1]) && resolve(process.argv[1]) === resolve(fileURLToPath(url));
