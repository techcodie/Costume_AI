/**
 * THE COSTUME WORKSPACE'S PRODUCTION NUMBERS — sir's 10 December block, cut to
 * what can be counted.
 *
 * His block reads scenes, pages, `≈4 min` duration, `8 + 3` speaking + extras,
 * costumes needed, changes and garments. Five of those are counts this product
 * has; two are not:
 *
 *   - a running time is not a page count, and nothing here times a scene;
 *   - "extras" is people in a scene without a line, which the parser cannot
 *     see (docs/parser-design.md §7, parked).
 *
 * So those two are left out and the block says why, rather than printing a
 * number for either.
 *
 * Where each figure comes from:
 *
 *   scenes, pages   the production summary (GET /summary): scenes in the
 *                   breakdown now, omitted slots apart; the document's own
 *                   page count, not the last page a scene starts on
 *   costumes        the derived spans, as the budget table and the stage bar
 *                   count them — so this block, the bar above it and the table
 *                   below it say one number
 *   changes         a costume that follows another for the same character —
 *                   the costume flow's "changes"
 *   garments        what the model named in the costumes it described, with
 *                   conditional ones left out (the budget's own `garmentCount`
 *                   rule), and said to be the model's
 */
import { cueIdentity } from '@costume/screenplay-parser/speech';

import type { CostumeView, ProductionSummary } from './api';

/** The summary, cut down to what the block prints. Read on the server. */
export interface ProductionFacts {
  /** Scenes in the breakdown now, merges and additions applied, omitted slots NOT counted. */
  scenes: number;
  omitted: number;
  /** Scenes a person added: in the count, and said. */
  added: number;
  /** The document's page count; null when the layout did not give one. */
  pages: number | null;
}

export function productionFactsFrom(summary: Pick<ProductionSummary, 'scenes' | 'breakdown' | 'pages'>): ProductionFacts {
  return {
    scenes: summary.scenes.total,
    omitted: summary.scenes.omitted,
    added: summary.breakdown.added,
    pages: summary.pages.physical,
  };
}

export interface CostumeNumbers {
  costumes: number;
  /** Costumes after a character's first. */
  changes: number;
  /** Named, not conditional, across every described costume. */
  garments: number;
  /** Costumes with a stored description — the stage bar's "described". */
  described: number;
}

/** A character's identity for counting their costumes: the roster key, or the name as given. */
function wearer(c: Pick<CostumeView, 'character'>): string {
  return cueIdentity(c.character) ?? c.character.trim().toUpperCase();
}

/** The three fields the count reads — a budget `CostumeView` is one. */
export type CountedCostume = Pick<CostumeView, 'character' | 'lookStatus'> & {
  garments: readonly { contingent?: boolean }[];
};

export function costumeNumbers(costumes: readonly CountedCostume[]): CostumeNumbers {
  const perCharacter = new Map<string, number>();
  let garments = 0;
  let described = 0;
  for (const c of costumes) {
    const who = wearer(c);
    perCharacter.set(who, (perCharacter.get(who) ?? 0) + 1);
    garments += c.garments.filter((g) => g.contingent !== true).length;
    if (c.lookStatus !== null) described += 1;
  }
  let changes = 0;
  for (const n of perCharacter.values()) changes += n - 1;
  return { costumes: costumes.length, changes, garments, described };
}
