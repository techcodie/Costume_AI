/**
 * SIR'S COMMERCE AND GROWTH PAGES (0168; docs/cms.md): Shop, Marketplace,
 * Orders and payments, Leads, Consult us requests and Proposals — and the
 * site's Shop, where a person orders what an admin put live.
 *
 *   GET  /v1/admin/cms/shop                          {products, brands}
 *   POST /v1/admin/cms/shop/products                 {brandId, name, cat, price, stock, made, status, description?, pictures?}
 *   PUT  /v1/admin/cms/shop/products/:id             the same. `pictures` (0202) is the product's pictures in order, as the
 *                                                    shas the image upload answered, the first being the cover; left out,
 *                                                    the product keeps the ones it has. Details and pictures save as one act
 *   POST /v1/admin/cms/shop/products/:id/:verb       approve | reject | hide
 *   POST /v1/admin/cms/shop/brands                   {name, city, type}
 *   PUT  /v1/admin/cms/shop/brands/:id               the same
 *   POST /v1/admin/cms/shop/brands/:id/:verb         verify | suspend
 *   GET  /v1/admin/cms/market                        {listings, review}
 *   GET  /v1/admin/cms/market/pending                the approval queue's "Marketplace listings"
 *   GET  /v1/admin/cms/market/:id                    one listing in full for his drawer (0203), its seller's pictures as links
 *   PUT  /v1/admin/cms/market/:id                    {title, offer, price, salePrice?, deposit?, city?, condition?, sizes?, description?}:
 *                                                    the seller's listing AND its published copy, as one act (0203), so the
 *                                                    seller's next publish keeps the change
 *   POST /v1/admin/cms/market/:id/:verb              approve | remove
 *   PUT  /v1/admin/cms/market/review                 {on}: new listings wait for review
 *   GET  /v1/admin/cms/orders                        {orders, days}
 *   POST /v1/admin/cms/orders/:id/:verb              paid | shipped | delivered | refunded | failed (shipped tells the customer)
 *   GET  /v1/admin/cms/leads                         {leads, admins, today}
 *   POST /v1/admin/cms/leads/:id/stage               {stage}
 *   PUT  /v1/admin/cms/leads/:id                     {value, ownerId, next, city, phone}
 *   POST /v1/admin/cms/leads/:id/message             {channels, subject?, body}
 *   GET  /v1/admin/cms/consult                       {requests, care}
 *   POST /v1/admin/cms/consult/:kind/:id/next        his "Send next update": one step on, and the update sent
 *   POST /v1/admin/cms/consult/:kind/:id/close
 *   POST /v1/admin/cms/care/:id/handled              a support message answered
 *   GET  /v1/admin/cms/proposals
 *
 *   GET  /v1/shop/catalogue                          what is on sale: live products of verified brands
 *   POST /v1/shop/catalogue/:id/order                {qty, mode, deliverTo, phone?} — cash on delivery, or UPI, card or
 *                                                    net banking paid through Razorpay (0192): the order waits as Pending,
 *                                                    and the answer carries what Checkout needs
 *   GET  /v1/shop/orders/mine                        the person's own orders; one waiting for its online payment names it
 *
 * Every admin route checks the admin's role against his module in the
 * database (Commerce for the first three pages, Leads for the rest) and
 * leaves one audit row per act. Every "notify" and "Message" goes through
 * sendCmsMessage: email really goes, WhatsApp and SMS are recorded as not
 * connected, and the reply says how many of each.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { viaAdmin } from '../admin/reason.js';
import { openPayment } from '../billing/orders.js';
import type { RazorpayConfig } from '../billing/razorpay.js';
import { CHANNELS, channelsOf, sendCmsMessage, type Channel, type Recipient } from '../cms/messages.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { cms, cmsJson, isReply, str } from './cms.js';
import { RazorpayFailed, placeAndOpen } from './payments.js';
import { PAYMENTS_NOT_SET_UP, paymentsState } from './plans.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PHONE = /^\+?[0-9][0-9 ()-]{5,29}$/;
const SHA = /^[0-9a-f]{64}$/;
/** A shop product's pictures at most (0202's CHECK says the same). */
export const SHOP_PICTURES_MAX = 12;
/** A picture link outlives a page left open, not a day (as the CMS's other pictures). */
export const PICTURE_LINK_SECONDS = 3600;

/** A product's pictures as the CMS stored them, each with a short-lived link to show it by. */
export const pictureLinks = (storage: Storage, shas: unknown): { sha: string; url: string }[] =>
  (Array.isArray(shas) ? shas : []).filter((x): x is string => typeof x === 'string' && SHA.test(x))
    .map((sha) => ({ sha, url: storage.presignDownload(`cms/${sha}`, PICTURE_LINK_SECONDS).url }));

/** `pictures` as sent: absent (keep what it has), or up to twelve distinct stored-picture shas; anything else is the sentence that refuses it. */
export function readPictures(v: unknown): { keep: true } | { shas: string[] } | { error: string } {
  if (v === undefined) return { keep: true };
  if (!Array.isArray(v)) return { error: 'The pictures are a list.' };
  if (v.length > SHOP_PICTURES_MAX) return { error: `A product has ${SHOP_PICTURES_MAX} pictures at most.` };
  if (!v.every((x): x is string => typeof x === 'string' && SHA.test(x))) return { error: 'That image was not uploaded. Choose it again.' };
  if (new Set(v).size !== v.length) return { error: 'The same picture is in the list twice.' };
  return { shas: v };
}

export const SHOP_CATEGORIES = ['Menswear', 'Womenswear', 'Kidswear', 'Accessories', 'Footwear', 'Ethnic', 'Streetwear'] as const;
export const FULFILMENT = ['Made to measure', 'Ready to ship'] as const;
export const PRODUCT_STATUSES = ['Live', 'Pending', 'Hidden', 'Rejected'] as const;
export const BRAND_TYPES = ['Brand', 'Budding designer', 'Made-to-measure maker'] as const;
export const LEAD_STAGES = ['New', 'Contacted', 'Proposal', 'Negotiation', 'Won', 'Lost'] as const;
export const PAYMENT_MODES = { cod: 'Cash on delivery', upi: 'UPI', card: 'Card', net_banking: 'Net banking' } as const;
/** A marketplace listing's offer and condition, in 0178's words. */
export const LISTING_OFFERS = ['rent', 'sell', 'both'] as const;
export const LISTING_CONDITIONS = ['like_new', 'good', 'worn_in'] as const;

/** Rupees as typed (a number, paise allowed) to paise; null when it is not a price. */
export const rupees = (v: unknown, max = 1_000_000_000): number | null =>
  (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v * 100) : null);
const whole = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);
const body = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : {});
/** Optional text: undefined is "not given" (null), a blank is null, anything over the limit is refused (undefined). */
export const optional = (v: unknown, max: number): string | null | undefined => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  if (t === '') return null;
  return t.length <= max ? t : undefined;
};

/** Nothing given: an optional amount or word left empty. */
const blank = (v: unknown): boolean => v === undefined || v === null || v === '';

/** A listing's sizes as sent: short words in their order, blanks dropped; anything else is the sentence that refuses it. */
export function readSizes(v: unknown): { sizes: string[] } | { error: string } {
  if (v === undefined || v === null) return { sizes: [] };
  if (!Array.isArray(v) || !v.every((x): x is string => typeof x === 'string')) return { error: 'The sizes are a list of words.' };
  const sizes = v.map((x) => x.trim()).filter((x) => x !== '');
  if (sizes.length > 20) return { error: 'A listing has 20 sizes at most.' };
  if (sizes.some((x) => x.length > 20)) return { error: 'A size is 20 characters at most.' };
  return { sizes };
}

/** His channels in one order, as the CHECKs on updates_via write them: "WhatsApp + Email + SMS". */
export function channelWords(list: readonly Channel[]): string {
  return CHANNELS.filter((c) => list.includes(c)).join(' + ');
}

interface Item { name: string; qty: number; priceMinor: number }
const itemWords = (items: Item[]): string => items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)).join(', ');

export function registerCmsCommerce(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: { razorpay: RazorpayConfig | null; storage: Storage }): void {
  const { storage } = options;
  /* ── Shop ── */
  app.get('/v1/admin/cms/shop', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<{ products: Record<string, unknown>[]; brands: unknown[] }>(tx, request, reply, (sp) => sp`select app.cms_shop() as v`);
    if (isReply(v)) return v;
    return { ...v, products: v.products.map((p) => ({ ...p, pictures: pictureLinks(storage, p['pictures']) })) };
  }));

  const saveProduct = async (tx: OrgTx, request: FastifyRequest, reply: DeferredReply, id: string | null): Promise<unknown> => {
    const b = body(request.body);
    const brandId = typeof b['brandId'] === 'string' && UUID.test(b['brandId']) ? b['brandId'] : null;
    if (brandId === null) return reply.code(400).send({ error: 'Pick one of the brands.' });
    const name = str(b['name'], 120);
    if (name === null) return reply.code(400).send({ error: 'A product needs its name, 120 characters at most.' });
    const cat = oneOf(SHOP_CATEGORIES, b['cat']);
    if (cat === null) return reply.code(400).send({ error: `Pick a category: ${SHOP_CATEGORIES.join(', ')}.` });
    const price = rupees(b['price']);
    if (price === null) return reply.code(400).send({ error: 'The price is a number of rupees, 0 or more.' });
    const stock = whole(b['stock'], 0, 1_000_000);
    if (stock === null) return reply.code(400).send({ error: 'Stock is a whole number, 0 or more.' });
    const made = oneOf(FULFILMENT, b['made']);
    if (made === null) return reply.code(400).send({ error: 'Pick Made to measure or Ready to ship.' });
    const status = oneOf(PRODUCT_STATUSES, b['status'] ?? 'Pending');
    if (status === null) return reply.code(400).send({ error: 'A product is Live, Pending, Hidden or Rejected.' });
    const description = optional(b['description'], 2000);
    if (description === undefined) return reply.code(400).send({ error: 'The description is 2,000 characters at most.' });
    const pictures = readPictures(b['pictures']);
    if ('error' in pictures) return reply.code(400).send({ error: pictures.error });
    // One act: the details and the pictures commit together or neither does.
    const done = await cms(tx, request, reply, async (sp) => {
      const saved = (await sp<{ id: string }[]>`
        select app.cms_shop_product_save(${id}::uuid, ${brandId}::uuid, ${name}, ${cat}, ${price}, ${stock}, ${made}, ${status}, ${description}) as id`)[0]?.id;
      if (saved !== undefined && 'shas' in pictures) await sp`select app.cms_shop_product_pictures_set(${saved}::uuid, ${pictures.shas}::text[])`;
      return saved;
    });
    if (isReply(done)) return done;
    return reply.code(id === null ? 201 : 200).send({ id: done });
  };
  app.post('/v1/admin/cms/shop/products', orgRoute(async ({ tx, request, reply }) => saveProduct(tx, request, reply, null)));
  app.put('/v1/admin/cms/shop/products/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such product.' });
    return saveProduct(tx, request, reply, id);
  }));

  app.post('/v1/admin/cms/shop/products/:id/:verb', orgRoute(async ({ tx, request, reply }) => {
    const { id, verb } = request.params as { id: string; verb: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such product.' });
    if (!['approve', 'reject', 'hide'].includes(verb)) return reply.code(404).send({ error: 'There is no such action.' });
    const done = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`select app.cms_shop_product_act(${id}::uuid, ${verb}) as v`)[0]?.v);
    return isReply(done) ? done : { status: done };
  }));

  const saveBrand = async (tx: OrgTx, request: FastifyRequest, reply: DeferredReply, id: string | null): Promise<unknown> => {
    const b = body(request.body);
    const name = str(b['name'], 120);
    if (name === null) return reply.code(400).send({ error: 'A brand needs its name, 120 characters at most.' });
    const city = optional(b['city'], 80);
    if (city === undefined) return reply.code(400).send({ error: 'The city is 80 characters at most.' });
    const type = oneOf(BRAND_TYPES, b['type']);
    if (type === null) return reply.code(400).send({ error: 'Pick Brand, Budding designer or Made-to-measure maker.' });
    const done = await cms(tx, request, reply, async (sp) => (await sp<{ id: string }[]>`select app.cms_brand_save(${id}::uuid, ${name}, ${city}, ${type}) as id`)[0]?.id);
    if (isReply(done)) return done;
    return reply.code(id === null ? 201 : 200).send({ id: done });
  };
  app.post('/v1/admin/cms/shop/brands', orgRoute(async ({ tx, request, reply }) => saveBrand(tx, request, reply, null)));
  app.put('/v1/admin/cms/shop/brands/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such brand.' });
    return saveBrand(tx, request, reply, id);
  }));

  app.post('/v1/admin/cms/shop/brands/:id/:verb', orgRoute(async ({ tx, request, reply }) => {
    const { id, verb } = request.params as { id: string; verb: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such brand.' });
    if (!['verify', 'suspend'].includes(verb)) return reply.code(404).send({ error: 'There is no such action.' });
    const done = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`select app.cms_brand_act(${id}::uuid, ${verb}) as v`)[0]?.v);
    return isReply(done) ? done : { status: done };
  }));

  /* ── Marketplace ── */
  app.get('/v1/admin/cms/market', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_market() as v`)));

  app.get('/v1/admin/cms/market/pending', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_queue_listings() as v`);
    return isReply(v) ? v : { listings: v };
  }));

  /* His drawer for one listing (0203): what buyers read, and the seller's own pictures as links. The keys stay here. */
  app.get('/v1/admin/cms/market/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such listing.' });
    const v = await cmsJson<Record<string, unknown> & { pictures: { id: string; title: string; key: string }[] }>(tx, request, reply,
      (sp) => sp`select app.cms_listing(${id}::uuid) as v`);
    if (isReply(v)) return v;
    const { pictures, ...rest } = v;
    return { ...rest, pictures: pictures.map((p) => ({ id: p.id, title: p.title, url: storage.presignDownload(p.key, PICTURE_LINK_SECONDS).url })) };
  }));

  /* His Save (0203): the seller's listing and its published copy change together, so the seller's next publish keeps it. */
  app.put('/v1/admin/cms/market/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such listing.' });
    const b = body(request.body);
    const title = str(b['title'], 200);
    if (title === null) return reply.code(400).send({ error: 'A listing needs its title, 200 characters at most.' });
    const offer = oneOf(LISTING_OFFERS, b['offer']);
    if (offer === null) return reply.code(400).send({ error: 'A listing is for rent, for sale, or both.' });
    const price = rupees(b['price'], 10_000_000_000);
    if (price === null) return reply.code(400).send({ error: 'The price is a number of rupees, 0 or more.' });
    const salePrice = blank(b['salePrice']) ? null : rupees(b['salePrice'], 10_000_000_000);
    if (salePrice === null && !blank(b['salePrice'])) return reply.code(400).send({ error: 'The sale price is a number of rupees, 0 or more.' });
    const deposit = blank(b['deposit']) ? null : rupees(b['deposit'], 10_000_000_000);
    if (deposit === null && !blank(b['deposit'])) return reply.code(400).send({ error: 'The deposit is a number of rupees, 0 or more.' });
    const city = optional(b['city'], 80);
    if (city === undefined) return reply.code(400).send({ error: 'The city is 80 characters at most.' });
    const condition = blank(b['condition']) ? null : oneOf(LISTING_CONDITIONS, b['condition']);
    if (condition === null && !blank(b['condition'])) return reply.code(400).send({ error: 'The condition is Like new, Good or Worn-in, or not said.' });
    const sizes = readSizes(b['sizes']);
    if ('error' in sizes) return reply.code(400).send({ error: sizes.error });
    const description = optional(b['description'], 4000);
    if (description === undefined) return reply.code(400).send({ error: 'The description is 4,000 characters at most.' });
    // Rent, sale and deposit together (a sale price only for both, no deposit on a sale) are the database's to refuse, in its words.
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_listing_edit(${id}::uuid, ${title}, ${offer}, ${price}::bigint,
      ${salePrice}::bigint, ${deposit}::bigint, ${city}, ${condition}, ${sizes.sizes}::text[], ${description})`);
    return isReply(done) ? done : { saved: true };
  }));

  app.put('/v1/admin/cms/market/review', orgRoute(async ({ tx, request, reply }) => {
    const on = body(request.body)['on'];
    if (typeof on !== 'boolean') return reply.code(400).send({ error: 'Say on or off.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_set_listing_review(${on})`);
    return isReply(done) ? done : { on };
  }));

  app.post('/v1/admin/cms/market/:id/:verb', orgRoute(async ({ tx, request, reply }) => {
    const { id, verb } = request.params as { id: string; verb: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such listing.' });
    if (!['approve', 'remove'].includes(verb)) return reply.code(404).send({ error: 'There is no such action.' });
    const done = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`select app.cms_listing_act(${id}::uuid, ${verb}) as v`)[0]?.v);
    return isReply(done) ? done : { status: done };
  }));

  /* ── Orders and payments ── */
  app.get('/v1/admin/cms/orders', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_orders() as v`)));

  app.post('/v1/admin/cms/orders/:id/:verb', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id, verb } = request.params as { id: string; verb: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such order.' });
    if (!['paid', 'shipped', 'delivered', 'refunded', 'failed'].includes(verb)) return reply.code(404).send({ error: 'There is no such step.' });
    const done = await cms(tx, request, reply, async (sp) => {
      const [o] = await sp<{ v: { ref: string; status: string; items: Item[] } }[]>`select app.cms_order_act(${id}::uuid, ${verb}) as v`;
      if (o === undefined) throw new Error('impossible: cms_order_act answered no row');
      if (verb !== 'shipped') return { status: o.v.status, sent: null };
      // His Mark shipped tells the customer on WhatsApp, email and SMS. Email goes; the other two are recorded as not connected.
      const [r] = await sp<{ v: Recipient | null }[]>`select app.cms_order_recipient(${id}::uuid) as v`;
      const to = r?.v === null || r?.v === undefined ? [] : [r.v];
      const sent = await sendCmsMessage(sp, membership, {
        channels: ['WhatsApp', 'Email', 'SMS'], template: 'Order shipped', to,
        subject: `Your order ${o.v.ref} has shipped`,
        body: `Hi {name}, your order ${o.v.ref} (${itemWords(o.v.items)}) has been shipped.\n\nYou can see where it is under Shop, Your orders.`,
      });
      return { status: o.v.status, sent };
    });
    return done;
  }));

  /* ── Leads ── */
  app.get('/v1/admin/cms/leads', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_leads() as v`)));

  app.post('/v1/admin/cms/leads/:id/stage', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such lead.' });
    const stage = oneOf(LEAD_STAGES, body(request.body)['stage']);
    if (stage === null) return reply.code(400).send({ error: 'A lead is New, Contacted, Proposal, Negotiation, Won or Lost.' });
    const done = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`select app.cms_lead_stage(${id}::uuid, ${stage}) as v`)[0]?.v);
    return isReply(done) ? done : { stage: done };
  }));

  app.put('/v1/admin/cms/leads/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such lead.' });
    const b = body(request.body);
    const value = b['value'] === null || b['value'] === undefined || b['value'] === '' ? null : rupees(b['value'], 1_000_000_000_000);
    if (value === null && b['value'] !== null && b['value'] !== undefined && b['value'] !== '') return reply.code(400).send({ error: 'The value is a number of rupees, 0 or more.' });
    const ownerId = b['ownerId'] === null || b['ownerId'] === undefined || b['ownerId'] === '' ? null : typeof b['ownerId'] === 'string' && UUID.test(b['ownerId']) ? b['ownerId'] : undefined;
    if (ownerId === undefined) return reply.code(400).send({ error: 'The owner is somebody on the admin team.' });
    const next = b['next'] === null || b['next'] === undefined || b['next'] === '' ? null : typeof b['next'] === 'string' && DAY.test(b['next']) && !Number.isNaN(Date.parse(b['next'])) ? b['next'] : undefined;
    if (next === undefined) return reply.code(400).send({ error: 'The next follow-up is a date.' });
    const city = optional(b['city'], 80);
    if (city === undefined) return reply.code(400).send({ error: 'The city is 80 characters at most.' });
    const phone = optional(b['phone'], 30);
    if (phone === undefined || (phone !== null && !PHONE.test(phone))) return reply.code(400).send({ error: 'A phone number is digits, with + ( ) - or spaces.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_lead_edit(${id}::uuid, ${value}, ${ownerId}::uuid, ${next}::date, ${city}, ${phone})`);
    return isReply(done) ? done : { saved: true };
  }));

  app.post('/v1/admin/cms/leads/:id/message', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such lead.' });
    const b = body(request.body);
    const channels = channelsOf(b['channels']);
    if (channels === null) return reply.code(400).send({ error: 'Pick WhatsApp, Email, SMS, or a mix of them.' });
    const text = typeof b['body'] === 'string' ? b['body'].trim() : '';
    if (text === '') return reply.code(400).send({ error: 'Write a message first' });
    if (text.length > 4000) return reply.code(400).send({ error: 'A message is 4,000 characters at most.' });
    const subject = str(b['subject'], 200);
    const done = await cms(tx, request, reply, async (sp) => {
      const [r] = await sp<{ v: Recipient | null }[]>`select app.cms_lead_recipient(${id}::uuid) as v`;
      if (r?.v === null || r?.v === undefined) return null;
      const sent = await sendCmsMessage(sp, membership, { channels, template: 'Manual message', to: [r.v], subject, body: text });
      await sp`select app.cms_lead_messaged(${id}::uuid, ${channelWords(channels)}, ${sent.queued}, ${sent.failed})`;
      return sent;
    });
    if (isReply(done)) return done;
    if (done === null) return reply.code(404).send({ error: 'There is no such lead.' });
    return reply.code(201).send(done);
  }));

  /* ── Consult us requests ── */
  app.get('/v1/admin/cms/consult', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_consult() as v`)));

  app.post('/v1/admin/cms/consult/:kind/:id/next', orgRoute(async ({ tx, membership, request, reply }) => {
    const { kind, id } = request.params as { kind: string; id: string };
    if (!['consult', 'call'].includes(kind) || !UUID.test(id)) return reply.code(404).send({ error: 'There is no such request.' });
    const done = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: { ref: string; type: string; title: string | null; chan: string; status: string; to: Recipient } }[]>`
        select app.cms_consult_next(${kind}, ${id}::uuid) as v`;
      if (row === undefined) throw new Error('impossible: cms_consult_next answered no row');
      const r = row.v;
      // Sent on the channels the person chose; the words say which step their request is at now.
      const channels = channelsOf(r.chan) ?? ['Email'];
      const sent = await sendCmsMessage(sp, membership, {
        channels, template: 'Update: step moved', to: [r.to],
        subject: `Your request ${r.ref}: ${r.status}`,
        body: `Hi {name}, your ${r.type.toLowerCase()} request${r.title === null || r.title === '' ? '' : ` (${r.title})`} is now: ${r.status}.\n\nYou can see every step under Consult us, Your requests.`,
      });
      return { status: r.status, chan: r.chan, ...sent };
    });
    return done;
  }));

  app.post('/v1/admin/cms/consult/:kind/:id/close', orgRoute(async ({ tx, request, reply }) => {
    const { kind, id } = request.params as { kind: string; id: string };
    if (!['consult', 'call'].includes(kind) || !UUID.test(id)) return reply.code(404).send({ error: 'There is no such request.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_consult_close(${kind}, ${id}::uuid)`);
    return isReply(done) ? done : { status: 'Closed' };
  }));

  app.post('/v1/admin/cms/care/:id/handled', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such message.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_care_handled(${id}::uuid)`);
    return isReply(done) ? done : { status: 'Done' };
  }));

  /* ── Proposals ── */
  app.get('/v1/admin/cms/proposals', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_proposals() as v`);
    return isReply(v) ? v : { proposals: v };
  }));

  /* ── the site's Shop ── */
  app.get('/v1/shop/catalogue', orgRoute(async ({ tx }) => {
    const [r] = await tx<{ v: unknown[] }[]>`select app.shop_catalogue() as v`;
    // Online modes open once payments are switched on (0192); until then the page says why.
    const payments = await paymentsState(tx, options.razorpay);
    return {
      products: r?.v ?? [],
      modes: Object.entries(PAYMENT_MODES).map(([key, label]) => ({ key, label, open: key === 'cod' || payments.offered })),
      payments,
    };
  }));

  app.post('/v1/shop/catalogue/:id/order', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'That product is not on sale.' });
    const b = body(request.body);
    const qty = whole(b['qty'], 1, 1000);
    if (qty === null) return reply.code(400).send({ error: 'Order 1 to 1,000.' });
    const mode = typeof b['mode'] === 'string' && b['mode'] in PAYMENT_MODES ? b['mode'] : null;
    if (mode === null) return reply.code(400).send({ error: 'Choose how you will pay.' });
    const deliverTo = str(b['deliverTo'], 500);
    if (deliverTo === null) return reply.code(400).send({ error: 'Write the delivery address (500 characters at most).' });
    const phone = optional(b['phone'], 30);
    if (phone === undefined || (phone !== null && !PHONE.test(phone))) return reply.code(400).send({ error: 'A phone number is digits, with + ( ) - or spaces.' });
    if (mode === 'cod') {
      const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: { id: string; ref: string; status: string } }[]>`
        select app.shop_place_order(${id}::uuid, ${qty}, ${mode}, ${deliverTo}, ${phone}) as v`)[0]?.v);
      if (isReply(done)) return done;
      return reply.code(201).send(done);
    }
    // Online: the order and its Razorpay order together, or neither (0192). Paid only on Razorpay's signature.
    const payments = await paymentsState(tx, options.razorpay);
    const razorpay = options.razorpay;
    if (!payments.offered || razorpay === null) return reply.code(503).send({ error: payments.why ?? `${PAYMENTS_NOT_SET_UP}.`, code: 'payments_not_set_up' });
    interface Placed { id: string; ref: string; status: string; amountMinor: number; mode: string; name: string }
    const done = await placeAndOpen<Placed>(tx, reply, async (sp) => {
      const [r] = await sp<{ v: Placed }[]>`select app.shop_place_order(${id}::uuid, ${qty}, ${mode}, ${deliverTo}, ${phone}) as v`;
      if (r === undefined) throw new Error('impossible: app.shop_place_order returned no row');
      const opened = await openPayment(sp, razorpay, membership, {
        purpose: 'shop', amountMinor: r.v.amountMinor, description: `Shop order ${r.v.ref}: ${r.v.name}`, facts: { cmsOrderId: r.v.id, reference: r.v.ref },
      });
      if (opened.kind !== 'ok') throw new RazorpayFailed(opened);
      return { placed: r.v, checkout: opened.value };
    });
    if (isReply(done)) return done;
    return reply.code(201).send({ ...done.placed, checkout: done.checkout });
  }));

  app.get('/v1/shop/orders/mine', orgRoute(async ({ tx }) => {
    const [r] = await tx<{ v: { id: string }[] }[]>`select app.shop_my_orders() as v`;
    const orders = r?.v ?? [];
    // An online order still waiting names its payment, so the page can offer Checkout again.
    const waiting = orders.length === 0 ? [] : await tx<{ id: string; cms_order_id: string }[]>`
      select id, cms_order_id from payment_orders where status = 'created' and cms_order_id = any(${orders.map((o) => o.id)}::uuid[])`;
    const byOrder = new Map(waiting.map((w) => [w.cms_order_id, w.id]));
    return { orders: orders.map((o) => ({ ...o, paymentId: byOrder.get(o.id) ?? null })) };
  }));
}
