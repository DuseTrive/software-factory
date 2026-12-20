import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function prerequisites(project) {
  const file = join(project, '.factory', 'config.json');
  if (!existsSync(file)) return [];
  const list = JSON.parse(readFileSync(file, 'utf8')).prerequisites;
  return Array.isArray(list) ? list : [];
}

export function runPrereqs(project, sh) {
  return prerequisites(project).map((p) => {
    const listed = Array.isArray(p.check) && p.check.length > 0 && p.check.every((a) => typeof a === 'string' && a);
    const ok = listed && sh(p.check[0], p.check.slice(1), { cwd: project }).ok;
    const line = ok ? `OK ${p.name}` : `NEEDED ${p.name}: ${listed ? p.install : `check must be an argument list like ["cmd","arg"]; install: ${p.install}`}`;
    return { name: p.name, ok, line };
  });
}
