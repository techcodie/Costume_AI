/**
 * THE PRODUCTION HOUSE DIRECTORY — the teacher's design ("Production Houses,
 * Budget & Size Universe", 2 December 2026). Migration 0146.
 *
 * PROPOSAL: `apps/api/**` is Ritik's area. New endpoints for a new page; the
 * existing house routes are unchanged.
 *
 * One read gives his directory everything a card, the table and the profile
 * draw, and one write saves his Add / Edit form whole — the house and its
 * profile in one transaction, so a form that half-saved cannot leave a house
 * with a new name and its old contact.
 *
 * ── FOR RITIK: THE RATING ──
 *
 * POST /v1/production-houses refuses `rating`: "nothing would back one". His
 * design shows a payment-reliability rating, typed by the studio about a house
 * it has been paid by. It is stored here as exactly that — the studio's own
 * assessment, labelled so on the page — and never computed or defaulted. If it
 * should not exist, it is one column and one field to take out.
 *
 * ── DERIVED, NOT STORED ──
 *
 * His "Active / Prospect": a house with a live production is active.
 * His "working together since": the year of its first production.
 * Both are read from the productions every time, so they cannot drift.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { leftBehind } from '../cast/in-script.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const HOUSE_TIERS = ['studio', 'agency', 'boutique', 'indie'] as const;
/** His categories (`CATS`), the words his directory groups and filters by. */
export const HOUSE_CATEGORIES = ['Feature Film', 'Series / OTT', 'Ad Film', 'Documentary', 'Music Video', 'Live & Events', 'Wedding'] as const;

interface HouseRow {
  id: string; name: string; city: string | null; founded_year: number | null; tier: string | null; rating: string | null;
  pay_days: number | null; tags: string[]; about: string | null; contact_name: string | null; contact_role: string | null;
  email: string | null; phone: string | null; website: string | null; formats: string[] | null;
}

export async function readDirectory(tx: OrgTx) {
  const houses = await tx<HouseRow[]>`
    select h.id, h.name, h.city, h.founded_year, h.tier, h.rating::text, h.pay_days, h.tags,
           p.about, p.contact_name, p.contact_role, p.email, p.phone, p.website, p.formats
    from production_houses h left join house_profiles p on p.house_id = h.id
    where h.retired_at is null
    order by lower(btrim(h.name)) asc, h.id asc`;
  // Characters and scenes as the Projects page counts them (GET /v1/projects/overview): the roster, and the
  // script's parsed scene count — null with no script, which is "no scenes to count", never 0.
  const projects = await tx<{ id: string; title: string; status: string | null; content_label: string | null; house_id: string; year: number;
    director: string | null; characters: number; scenes: number | null }[]>`
    select p.id, p.title, p.status, ct.label as content_label, p.production_house_id as house_id, p.director,
           (select count(*)::int from characters c where c.project_id = p.id and not ${leftBehind(tx)}) as characters,
           (select max(s.scene_count) from scripts s where s.project_id = p.id) as scenes,
           extract(year from p.created_at)::int as year
    from projects p left join content_types ct on ct.key = p.content_type
    where p.production_house_id is not null and p.archived_at is null
    order by p.created_at asc, p.id asc`;
  const [retired] = await tx<{ n: number }[]>`select count(*)::int as n from production_houses where retired_at is not null`;
  return {
    retired: retired?.n ?? 0,
    houses: houses.map((h) => {
      const own = projects.filter((p) => p.house_id === h.id);
      return {
        id: h.id, name: h.name, city: h.city, foundedYear: h.founded_year, tier: h.tier,
        rating: h.rating === null ? null : Number(h.rating), payDays: h.pay_days, tags: h.tags,
        formats: h.formats ?? [], about: h.about,
        contact: { person: h.contact_name, role: h.contact_role, email: h.email, phone: h.phone, website: h.website },
        status: own.length > 0 ? 'active' as const : 'prospect' as const,
        since: own.length === 0 ? null : Math.min(...own.map((p) => p.year)),
        projects: own.map((p) => ({ id: p.id, title: p.title, status: p.status, contentLabel: p.content_label, director: p.director,
          characters: p.characters, scenes: p.scenes })),
      };
    }),
  };
}

interface Draft {
  name?: string; city?: string | null; foundedYear?: number | null; tier?: string | null; rating?: number | null; payDays?: number | null;
  tags?: string[]; formats?: string[]; about?: string | null;
  contact?: { person?: string | null; email?: string | null; phone?: string | null; website?: string | null };
}

/** His form, validated whole: every problem in one answer. */
function readDraft(b: Record<string, unknown>, creating: boolean): { ok: true; d: Draft } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const d: Draft = {};
  const has = (k: string, o: Record<string, unknown> = b): boolean => Object.prototype.hasOwnProperty.call(o, k);
  const str = (o: Record<string, unknown>, k: string, max: number, required = false): string | null | undefined => {
    if (!has(k, o)) { if (required) errors.push(`${k} is required`); return undefined; }
    const v = o[k];
    if (v === null || (typeof v === 'string' && v.trim() === '')) { if (required) errors.push(`${k} is required`); return required ? undefined : null; }
    if (typeof v !== 'string') { errors.push(`${k} must be text`); return undefined; }
    if (v.trim().length > max) { errors.push(`${k} must be ${max} characters or fewer`); return undefined; }
    return v.trim();
  };
  const name = str(b, 'name', 200, creating);
  if (typeof name === 'string') d.name = name;
  else if (!creating && has('name')) errors.push('name is required');
  const city = str(b, 'city', 120);
  if (city !== undefined) d.city = city;
  if (has('foundedYear')) {
    const v = b['foundedYear'];
    const max = new Date().getUTCFullYear();
    if (v === null) d.foundedYear = null;
    else if (typeof v !== 'number' || !Number.isInteger(v) || v < 1850 || v > max) errors.push(`foundedYear must be a year from 1850 to ${max}, or null`);
    else d.foundedYear = v;
  }
  if (has('tier')) {
    const v = b['tier'];
    if (v === null) d.tier = null;
    else if (typeof v !== 'string' || !(HOUSE_TIERS as readonly string[]).includes(v)) errors.push(`tier must be one of ${HOUSE_TIERS.join(', ')}, or null`);
    else d.tier = v;
  }
  if (has('rating')) {
    const v = b['rating'];
    if (v === null) d.rating = null;
    else if (typeof v !== 'number' || v < 1 || v > 5 || v * 2 !== Math.floor(v * 2)) errors.push('rating must be from 1 to 5 in halves, or null');
    else d.rating = v;
  }
  if (has('payDays')) {
    const v = b['payDays'];
    if (v === null) d.payDays = null;
    else if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 365) errors.push('payDays must be a whole number of days from 1 to 365, or null');
    else d.payDays = v;
  }
  if (has('tags')) {
    const v = b['tags'];
    if (!Array.isArray(v) || v.length > 20 || !v.every((t) => typeof t === 'string' && t.trim() !== '' && t.trim().length <= 60)) {
      errors.push('tags must be up to 20 words, each 1 to 60 characters');
    } else d.tags = [...new Set((v as string[]).map((t) => t.trim()))];
  }
  if (has('formats')) {
    const v = b['formats'];
    if (!Array.isArray(v) || !v.every((f) => typeof f === 'string' && (HOUSE_CATEGORIES as readonly string[]).includes(f))) {
      errors.push(`formats must be from ${HOUSE_CATEGORIES.join(', ')}`);
    } else d.formats = HOUSE_CATEGORIES.filter((c) => (v as string[]).includes(c));
  }
  const about = str(b, 'about', 4000);
  if (about !== undefined) d.about = about;
  if (has('contact')) {
    const c = b['contact'];
    if (typeof c !== 'object' || c === null || Array.isArray(c)) errors.push('contact must be an object');
    else {
      const co = c as Record<string, unknown>;
      d.contact = {};
      const person = str(co, 'person', 120);
      if (person !== undefined) d.contact.person = person;
      const email = str(co, 'email', 200);
      if (typeof email === 'string' && !EMAIL.test(email)) errors.push('contact.email must be an email address');
      else if (email !== undefined) d.contact.email = email;
      const phone = str(co, 'phone', 40);
      if (phone !== undefined) d.contact.phone = phone;
      const web = str(co, 'website', 500);
      if (typeof web === 'string') {
        // A bare domain is what a person types; a link has to be https, lower-case, as 0122's CHECK reads it.
        const url = /^https:\/\//i.test(web) ? `https://${web.slice(8)}` : /^http:\/\//i.test(web) ? null : `https://${web}`;
        if (url === null || /\s/.test(url)) errors.push('contact.website must be a web address (https)');
        else if (url.length > 500) errors.push('contact.website must be 500 characters or fewer');
        else d.contact.website = url;
      } else if (web !== undefined) d.contact.website = web;
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, d };
}

async function save(tx: OrgTx, orgId: string, userId: string, houseId: string, d: Draft): Promise<void> {
  const cols: Record<string, unknown> = {};
  if (d.name !== undefined) cols['name'] = d.name;
  if (d.city !== undefined) cols['city'] = d.city;
  if (d.foundedYear !== undefined) cols['founded_year'] = d.foundedYear;
  if (d.tier !== undefined) cols['tier'] = d.tier;
  if (d.rating !== undefined) cols['rating'] = d.rating;
  if (d.payDays !== undefined) cols['pay_days'] = d.payDays;
  if (Object.keys(cols).length > 0) await tx`update production_houses set ${tx(cols as Record<string, string>)}, updated_at = now() where id = ${houseId}::uuid`;
  if (d.tags !== undefined) await tx`update production_houses set tags = ${tx.array(d.tags)}::text[], updated_at = now() where id = ${houseId}::uuid`;

  const profile: Record<string, unknown> = {};
  if (d.about !== undefined) profile['about'] = d.about;
  if (d.contact?.person !== undefined) profile['contact_name'] = d.contact.person;
  if (d.contact?.email !== undefined) profile['email'] = d.contact.email;
  if (d.contact?.phone !== undefined) profile['phone'] = d.contact.phone;
  if (d.contact?.website !== undefined) profile['website'] = d.contact.website;
  if (Object.keys(profile).length === 0 && d.formats === undefined) return;
  // The profile row the existing house page keeps (0122): one per house, under the house's own id — the
  // id the kept-collection writer gives it (lib/use-kept-collection.ts), so both write the same row.
  await tx`insert into house_profiles (org_id, client_id, house_id, created_by)
    values (${orgId}::uuid, ${houseId}, ${houseId}::uuid, ${userId}::uuid)
    on conflict (house_id) do nothing`;
  if (Object.keys(profile).length > 0) await tx`update house_profiles set ${tx(profile as Record<string, string>)}, updated_at = now() where house_id = ${houseId}::uuid`;
  if (d.formats !== undefined) await tx`update house_profiles set formats = ${tx.array(d.formats)}::text[], updated_at = now() where house_id = ${houseId}::uuid`;
}

const nameTaken = async (tx: OrgTx, name: string, except: string | null): Promise<{ id: string; name: string } | null> => {
  const [row] = await tx<{ id: string; name: string }[]>`
    select id, name from production_houses where lower(btrim(name)) = lower(btrim(${name}))
      and (${except}::uuid is null or id <> ${except}::uuid)`;
  return row ?? null;
};

export function registerHouseDirectory(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /** GET /v1/production-houses/directory — every live house with what his cards, table and profile draw. */
  app.get('/v1/production-houses/directory', orgRoute(async ({ tx }) => readDirectory(tx)));

  /**
   * GET /v1/production-houses/:id/payments — his Payments tab: every standing
   * invoice (not superseded, not voided) recorded on any draft of the house's
   * live productions, newest first. "Paid" when a paid date is recorded, "Due"
   * with its date when one is set, otherwise "Recorded" — never assumed paid.
   */
  app.get('/v1/production-houses/:id/payments', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'house id must be a uuid' });
    const [house] = await tx<{ id: string }[]>`select id from production_houses where id = ${id}::uuid`;
    if (house === undefined) return reply.code(404).send({ error: 'house not found' });
    const rows = await tx<{ id: string; incurred_on: string; project_id: string; title: string; payee: string | null; reference: string | null;
      note: string | null; amount_minor: string; currency: string; paid_on: string | null; due_on: string | null }[]>`
      select w.id, w.incurred_on::text, p.id as project_id, p.title, w.payee, w.reference, w.note, w.amount_minor::text, w.currency,
             w.paid_on::text, w.due_on::text
      from wardrobe_spend w join scripts s on s.id = w.script_id join projects p on p.id = s.project_id
      where p.production_house_id = ${id}::uuid and p.archived_at is null and w.superseded_by is null and w.voided_reason is null
      order by w.incurred_on desc, w.created_at desc, w.id desc`;
    return {
      payments: rows.map((r) => ({
        id: r.id, date: r.incurred_on, projectId: r.project_id, project: r.title,
        description: r.payee ?? r.reference ?? r.note, amountMinor: Number(r.amount_minor), currency: r.currency,
        status: r.paid_on !== null ? { kind: 'paid' as const, on: r.paid_on } : r.due_on !== null ? { kind: 'due' as const, on: r.due_on } : { kind: 'recorded' as const, on: null },
      })),
    };
  }));

  /** POST /v1/production-houses/directory — his "+ Add production house", saved whole. */
  app.post('/v1/production-houses/directory', orgRoute(async ({ tx, membership, request, reply }) => {
    const read = readDraft((request.body ?? {}) as Record<string, unknown>, true);
    if (!read.ok) return reply.code(400).send({ error: read.errors.join('; '), errors: read.errors });
    const name = read.d.name ?? '';
    const taken = await nameTaken(tx, name, null);
    if (taken !== null) return reply.code(409).send({ error: 'that house is already on this list', detail: `“${taken.name}” is already in the directory.`, id: taken.id });
    // Two people adding one house at once: the second is the same 409, not a 500 (production_houses_name_unique).
    const [row] = await tx<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by) values (${membership.orgId}::uuid, ${name}, ${membership.userId}::uuid)
      on conflict do nothing returning id`;
    if (row === undefined) {
      const again = await nameTaken(tx, name, null);
      return reply.code(409).send({ error: 'that house is already on this list', detail: `“${again?.name ?? name}” is already in the directory.`, id: again?.id ?? null });
    }
    await save(tx, membership.orgId, membership.userId, row.id, read.d);
    return reply.code(201).send({ id: row.id, ...(await readDirectory(tx)) });
  }));

  /** PUT /v1/production-houses/:id/directory — his "Edit profile", saved whole. */
  app.put('/v1/production-houses/:id/directory', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'house id must be a uuid' });
    const [house] = await tx<{ id: string; retired: boolean }[]>`select id, retired_at is not null as retired from production_houses where id = ${id}::uuid`;
    if (house === undefined) return reply.code(404).send({ error: 'house not found' });
    if (house.retired) return reply.code(409).send({ error: 'the house is retired', detail: 'Restore it from Manage the directory to edit it.' });
    const read = readDraft((request.body ?? {}) as Record<string, unknown>, false);
    if (!read.ok) return reply.code(400).send({ error: read.errors.join('; '), errors: read.errors });
    if (read.d.name !== undefined) {
      const taken = await nameTaken(tx, read.d.name, id);
      if (taken !== null) return reply.code(409).send({ error: 'that house is already on this list', detail: `“${taken.name}” is already in the directory.`, id: taken.id });
    }
    try {
      await tx.savepoint(async (sp) => save(sp as unknown as OrgTx, membership.orgId, membership.userId, id, read.d));
    } catch (error) {
      // A rename racing another to the same name: production_houses_name_unique. A 409, not a 500.
      if ((error as { code?: string }).code !== '23505') throw error;
      return reply.code(409).send({ error: 'that house is already on this list', detail: 'Another house took that name at the same moment.' });
    }
    return readDirectory(tx);
  }));
}

export type Directory = Awaited<ReturnType<typeof readDirectory>>;
