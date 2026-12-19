/**
 * Build the round-2 synthetic scripts: sources, rendered files and truth.json.
 *
 *   pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/gen-round2/make.mts            every family
 *   ... make.mts s-paper-letter p-hindi-devanagari                                                    only these ids
 *
 * Every build-<family>.mts beside this file is a family. Each exports `ids`
 * (the directories it writes) and `build(only)`. They are FOUND, not listed,
 * so two people adding families never edit the same line here.
 *
 * Deterministic: pinned PDF metadata (test/tools/render-pdf.ts), RC4 rather
 * than AES for the locked PDFs, no clock, no randomness. The exceptions are
 * named in each family: the scans are rasterised by macOS `sips`, whose PNG
 * bytes may differ between macOS versions — the committed PDF is the source of
 * record there. Indic and Courier New text needs the macOS system fonts.
 *
 * The truth for each scene comes from the AUTHORED structure — never from a
 * rendered file, never from the parser.
 */
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface Family {
  ids: string[];
  build: (only: Set<string> | null) => Promise<void>;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));

const isFamily = (m: unknown): m is Family =>
  typeof m === 'object' && m !== null && Array.isArray((m as { ids?: unknown }).ids) &&
  typeof (m as { build?: unknown }).build === 'function';

const wanted = process.argv.slice(2);
const only = wanted.length === 0 ? null : new Set(wanted);
const files = (await readdir(HERE)).filter((f) => /^build-[a-z0-9-]+\.mts$/.test(f)).sort();
const families: Family[] = [];
for (const f of files) {
  const m: unknown = await import(pathToFileURL(path.join(HERE, f)).href);
  if (!isFamily(m)) throw new Error(`${f} must export ids: string[] and build(only)`);
  families.push(m);
}
const known = new Set(families.flatMap((f) => f.ids));
for (const id of wanted) if (!known.has(id)) throw new Error(`unknown script id ${id} (known: ${[...known].join(', ')})`);
for (const fam of families) {
  if (only !== null && !fam.ids.some((id) => only.has(id))) continue;
  await fam.build(only);
}
