/**
 * SIR'S CMS, OUR CONTENT (0167; docs/cms.md, "Our content") — what the
 * platform owns and every studio sees.
 *
 * His panel (every route checks his module, Content, in the database; every
 * write leaves one admin_audit row):
 *
 *   POST   /v1/admin/cms/images                 {dataUrl, purpose}: one JPG, PNG or WebP, 8 MB at most → {sha, key, url}
 *   GET    /v1/admin/cms/designs                his Design Studio library
 *   POST   /v1/admin/cms/designs                {title, cat, price, status, image?, shop?}
 *   PUT    /v1/admin/cms/designs/:id            the same fields. `shop` (0180) is what the Design customizations
 *                                                shop card prints: {description, sizes, customiseWith, fabrics,
 *                                                minPieces}; left out, a design keeps the ones it has
 *   POST   /v1/admin/cms/designs/status         {ids, status}: Publish, Unpublish, and his bulk actions
 *   DELETE /v1/admin/cms/designs/:id
 *   …/merch and …/components                    the same five, with their own fields
 *   GET    /v1/admin/cms/size-charts            his Size Universe
 *   POST   /v1/admin/cms/size-charts            {name, unit, columns}: his New chart
 *   PUT    /v1/admin/cms/size-charts/:id        {name, unit, note, cols, rows}: the whole chart as the page holds it
 *   DELETE /v1/admin/cms/size-charts/:id        never the last one
 *   GET    /v1/admin/cms/measurements           his Measurements library
 *   POST   /v1/admin/cms/measurements           {name, group, unit, status, req, how, image?}
 *   PUT    /v1/admin/cms/measurements/:id
 *   DELETE /v1/admin/cms/measurements/:id
 *   GET    /v1/admin/cms/cards/:kind            every saved card style of one of his seven kinds
 *   PUT    /v1/admin/cms/cards/:kind/:item      {style, details?}: his "Save card"
 *
 * What users read, inside their studio (published rows only):
 *
 *   GET    /v1/design-library                   published designs
 *   (the published "Design customization" designs are the shop of routes/design-customizations.ts)
 *   GET    /v1/design-library/:id/file          a FREE design's file, as a download, and the download counted
 *   GET    /v1/merch-catalogue                  Live merchandise
 *   GET    /v1/platform-components?group=       published components of one of his five groups
 *   PUT    /v1/platform-components/:id/save     {saved}: a person's save, counted in his Saves column
 *   GET    /v1/standard-size-charts             the platform's size charts
 *   GET    /v1/measure-guide                    the published measurement definitions: how to measure
 *
 * AN IMAGE IS NAMED BY ITS SHA, NEVER BY A PATH. The upload route derives the
 * storage key (`cms/<sha256>` of the bytes it received) and records the image;
 * an item can only name a sha the database has recorded (a foreign key), so no
 * request can point a design at somebody else's object.
 */
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { cms, cmsJson, isReply } from './cms.js';

export const CMS_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
/** Platform content is the same for everyone; a picture link outlives a page left open, not a day. */
const LINK_SECONDS = 3600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA = /^[0-9a-f]{64}$/;
const PURPOSE = /^[a-z][a-z_]{1,30}$/;
const ITEM = /^[A-Za-z0-9:_-]{1,80}$/;
const KINDS = new Set(['market', 'ds', 'merch', 'comp', 'shop', 'fl', 'ws']);
/** His five groups, as the user's Components subjects name them. */
export const GROUP_OF_SUBJECT: Readonly<Record<string, string>> = {
  garments: 'Garments', embroideries: 'Embroideries', prints: 'Prints', accessories: 'Accessories', fabrics: 'Fabrics',
};

type Body = Record<string, unknown>;
const bodyOf = (request: FastifyRequest): Body => {
  const b = request.body;
  return typeof b === 'object' && b !== null && !Array.isArray(b) ? (b as Body) : {};
};
const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);
/** A whole number of rupees or pieces; anything else is NaN, which the caller refuses. */
const whole = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) ? v : Number.NaN);
const image = (v: unknown): string | null | undefined => {
  if (v === undefined || v === null || v === '') return null;
  return typeof v === 'string' && SHA.test(v) ? v : undefined;
};

/** What the bytes are, read from their first bytes rather than from what the browser claimed. */
function sniff(bytes: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.length > 12 && bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

export function registerCmsContent(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  const url = (sha: unknown): string | null => (typeof sha === 'string' && SHA.test(sha) ? storage.presignDownload(`cms/${sha}`, LINK_SECONDS).url : null);
  /** A row as the page draws it: its picture's link, and its card picture's link, beside the shas. */
  const linked = (rows: unknown): unknown[] => (Array.isArray(rows) ? rows : []).map((r) => {
    const row = r as Body;
    const card = row['card'] as Body | null | undefined;
    return { ...row, imgUrl: url(row['img']), cardImgUrl: card == null ? null : url(card['img']) };
  });
  const list = (name: string, call: (sp: OrgTx) => Promise<{ v: unknown }[]>) =>
    orgRoute(async ({ tx, request, reply }) => {
      const v = await cmsJson<unknown>(tx, request, reply, call);
      return isReply(v) ? v : { [name]: linked(v) };
    });
  const idOf = (request: FastifyRequest, reply: DeferredReply, what: string): string | DeferredReply => {
    const { id } = request.params as { id: string };
    return UUID.test(id) ? id : reply.code(404).send({ error: `There is no such ${what}.` });
  };

  /* ── images ─────────────────────────────────────────────────────────────── */

  app.post('/v1/admin/cms/images', { bodyLimit: Math.ceil(CMS_IMAGE_MAX_BYTES * 1.4) + 4096 }, orgRoute(async ({ tx, request, reply }) => {
    const b = bodyOf(request);
    const purpose = text(b['purpose']);
    if (purpose === null || !PURPOSE.test(purpose)) return reply.code(400).send({ error: 'Say what the image is for.' });
    const m = typeof b['dataUrl'] === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(b['dataUrl']) : null;
    if (m === null) return reply.code(400).send({ error: 'Upload a JPG, PNG or WebP image.' });
    const bytes = Buffer.from(m[2] ?? '', 'base64');
    if (bytes.length === 0 || bytes.length > CMS_IMAGE_MAX_BYTES) return reply.code(400).send({ error: 'An image is 8 MB at most.' });
    const type = sniff(bytes);
    if (type === null || type !== m[1]) return reply.code(400).send({ error: 'Upload a JPG, PNG or WebP image.' });
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = `cms/${sha}`;
    // The key is derived from the bytes; the same picture twice is one object and one row.
    await storage.put(key, new Uint8Array(bytes), type);
    const added = await cms(tx, request, reply, async (sp) => (await sp<{ v: boolean }[]>`select app.cms_image_record(${sha}, ${type}, ${bytes.length}, ${purpose}) as v`)[0]?.v === true);
    if (isReply(added)) return added;
    return reply.code(added ? 201 : 200).send({ sha, key, url: url(sha) });
  }));

  /* ── designs ────────────────────────────────────────────────────────────── */

  const design = (b: Body): { title: string | null; cat: string | null; price: number; status: string | null; image: string | null | undefined } => ({
    title: text(b['title']), cat: text(b['cat']), price: whole(b['price']), status: text(b['status']), image: image(b['image']),
  });
  const saveDesign = (id: string | null) => orgRoute(async ({ tx, request, reply }) => {
    const target = id === null ? null : idOf(request, reply, 'design');
    if (isReply(target)) return target;
    const d = design(bodyOf(request));
    if (Number.isNaN(d.price)) return reply.code(400).send({ error: 'The price is in whole rupees: 0 for free, at most 1,00,00,000.' });
    const img = d.image;
    if (img === undefined) return reply.code(400).send({ error: 'That image was not uploaded. Choose it again.' });
    // 0180: the shop card's details, checked word by word in the database; absent keeps what the design has.
    const shop = bodyOf(request)['shop'];
    if (shop !== undefined && shop !== null && (typeof shop !== 'object' || Array.isArray(shop))) {
      return reply.code(400).send({ error: 'The shop details are a set of fields.' });
    }
    const v = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`
      select app.cms_design_save(${target}::uuid, ${d.title}, ${d.cat}, ${d.price}, ${d.status}, ${img},
        ${shop == null ? null : sp.json(shop as never)}::jsonb) as v`)[0]?.v ?? null);
    if (isReply(v)) return v;
    return reply.code(target === null ? 201 : 200).send({ id: v });
  });
  app.get('/v1/admin/cms/designs', list('rows', (sp) => sp`select app.cms_designs() as v`));
  app.post('/v1/admin/cms/designs', saveDesign(null));
  app.put('/v1/admin/cms/designs/:id', saveDesign('param'));

  /** His Publish / Unpublish / bulk: the ids, and the status they move to. */
  const setStatus = (fn: 'cms_designs_set_status' | 'cms_merch_set_status' | 'cms_components_set_status') => orgRoute(async ({ tx, request, reply }) => {
    const b = bodyOf(request);
    const ids = Array.isArray(b['ids']) ? b['ids'].filter((x): x is string => typeof x === 'string') : [];
    if (ids.length === 0 || ids.length > 500 || ids.some((x) => !UUID.test(x))) return reply.code(400).send({ error: 'Pick at least one row.' });
    const status = text(b['status']);
    const v = await cms(tx, request, reply, async (sp) => {
      const rows = fn === 'cms_designs_set_status'
        ? await sp<{ v: number }[]>`select app.cms_designs_set_status(${ids}::uuid[], ${status}) as v`
        : fn === 'cms_merch_set_status'
          ? await sp<{ v: number }[]>`select app.cms_merch_set_status(${ids}::uuid[], ${status}) as v`
          : await sp<{ v: number }[]>`select app.cms_components_set_status(${ids}::uuid[], ${status}) as v`;
      return rows[0]?.v ?? 0;
    });
    return isReply(v) ? v : { moved: v };
  });
  app.post('/v1/admin/cms/designs/status', setStatus('cms_designs_set_status'));
  app.delete('/v1/admin/cms/designs/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request, reply, 'design');
    if (isReply(id)) return id;
    const v = await cms(tx, request, reply, (sp) => sp`select app.cms_design_delete(${id}::uuid)`);
    return isReply(v) ? v : { deleted: true };
  }));

  /* ── merchandise ────────────────────────────────────────────────────────── */

  const saveMerch = (id: string | null) => orgRoute(async ({ tx, request, reply }) => {
    const target = id === null ? null : idOf(request, reply, 'product');
    if (isReply(target)) return target;
    const b = bodyOf(request);
    const price = whole(b['price']), moq = whole(b['moq']), stock = whole(b['stock']);
    // His sentence first: a price that is not a whole number of rupees is not ₹2,000 or more either.
    if (Number.isNaN(price)) return reply.code(400).send({ error: 'Merchandise prices start at ₹2,000' });
    if (Number.isNaN(moq)) return reply.code(400).send({ error: 'The minimum order is one piece or more.' });
    if (Number.isNaN(stock)) return reply.code(400).send({ error: 'Stock is a count of pieces: 0 or more.' });
    const img = image(b['image']);
    if (img === undefined) return reply.code(400).send({ error: 'That image was not uploaded. Choose it again.' });
    const v = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`
      select app.cms_merch_save(${target}::uuid, ${text(b['name'])}, ${text(b['type'])}, ${price}, ${moq}, ${stock},
        ${text(b['tpl'])}, ${text(b['status'])}, ${img}) as v`)[0]?.v ?? null);
    if (isReply(v)) return v;
    return reply.code(target === null ? 201 : 200).send({ id: v });
  });
  app.get('/v1/admin/cms/merch', list('rows', (sp) => sp`select app.cms_merch() as v`));
  app.post('/v1/admin/cms/merch', saveMerch(null));
  app.put('/v1/admin/cms/merch/:id', saveMerch('param'));
  app.post('/v1/admin/cms/merch/status', setStatus('cms_merch_set_status'));
  app.delete('/v1/admin/cms/merch/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request, reply, 'product');
    if (isReply(id)) return id;
    const v = await cms(tx, request, reply, (sp) => sp`select app.cms_merch_delete(${id}::uuid)`);
    return isReply(v) ? v : { deleted: true };
  }));

  /* ── components ─────────────────────────────────────────────────────────── */

  const saveComponent = (id: string | null) => orgRoute(async ({ tx, request, reply }) => {
    const target = id === null ? null : idOf(request, reply, 'component');
    if (isReply(target)) return target;
    const b = bodyOf(request);
    const img = image(b['image']);
    if (img === undefined) return reply.code(400).send({ error: 'That image was not uploaded. Choose it again.' });
    const v = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`
      select app.cms_component_save(${target}::uuid, ${text(b['name'])}, ${text(b['cat'])}, ${text(b['era'])}, ${text(b['region'])},
        ${text(b['status'])}, ${img}) as v`)[0]?.v ?? null);
    if (isReply(v)) return v;
    return reply.code(target === null ? 201 : 200).send({ id: v });
  });
  app.get('/v1/admin/cms/components', list('rows', (sp) => sp`select app.cms_components() as v`));
  app.post('/v1/admin/cms/components', saveComponent(null));
  app.put('/v1/admin/cms/components/:id', saveComponent('param'));
  app.post('/v1/admin/cms/components/status', setStatus('cms_components_set_status'));
  app.delete('/v1/admin/cms/components/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request, reply, 'component');
    if (isReply(id)) return id;
    const v = await cms(tx, request, reply, (sp) => sp`select app.cms_component_delete(${id}::uuid)`);
    return isReply(v) ? v : { deleted: true };
  }));

  /* ── size charts ────────────────────────────────────────────────────────── */

  app.get('/v1/admin/cms/size-charts', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_size_charts() as v`);
    return isReply(v) ? v : { charts: v };
  }));
  app.post('/v1/admin/cms/size-charts', orgRoute(async ({ tx, request, reply }) => {
    const b = bodyOf(request);
    // His one field: "Columns, separated by commas".
    const columns = (text(b['columns']) ?? '').split(',').map((c) => c.trim()).filter((c) => c !== '');
    const v = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`
      select app.cms_size_chart_create(${text(b['name'])}, ${text(b['unit'])}, ${columns}::text[]) as v`)[0]?.v ?? null);
    return isReply(v) ? v : reply.code(201).send({ id: v });
  }));
  app.put('/v1/admin/cms/size-charts/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request, reply, 'chart');
    if (isReply(id)) return id;
    const b = bodyOf(request);
    const cols = b['cols'], rows = b['rows'];
    if (!Array.isArray(cols) || !Array.isArray(rows)) return reply.code(400).send({ error: 'Send the chart’s columns and sizes.' });
    const v = await cms(tx, request, reply, (sp) => sp`
      select app.cms_size_chart_save(${id}::uuid, ${text(b['name'])}, ${text(b['unit'])}, ${text(b['note']) ?? ''},
        ${sp.json(cols as never)}, ${sp.json(rows as never)})`);
    return isReply(v) ? v : { saved: true };
  }));
  app.delete('/v1/admin/cms/size-charts/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request, reply, 'chart');
    if (isReply(id)) return id;
    const v = await cms(tx, request, reply, (sp) => sp`select app.cms_size_chart_delete(${id}::uuid)`);
    return isReply(v) ? v : { deleted: true };
  }));

  /* ── measurements ───────────────────────────────────────────────────────── */

  const saveMeasurement = (id: string | null) => orgRoute(async ({ tx, request, reply }) => {
    const target = id === null ? null : idOf(request, reply, 'measurement');
    if (isReply(target)) return target;
    const b = bodyOf(request);
    const img = image(b['image']);
    if (img === undefined) return reply.code(400).send({ error: 'That image was not uploaded. Choose it again.' });
    const req = typeof b['req'] === 'boolean' ? b['req'] : null;
    const v = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`
      select app.cms_measurement_save(${target}::uuid, ${text(b['name'])}, ${text(b['group'])}, ${text(b['unit'])}, ${text(b['status'])},
        ${req}, ${text(b['how']) ?? ''}, ${img}) as v`)[0]?.v ?? null);
    if (isReply(v)) return v;
    return reply.code(target === null ? 201 : 200).send({ id: v });
  });
  app.get('/v1/admin/cms/measurements', list('rows', (sp) => sp`select app.cms_measurements() as v`));
  app.post('/v1/admin/cms/measurements', saveMeasurement(null));
  app.put('/v1/admin/cms/measurements/:id', saveMeasurement('param'));
  app.delete('/v1/admin/cms/measurements/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request, reply, 'measurement');
    if (isReply(id)) return id;
    const v = await cms(tx, request, reply, (sp) => sp`select app.cms_measurement_delete(${id}::uuid)`);
    return isReply(v) ? v : { deleted: true };
  }));

  /* ── his card editor ────────────────────────────────────────────────────── */

  app.get('/v1/admin/cms/cards/:kind', orgRoute(async ({ tx, request, reply }) => {
    const { kind } = request.params as { kind: string };
    if (!KINDS.has(kind)) return reply.code(404).send({ error: 'There is no such kind of card.' });
    const v = await cmsJson<Record<string, Body>>(tx, request, reply, (sp) => sp`select app.cms_card_styles(${kind}) as v`);
    if (isReply(v)) return v;
    return { styles: Object.fromEntries(Object.entries(v ?? {}).map(([item, style]) => [item, { ...style, imgUrl: url(style['img']) }])) };
  }));
  app.put('/v1/admin/cms/cards/:kind/:item', orgRoute(async ({ tx, request, reply }) => {
    const { kind, item } = request.params as { kind: string; item: string };
    if (!KINDS.has(kind) || !ITEM.test(item)) return reply.code(404).send({ error: 'There is no such item.' });
    const b = bodyOf(request);
    const style = b['style'];
    if (typeof style !== 'object' || style === null || Array.isArray(style)) return reply.code(400).send({ error: 'That card style cannot be kept.' });
    const details = b['details'];
    if (details !== undefined && details !== null && (typeof details !== 'object' || Array.isArray(details))) {
      return reply.code(400).send({ error: 'The details are a set of fields.' });
    }
    // Whole numbers where the record keeps whole numbers, so the database never meets "12.5" where it counts pieces.
    if (details != null) {
      const d = details as Body;
      for (const k of ['price', 'moq', 'stock'] as const) {
        if (d[k] !== undefined && Number.isNaN(whole(d[k]))) {
          return reply.code(400).send({ error: k === 'price' && kind === 'merch' ? 'Merchandise prices start at ₹2,000' : `The ${k === 'moq' ? 'minimum order' : k} is a whole number.` });
        }
      }
    }
    const v = await cms(tx, request, reply, (sp) => sp`
      select app.cms_card_save(${kind}, ${item}, ${sp.json(style as never)}, ${details == null ? null : sp.json(details as never)})`);
    return isReply(v) ? v : { saved: true };
  }));

  /* ── what users read ────────────────────────────────────────────────────── */

  app.get('/v1/design-library', orgRoute(async ({ tx }) => ({
    designs: linked((await tx<{ v: unknown }[]>`select app.our_designs() as v`)[0]?.v),
  })));
  app.get('/v1/design-library/:id/file', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request, reply, 'design');
    if (isReply(id)) return id;
    // Counted in the same transaction as the read: a download that fails to read rolls its count back.
    const f = await cms(tx, request, reply, async (sp) => (await sp<{ v: { sha: string; type: string; title: string } }[]>`
      select app.our_design_download(${id}::uuid) as v`)[0]?.v ?? null);
    if (isReply(f)) return f;
    if (f === null) return reply.code(404).send({ error: 'There is no such design.' });
    const bytes = await storage.get(`cms/${f.sha}`);
    const ext = f.type === 'image/jpeg' ? 'jpg' : f.type === 'image/png' ? 'png' : 'webp';
    const name = f.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'design';
    reply.header('content-type', f.type);
    reply.header('content-disposition', `attachment; filename="${name}.${ext}"`);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.code(200).send(Buffer.from(bytes));
  }));
  app.get('/v1/merch-catalogue', orgRoute(async ({ tx }) => ({
    products: linked((await tx<{ v: unknown }[]>`select app.our_merch() as v`)[0]?.v),
  })));
  app.get('/v1/platform-components', orgRoute(async ({ tx, request, reply }) => {
    const g = (request.query as Record<string, unknown>)['group'];
    const group = typeof g === 'string' && g !== '' ? (GROUP_OF_SUBJECT[g] ?? (Object.values(GROUP_OF_SUBJECT).includes(g) ? g : undefined)) : null;
    if (group === undefined) return reply.code(400).send({ error: 'Pick one of the groups.' });
    return { components: linked((await tx<{ v: unknown }[]>`select app.our_components(${group}) as v`)[0]?.v) };
  }));
  app.put('/v1/platform-components/:id/save', orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request, reply, 'component');
    if (isReply(id)) return id;
    const saved = bodyOf(request)['saved'];
    if (typeof saved !== 'boolean') return reply.code(400).send({ error: 'Say saved or not.' });
    return cmsJson(tx, request, reply, (sp) => sp`select app.our_component_save(${id}::uuid, ${saved}) as v`);
  }));
  app.get('/v1/standard-size-charts', orgRoute(async ({ tx }) => ({
    charts: (await tx<{ v: unknown[] }[]>`select app.our_size_charts() as v`)[0]?.v ?? [],
  })));
  app.get('/v1/measure-guide', orgRoute(async ({ tx }) => ({
    measurements: linked((await tx<{ v: unknown }[]>`select app.our_measure_guide() as v`)[0]?.v),
  })));
}
