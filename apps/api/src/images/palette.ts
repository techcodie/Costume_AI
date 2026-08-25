/**
 * THE PRODUCTION'S COLOURS, AND WHY EACH ONE IS THERE.
 *
 * ── THE RULE THAT MUST NOT BREAK ──
 *
 * **The palette governs `chosen`. It never touches `specified`.**
 *
 * If the script says a red coat, it is a red coat against an all-blue palette.
 * The writer's word is not a suggestion the design overrides, and a system that
 * quietly recoloured it would be making a claim about the script the script
 * does not make — the same failure `chosen` was built to end, arriving from the
 * other direction.
 *
 * Nothing in this file reads or writes `specified`, and the enforcement is in
 * `palette-never-overrides-specified.test.ts`, on output surfaces, the way
 * Test C works.
 */
import type { OrgTx } from '../org-context.js';
import { specifiedAttributes } from './attributes.js';
import { vocabularyFor } from './vocabulary.js';

export interface PaletteColour {
  word: string;
  hex: string | null;
  role: 'key' | 'neutral';
  reason: string;
}

export interface Palette {
  id: string;
  name: string;
  colours: PaletteColour[];
}

/**
 * The palette that governs a costume.
 *
 * ── ONE FUNCTION, AND THE CHARACTER ARGUMENT IS ALREADY HERE ──
 *
 * `character` is accepted and ignored. Per-character palettes are the obvious
 * next step — the craft assigns colour per character — and they are not built.
 * Accepting the argument now is what makes that an additive change: when
 * assignments arrive, this function changes and no call site does.
 *
 * Returns null when a project has no palette, and the caller must treat that
 * as "propose from the full vocabulary" rather than as an empty palette. An
 * empty palette would mean the proposer had nothing to choose from, which is a
 * different and much worse thing.
 */
export async function paletteFor(
  tx: OrgTx,
  input: { projectId: string; character?: string | undefined },
): Promise<Palette | null> {
  const [row] = await tx<{ id: string; name: string }[]>`
    select id::text, name from palettes where project_id = ${input.projectId}::uuid`;
  if (row === undefined) return null;
  const colours = await tx<{
    word: string; hex: string | null; role: string; reason: string;
  }[]>`
    select word, hex, role, reason from palette_colours
    where palette_id = ${row.id}::uuid order by sort, word`;
  return {
    id: row.id,
    name: row.name,
    colours: colours.map((c) => ({
      word: c.word, hex: c.hex, role: c.role as PaletteColour['role'], reason: c.reason,
    })),
  };
}

/**
 * A DEFAULT PALETTE PROPOSED FROM THE SCRIPT'S OWN SPECIFIED COLOURS.
 *
 * Free, no model call, and honest in a way nothing else here is: it is not a
 * recommendation, it is a COUNT. It makes no aesthetic claim — it reports what
 * the writer already wrote — so it cannot be wrong. A designer who replaces all
 * of it has lost nothing; one who keeps it has a palette grounded in the text
 * rather than in a model's taste.
 *
 * The reason is pre-filled with the count, which is a true statement the
 * designer can keep, edit or delete.
 */
export function defaultPaletteFrom(
  garments: readonly { item: string }[],
  limit = 6,
): { word: string; count: number; reason: string }[] {
  const counts = new Map<string, number>();
  for (const g of garments) {
    for (const a of specifiedAttributes(g.item)) {
      if (a.kind !== 'colour') continue;
      counts.set(a.word, (counts.get(a.word) ?? 0) + 1);
    }
  }
  return [...counts]
    /*
     * Ordered by count, then ALPHABETICALLY. The tiebreak is not cosmetic: a
     * Map's insertion order is the order garments happened to arrive in, and
     * a palette that reshuffled between two reads of the same script would be
     * a palette nobody trusted.
     */
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, limit)
    .map(([word, count]) => ({
      word,
      count,
      reason: `the script specifies this colour on ${count} garment${count === 1 ? '' : 's'}`,
    }));
}

/**
 * GARMENTS THE SCRIPT SPECIFIES THAT FALL OUTSIDE THE PALETTE.
 *
 * ── A NOTE, NEVER AN ACTION ──
 *
 * Nothing recolours, nothing warns, nothing gates. The script says what it
 * says; the palette is ours; the tension between them is information for a
 * person, and it is the first thing a costume director would work out by hand.
 *
 * **Only we can compute this**, because only we kept script-stated and
 * designer-chosen in separate columns. A product that had merged them into one
 * `attributes` array could not produce the sentence at all — which is the
 * clearest argument for the separation there is.
 */
export function conflictsWithPalette(
  garments: readonly { item: string }[],
  palette: Palette,
): { item: string; word: string }[] {
  const permitted = new Set(palette.colours.map((c) => c.word));
  const out: { item: string; word: string }[] = [];
  for (const g of garments) {
    for (const a of specifiedAttributes(g.item)) {
      if (a.kind !== 'colour') continue;
      if (permitted.has(a.word)) continue;
      out.push({ item: g.item, word: a.word });
    }
  }
  return out;
}

/** Thrown when a palette colour cannot be stored, with the reason. */
export class PaletteRejected extends Error {
  constructor(readonly word: string, readonly why: string) {
    super(`"${word}" cannot go in the palette: ${why}`);
  }
}

/**
 * WRITE A PALETTE. THE ONLY DOOR IN.
 *
 * ── WHY THIS EXISTS AT ALL ──
 *
 * The migration says `word` must exist in `attribute_vocabulary` and that the
 * write path enforces it. A review found there WAS no write path: the only
 * insert in the tree was in a test, nothing validated the word, and the
 * migration comment asserted a test that had never been written. A comment
 * claiming an enforcement that does not exist is worse than no comment — it is
 * the reason nobody goes looking.
 *
 * It is not a foreign key because the vocabulary is keyed on `(org, word)` and
 * this table carries no org-scoped composite to point at. So the check is here,
 * and here is the only place that inserts.
 *
 * ── AND A PALETTE COLOUR MUST BE A WORD A PROMPT CAN USE ──
 *
 * That is the whole reason for the constraint. A palette colour reaches a
 * prompt through the proposer's enum; a word the vocabulary does not hold would
 * be a word the rest of the system refuses, so the palette would be offering a
 * choice that could never be stored.
 */
export async function writePalette(
  tx: OrgTx,
  input: {
    orgId: string; projectId: string; createdBy: string; name: string;
    colours: readonly { word: string; hex?: string | null; role?: 'key' | 'neutral'; reason: string }[];
  },
): Promise<Palette> {
  const vocabulary = await vocabularyFor(tx, input.orgId);
  const held = new Set(Object.values(vocabulary).flat());
  for (const c of input.colours) {
    const word = c.word.trim().toLowerCase();
    if (!held.has(word)) {
      throw new PaletteRejected(
        word,
        'this production\'s vocabulary does not hold it. Add the term first — a '
        + 'palette colour reaches a prompt through the proposer, and a word the '
        + 'vocabulary refuses is a choice that could never be stored.',
      );
    }
    if (c.reason.trim() === '') {
      throw new PaletteRejected(
        word,
        'a palette colour needs a reason. Why a colour was chosen carries more '
        + 'than which, and a blank reason is an absent one.',
      );
    }
  }

  // Replace rather than merge. A palette is one decision about a production,
  // and a half-updated one is a palette nobody can reason about.
  await tx`delete from palettes where project_id = ${input.projectId}::uuid`;
  const [row] = await tx<{ id: string }[]>`
    insert into palettes (org_id, project_id, name, created_by)
    values (${input.orgId}::uuid, ${input.projectId}::uuid, ${input.name}, ${input.createdBy}::uuid)
    returning id::text`;
  const paletteId = row?.id ?? '';
  for (const [i, c] of input.colours.entries()) {
    await tx`
      insert into palette_colours (org_id, palette_id, word, hex, role, reason, sort)
      values (${input.orgId}::uuid, ${paletteId}::uuid, ${c.word.trim().toLowerCase()},
              ${c.hex ?? null}, ${c.role ?? 'key'}, ${c.reason.trim()}, ${i})`;
  }
  const stored = await paletteFor(tx, { projectId: input.projectId });
  if (stored === null) throw new Error('the palette did not store');
  return stored;
}
