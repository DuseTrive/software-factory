import { realpathSync } from 'node:fs';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { relative } from '../../.factory/guard/config.mjs';
import { isProtected } from '../../.factory/guard/protected.mjs';
import { windowAllows } from '../../.factory/guard/window.mjs';
import { CHANGE, block, branchOf, git, isMain, nearestDir, lockedHelp, readInput, topOf } from './lib.mjs';

const input = await readInput();
const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
if (!target) process.exit(0);
const given = isAbsolute(target) ? target : resolve(input.cwd ?? process.cwd(), target);
const real = (p) => {
  try {
    return realpathSync.native(p);
  } catch {
    const up = resolve(p, '..');
    return up === p ? p : join(real(up), basename(p));
  }
};
const file = real(given);

const locked = (p) => {
  const root = topOf(nearestDir(p)) || process.cwd();
  return isProtected(p, root) && !windowAllows(root, relative(p, root));
};
if ([given, file].some(locked)) {
  block(`guard-files: ${target} is a locked path (stack, flows, security or the guard itself). ${CHANGE}${lockedHelp()}`);
}

const dir = nearestDir(file);
if (isMain(branchOf(dir)) && git(dir, 'ls-files', '--error-unmatch', file) !== '') {
  block(`guard-files: ${target} is tracked and this checkout is on ${branchOf(dir)}. Never edit it there: work on a feature branch in a worktree.`);
}
