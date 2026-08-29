/**
 * WHICH PREMISES MIGHT BE THE SAME PLACE UNDER TWO NAMES.
 *
 * ── WHY THIS SUSPECTS RATHER THAN MERGES ──
 *
 * `THE LOFT`, `<NAME>'S LOFT` and `LOFT BUILDING` are very likely one building.
 * Deciding that needs somebody who has read the script. A rule that decided it
 * would merge two real locations on one script and split one on the next, and
 * nothing on screen would say which had happened — the premises count would
 * silently mean something different per script.
 *
 * So nothing is merged. The count stays an OVERCOUNT and says so, with the
 * evidence, and a person confirms. Same shape as the costume worklist: the tool
 * points at what needs judgement instead of pretending it has none.
 *
 * A location-join operation in the edit log is the eventual fix. Nothing here
 * writes anything, so that route stays open.
 *
 * ── THE RULE ──
 *
 * One premises' token set is a PROPER SUBSET of another's, after dropping
 * articles and possessive endings. `LOFT` sits inside both `LOFT BUILDING` and
 * `SCHWIMMER'S LOFT`; `WAR ROOM` does not sit inside `SITUATION ROOM`.
 *
 * ── AND WHY IT RANKS INSTEAD OF FILTERING ──
 *
 * Subset containment has an obvious false positive: `STREET` sits inside
 * `48TH STREET`, and those are two different streets. The tempting fix is a
 * stop-list of generic nouns, which is a hand-written English lexicon that
 * would be wrong in the next language and silently drop real aliases.
 *
 * Instead the SHARED TOKENS ARE SCORED BY HOW COMMON THEY ARE IN THIS SCRIPT.
 * A token appearing in eight premises is a category word here; one appearing in
 * two is a name. That is measured from the document rather than chosen, and it
 * needs no threshold at all because nothing is filtered — every suspicion is
 * shown, rarest evidence first, so the likely aliases sort to the top and the
 * `STREET` kind sort to the bottom where they cost a glance.
 *
 * ── WHAT IT CANNOT DO ──
 *
 * It cannot catch an alias that shares NO token. If a writer calls one place
 * `THE TAVERN` in one slug and `MANION'S` in another, nothing here connects
 * them. That is a real and permanent limit of any lexical rule, and it is why
 * this is a prompt for a person rather than a substitute for one.
 */

/** Articles and connectives that carry no identity. */
const NOISE = new Set(['THE', 'A', 'AN', 'OF', 'AT', 'IN', 'ON']);

/**
 * Tokens of a premises name.
 *
 * Possessives collapse — `SCHWIMMER'S` and `SCHWIMMER` are one token — because
 * a writer switching between them is exactly the case this is looking for.
 */
export function tokens(name: string): string[] {
  return name
    .replace(/[‘’]/g, "'")
    .toUpperCase()
    .replace(/'S\b/g, '')
    .replace(/[^A-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t !== '' && !NOISE.has(t));
}

export interface SuspectedAlias {
  /** The shorter name, and the longer one it sits inside. */
  premises: string[];
  /** What they have in common — the reason, shown rather than asserted. */
  sharedTokens: string[];
  /**
   * How many premises in this script use the rarest shared token.
   *
   * 2 means the token appears only in these two names and is very likely a
   * proper noun. A high number means it is a category word here — `STREET`,
   * `ROOM` — and the pair is probably two different places.
   */
  rarity: number;
}

/**
 * Suspected aliases, most likely first. Merges nothing.
 */
export function suspectedAliases(premises: readonly string[]): SuspectedAlias[] {
  const unique = [...new Set(premises)].filter((p) => p.trim() !== '');
  const tokenised = new Map(unique.map((p) => [p, new Set(tokens(p))]));

  /** How many distinct premises each token appears in — measured, not chosen. */
  const documentFrequency = new Map<string, number>();
  for (const set of tokenised.values()) {
    for (const t of set) documentFrequency.set(t, (documentFrequency.get(t) ?? 0) + 1);
  }

  const out: SuspectedAlias[] = [];
  for (const [shortName, shortTokens] of tokenised) {
    for (const [longName, longTokens] of tokenised) {
      if (shortName === longName) continue;
      // PROPER subset: every token of the shorter name appears in the longer.
      if (shortTokens.size === 0 || shortTokens.size >= longTokens.size) continue;
      if (![...shortTokens].every((t) => longTokens.has(t))) continue;
      const shared = [...shortTokens].sort();
      out.push({
        premises: [shortName, longName],
        sharedTokens: shared,
        rarity: Math.min(...shared.map((t) => documentFrequency.get(t) ?? 0)),
      });
    }
  }
  // Rarest evidence first: a token used by two premises is a name, one used by
  // eight is a category. Ties by name so the order is total and reproducible.
  return out.sort((a, b) =>
    a.rarity - b.rarity || a.premises[0]!.localeCompare(b.premises[0]!));
}
