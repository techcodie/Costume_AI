/**
 * Whether a route has a page.tsx under apps/web/app, resolved as the router resolves it: a literal folder first,
 * else the one `[param]` folder at that level (so /consult/design is /consult/[service]). Catch-alls are not
 * followed. A query or a #section is not part of the route.
 */
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../app');

export function pageOnDisk(href: string): boolean {
  const route = href.split(/[?#]/)[0] ?? href;
  let dir = APP_DIR;
  for (const seg of route.split('/').filter((x) => x !== '')) {
    if (existsSync(path.join(dir, seg))) { dir = path.join(dir, seg); continue; }
    const param = readdirSync(dir, { withFileTypes: true }).find((e) => e.isDirectory() && /^\[[^.\]]+\]$/.test(e.name));
    if (param === undefined) return false;
    dir = path.join(dir, param.name);
  }
  return existsSync(path.join(dir, 'page.tsx'));
}
