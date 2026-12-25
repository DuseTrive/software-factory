import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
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

// WHY: the scan hash skips .git, so nothing named .git may be copied or installed beyond a clone's own, and a file already in the target was never scanned
export const gitEntries = (folder) => readdirSync(folder, { withFileTypes: true, recursive: true }).filter((e) => e.name === '.git').map((e) => join(e.parentPath, e.name));
const entriesUnder = (p) => readdirSync(p, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? entriesUnder(join(p, e.name)) : [join(p, e.name)]));
const provides = (from, file) => !file.split(sep).includes('.git') && existsSync(join(from, file)) && statSync(join(from, file)).isFile();

export const copyScanned = (from, to) => {
  const held = lstatSync(to, { throwIfNoEntry: false })?.isDirectory() ? entriesUnder(to) : [];
  const extra = held.filter((f) => !provides(from, relative(to, f)));
  if (extra.length) throw new Error(`these files are not part of what is being installed (some may be left over from the previous version), so nothing was copied. Move them elsewhere, then install again:\n${extra.join('\n')}`);
  cpSync(from, to, { recursive: true, filter: (path) => basename(path) !== '.git' });
};

const refuseLinked = (dir, target) => {
  let at = dir;
  for (const part of relative(dir, target).split(sep).filter(Boolean)) {
    at = join(at, part);
    if (lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${at} is a link. The path to a scanned folder must not contain one; do not install.`);
  }
};

export const treeOf = (t, dir) => {
  for (const p of [t.path, ...(t.scanPaths ?? [])]) if (p) refuseLinked(dir, join(dir, p));
  const h = createHash('sha1').update(`${t.pin}\0${t.commit}\0`);
  const files = [...new Set(scanTargets(t, dir).flatMap(filesUnder))].map((f) => relative(dir, f).split(sep).join('/')).sort();
  for (const f of files) h.update(`${f}\0${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}\0`);
  return h.digest('hex');
};
