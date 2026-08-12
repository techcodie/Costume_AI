import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { allMutations } from './corpus-mutate.js';

/**
 * The mutation table and the switches in src/ must name the same set.
 *
 * Both directions of drift happened, and both were invisible:
 *
 *  - `lines:lenient-margin-number` and `lines:dual-content-only` were checked
 *    in src/ and never registered, so `corpus:mutate` never tried them. One
 *    turned out to be unguarded and the other to be reading a field nothing
 *    consumed.
 *  - The reverse — a registered id checked nowhere — is worse, because it
 *    disables NOTHING and therefore reports UNGUARDED forever. A permanent red
 *    line in the table that no fixture can ever clear teaches people to skim
 *    past the table.
 *
 * Same failure as an unenforced rule justification: a claim about the system
 * with nothing checking it against the system.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');

/** Every string literal passed to isDisabled() anywhere under src/. */
async function switchesInSource(): Promise<Set<string>> {
  const found = new Set<string>();
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.name.endsWith('.ts')) {
        const source = await readFile(full, 'utf8');
        for (const m of source.matchAll(/isDisabled\(\s*'([^']+)'\s*\)/g)) {
          const id = m[1];
          if (id !== undefined) found.add(id);
        }
      }
    }
  };
  await walk(SRC);
  return found;
}

describe('mutation registry', () => {
  it('registers every switch that src/ actually checks', async () => {
    const inSource = await switchesInSource();
    const registered = new Set(allMutations().map((m) => m.id));
    // `rule:${id}` switches are generated from RULES and are not literals.
    const missing = [...inSource].filter((id) => !registered.has(id)).sort();
    expect(missing).toEqual([]);
  });

  it('has no registered switch that src/ never checks', async () => {
    const inSource = await switchesInSource();
    const dead = allMutations()
      .map((m) => m.id)
      .filter((id) => !id.startsWith('rule:') && !inSource.has(id))
      .sort();
    expect(dead).toEqual([]);
  });
});
