/**
 * THE LOOK STUDIO'S DEMO SAMPLE — sir's 10 December "Scene intelligence & Look studio", opened on the demo
 * production with something in every step.
 *
 * Written the way the page writes it, read the way the page reads it:
 *
 *  - SCENES AND CAST come from the API's own build — `load` (Scene research) and `readStudio` (the Look studio) —
 *    so every scene key is derived there and never minted here, and the cast is the parser's.
 *  - PROMPTS are the API's `buildLookPrompt` over each character's brief, exactly what "Create prompt" builds:
 *    Look 1 locked for up to two characters in each of the first three scenes with anyone on screen; for the first
 *    of them a locked Look 2 as well, and a Look 3 left in review, so step 2 shows every state.
 *  - LOOKS are drawn PNGs from `demo-art.mts`, stored as `source = 'sample_art'` with no image generation, which the
 *    page says in words: "Sample drawing for the demo — not drawn by the image service". Nothing claims a model ran.
 *  - ONE TRY-ON, on a drawn dress form rather than anybody's photo, so the Look BOX has something in it. The page
 *    does not call that form the actor's photo (`onCurrentPhoto`), and no character's profile is touched.
 *  - THE FOLDER: that Look BOX, its Look 1, and one look from the second scene.
 *
 * Sample data the way tier V is: the demo studio is `orgs.source = 'demo'`, so every row here is one join from it.
 *
 * Idempotent: fixed `dec0de01-…` ids in 2201–2399, `on conflict do nothing`, and anything hanging off a row is
 * written only when that row was. A prompt the demo account already made in the same place is left alone, and so
 * is everything that would have hung off ours. Pictures are stored before the transaction — the same drawing gives
 * the same bytes and the same key, so a second run stores nothing new and writes no row.
 */
import { createHash } from 'node:crypto';

import type postgres from 'postgres';

import { formCard, garmentCard, hex, type Garment, type RGB } from './demo-art.mts';
import { DEV } from './seed.mts';

type Log = (s: string) => void;
interface Storage { put(key: string, bytes: Uint8Array, type: string): Promise<void> }
type KeyFor = (orgId: string, projectId: string, sha256: string) => string;

const uid = (n: number): string => `dec0de01-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** The fixed ids, 2201–2399: a prompt, its picture and its look share an index; the folder takes its own. */
const L = {
  prompt: (k: number): string => uid(2201 + k),
  file: (k: number): string => uid(2241 + k),
  render: (k: number): string => uid(2281 + k),
  board: (k: number): string => uid(2321 + k),
  standIn: uid(2399),
} as const;

const GARMENTS: readonly Garment[] = ['coat', 'dress', 'jacket', 'kurta', 'shirt', 'sweater', 'cape', 'waistcoat'];
const CLOTHS: readonly string[] = ['#5b3a29', '#2f4858', '#7a2e3a', '#3d5a40', '#8a6f3e', '#4a4e69'];
const HEX = /^#[0-9a-f]{6}$/i;

interface Pic { key: string; sha: string; size: number }

/** One planned prompt: where, which look, and what hangs off it. */
interface Plan {
  k: number; sceneKey: string; characterId: string; costumeId: string | null; label: string; lookNumber: number;
  body: string; locked: boolean; pic: Pic | null; tryOn: boolean;
}

export async function seedLookStudio(sql: postgres.Sql, storage: Storage, storageKeyFor: KeyFor, authorId: string, log: Log): Promise<void> {
  const [{ load }, { readStudio, buildLookPrompt }] = await Promise.all([
    import('@costume/api/dist/routes/scene-research.js'),
    import('@costume/api/dist/routes/look-studio.js'),
  ]);
  const store = async (bytes: Buffer): Promise<Pic> => {
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = storageKeyFor(DEV.orgId, DEV.projectId, sha);
    await storage.put(key, new Uint8Array(bytes), 'image/png');
    return { key, sha, size: bytes.length };
  };

  const asDemo = async <T>(run: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> => sql.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${DEV.orgId}, true)`;
    await tx`select set_config('app.current_user', ${authorId}, true)`;
    return run(tx);
  });

  // 1 · The plan, read through the API's own build (no writes).
  const studio = await asDemo(async (tx) => {
    const loaded = await load(tx as never, { projectId: DEV.projectId });
    return 'code' in loaded ? null : readStudio(tx as never, loaded, DEV.projectId);
  });
  if (studio === null || studio.script === null) { log('  tier V  Look studio: no parsed script in the demo production — nothing written'); return; }

  const plans: Plan[] = [];
  const scenes = studio.scenes.filter((s) => s.cast.length > 0).slice(0, 3);
  for (const s of scenes) {
    for (const c of s.cast.slice(0, 2)) {
      const first = plans.length === 0;
      for (const n of first ? [1, 2, 3] : [1]) {
        const k = plans.length;
        const locked = n !== 3;
        const cloth: RGB = hex(c.look.colours.find((h) => HEX.test(h)) ?? CLOTHS[k % CLOTHS.length] ?? '#5b3a29');
        const garment = GARMENTS[k % GARMENTS.length] ?? 'coat';
        plans.push({
          k, sceneKey: s.key, characterId: c.characterId, costumeId: c.look.costumeId, label: c.look.label.slice(0, 200),
          lookNumber: n, body: buildLookPrompt(s, c.look, n, c.look.costumeId !== null), locked,
          pic: locked ? await store(garmentCard({ garment, cloth, trim: hex('#c8a14a'), weave: n === 2 ? 'twill' : 'plain' })) : null,
          tryOn: first && n === 2,
        });
      }
    }
  }
  const standIn = plans.some((p) => p.tryOn) ? await store(formCard({ garment: 'tee', cloth: hex('#ece6da') })) : null;

  // 2 · The rows, in one transaction.
  const made = await asDemo(async (tx) => {
    let prompts = 0; let looks = 0; let tried = 0; let folder = 0;
    const drawn = new Map<number, string>(); // plan index -> render id, only for renders written now
    for (const p of plans) {
      const wrote = await tx`
        insert into look_prompts (id, org_id, project_id, scene_key, character_id, costume_id, reference_label, look_number, body, edited,
                                  locked_at, locked_by, created_by)
        values (${L.prompt(p.k)}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${p.sceneKey}, ${p.characterId}::uuid, ${p.costumeId},
                ${p.label}, ${p.lookNumber}, ${p.body}, false,
                ${p.locked ? new Date() : null}, ${p.locked ? authorId : null}, ${authorId}::uuid)
        on conflict do nothing returning id`;
      if (wrote.length === 0 || p.pic === null) { prompts += wrote.length; continue; }
      prompts += 1;
      await tx`
        insert into org_files (id, org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${L.file(p.k)}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, 'picture', ${p.pic.key}, ${p.pic.sha}, ${p.pic.size},
                'image/png', ${`sample-look-${p.lookNumber}.png`}, ${authorId}::uuid)
        on conflict (id) do nothing`;
      const r = await tx`
        insert into look_renders (id, org_id, project_id, prompt_id, file_id, source, generation_id, prompt, tryon_photo_key, tried_on_at, created_by)
        values (${L.render(p.k)}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${L.prompt(p.k)}::uuid, ${L.file(p.k)}::uuid, 'sample_art', null,
                ${p.body}, ${p.tryOn && standIn !== null ? standIn.key : null}, ${p.tryOn && standIn !== null ? new Date() : null}, ${authorId}::uuid)
        on conflict do nothing returning id`;
      if (r.length === 0) continue;
      looks += 1;
      if (p.tryOn && standIn !== null) tried += 1;
      drawn.set(p.k, L.render(p.k));
    }

    // The folder: the Look BOX and its Look 1 from the first scene, and one look from the second.
    const box = plans.find((p) => p.tryOn);
    const sameCard = box === undefined ? undefined : plans.find((p) => p.sceneKey === box.sceneKey && p.characterId === box.characterId && p.lookNumber === 1);
    const second = plans.find((p) => p.sceneKey !== plans[0]?.sceneKey && p.lookNumber === 1);
    const items = [[box, 'box'], [sameCard, 'look'], [second, 'look']] as const;
    for (const [i, [p, variant]] of items.entries()) {
      const renderId = p === undefined ? undefined : drawn.get(p.k);
      if (renderId === undefined) continue;
      const b = await tx`
        insert into look_board_items (id, org_id, project_id, render_id, variant, added_by)
        values (${L.board(i)}::uuid, ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${renderId}::uuid, ${variant}, ${authorId}::uuid)
        on conflict do nothing returning id`;
      folder += b.length;
    }
    return { prompts, looks, tried, folder };
  });
  log(made.prompts + made.looks + made.folder === 0
    ? '  tier V  Look studio: already in place — nothing changed'
    : `  tier V  Look studio: ${made.prompts} prompts · ${made.looks} drawn sample looks · ${made.tried} try-on on a drawn form · ${made.folder} in the folder`);
}
