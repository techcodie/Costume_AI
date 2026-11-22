/**
 * Writes apps/api/src/help/guides.generated.ts — the guides the Costume AI
 * helper answers from (Update 5, Prompt 10b) — from the web app's page help,
 * its navigation and docs/whats-new.md. See apps/web/lib/guides-export.ts.
 *
 *     pnpm guides:export
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { HELP } from '../apps/web/lib/help.ts';
import { NAV_ITEMS } from '../apps/web/lib/nav.ts';
import { GUIDES_MODULE_PATH, helperPages, renderGuidesModule } from '../apps/web/lib/guides-export.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const whatsNew = await readFile(path.join(root, 'docs/whats-new.md'), 'utf8');
const out = path.join(root, GUIDES_MODULE_PATH);
await writeFile(out, renderGuidesModule(HELP, helperPages(NAV_ITEMS), whatsNew), 'utf8');
process.stdout.write(`wrote ${GUIDES_MODULE_PATH}\n`);
