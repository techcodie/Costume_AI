/**
 * SHARING ACROSS STUDIOS (D15) — Update 5, Prompt 9 (0126).
 *
 * Only an act of publishing makes something public, and every write to a
 * shared table is a SECURITY DEFINER function that checks the private row's
 * org (the migration). This file reads, validates, limits, and turns the
 * functions' refusals into answers.
 *
 * Leads (the board everyone sees; posting publishes at once, as the HTML says):
 *   GET  /v1/leads/board?q=&category=      every studio's open and filled leads
 *   GET  /v1/leads/mine                    your studio's leads, published or not, with their applications
 *   POST /v1/leads                         post and publish                       (10 a day per studio)
 *   POST /v1/leads/:id/publish             publish a lead kept unpublished (an imported gig)
 *   POST /v1/leads/:id/status              {status: open|filled|withdrawn}
 *   POST /v1/leads/board/:publicId/apply   {message, portfolioUrl}                (50 a day per person)
 *   GET  /v1/leads/applications            the applications you have sent
 *   POST /v1/lead-applications/:id/status  {status} — the poster's studio only
 * Community:
 *   POST /v1/talent/:id/publish | /unpublish
 *   GET  /v1/public-profiles                   published profiles from every studio
 *   POST /v1/public-profiles/:publicId/hire     {message} — mails the freelancer
 *   GET  /v1/hire-requests                 sent and received
 * Marketplace:
 *   POST /v1/market/listings/:id/publish | /unpublish
 *   GET  /v1/market/public                 published listings from every studio
 *   GET  /v1/market/public/:publicId       one of them, opened: a view (0168)
 *   POST /v1/market/public/:publicId/enquiries                                    (100 a day per studio)
 *   GET  /v1/market/public-enquiries       sent and received
 *   POST /v1/market/public-enquiries/:id/status
 * Shop (D34):
 *   POST /v1/library-items/:id/publish | /unpublish   a workshop's own piece
 *   GET  /v1/shop/public                   published workshop catalogues
 *   POST /v1/shop/public/:publicId/network add that workshop to your network
 *   GET  /v1/shop/own-pieces               a workshop's own pieces, to publish
 *   GET  /v1/published/:kind               what your studio has published, hidden ones marked
 * Moderation:
 *   POST /v1/reports                       {kind, id, reason, note}
 *   GET  /v1/admin/moderation, POST /v1/admin/moderation/hide, POST /v1/admin/moderation/:id/dismiss
 *   GET  /v1/admin/forum, POST /v1/admin/forum/show (0197: the Global forum's moderation)
 */
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { registerImporter, type ImportResult } from '../imports.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { REASON_REQUIRED, readReason } from '../admin/reason.js';
import { whatsappOf } from './people-studio.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const LEAD_CATEGORIES = ['Graphic designers', 'Surface designers', 'Stylists', 'Pattern makers', 'Video editors', 'Social media management', 'Illustrators', 'Tailors', 'Other', 'Embroidery artists', 'Fabric suppliers', 'Jewellery makers'] as const;
/** The daily limits (Prompt 9): counted from the rows themselves, so every instance agrees. */
export const LIMITS = { lead: 10, application: 50, enquiry: 100 } as const;
const LIMIT_WORDS: Record<keyof typeof LIMITS, string> = { lead: 'leads a day for your studio', application: 'applications a day for one person', enquiry: 'enquiries a day for your studio' };

const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null);
const list = (v: unknown, max = 30): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : [])
  .filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter((x) => x !== '').slice(0, max).map((x) => x.slice(0, 300));

/** A refusal from a 0126 function, as an answer: its own sentence, with the status its code means. */
async function viaFunction<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    // In a savepoint: a refusal must not abort the request's transaction, or its commit fails as a 500.
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string; constraint_name?: string };
    const status = e.code === '42501' ? 403 : e.code === 'P0002' ? 404 : e.code === '22023' ? 409 : e.code === '23505' ? 409 : e.code === '23514' ? 400 : 0;
    if (status === 0) throw error;
    const message = e.code === '23505' ? 'That is already done: you sent this once.' : e.code === '23514' ? `That was refused: ${e.constraint_name ?? 'a value is not allowed'}.` : e.message ?? 'refused';
    return reply.code(status).send({ error: message });
  }
}

/** Over the day's limit: 429, and when to try again (the oldest of the day leaving the window). */
async function overLimit(tx: OrgTx, reply: DeferredReply, kind: keyof typeof LIMITS): Promise<DeferredReply | null> {
  const [w] = await tx<{ n: string; oldest: Date | null }[]>`select n, oldest from app.rate_window(${kind})`;
  if (Number(w?.n ?? 0) < LIMITS[kind]) return null;
  const at = new Date((w?.oldest ?? new Date()).getTime() + 86_400_000);
  const seconds = Math.max(1, Math.ceil((at.getTime() - Date.now()) / 1000));
  return reply.code(429).header('retry-after', String(seconds)).send({
    error: `That is the limit of ${LIMITS[kind]} ${LIMIT_WORDS[kind]}. Try again after ${at.toISOString().slice(11, 16)} UTC.`, retryAt: at.toISOString(),
  });
}

async function me(tx: OrgTx, userId: string): Promise<{ name: string; email: string }> {
  const [u] = await tx<{ name: string; email: string }[]>`select coalesce(display_name, email) as name, email from users where id = ${userId}::uuid`;
  return u ?? { name: 'A designer', email: '' };
}

interface LeadBody { kind?: unknown; whatsapp?: unknown; pictureFileIds?: unknown; title?: unknown; category?: unknown; budget?: unknown; neededBy?: unknown; place?: unknown; brief?: unknown; needs?: unknown; deliverables?: unknown; contact?: { name?: unknown; role?: unknown; email?: unknown; phone?: unknown } }
function readLead(b: LeadBody): { error: string } | Record<string, unknown> {
  const title = text(b.title, 200);
  if (title === null) return { error: 'Give the lead a title.' };
  if (typeof b.category !== 'string' || !(LEAD_CATEGORIES as readonly string[]).includes(b.category)) return { error: `Choose a category: ${LEAD_CATEGORIES.join(', ')}.` };
  const neededBy = typeof b.neededBy === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.neededBy) ? b.neededBy : null;
  const email = text(b.contact?.email, 200);
  if (email !== null && !EMAIL.test(email)) return { error: 'That contact email does not look right.' };
  return {
    title, category: b.category, budget_text: text(b.budget, 80), needed_by: neededBy, place: text(b.place, 120), brief: text(b.brief, 4000),
    needs: list(b.needs), deliverables: list(b.deliverables), kind: b.kind === 'wish' ? 'wish' : 'real',
    contact_name: text(b.contact?.name, 120), contact_role: text(b.contact?.role, 120), contact_email: email, contact_phone: text(b.contact?.phone, 60),
  };
}

const publicLead = (r: Record<string, unknown>, org: string) => ({
  id: r['id'], title: r['title'], category: r['category'], budget: r['budget_text'] ?? '', neededBy: r['needed_by'] ?? null, place: r['place'] ?? '',
  brief: r['brief'] ?? '', needs: r['needs'], deliverables: r['deliverables'], status: r['status'], poster: r['poster_name'], publishedAt: r['published_at'],
  mine: r['poster_org_id'] === org,
  kind: r['kind'], whatsapp: r['whatsapp'] ?? null,
});

let importerRegistered = false;

/** A published listing as every studio reads it; 0168 adds rent or sell and the city. */
function publicListing(r: Record<string, unknown>, orgId: string): Record<string, unknown> {
  return { id: r['id'], listingId: r['poster_org_id'] === orgId ? r['listing_id'] : null, title: r['title'], description: r['description'] ?? '', maker: r['maker'] ?? '',
    material: r['material'] ?? '', priceMinor: Number(r['price_minor']), currency: r['currency'], sizes: r['sizes'], category: r['category'], badge: r['badge'],
    offer: r['offer'], city: r['city'] ?? '', studio: r['poster_name'], mine: r['poster_org_id'] === orgId };
}

export function registerPublicBoards(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  if (!importerRegistered) { importerRegistered = true; registerLeadImporter(); }
  registerRoutes(app, orgRoute, storage);
}

function registerLeadImporter(): void {
  /*
   * Gigs kept in a browser (C.2 row 25) arrive UNPUBLISHED: they were private
   * when kept, so publishing them is the poster's act, from the board. Their
   * reference pictures were browser files and are not moved; the result says so.
   */
  registerImporter('leads', {
    scope: 'org',
    async run(ctx, items) {
      const result: ImportResult = { imported: 0, alreadyThere: 0, refused: [] };
      for (const item of items) {
        const lead = readLead({ ...item, contact: (item['contact'] ?? {}) as LeadBody['contact'] } as LeadBody);
        if ('error' in lead) { result.refused.push({ clientId: item.id, reason: String(lead['error']) }); continue; }
        const [row] = await ctx.tx<{ id: string }[]>`insert into leads ${ctx.tx({ ...lead, org_id: ctx.membership.orgId, client_id: item.id, created_by: ctx.membership.userId } as Record<string, string>)}
          on conflict (org_id, client_id) where client_id is not null do nothing returning id`;
        if (row === undefined) { result.alreadyThere += 1; continue; }
        result.imported += 1;
        const refs = Array.isArray(item['refs']) ? item['refs'].length : 0;
        if (refs > 0) result.refused.push({ clientId: item.id, reason: `moved without its ${refs === 1 ? 'picture' : `${refs} pictures`}, which stay in this browser` });
      }
      return result;
    },
  });
}

function registerRoutes(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  const link = (key: string): string | null => storage.presignDownload(key, 3600).url;
  /* ── leads ── */
  app.get('/v1/leads/board', orgRoute(async ({ tx, membership, request }) => {
    const q = request.query as { q?: string; category?: string };
    const term = typeof q.q === 'string' && q.q.trim() !== '' ? `%${q.q.trim().replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
    const category = typeof q.category === 'string' && (LEAD_CATEGORIES as readonly string[]).includes(q.category) ? q.category : null;
    const rows = await tx<Record<string, unknown>[]>`
      select * from public_leads where status <> 'withdrawn'
        ${category === null ? tx`` : tx`and category = ${category}`}
        ${term === null ? tx`` : tx`and (title ilike ${term} or brief ilike ${term} or place ilike ${term} or poster_name ilike ${term})`}
      order by published_at desc, id`;
    const applied = await tx<{ public_lead_id: string; status: string }[]>`select public_lead_id, status from lead_applications where applicant_user_id = ${membership.userId}::uuid`;
    const saved = await tx<{ public_lead_id: string }[]>`select public_lead_id from gig_saves where user_id = ${membership.userId}::uuid`;
    return { leads: rows.map((r) => ({
      ...publicLead(r, membership.orgId),
      // The keys were written by app.publish_lead from the poster's own files; a reader only ever gets a signed link.
      pictures: ((r['picture_keys'] as string[] | null) ?? []).map((k) => link(k)).filter((u): u is string => u !== null),
      saved: saved.some((s) => s.public_lead_id === r['id']),
      myApplication: applied.find((a) => a.public_lead_id === r['id'])?.status ?? null,
    })) };
  }));

  app.get('/v1/leads/mine', orgRoute(async ({ tx }) => {
    const leads = await tx<Record<string, unknown>[]>`
      select l.*, p.public_id, p.hidden from leads l left join app.my_published('lead') p on p.private_id = l.id order by l.created_at desc, l.id`;
    const apps = await tx<Record<string, unknown>[]>`
      select a.* from lead_applications a where a.public_lead_id in (select public_id from app.my_published('lead')) order by a.created_at, a.id`;
    return {
      leads: leads.map((l) => ({
        id: l['id'], publicId: l['public_id'] ?? null, hidden: l['hidden'] === true, title: l['title'], category: l['category'],
        budget: l['budget_text'] ?? '', neededBy: l['needed_by'] ?? null, place: l['place'] ?? '', brief: l['brief'] ?? '', needs: l['needs'], deliverables: l['deliverables'],
        contact: { name: l['contact_name'] ?? '', role: l['contact_role'] ?? '', email: l['contact_email'] ?? '', phone: l['contact_phone'] ?? '' },
        status: l['status'], createdAt: l['created_at'],
        applications: apps.filter((a) => a['public_lead_id'] === l['public_id']).map((a) => ({
          id: a['id'], name: a['applicant_name'], message: a['message'], portfolioUrl: a['portfolio_url'] ?? '', status: a['status'], at: a['created_at'],
        })),
      })),
    };
  }));

  app.post('/v1/leads', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role === 'viewer') return reply.code(403).send({ error: 'A viewer cannot post a lead.' });
    const body = (request.body ?? {}) as LeadBody;
    const lead = readLead(body);
    if ('error' in lead) return reply.code(400).send(lead);
    // Unlike the contact details, a WhatsApp number is given to be shown: the form says so beside the field.
    const whatsapp = whatsappOf(body.whatsapp);
    if (!whatsapp.ok) return reply.code(400).send({ error: 'Write the WhatsApp number with its country code, starting + or 00 (for example +91 98765 43210).' });
    const pictures = Array.isArray(body.pictureFileIds) ? body.pictureFileIds : [];
    if (pictures.length > 4) return reply.code(400).send({ error: 'Up to four photos.' });
    const pictureIds: string[] = [];
    for (const raw of pictures) {
      const [f] = typeof raw === 'string' && UUID.test(raw) ? await tx<{ id: string; kind: string }[]>`select id, kind from org_files where id = ${raw}::uuid` : [];
      if (f === undefined || f.kind !== 'picture') return reply.code(400).send({ error: 'A photo is a picture uploaded to this studio.' });
      pictureIds.push(f.id);
    }
    const limited = await overLimit(tx, reply, 'lead');
    if (limited !== null) return limited;
    const [row] = await tx<{ id: string }[]>`insert into leads ${tx({ ...lead, org_id: membership.orgId, whatsapp: whatsapp.value, created_by: membership.userId } as Record<string, string>)} returning id`;
    for (const [i, fileId] of pictureIds.entries()) {
      await tx`insert into lead_pictures (org_id, lead_id, file_id, position) values (${membership.orgId}, ${row?.id ?? ''}::uuid, ${fileId}::uuid, ${i})`;
    }
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`select app.publish_lead(${row?.id ?? ''}::uuid) as id`)[0]?.id ?? '');
    if (typeof done !== 'string') return done;
    return reply.code(201).send({ id: row?.id, publicId: done });
  }));

  app.post('/v1/leads/:id/publish', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'lead not found' });
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`select app.publish_lead(${id}::uuid) as id`)[0]?.id ?? '');
    return typeof done === 'string' ? { publicId: done } : done;
  }));

  app.post('/v1/leads/:id/status', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'lead not found' });
    const status = (request.body as { status?: unknown } | null)?.status;
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.set_lead_status(${id}::uuid, ${typeof status === 'string' ? status : ''})`; return 'ok'; });
    return done === 'ok' ? { status } : done;
  }));

  app.post('/v1/leads/board/:publicId/apply', orgRoute(async ({ tx, membership, request, reply }) => {
    const { publicId } = request.params as { publicId: string };
    if (!UUID.test(publicId)) return reply.code(404).send({ error: 'That lead is not on the board.' });
    const b = (request.body ?? {}) as { message?: unknown; portfolioUrl?: unknown };
    const message = text(b.message, 2000);
    if (message === null) return reply.code(400).send({ error: 'Say why you are right for it.' });
    const portfolio = text(b.portfolioUrl, 500);
    if (portfolio !== null && !/^https:\/\/\S+$/.test(portfolio)) return reply.code(400).send({ error: 'A portfolio link starts with https://.' });
    const limited = await overLimit(tx, reply, 'application');
    if (limited !== null) return limited;
    const who = await me(tx, membership.userId);
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`select app.apply_to_lead(${publicId}::uuid, ${who.name}, ${message}, ${portfolio}) as id`)[0]?.id ?? '');
    return typeof done === 'string' ? reply.code(201).send({ id: done }) : done;
  }));

  app.get('/v1/leads/applications', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<Record<string, unknown>[]>`
      select a.*, p.poster_name from lead_applications a left join public_leads p on p.id = a.public_lead_id
      where a.applicant_user_id = ${membership.userId}::uuid order by a.created_at desc, a.id`;
    return { applications: rows.map((a) => ({ id: a['id'], publicLeadId: a['public_lead_id'], leadTitle: a['lead_title'], poster: a['poster_name'] ?? '', message: a['message'], status: a['status'], at: a['created_at'] })) };
  }));

  app.post('/v1/lead-applications/:id/status', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'application not found' });
    const status = (request.body as { status?: unknown } | null)?.status;
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.set_application_status(${id}::uuid, ${typeof status === 'string' ? status : ''})`; return 'ok'; });
    return done === 'ok' ? { status } : done;
  }));

  /* ── community ── */
  const publishPair = (path: string, publish: string, unpublish: string, label: string) => {
    app.post(`${path}/publish`, orgRoute(async ({ tx, request, reply }) => {
      const { id } = request.params as { id: string };
      if (!UUID.test(id)) return reply.code(404).send({ error: `${label} not found` });
      const done = await viaFunction(tx, reply, async (sp) => (await sp.unsafe<{ id: string }[]>(`select ${publish}($1::uuid) as id`, [id]))[0]?.id ?? '');
      return typeof done === 'string' ? { publicId: done } : done;
    }));
    app.post(`${path}/unpublish`, orgRoute(async ({ tx, request, reply }) => {
      const { id } = request.params as { id: string };
      if (!UUID.test(id)) return reply.code(404).send({ error: `${label} not found` });
      const done = await viaFunction(tx, reply, async (sp) => { await sp.unsafe(`select ${unpublish}($1::uuid)`, [id]); return 'ok'; });
      return done === 'ok' ? { publicId: null } : done;
    }));
  };
  publishPair('/v1/talent/:id', 'app.publish_profile', 'app.unpublish_profile', 'profile');
  publishPair('/v1/market/listings/:id', 'app.publish_listing', 'app.unpublish_listing', 'listing');
  publishPair('/v1/library-items/:id', 'app.publish_catalogue_item', 'app.unpublish_catalogue_item', 'piece');

  app.get('/v1/public-profiles', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<Record<string, unknown>[]>`select * from public_profiles order by published_at desc, id`;
    return { profiles: rows.map((r) => ({ id: r['id'], talentId: r['poster_org_id'] === membership.orgId ? r['talent_id'] : null, name: r['name'], role: r['role'], headline: r['headline'] ?? '', skills: r['skills'], rate: r['rate_note'] ?? '', city: r['city'] ?? '', studio: r['poster_name'], mine: r['poster_org_id'] === membership.orgId })) };
  }));

  app.post('/v1/public-profiles/:publicId/hire', orgRoute(async ({ tx, membership, request, reply }) => {
    const { publicId } = request.params as { publicId: string };
    if (!UUID.test(publicId)) return reply.code(404).send({ error: 'That profile is not published.' });
    const message = text((request.body as { message?: unknown } | null)?.message, 2000);
    if (message === null) return reply.code(400).send({ error: 'Say what the work is.' });
    const who = await me(tx, membership.userId);
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`select app.request_hire(${publicId}::uuid, ${who.name}, ${who.email === '' ? null : who.email}, ${message}) as id`)[0]?.id ?? '');
    if (typeof done !== 'string') return done;
    const [r] = await tx<{ mail_id: string | null }[]>`select mail_id from hire_requests where id = ${done}::uuid`;
    // Said, not assumed: a freelancer with no email on their studio's profile is told nothing.
    return reply.code(201).send({ id: done, mailed: r?.mail_id !== null && r?.mail_id !== undefined });
  }));

  app.get('/v1/hire-requests', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<Record<string, unknown>[]>`select * from hire_requests order by created_at desc, id`;
    return { requests: rows.map((h) => ({ id: h['id'], profileName: h['profile_name'], from: h['requester_name'], message: h['message'], status: h['status'], at: h['created_at'], sent: h['requester_org_id'] === membership.orgId })) };
  }));

  /* ── marketplace ── */
  app.get('/v1/market/public', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<Record<string, unknown>[]>`select * from public_listings order by published_at desc, id`;
    return { listings: rows.map((r) => publicListing(r, membership.orgId)) };
  }));

  /* 0168: one published listing, opened by another studio — a view, sir's Views column counts it. */
  app.get('/v1/market/public/:publicId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { publicId } = request.params as { publicId: string };
    if (!UUID.test(publicId)) return reply.code(404).send({ error: 'That listing is not published.' });
    const [seen] = await tx<{ v: boolean }[]>`select app.public_listing_viewed(${publicId}::uuid) as v`;
    const [row] = seen?.v === true ? await tx<Record<string, unknown>[]>`select * from public_listings where id = ${publicId}::uuid` : [];
    if (row === undefined) return reply.code(404).send({ error: 'That listing is not published.' });
    return { listing: publicListing(row, membership.orgId) };
  }));

  app.post('/v1/market/public/:publicId/enquiries', orgRoute(async ({ tx, membership, request, reply }) => {
    const { publicId } = request.params as { publicId: string };
    if (!UUID.test(publicId)) return reply.code(404).send({ error: 'That listing is not published.' });
    const b = (request.body ?? {}) as { kind?: unknown; message?: unknown };
    const kind = b.kind === 'custom' ? 'custom' : 'buy';
    const message = text(b.message, 2000);
    if (message === null) return reply.code(400).send({ error: 'Write your enquiry.' });
    const limited = await overLimit(tx, reply, 'enquiry');
    if (limited !== null) return limited;
    const who = await me(tx, membership.userId);
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`select app.enquire(${publicId}::uuid, ${kind}, ${message}, ${who.name.slice(0, 120)}, ${who.email}) as id`)[0]?.id ?? '');
    return typeof done === 'string' ? reply.code(201).send({ id: done }) : done;
  }));

  app.get('/v1/market/public-enquiries', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<Record<string, unknown>[]>`select * from listing_enquiries order by created_at desc, id`;
    return { enquiries: rows.map((e) => ({ id: e['id'], listingTitle: e['listing_title'], kind: e['kind'], message: e['message'], contactName: e['contact_name'], contactEmail: e['poster_org_id'] === membership.orgId ? e['contact_email'] : '', status: e['status'], at: e['created_at'], sent: e['enquirer_org_id'] === membership.orgId })) };
  }));

  app.post('/v1/market/public-enquiries/:id/status', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'enquiry not found' });
    const status = (request.body as { status?: unknown } | null)?.status;
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.set_enquiry_status(${id}::uuid, ${typeof status === 'string' ? status : ''})`; return 'ok'; });
    return done === 'ok' ? { status } : done;
  }));

  /* ── the shop's published catalogues ── */
  app.get('/v1/shop/public', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<Record<string, unknown>[]>`select * from public_catalogue_items order by workshop_name, published_at desc, id`;
    return { items: rows.map((r) => ({ id: r['id'], itemId: r['poster_org_id'] === membership.orgId ? r['item_id'] : null, name: r['name'], description: r['description'] ?? '', priceMinor: r['price_minor'] === null ? null : Number(r['price_minor']), currency: r['currency'], workshop: r['workshop_name'], city: r['workshop_city'] ?? '', studio: r['poster_name'], mine: r['poster_org_id'] === membership.orgId })) };
  }));

  // A workshop's own pieces: what it may publish (D34).
  app.get('/v1/shop/own-pieces', orgRoute(async ({ tx }) => {
    const rows = await tx<{ id: string; title: string }[]>`select id, title from library_items where library = 'vendor_work' order by title, id`;
    return { items: rows };
  }));

  app.post('/v1/shop/public/:publicId/network', orgRoute(async ({ tx, membership, request, reply }) => {
    const { publicId } = request.params as { publicId: string };
    if (!UUID.test(publicId)) return reply.code(404).send({ error: 'That piece is not published.' });
    const [item] = await tx<{ workshop_name: string; workshop_city: string | null; poster_org_id: string }[]>`select workshop_name, workshop_city, poster_org_id from public_catalogue_items where id = ${publicId}::uuid`;
    if (item === undefined) return reply.code(404).send({ error: 'That piece is not published.' });
    if (membership.orgId === item.poster_org_id) return reply.code(409).send({ error: 'This is your own workshop.' });
    // Matched on the workshop's name in your network: an existing workshop is not added twice.
    // Names are not unique, so when two answer, the one added first is the one already in the
    // network; `id` breaks a tie in the timestamp. Without an order the scan chose.
    const [known] = await tx<{ id: string }[]>`select id from vendors where lower(btrim(name)) = lower(btrim(${item.workshop_name})) and retired_at is null order by created_at, id limit 1`;
    if (known !== undefined) return { vendorId: known.id, added: false };
    const [v] = await tx<{ id: string }[]>`insert into vendors (org_id, name, city, created_by) values (${membership.orgId}, ${item.workshop_name}, ${item.workshop_city}, ${membership.userId}) returning id`;
    return reply.code(201).send({ vendorId: v?.id, added: true });
  }));

  /* ── what your studio has published, hidden ones included (app.my_published) ── */
  app.get('/v1/published/:kind', orgRoute(async ({ tx, request, reply }) => {
    const { kind } = request.params as { kind: string };
    if (!['lead', 'profile', 'listing', 'catalogue'].includes(kind)) return reply.code(404).send({ error: 'Nothing of that kind is published.' });
    const rows = await tx<{ private_id: string; public_id: string; hidden: boolean }[]>`select private_id, public_id, hidden from app.my_published(${kind})`;
    // 0168: a listing also says where it stands with the reviewers (pending | approved | rejected).
    const reviews = kind === 'listing' ? new Map((await tx<{ listing_id: string; review: string }[]>`select listing_id, review from app.my_listing_reviews()`)
      .map((r) => [r.listing_id, r.review])) : null;
    return { published: rows.map((r) => ({ id: r.private_id, publicId: r.public_id, hidden: r.hidden,
      ...(reviews === null ? {} : { review: reviews.get(r.private_id) ?? 'approved' }) })) };
  }));

  /* ── reports and moderation ── */
  app.post('/v1/reports', orgRoute(async ({ tx, request, reply }) => {
    const b = (request.body ?? {}) as { kind?: unknown; id?: unknown; reason?: unknown; note?: unknown };
    if (typeof b.kind !== 'string' || !['lead', 'profile', 'listing', 'catalogue'].includes(b.kind)) return reply.code(400).send({ error: 'Report a lead, a profile, a listing or a catalogue piece.' });
    if (typeof b.id !== 'string' || !UUID.test(b.id)) return reply.code(404).send({ error: 'There is nothing published there to report.' });
    if (typeof b.reason !== 'string' || !['spam', 'misleading', 'offensive', 'other'].includes(b.reason)) return reply.code(400).send({ error: 'Choose a reason: spam, misleading, offensive or other.' });
    const done = await viaFunction(tx, reply, async (sp) => (await sp<{ id: string }[]>`select app.report_public_item(${b.kind as string}, ${b.id as string}::uuid, ${b.reason as string}, ${text(b.note, 1000)}) as id`)[0]?.id ?? '');
    return typeof done === 'string' ? reply.code(201).send({ id: done }) : done;
  }));

  app.get('/v1/admin/moderation', orgRoute(async ({ tx, reply }) => {
    const done = await viaFunction(tx, reply, async (sp) => sp<Record<string, unknown>[]>`select * from app.moderation_queue()`);
    if (!Array.isArray(done)) return done;
    return { reports: done.map((r) => ({ id: r['id'], kind: r['target_kind'], targetId: r['target_id'], reason: r['reason'], note: r['note'] ?? '', at: r['created_at'], reporter: r['reporter_org'], title: r['title'] ?? '', poster: r['poster'] ?? '', reports: Number(r['reports']) })) };
  }));

  /* Prompt 16: each moderation action carries a reason, kept in admin_audit (0133). */
  app.post('/v1/admin/moderation/hide', orgRoute(async ({ tx, request, reply }) => {
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const b = (request.body ?? {}) as { kind?: unknown; id?: unknown };
    if (typeof b.kind !== 'string' || typeof b.id !== 'string' || !UUID.test(b.id)) return reply.code(400).send({ error: 'Name the kind and the published item.' });
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.hide_public_item(${b.kind as string}, ${b.id as string}::uuid, ${reason})`; return 'ok'; });
    return done === 'ok' ? { hidden: true } : done;
  }));

  app.post('/v1/admin/moderation/:id/dismiss', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'That report is not open.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.dismiss_report(${id}::uuid, ${reason})`; return 'ok'; });
    return done === 'ok' ? { dismissed: true } : done;
  }));

  /*
   * 0197: the CMS moderates the Global forum. It reads the newest posts and replies, hidden ones included;
   * a hide goes through /v1/admin/moderation/hide above (kinds forum_post and forum_reply), and a hide made
   * in error is undone here, with its reason, both kept in admin_audit.
   */
  app.get('/v1/admin/forum', orgRoute(async ({ tx, reply }) => {
    const done = await viaFunction(tx, reply, async (sp) => sp<Record<string, unknown>[]>`select * from app.admin_forum_recent(80)`);
    if (!Array.isArray(done)) return done;
    return {
      items: done.map((r) => ({
        kind: r['kind'], id: r['id'], postId: r['post_id'], title: r['post_title'], body: r['body'] ?? null, author: r['author_name'],
        studio: r['studio'], country: r['country'], at: r['created_at'], hidden: r['hidden_at'] !== null,
      })),
    };
  }));

  app.post('/v1/admin/forum/show', orgRoute(async ({ tx, request, reply }) => {
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const b = (request.body ?? {}) as { kind?: unknown; id?: unknown };
    if ((b.kind !== 'forum_post' && b.kind !== 'forum_reply') || typeof b.id !== 'string' || !UUID.test(b.id)) return reply.code(400).send({ error: 'Name a forum post or reply.' });
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.admin_show_forum_item(${b.kind as string}, ${b.id as string}::uuid, ${reason})`; return 'ok'; });
    return done === 'ok' ? { shown: true } : done;
  }));
}
