/**
 * THE BREAKDOWN IDENTITY EVERYTHING ELSE HANGS OFF.
 *
 * ── WHY IT LIVES HERE AND NOT IN `scene-dto.ts` ──
 *
 * It was in `scene-dto.ts`, which imports the replay (`apply.ts`, `store.ts`).
 * The orphan collector in `orphans.ts` needs the same key and is part of the
 * replay, so importing it from there would close a cycle
 * `breakdown/ -> scene-dto -> breakdown/`.
 *
 * The alternative — a second three-line copy of the derivation — is the exact
 * mistake the function's own comment warns about: two spellings of a key are
 * two queries disagreeing about which row belongs to which scene, and the
 * disagreement surfaces as metadata that quietly disappears. So the function
 * moved down to a leaf module that imports nothing, and `scene-dto.ts`
 * re-exports it. Every existing call site is unchanged.
 */

/**
 * THE BREAKDOWN IDENTITY AN ANALYSIS IS KEYED ON.
 *
 * `scene.id` is the API's handle: a row uuid for a parsed scene, `m:…` merged,
 * `a:…` added. Two of those three are DERIVED and survive a re-parse. The row
 * uuid does not — and keying analyses on it cost ~500 rows of model output in
 * one re-parse that reported `conflicts: 0`.
 *
 * A parsed scene therefore keys on `p:<fingerprint>`: the content hash the
 * operation log already anchors on, and the reason the log came through that
 * same re-parse intact.
 *
 * ONE FUNCTION, read path and write path. Two spellings of a key are two
 * queries disagreeing about which analysis belongs to which scene, and the
 * disagreement surfaces as metadata that quietly disappears.
 */
export function breakdownKeyOf(
  scene: { id: string; fingerprint?: string },
): string {
  if (scene.id.startsWith('m:') || scene.id.startsWith('a:')) return scene.id;
  return scene.fingerprint === undefined ? scene.id : `p:${scene.fingerprint}`;
}
