import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

// WHY: the scan must cover every file the installer copies, so a partial scanPaths that leaves a file out falls back to the whole install root.
export const scanTargets = (t, dir) => {
  const root = t.path ? join(dir, t.path) : dir;
  if (!t.scanPaths?.length) return [root];
  const parts = t.scanPaths.map((p) => join(dir, p));
  const covered = filesUnder(root).every((f) => parts.some((p) => f === p || f.startsWith(p + sep)));
  return covered ? parts : [root];
};

// WHY: links are not followed or counted; the installer refuses any link, so they never reach the install.
const filesUnder = (p) => {
  if (!existsSync(p)) return [];
  if (!statSync(p).isDirectory()) return [p];
  return readdirSync(p, { withFileTypes: true }).flatMap((e) => (e.name === '.git' ? [] : e.isDirectory() ? filesUnder(join(p, e.name)) : e.isFile() ? [join(p, e.name)] : []));
};

// WHY: the scan hash skips .git, so nothing named .git may be copied or installed beyond a clone's own
export const gitEntries = (folder) => readdirSync(folder, { withFileTypes: true, recursive: true }).filter((e) => e.name === '.git').map((e) => join(e.parentPath, e.name));
export const copyScanned = (from, to) => cpSync(from, to, { recursive: true, filter: (path) => basename(path) !== '.git' });

export const treeOf = (t, dir) => {
  const h = createHash('sha1').update(`${t.pin}\0${t.commit}\0`);
  const files = [...new Set(scanTargets(t, dir).flatMap(filesUnder))].map((f) => relative(dir, f).split('\\').join('/')).sort();
  for (const f of files) h.update(`${f}\0${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}\0`);
  return h.digest('hex');
};
