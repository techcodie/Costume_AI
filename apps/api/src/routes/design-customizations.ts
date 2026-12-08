/**
 * SIR'S 7 DECEMBER "DESIGN CUSTOMIZATIONS AND STYLING" (docs/studio-7dec.md; tables in 0180).
 *
 * His page is a shop of garments a studio customises. The products are the
 * platform's: his CMS library's published "Design customization" designs
 * (app.our_customizables(); an admin publishes them at /admin, Design Studio).
 * A studio picks one, says which production it is for, customises it in the
 * design studio and saves it; the heart keeps the product in My Library's
 * saved products (POST /v1/library/saves, kind design_product).
 *
 *   GET    /v1/customize/shop            the products, each with its picture's link and the folder the studio keeps it in
 *   GET    /v1/customize/productions     the studio's live productions and each one's cast, for "Make for" and the save dialog
 *   GET    /v1/customize/designs         the studio's saved customisations, newest first
 *   POST   /v1/customize/designs         {productId, name, garmentHex?, fabric?, pattern?, patternHex?, items, madeFor,
 *                                         projectId?, characterId?, scene?}
 *   PUT    /v1/customize/designs/:id     the same fields: the design as the studio now holds it
 *   DELETE /v1/customize/designs/:id
 *
 * A design may use only what its product offers (his "Customize with"):
 * Colours for a garment colour, Fabric for a fabric (one of the product's
 * own), Print for an all-over print, artwork or an uploaded picture, Text for
 * lettering, Embroidery for anything stitched. A refusal says which. An
 * uploaded picture is named by the id of one of the studio's own uploads,
 * never by a path.
 *
 * No price is worked out here: a product's price is the platform's, and his
 * charges for a print or an embroidery are nobody's price yet.
 */
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX = /^#[0-9a-f]{6}$/;
/** His all-over prints (`PAT`). */
export const PATTERNS = ['dots', 'stripes', 'plaid', 'check', 'wave', 'bloom'] as const;
/** A product's picture link outlives a page left open, not a day (as routes/cms-content.ts). */
const LINK_SECONDS = 3600;

export type CustomiseOption = 'Print' | 'Embroidery' | 'Text' | 'Colours' | 'Fabric';
export interface ShopProduct {
  id: string; ref: string; title: string; price: number; description: string | null; sizes: string[] | null;
  customiseWith: CustomiseOption[] | null; fabrics: string[] | null; minPieces: number | null;
  img: string | null; imgUrl: string | null; cardImgUrl: string | null; savedFolder: string | null;
}
export interface PlacedItem {
  id: number; k: 'art' | 'text' | 'img'; a?: string; t?: string; f?: string; file?: string; ar?: number;
  x: number; y: number; s: number; r: number; m: 'print' | 'emb'; c?: string;
}
export interface SavedDesign {
  id: string; productId: string | null; productTitle: string; name: string; garmentHex: string | null; fabric: string | null;
  pattern: string | null; patternHex: string | null; items: { front: PlacedItem[]; back: PlacedItem[] };
  madeFor: 'general' | 'character'; projectId: string | null; projectTitle: string | null; characterId: string | null;
  characterName: string | null; scene: string | null; by: string; createdAt: string; updatedAt: string;
}

const obj = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? b as Record<string, unknown> : {});
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';
const isReply = (x: unknown): x is DeferredReply => {
  if (typeof x !== 'object' || x === null) return false;
  const r = x as Record<string, unknown>;
  return typeof r['code'] === 'function' && typeof r['send'] === 'function';
};
/** Words, trimmed, or null when absent or blank; undefined when they are not words or run too long. */
const words = (v: unknown, max: number): string | null | undefined => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.includes('\u0000')) return undefined;
  const t = v.trim();
  if (t === '') return null;
  return t.length <= max ? t : undefined;
};

/** The sentence for each CHECK a design can trip, so a refusal reads as what was wrong. */
const REFUSED: Readonly<Record<string, string>> = {
  design_customizations_name_usable: 'Name the design (120 characters at most).',
  design_customizations_garment_hex_shape: 'A colour is written #rrggbb.',
  design_customizations_fabric_usable: 'A fabric is named in 40 characters at most.',
  design_customizations_pattern_whole: 'An all-over print is one of his six, with its colour.',
  design_customizations_items_valid: 'Something placed on the garment cannot be kept: each is his artwork, text of 30 characters at most, or an uploaded picture, on the garment.',
  design_customizations_made_for_valid: 'A design is made for a character or is a general design.',
  design_customizations_character_made_for: 'Only a design made for a character names one.',
  design_customizations_scene_usable: 'A scene is named in 120 characters at most.',
};

async function viaDb<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string; constraint_name?: string };
    if (e.code === '23514') return reply.code(400).send({ error: REFUSED[e.constraint_name ?? ''] ?? 'That design cannot be kept as it is.' });
    if (e.code === '55000') return reply.code(409).send({ error: e.message ?? 'This production is archived — restore it to change it.' });
    throw error;
  }
}

async function shop(tx: OrgTx, storage: Storage): Promise<ShopProduct[]> {
  const url = (sha: unknown): string | null => (typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha) ? storage.presignDownload(`cms/${sha}`, LINK_SECONDS).url : null);
  const [r] = await tx<{ v: Record<string, unknown>[] }[]>`select app.our_customizables() as v`;
  const rows = r?.v ?? [];
  const saves = rows.length === 0 ? [] : await tx<{ ref_id: string; folder: string }[]>`
    select ref_id, folder from library_saves where kind = 'design_product' and ref_id = any(${rows.map((p) => p['id'] as string)}::uuid[])`;
  const folderOf = new Map(saves.map((s) => [s.ref_id, s.folder]));
  return rows.map((p) => {
    const card = p['card'] as Record<string, unknown> | null;
    return {
      id: p['id'] as string, ref: p['ref'] as string, title: p['title'] as string, price: Number(p['price']),
      description: (p['description'] as string | null) ?? null, sizes: (p['sizes'] as string[] | null) ?? null,
      customiseWith: (p['customiseWith'] as CustomiseOption[] | null) ?? null, fabrics: (p['fabrics'] as string[] | null) ?? null,
      minPieces: p['minPieces'] === null || p['minPieces'] === undefined ? null : Number(p['minPieces']),
      img: (p['img'] as string | null) ?? null, imgUrl: url(p['img']), cardImgUrl: card === null ? null : url(card['img']),
      savedFolder: folderOf.get(p['id'] as string) ?? null,
    };
  });
}

type DesignInput = {
  productId: string; productTitle: string; name: string; garmentHex: string | null; fabric: string | null; pattern: string | null;
  patternHex: string | null; items: { front: PlacedItem[]; back: PlacedItem[] }; madeFor: 'general' | 'character';
  projectId: string | null; characterId: string | null; scene: string | null;
};

/** The body as a design to keep, or the sentence that says what is wrong with it. */
async function readDesign(tx: OrgTx, storage: Storage, body: unknown): Promise<DesignInput | { error: string; status: number }> {
  const b = obj(body);
  const productId = b['productId'];
  if (typeof productId !== 'string' || !UUID.test(productId)) return { error: 'Pick a product to customise.', status: 400 };
  const product = (await shop(tx, storage)).find((p) => p.id === productId);
  if (product === undefined) return { error: 'That product is not in the shop any more.', status: 404 };
  const offers = new Set(product.customiseWith ?? []);
  const refuse = (what: string, option: CustomiseOption): { error: string; status: number } =>
    ({ error: `${product.title} is not offered with ${option.toLowerCase()}, so it cannot carry ${what}.`, status: 400 });

  const name = words(b['name'], 120);
  if (name === undefined || name === null) return { error: 'Name the design (120 characters at most).', status: 400 };
  const garmentHex = b['garmentHex'] === undefined || b['garmentHex'] === null ? null : b['garmentHex'];
  if (garmentHex !== null && (typeof garmentHex !== 'string' || !HEX.test(garmentHex))) return { error: 'A colour is written #rrggbb.', status: 400 };
  if (garmentHex !== null && !offers.has('Colours')) return refuse('a colour of its own', 'Colours');
  const fabric = words(b['fabric'], 40);
  if (fabric === undefined) return { error: 'A fabric is named in 40 characters at most.', status: 400 };
  if (fabric !== null && !offers.has('Fabric')) return refuse('another fabric', 'Fabric');
  if (fabric !== null && !(product.fabrics ?? []).includes(fabric)) return { error: `${product.title} does not come in ${fabric}.`, status: 400 };
  const pattern = b['pattern'] === undefined || b['pattern'] === null ? null : b['pattern'];
  const patternHex = b['patternHex'] === undefined || b['patternHex'] === null ? null : b['patternHex'];
  if (pattern !== null && (typeof pattern !== 'string' || !(PATTERNS as readonly string[]).includes(pattern))) {
    return { error: 'An all-over print is one of his six, with its colour.', status: 400 };
  }
  if (patternHex !== null && (typeof patternHex !== 'string' || !HEX.test(patternHex))) return { error: 'A colour is written #rrggbb.', status: 400 };
  if (pattern !== null && !offers.has('Print')) return refuse('an all-over print', 'Print');

  const items = obj(b['items']);
  const front = Array.isArray(items['front']) ? items['front'] as PlacedItem[] : null;
  const back = Array.isArray(items['back']) ? items['back'] as PlacedItem[] : null;
  if (front === null || back === null) return { error: 'Say what is placed on the front and the back.', status: 400 };
  for (const it of [...front, ...back]) {
    const o = obj(it);
    if (o['m'] === 'emb' && !offers.has('Embroidery')) return refuse('embroidery', 'Embroidery');
    if (o['k'] === 'text' && !offers.has('Text')) return refuse('lettering', 'Text');
    if ((o['k'] === 'art' || o['k'] === 'img') && o['m'] !== 'emb' && !offers.has('Print')) return refuse('a print', 'Print');
  }
  // An uploaded picture is one of this studio's own uploads (RLS scopes org_files), and a picture.
  const files = [...new Set([...front, ...back].map((it) => obj(it)).filter((o) => o['k'] === 'img').map((o) => o['file']))];
  if (files.some((f) => typeof f !== 'string' || !UUID.test(f))) return { error: 'An uploaded picture is named by its id.', status: 400 };
  if (files.length > 0) {
    const found = await tx<{ id: string }[]>`select id from org_files where kind = 'picture' and id = any(${files as string[]}::uuid[])`;
    if (found.length !== files.length) return { error: 'That picture is not one of your studio’s uploads.', status: 400 };
  }

  const madeFor = b['madeFor'];
  if (madeFor !== 'general' && madeFor !== 'character') return { error: 'A design is made for a character or is a general design.', status: 400 };
  const projectId = b['projectId'] === undefined || b['projectId'] === null || b['projectId'] === '' ? null : b['projectId'];
  if (projectId !== null && (typeof projectId !== 'string' || !UUID.test(projectId))) return { error: 'There is no such production.', status: 404 };
  if (projectId !== null) {
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return { error: 'There is no such production.', status: 404 };
  }
  const characterId = b['characterId'] === undefined || b['characterId'] === null || b['characterId'] === '' ? null : b['characterId'];
  if (madeFor === 'character' && characterId === null) return { error: 'Choose the character it is made for.', status: 400 };
  if (madeFor === 'general' && characterId !== null) return { error: 'Only a design made for a character names one.', status: 400 };
  if (characterId !== null) {
    if (typeof characterId !== 'string' || !UUID.test(characterId) || projectId === null) return { error: 'Choose the production, then one of its characters.', status: 400 };
    const [c] = await tx<{ id: string }[]>`select id from characters where id = ${characterId}::uuid and project_id = ${projectId}::uuid`;
    if (c === undefined) return { error: 'That character is not in the production chosen.', status: 400 };
  }
  const scene = words(b['scene'], 120);
  if (scene === undefined) return { error: 'A scene is named in 120 characters at most.', status: 400 };

  return {
    productId, productTitle: product.title, name, garmentHex: garmentHex as string | null, fabric,
    pattern: pattern as string | null, patternHex: patternHex as string | null, items: { front, back },
    madeFor, projectId: projectId as string | null, characterId: characterId as string | null, scene,
  };
}

async function readDesigns(tx: OrgTx, where: { id: string } | null): Promise<SavedDesign[]> {
  const rows = await tx<Record<string, unknown>[]>`
    select d.id, d.product_id, d.product_title, d.name, d.garment_hex, d.fabric, d.pattern, d.pattern_hex, d.items, d.made_for,
           d.project_id, p.title as project_title, d.character_id, c.canonical_name as character_name, d.scene, d.created_at, d.updated_at,
           coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as by
    from design_customizations d
    join users u on u.id = d.created_by
    left join projects p on p.id = d.project_id
    left join characters c on c.id = d.character_id
    where (${where?.id ?? null}::uuid is null or d.id = ${where?.id ?? null}::uuid)
    order by d.updated_at desc, d.id desc`;
  return rows.map((r) => ({
    id: r['id'] as string, productId: (r['product_id'] as string | null) ?? null, productTitle: r['product_title'] as string,
    name: r['name'] as string, garmentHex: (r['garment_hex'] as string | null) ?? null, fabric: (r['fabric'] as string | null) ?? null,
    pattern: (r['pattern'] as string | null) ?? null, patternHex: (r['pattern_hex'] as string | null) ?? null,
    items: r['items'] as SavedDesign['items'], madeFor: r['made_for'] as SavedDesign['madeFor'],
    projectId: (r['project_id'] as string | null) ?? null, projectTitle: (r['project_title'] as string | null) ?? null,
    characterId: (r['character_id'] as string | null) ?? null, characterName: (r['character_name'] as string | null) ?? null,
    scene: (r['scene'] as string | null) ?? null, by: r['by'] as string, createdAt: iso(r['created_at']), updatedAt: iso(r['updated_at']),
  }));
}

export function registerDesignCustomizations(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  app.get('/v1/customize/shop', orgRoute(async ({ tx }) => ({ products: await shop(tx, storage) })));

  app.get('/v1/customize/productions', orgRoute(async ({ tx }) => {
    const projects = await tx<{ id: string; title: string }[]>`select id, title from projects where archived_at is null order by created_at asc, id asc`;
    const cast = projects.length === 0 ? [] : await tx<{ id: string; project_id: string; canonical_name: string }[]>`
      select id, project_id, canonical_name from characters where project_id = any(${projects.map((p) => p.id)}::uuid[])
      order by scene_count desc, canonical_name asc, id asc`;
    return {
      productions: projects.map((p) => ({
        id: p.id, title: p.title,
        characters: cast.filter((c) => c.project_id === p.id).map((c) => ({ id: c.id, name: c.canonical_name })),
      })),
    };
  }));

  app.get('/v1/customize/designs', orgRoute(async ({ tx }) => ({ designs: await readDesigns(tx, null) })));

  const write = (mode: 'create' | 'update') => orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team saves designs.' });
    let id: string | null = null;
    if (mode === 'update') {
      const p = (request.params as { id: string }).id;
      if (!UUID.test(p)) return reply.code(404).send({ error: 'There is no such design.' });
      const [found] = await tx<{ id: string }[]>`select id from design_customizations where id = ${p}::uuid`;
      if (found === undefined) return reply.code(404).send({ error: 'There is no such design.' });
      id = found.id;
    }
    const d = await readDesign(tx, storage, request.body);
    if ('error' in d) return reply.code(d.status).send({ error: d.error });
    const saved = await viaDb(tx, reply, async (sp) => {
      if (id === null) {
        const [row] = await sp<{ id: string }[]>`
          insert into design_customizations (org_id, product_id, product_title, name, garment_hex, fabric, pattern, pattern_hex, items,
            made_for, project_id, character_id, scene, created_by, updated_by)
          values (${membership.orgId}::uuid, ${d.productId}::uuid, ${d.productTitle}, ${d.name}, ${d.garmentHex}, ${d.fabric}, ${d.pattern},
            ${d.patternHex}, ${sp.json(d.items as never)}, ${d.madeFor}, ${d.projectId}::uuid, ${d.characterId}::uuid, ${d.scene},
            ${membership.userId}::uuid, ${membership.userId}::uuid)
          returning id`;
        return row?.id ?? '';
      }
      await sp`
        update design_customizations set product_id = ${d.productId}::uuid, product_title = ${d.productTitle}, name = ${d.name},
          garment_hex = ${d.garmentHex}, fabric = ${d.fabric}, pattern = ${d.pattern}, pattern_hex = ${d.patternHex},
          items = ${sp.json(d.items as never)}, made_for = ${d.madeFor}, project_id = ${d.projectId}::uuid,
          character_id = ${d.characterId}::uuid, scene = ${d.scene}, updated_by = ${membership.userId}::uuid, updated_at = now()
        where id = ${id}::uuid`;
      return id;
    });
    if (isReply(saved)) return saved;
    const [design] = await readDesigns(tx, { id: saved });
    return reply.code(mode === 'create' ? 201 : 200).send({ design });
  });
  app.post('/v1/customize/designs', write('create'));
  app.put('/v1/customize/designs/:id', write('update'));

  app.delete('/v1/customize/designs/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team saves designs.' });
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such design.' });
    const gone = await viaDb(tx, reply, async (sp) => sp`delete from design_customizations where id = ${id}::uuid returning id`);
    if (isReply(gone)) return gone;
    return gone.length === 0 ? reply.code(404).send({ error: 'There is no such design.' }) : reply.code(204).send(undefined);
  }));
}
