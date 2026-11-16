/**
 * A SCENE'S STABLE IDENTITY, ON THE CLIENT.
 *
 * The derivation is the API's `breakdownKeyOf` (apps/api/src/breakdown/keys.ts),
 * which is the one source of truth: a merged scene is `m:…`, an added one
 * `a:…`, and a parsed one `p:<fingerprint>` rather than its row uuid, which a
 * re-parse replaces. (The function falls back to the id for a scene with no
 * fingerprint; every scene the API sends has one — `Scene.fingerprint` in
 * lib/api.ts.) A preview screen that stores a reference to a scene stores this.
 *
 * IT IS A COPY, which keys.ts's own header warns against: the web app imports
 * none of the API's source, and its Next build is not configured to compile
 * files outside apps/web. So `tests/scene-keys.spec.ts` imports both and holds
 * them equal on every kind of scene; a change to one fails there.
 */
export function breakdownKeyOf(scene: { id: string; fingerprint?: string }): string {
  if (scene.id.startsWith('m:') || scene.id.startsWith('a:')) return scene.id;
  return scene.fingerprint === undefined ? scene.id : `p:${scene.fingerprint}`;
}
