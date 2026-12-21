/**
 * A QUICK SIZE LABEL FROM A RECORDED CHEST MEASUREMENT — and nothing else.
 *
 * The character page has always suggested a shirt size beside the body
 * (pc/CharacterTabs.tsx, "Suggested only. Confirm at the fitting."). This is
 * that rule, moved here so the Costume workspace's sizes block and the
 * character page cannot draw two different sizes for one chest.
 *
 * The rule, in centimetres of chest:
 *
 *     under 92   S
 *     under 100  M
 *     under 108  L
 *     under 116  XL
 *     116 up     XXL
 *
 * It names five sizes because that is the rule the product has; sir's sheet
 * runs XS to 10XL, and a size this rule does not have is not invented to fill
 * the row. No measurement, no label: the caller says "no measurements yet".
 */
export const QUICK_SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
export type QuickSize = (typeof QUICK_SIZES)[number];

/** The rule's thresholds, so a page can state the rule it applied. */
export const QUICK_SIZE_RULE = 'chest under 92 cm S, under 100 M, under 108 L, under 116 XL, 116 and over XXL';

export function shirtSizeFromChest(chestCm: number | null): QuickSize | null {
  if (chestCm === null || !Number.isFinite(chestCm) || chestCm <= 0) return null;
  if (chestCm < 92) return 'S';
  if (chestCm < 100) return 'M';
  if (chestCm < 108) return 'L';
  if (chestCm < 116) return 'XL';
  return 'XXL';
}

/* ── the Costume workspace's sizes block ───────────────────────────────── */

/** One character's row: a size only where a chest is recorded, and why not where it is not. */
export interface SizeRow {
  /** The roster key — what the row is matched on. */
  key: string;
  name: string;
  /** The project's character, for the link to measure them; null when the roster does not hold them. */
  characterId: string | null;
  state: 'sized' | 'no-chest' | 'unmeasured' | 'off-roster';
  chestCm: number | null;
  size: QuickSize | null;
}

/**
 * The draft's cast (GET /cast, in its own order: most scenes first) joined to
 * the measurements recorded for each character (GET /size-universe/cast), BY
 * CHARACTER ID. A name is never matched to a measurement by its spelling.
 */
export function sizeRows(
  cast: readonly { id: string | null; name: string; normalized: string }[],
  measured: readonly { id: string; measured: boolean; chestCm: number | null }[],
): SizeRow[] {
  const byId = new Map(measured.map((m) => [m.id, m]));
  return cast.map((c): SizeRow => {
    const base = { key: c.normalized, name: c.name, characterId: c.id };
    if (c.id === null) return { ...base, state: 'off-roster', chestCm: null, size: null };
    const m = byId.get(c.id);
    if (m === undefined || !m.measured) return { ...base, state: 'unmeasured', chestCm: null, size: null };
    const size = shirtSizeFromChest(m.chestCm);
    return size === null
      ? { ...base, state: 'no-chest', chestCm: null, size: null }
      : { ...base, state: 'sized', chestCm: m.chestCm, size };
  });
}
