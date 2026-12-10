/**
 * TIER W — SIR'S 10 DECEMBER VIDEO ANALYSIS, FILLED FOR THE DEMO SIGN-IN.
 *
 * One saved analysis in the demo studio, with what a person keeps on it (table 0188): a timed, labelled
 * transcript of a fitting written for this demo, names for two of its three speaker labels, three marked scenes
 * (two with a costume board), seven frames with their looks and garment tags, four on the mood board, and the
 * wish list's two folders. So the demo sign-in opens every one of his tabs with something in it.
 *
 * WHAT IS NOT HERE, ON PURPOSE:
 *   - No model's answer. The summary and the speaker estimate are written by a model when a person runs them;
 *     a seeded one would be a model's words that no model wrote.
 *   - No video. The page never keeps one (the file plays in the viewer's own browser), so the analysis names a
 *     file the viewer does not have, and the Script tab says to choose it.
 *   - No photographs. Each frame is a drawn still (scripts/demo-art.mts `videoStill`): flat garments on stands.
 *
 * Every row is the demo studio's (`DEV.orgId`), whose `source = 'demo'` makes every screen say "Sample data".
 * Fixed ids, uid(2001)–uid(2199), each written `on conflict do nothing`: a second run writes no rows. The
 * pictures are put first, outside the transaction (storage is not transactional); a put of the same bytes is
 * the same object, as the drawings are deterministic. Names come from the anonymised corpus (VESNA,
 * DRAGUTIN MILOSAVLJEVIC) and a role; nothing is taken from any script.
 */
import { createHash } from 'node:crypto';

import type postgres from 'postgres';

import { hex, videoStill, type Look } from './demo-art.mts';
import { DEV } from './seed.mts';

type Log = (line: string) => void;
interface Puts { put(key: string, bytes: Uint8Array, type: string): Promise<void> }
type KeyFor = (orgId: string, projectId: string, sha: string) => string;

const uid = (n: number): string => `dec0de01-0000-4000-8000-${String(n).padStart(12, '0')}`;
const W = {
  analysis: uid(2001),
  scenes: (k: number): string => uid(2011 + k),
  frames: (k: number): string => uid(2021 + k),
  files: (k: number): string => uid(2041 + k),
  folders: (k: number): string => uid(2061 + k),
  wish: (k: number): string => uid(2071 + k),
} as const;

const VESNA = 'VESNA';
const DRAGUTIN = 'DRAGUTIN MILOSAVLJEVIC';
const ASSISTANT = 'WARDROBE ASSISTANT';

/** A fitting, written for this demo: timed lines, each with its speaker's label. */
export const DEMO_VIDEO_TRANSCRIPT = [
  `[00:03] ${VESNA}: Is this the coat from the rail by the door?`,
  `[00:08] ${ASSISTANT}: The charcoal wool one. It came back from the cleaners this morning.`,
  `[00:15] ${VESNA}: It sits well, but it is far too heavy for the market.`,
  `[00:21] ${DRAGUTIN}: Then try the linen jacket. The sand one.`,
  `[00:29] ${VESNA}: The one with the torn cuff?`,
  `[00:34] ${DRAGUTIN}: We can age the cuff. On camera it will read as worn, not torn.`,
  `[00:47] ${VESNA}: Better. Lighter. Can I walk in it?`,
  `[00:52] ${ASSISTANT}: Walk to the corridor and back.`,
  `[01:04] ${VESNA}: It moves. The scarf is too clean, though.`,
  `[01:10] ${DRAGUTIN}: Grey wool, washed twice. Nobody notices a scarf that has lived.`,
  `[01:21] ${ASSISTANT}: For the evening, the navy sweater?`,
  `[01:32] ${DRAGUTIN}: Under the jacket, yes. Keep the shirt collar out.`,
  `[01:45] ${VESNA}: And the boots stay?`,
  `[01:50] ${ASSISTANT}: The boots stay. They were broken in last week.`,
  `[02:06] ${DRAGUTIN}: Then that is the market look. Photograph it for continuity.`,
  `[02:20] ${VESNA}: One more turn in the light, please.`,
  `[02:31] ${ASSISTANT}: Done. I will note it on the board.`,
].join('\n');

type G = { category: 'Top' | 'Bottom' | 'Outerwear' | 'Footwear' | 'Accessory'; type?: string; colour?: string; pattern?: string; fabric?: string };

/** The frames: where, whose, which look, the garments a person tagged, and how each is drawn. */
const FRAMES: readonly {
  atMs: number; label: string; look: number | null; garments: readonly G[]; era: string | null; remark: string | null; mood: boolean;
  wall: string; drawn: readonly Look[];
}[] = [
  { atMs: 8_000, label: VESNA, look: 1, era: 'Contemporary', remark: 'Too heavy for the market.', mood: true, wall: '#3b3f4a',
    garments: [{ category: 'Outerwear', type: 'Coat', colour: 'Charcoal', pattern: 'Plain', fabric: 'Wool' }],
    drawn: [{ garment: 'coat', cloth: hex('#45474f'), weave: 'twill' }] },
  { atMs: 21_000, label: DRAGUTIN, look: 1, era: null, remark: null, mood: true, wall: '#3b3f4a',
    garments: [{ category: 'Outerwear', type: 'Jacket', colour: 'Sand', pattern: 'Plain', fabric: 'Linen' }, { category: 'Top', type: 'Shirt', colour: 'White', fabric: 'Cotton' }],
    drawn: [{ garment: 'jacket', cloth: hex('#cdb68f'), weave: 'linen' }, { garment: 'shirt', cloth: hex('#f1eee6') }] },
  { atMs: 47_000, label: VESNA, look: 2, era: 'Contemporary', remark: 'Age the cuff before the shoot.', mood: true, wall: '#3b3f4a',
    garments: [{ category: 'Outerwear', type: 'Jacket', colour: 'Sand', pattern: 'Plain', fabric: 'Linen' }, { category: 'Footwear', type: 'Boots', colour: 'Black', fabric: 'Leather' }],
    drawn: [{ garment: 'jacket', cloth: hex('#cdb68f'), weave: 'linen' }] },
  { atMs: 64_000, label: VESNA, look: 2, era: null, remark: null, mood: false, wall: '#4a4237',
    garments: [{ category: 'Accessory', type: 'Scarf', colour: 'Grey', fabric: 'Wool' }],
    drawn: [{ garment: 'jacket', cloth: hex('#cdb68f'), weave: 'linen' }] },
  { atMs: 92_000, label: DRAGUTIN, look: 2, era: 'Contemporary', remark: null, mood: false, wall: '#4a4237',
    garments: [{ category: 'Top', type: 'Sweater', colour: 'Navy', pattern: 'Plain', fabric: 'Wool' }],
    drawn: [{ garment: 'sweater', cloth: hex('#2c3a5c'), weave: 'knit' }] },
  { atMs: 130_000, label: ASSISTANT, look: null, era: null, remark: null, mood: false, wall: '#2f3a36', garments: [],
    drawn: [{ garment: 'waistcoat', cloth: hex('#5b4a3a') }] },
  { atMs: 140_000, label: VESNA, look: 2, era: null, remark: 'The market look, for continuity.', mood: true, wall: '#2f3a36',
    garments: [{ category: 'Outerwear', type: 'Jacket', colour: 'Sand', pattern: 'Plain', fabric: 'Linen' }, { category: 'Accessory', type: 'Scarf', colour: 'Grey', fabric: 'Wool' }],
    drawn: [{ garment: 'jacket', cloth: hex('#cdb68f'), weave: 'linen' }] },
];

/** The scenes a person marked, by where each starts; the first two have their costume board. */
const SCENES: readonly { startMs: number; title: string; board: boolean }[] = [
  { startMs: 0, title: 'Fitting room', board: true },
  { startMs: 58_000, title: 'Corridor walk', board: true },
  { startMs: 120_000, title: 'Continuity photographs', board: false },
];

const FOLDERS = ['Favourites', 'Market looks'] as const;

export async function demoVideo(sql: postgres.Sql, storage: Puts, storageKeyFor: KeyFor, authorId: string, log: Log): Promise<void> {
  // The pictures first, outside the transaction: the same bytes are the same object.
  const pictures: { sha: string; key: string; size: number }[] = [];
  for (const f of FRAMES) {
    const bytes = videoStill(hex(f.wall), f.drawn);
    const sha = createHash('sha256').update(bytes).digest('hex');
    // The key the API derives for a picture kept for the studio rather than a production (routes/files.ts).
    const key = storageKeyFor(DEV.orgId, 'org', sha);
    await storage.put(key, new Uint8Array(bytes), 'image/png');
    pictures.push({ sha, key, size: bytes.length });
  }

  const made = await sql.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${DEV.orgId}, true)`;
    await tx`select set_config('app.current_user', ${authorId}, true)`;
    const O = DEV.orgId;
    let rows = 0;
    const count = (r: readonly unknown[]): void => { rows += r.length; };

    count(await tx`insert into video_analyses (id, org_id, title, source_kind, file_name, transcript, created_by, updated_by)
      values (${W.analysis}::uuid, ${O}::uuid, 'Fitting room walkthrough', 'file', 'fitting-room-walkthrough.webm', ${DEMO_VIDEO_TRANSCRIPT},
              ${authorId}::uuid, ${authorId}::uuid)
      on conflict (id) do nothing returning id`);
    for (const [label, name] of [[VESNA, 'Vesna'], [DRAGUTIN, 'Dragutin']] as const) {
      count(await tx`insert into video_analysis_names (analysis_id, org_id, label, name, updated_by)
        values (${W.analysis}::uuid, ${O}::uuid, ${label}, ${name}, ${authorId}::uuid)
        on conflict (analysis_id, label) do nothing returning label`);
    }
    for (const [k, s] of SCENES.entries()) {
      count(await tx`insert into video_analysis_scenes (id, org_id, analysis_id, start_ms, title, board_at, created_by)
        values (${W.scenes(k)}::uuid, ${O}::uuid, ${W.analysis}::uuid, ${s.startMs}, ${s.title}, ${s.board ? tx`now()` : null}, ${authorId}::uuid)
        on conflict (id) do nothing returning id`);
    }
    for (const [k, f] of FRAMES.entries()) {
      const p = pictures[k];
      if (p === undefined) throw new Error(`impossible: frame ${k} has no picture`);
      count(await tx`insert into org_files (id, org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${W.files(k)}::uuid, ${O}::uuid, null, 'picture', ${p.key}, ${p.sha}, ${p.size}, 'image/png', ${`frame-${k + 1}.png`}, ${authorId}::uuid)
        on conflict (id) do nothing returning id`);
      count(await tx`insert into video_analysis_frames (id, org_id, analysis_id, file_id, at_ms, speaker_label, look, garments, era, remark, pushed_at, created_by)
        values (${W.frames(k)}::uuid, ${O}::uuid, ${W.analysis}::uuid, ${W.files(k)}::uuid, ${f.atMs}, ${f.label}, ${f.look},
                ${tx.json(f.garments.map((g) => ({ ...g })))}, ${f.era}, ${f.remark}, ${f.mood ? tx`now()` : null}, ${authorId}::uuid)
        on conflict (id) do nothing returning id`);
    }
    for (const [k, name] of FOLDERS.entries()) {
      count(await tx`insert into video_analysis_wish_folders (id, org_id, analysis_id, name, created_by)
        values (${W.folders(k)}::uuid, ${O}::uuid, ${W.analysis}::uuid, ${name}, ${authorId}::uuid)
        on conflict (id) do nothing returning id`);
    }
    // Favourites holds the aged jacket; Market looks holds the third scene and the look it ends on.
    const wish: readonly (readonly [number, string | null, string | null])[] = [
      [0, null, W.frames(2)], [1, W.scenes(2), null], [1, null, W.frames(6)],
    ];
    for (const [k, [folder, sceneId, frameId]] of wish.entries()) {
      count(await tx`insert into video_analysis_wish_items (id, org_id, analysis_id, folder_id, scene_id, frame_id, created_by)
        values (${W.wish(k)}::uuid, ${O}::uuid, ${W.analysis}::uuid, ${W.folders(folder)}::uuid, ${sceneId}, ${frameId}, ${authorId}::uuid)
        on conflict (id) do nothing returning id`);
    }
    return rows === 0
      ? 'already in place — nothing changed'
      : `${rows} rows: 1 analysis · 2 names · ${SCENES.length} scenes · ${FRAMES.length} frames and their pictures · ${FOLDERS.length} folders · ${wish.length} wish-list items`;
  });
  log(`  tier W  Video analysis: ${made}`);
}
