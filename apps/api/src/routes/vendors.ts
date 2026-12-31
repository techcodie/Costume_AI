/**
 * THE TAILOR NETWORK — the directory, and who is making what.
 *
 * PROPOSAL. This is `apps/api/**`, which is Ritik's area; it is on
 * `web/tailor-network` to be read, not merged today. Table in migration 0072.
 *
 * ── THREE THINGS THIS FEATURE REFUSES TO DO ──
 *
 * 1. NO "VERIFIED". The design promised "Verified tailors" and there is no
 *    verification mechanism, no credential, no rating and nobody to do any
 *    verifying. `standing` records what a PERSON asserted and carries their id
 *    and the moment they asserted it; the database refuses a `verified` value
 *    outright. Nothing here computes a judgement about a supplier.
 *
 * 2. NO INVENTED COUNTS. The prototype's sidebar read `Tailor Network 24` and
 *    all 24 were fabricated. Every count this module returns is a count of rows
 *    somebody created, and the assignment coverage always ships its
 *    DENOMINATOR — `deriveCostumes(...).length`, what actually exists, never a
 *    count of stored rows.
 *
 * 3. NO VENDOR PRICING. A price a vendor quoted and a `rate_cards` tier figure
 *    answer different questions and must never be summed, compared or
 *    substituted. V1 stores no quote at all, so there is nothing here for a
 *    budget query to reach by accident. See the 0072 header for the reasoning.
 *
 * ── DELETE REFUSES; RETIREMENT IS THE ALTERNATIVE ──
 *
 * An assignment records that a real business really did the work. A vendor
 * carrying one cannot be deleted — the FK is RESTRICT and this route refuses
 * with a 409 that names the count and offers retirement. A vendor with NO
 * assignments can be deleted outright: that is the typed-it-by-mistake case,
 * and refusing it would leave typos in the directory for ever.
 *
 * ── AN ORPHANED ASSIGNMENT IS COLLECTED AND NAMED, NEVER RE-KEYED ──
 *
 * `breakdown/orphans.ts` states the rule: collect, do not apply. An assignment
 * whose change key no longer resolves is counted and returned under its own
 * field. "This tailor was making a costume that no longer exists" and "this
 * tailor has nothing assigned" are different facts, and only one of them means
 * somebody should go and look.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { readFields, type Field, type FieldValue } from '../library.js';
import { loadBreakdown } from '../scene-dto.js';
import { deriveCostumes } from '../budget/costumes.js';
import { userBoundaries } from '../budget/service.js';
import { recordActivity } from '../activity.js';
import { dependentsOf, phrase } from '../dependents.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The same vocabulary the column's CHECK enforces, so a bad key is a 400 with a
 * reason rather than a 500 from the database.
 *
 * Width-agnostic on the hash, as 0064's is: `p:` is 32 hex and `m:` is 16, so
 * pinning a width would refuse a legitimate merged-scene anchor. Its job is to
 * refuse a `scenes` ROW UUID and pin the vocabulary.
 */
const CHANGE_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;

const KINDS = ['tailor', 'fabric', 'rental', 'embroidery', 'dyer', 'other', 'raw_material', 'factory', 'print'] as const;
const ROLES = ['making', 'supplying', 'altering', 'embroidery'] as const;
/** Deliberately no `verified`. See the header. */
const STANDINGS = ['none', 'preferred', 'do_not_use'] as const;

const NAME_MAX = 200;
const NOTES_MAX = 2000;
const ASSIGNMENT_NOTE_MAX = 500;

interface VendorRow {
  id: string;
  name: string;
  kind: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  notes: string | null;
  standing: string;
  standing_note: string | null;
  standing_set_by: string | null;
  standing_set_at: string | null;
  standing_set_by_email: string | null;
  retired_at: string | null;
  retired_reason: string | null;
  created_at: string;
  assignment_count: string;
  // 0094 — the workshop's own details.
  tagline: string | null;
  /** 0115 — what the workshop writes about itself on its own desk. */
  about: string | null;
  speciality: string | null;
  master_tailor: string | null;
  team_size: number | null;
  founded_year: number | null;
  address: string | null;
  website: string | null;
  video_url: string | null;
  has_cover: boolean;
  tags: string[];
  services: string[];
  // Computed from stored rows (0095, 0096). Null where there is nothing to compute from.
  active_orders: string;
  delivered_orders: string;
  avg_turnaround_days: string | null;
  on_time: string;
  on_time_of: string;
  review_average: string | null;
  review_count: string;
  last_activity_at: string;
}

/**
 * 0094. The workshop fields a person types, validated by one spec for create
 * and update. `videoUrl` is handled alongside: setting it records who and when.
 * The founding year may not be in the future (the table's own bound is fixed).
 */
const WORKSHOP_FIELDS: readonly Field[] = [
  { key: 'tagline', column: 'tagline', kind: 'text', max: 120 },
  { key: 'speciality', column: 'speciality', kind: 'text', max: 1000 },
  { key: 'masterTailor', column: 'master_tailor', kind: 'text', max: 120 },
  { key: 'teamSize', column: 'team_size', kind: 'int', min: 1, max: 10000 },
  { key: 'foundedYear', column: 'founded_year', kind: 'int', min: 1800, max: new Date().getUTCFullYear() },
  { key: 'address', column: 'address', kind: 'text', max: 300 },
  { key: 'website', column: 'website', kind: 'https', max: 300 },
  { key: 'videoUrl', column: 'video_url', kind: 'https', max: 300 },
];

function toVendor(r: VendorRow) {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    contactName: r.contact_name,
    phone: r.phone,
    email: r.email,
    city: r.city,
    notes: r.notes,
    /**
     * WHO SAID SO AND WHEN, always travelling with the value. A standing with
     * no author rendered on a screen is an opinion wearing the clothes of a
     * property of the business.
     */
    standing: r.standing,
    standingNote: r.standing_note,
    standingSetBy: r.standing_set_by_email,
    standingSetAt: r.standing_set_at,
    retiredAt: r.retired_at,
    retiredReason: r.retired_reason,
    /** Rows somebody created. Never a fabricated figure. */
    assignmentCount: Number(r.assignment_count),
    createdAt: r.created_at,
    tagline: r.tagline,
    about: r.about,
    speciality: r.speciality,
    masterTailor: r.master_tailor,
    teamSize: r.team_size,
    foundedYear: r.founded_year,
    address: r.address,
    website: r.website,
    videoUrl: r.video_url,
    hasCover: r.has_cover,
    // Categories (what the workshop makes) and services (what it does): the
    // two rows preview25's directory card prints, kept apart since 0112.
    tags: r.tags,
    services: r.services,
    /*
     * THE STATS, EACH WITH WHAT IT IS FROM. Computed in SQL from purchase
     * orders and your team's reviews; null where there is nothing to compute
     * from, never a 0 that reads as a measurement.
     */
    stats: {
      activeOrders: Number(r.active_orders),
      deliveredOrders: Number(r.delivered_orders),
      avgTurnaroundDays: r.avg_turnaround_days === null ? null : Number(r.avg_turnaround_days),
      /** How many delivered orders the average is from. */
      turnaroundFrom: Number(r.delivered_orders),
      /** N of M: delivered on or before due, over delivered orders that had a due date. */
      onTime: Number(r.on_time_of) === 0 ? null : { n: Number(r.on_time), of: Number(r.on_time_of) },
      reviewAverage: r.review_average === null ? null : Number(r.review_average),
      reviewCount: Number(r.review_count),
      lastActivityAt: r.last_activity_at,
    },
  };
}

async function readVendors(tx: OrgTx): Promise<VendorRow[]> {
  return tx<VendorRow[]>`
    select v.id, v.name, v.kind, v.contact_name, v.phone, v.email, v.city,
           v.notes, v.standing, v.standing_note, v.standing_set_by,
           v.standing_set_at, u.email as standing_set_by_email,
           v.retired_at, v.retired_reason, v.created_at,
           (select count(*) from costume_vendor_assignments a
             where a.vendor_id = v.id)::text as assignment_count,
           v.tagline, v.about, v.speciality, v.master_tailor, v.team_size, v.founded_year,
           v.address, v.website, v.video_url, v.cover_storage_key is not null as has_cover,
           coalesce((select array_agg(t.tag order by lower(t.tag)) from vendor_tags t
                     where t.vendor_id = v.id and t.kind = 'category'), '{}') as tags,
           coalesce((select array_agg(t.tag order by lower(t.tag)) from vendor_tags t
                     where t.vendor_id = v.id and t.kind = 'service'), '{}') as services,
           (select count(*) from purchase_orders po where po.vendor_id = v.id
              and po.status in ('sent','accepted','in_progress','ready'))::text as active_orders,
           (select count(*) from purchase_orders po where po.vendor_id = v.id
              and po.status = 'delivered')::text as delivered_orders,
           (select round(avg(po.delivered_on - po.ordered_on)::numeric, 1) from purchase_orders po
             where po.vendor_id = v.id and po.status = 'delivered')::text as avg_turnaround_days,
           (select count(*) from purchase_orders po where po.vendor_id = v.id and po.status = 'delivered'
              and po.due_on is not null and po.delivered_on <= po.due_on)::text as on_time,
           (select count(*) from purchase_orders po where po.vendor_id = v.id and po.status = 'delivered'
              and po.due_on is not null)::text as on_time_of,
           (select round(avg(r.rating)::numeric, 1) from reviews r
             where r.vendor_id = v.id)::text as review_average,
           (select count(*) from reviews r where r.vendor_id = v.id)::text as review_count,
           greatest(v.updated_at,
             (select max(po.updated_at) from purchase_orders po where po.vendor_id = v.id),
             (select max(r.updated_at) from reviews r where r.vendor_id = v.id)) as last_activity_at
    from vendors v
    left join users u on u.id = v.standing_set_by
    order by v.retired_at nulls first, v.name asc`;
}

/** Trim to null, or the sentinel `'bad'` when the caller sent a non-string. */
/**
 * Write the 0094 workshop fields. A video link is attributed: setting one
 * records who and when; clearing it clears both (vendors_video_is_https_and_attributed).
 */
async function writeWorkshop(
  tx: OrgTx, id: string, values: Map<string, FieldValue>, userId: string,
): Promise<void> {
  for (const [column, value] of values) {
    if (column === 'video_url') {
      if (value === null) {
        await tx`update vendors set video_url = null, video_set_by = null, video_set_at = null,
                   updated_at = now() where id = ${id}::uuid`;
      } else {
        await tx`update vendors set video_url = ${value as string}, video_set_by = ${userId}::uuid,
                   video_set_at = now(), updated_at = now() where id = ${id}::uuid`;
      }
      continue;
    }
    await tx.unsafe(`update vendors set "${column}" = $1, updated_at = now() where id = $2::uuid`,
      [value as never, id]);
  }
}

function optionalText(body: Record<string, unknown>, key: string): string | null | 'bad' {
  const v = body[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return 'bad';
  const t = v.trim();
  return t === '' ? null : t;
}

export function registerVendors(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /** GET /v1/vendors — the directory for this org. */
  app.get('/v1/vendors', orgRoute(async ({ tx }) => {
    const rows = await readVendors(tx);
    return {
      vendors: rows.map(toVendor),
      /**
       * Stated on the response so a renderer cannot present a standing as a
       * credential. There is nothing to verify against.
       */
      standings: STANDINGS,
      kinds: KINDS,
    };
  }));

  /** POST /v1/vendors — add one. */
  app.post('/v1/vendors', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;

    /*
     * THE FABRICATED FIELD IS REFUSED BY NAME rather than ignored.
     *
     * A caller sending `verified: true` believes it recorded something.
     * Ignoring the field would accept the request and report success to
     * somebody who thinks this directory holds a credential it does not.
     */
    if ('verified' in body || 'verification' in body || 'rating' in body) {
      return reply.code(400).send({
        error: 'there is no verification here',
        detail:
          'This product has no verification mechanism, no credential and no rating, so '
          + 'a verified flag would be a claim about a real business that nothing backs. '
          + 'Use `standing` (none | preferred | do_not_use), which records what a person '
          + 'asserted and carries who asserted it.',
      });
    }
    /* Attribution is not an input: a caller may not sign somebody else's name. */
    if ('createdBy' in body || 'standingSetBy' in body) {
      return reply.code(400).send({
        error: 'attribution is not an input',
        detail: 'A row is attributed to the authenticated user, never to a field.',
      });
    }

    const name = optionalText(body, 'name');
    if (name === 'bad' || name === null) {
      return reply.code(400).send({ error: 'name is required' });
    }
    if (name.length > NAME_MAX) {
      return reply.code(400).send({ error: `name must be ${NAME_MAX} characters or fewer` });
    }

    const kind = body['kind'] === undefined ? 'tailor' : body['kind'];
    if (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind)) {
      return reply.code(400).send({
        error: 'kind must be one of the known kinds',
        detail: KINDS.join(', '),
      });
    }

    const contactName = optionalText(body, 'contactName');
    const phone = optionalText(body, 'phone');
    const email = optionalText(body, 'email');
    const city = optionalText(body, 'city');
    const notes = optionalText(body, 'notes');
    if ([contactName, phone, email, city, notes].includes('bad')) {
      return reply.code(400).send({ error: 'contact fields must be strings' });
    }
    if (notes !== null && notes !== 'bad' && notes.length > NOTES_MAX) {
      return reply.code(400).send({ error: `notes must be ${NOTES_MAX} characters or fewer` });
    }
    const workshop = readFields(WORKSHOP_FIELDS, body, 'create');
    if ('error' in workshop) return reply.code(400).send({ error: workshop.error });

    const [row] = await tx<{ id: string }[]>`
      insert into vendors
        (org_id, name, kind, contact_name, phone, email, city, notes, created_by)
      values
        (${membership.orgId}::uuid, ${name}, ${kind},
         ${contactName as string | null}, ${phone as string | null},
         ${email as string | null}, ${city as string | null},
         ${notes as string | null}, ${membership.userId}::uuid)
      returning id`;
    if (row === undefined) {
      throw new Error('impossible: the vendor insert returned no row and did not throw');
    }
    await writeWorkshop(tx, row.id, workshop.values, membership.userId);

    const all = await readVendors(tx);
    const created = all.find((v) => v.id === row.id);
    if (created === undefined) {
      throw new Error('impossible: the vendor was inserted and is not readable');
    }
    // Update 5, Prompt 15e: "added to the network", in this transaction.
    await recordActivity(tx, {
      orgId: membership.orgId, projectId: null, actorUserId: membership.userId, verb: 'created',
      entityKind: 'vendor', entityIdentity: row.id, summary: `Added ${name} to the network`,
    }, request);
    return reply.code(201).send({ vendor: toVendor(created) });
  }));

  /**
   * PATCH /v1/vendors/:id — edit, set a standing, or retire.
   *
   * A standing set here ALWAYS records the authenticated user and the moment.
   * The database enforces the iff; this supplies both halves so a caller cannot
   * assert an opinion anonymously.
   */
  app.patch('/v1/vendors/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const [existing] = await tx<{ id: string }[]>`select id from vendors where id = ${id}::uuid`;
    if (existing === undefined) return reply.code(404).send({ error: 'vendor not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    if ('verified' in body || 'rating' in body) {
      return reply.code(400).send({
        error: 'there is no verification here',
        detail: 'Use `standing`, which records what a person asserted and who asserted it.',
      });
    }

    const standing = body['standing'];
    if (standing !== undefined) {
      if (typeof standing !== 'string' || !(STANDINGS as readonly string[]).includes(standing)) {
        return reply.code(400).send({
          error: 'standing must be one of the known standings',
          detail: `${STANDINGS.join(', ')} — there is deliberately no 'verified'.`,
        });
      }
      const note = optionalText(body, 'standingNote');
      if (note === 'bad') return reply.code(400).send({ error: 'standingNote must be a string' });
      if (standing === 'none') {
        // Clearing an opinion clears its attribution with it, or the columns
        // would keep pointing at somebody who no longer says anything.
        await tx`
          update vendors
          set standing = 'none', standing_note = null,
              standing_set_by = null, standing_set_at = null, updated_at = now()
          where id = ${id}::uuid`;
      } else {
        await tx`
          update vendors
          set standing = ${standing}, standing_note = ${note},
              standing_set_by = ${membership.userId}::uuid,
              standing_set_at = now(), updated_at = now()
          where id = ${id}::uuid`;
      }
    }

    const retire = body['retire'];
    if (retire !== undefined) {
      if (typeof retire !== 'boolean') {
        return reply.code(400).send({ error: 'retire must be a boolean' });
      }
      const reason = optionalText(body, 'retiredReason');
      if (reason === 'bad') {
        return reply.code(400).send({ error: 'retiredReason must be a string' });
      }
      if (retire) {
        await tx`
          update vendors set retired_at = now(), retired_reason = ${reason}, updated_at = now()
          where id = ${id}::uuid`;
      } else {
        // Un-retiring clears the reason too; a reason with no retirement is
        // refused by the constraint, and rightly.
        await tx`
          update vendors set retired_at = null, retired_reason = null, updated_at = now()
          where id = ${id}::uuid`;
      }
    }

    const workshop = readFields(WORKSHOP_FIELDS, body, 'update');
    if ('error' in workshop) return reply.code(400).send({ error: workshop.error });
    await writeWorkshop(tx, id, workshop.values, membership.userId);

    for (const [key, column] of [
      ['name', 'name'], ['contactName', 'contact_name'], ['phone', 'phone'],
      ['email', 'email'], ['city', 'city'], ['notes', 'notes'],
    ] as const) {
      if (!(key in body)) continue;
      const value = optionalText(body, key);
      if (value === 'bad') return reply.code(400).send({ error: `${key} must be a string` });
      if (key === 'name' && value === null) {
        return reply.code(400).send({ error: 'name cannot be cleared' });
      }
      await tx.unsafe(
        `update vendors set "${column}" = $1, updated_at = now() where id = $2::uuid`,
        [value, id],
      );
    }

    const all = await readVendors(tx);
    const updated = all.find((v) => v.id === id);
    if (updated === undefined) {
      throw new Error('impossible: the vendor was updated and is not readable');
    }
    return { vendor: toVendor(updated) };
  }));

  /**
   * DELETE /v1/vendors/:id — only when nothing is assigned.
   *
   * REFUSED with a count and an alternative when assignments exist. Deleting
   * would erase who made a costume; the FK is RESTRICT so the database would
   * refuse anyway, and answering 409 with the number and the remedy is more
   * use than a foreign-key error reaching a screen.
   */
  app.delete('/v1/vendors/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const [existing] = await tx<{ id: string }[]>`select id from vendors where id = ${id}::uuid`;
    if (existing === undefined) return reply.code(404).send({ error: 'vendor not found' });

    /* Update 5, Prompt 15i: every table whose foreign key RESTRICTs this delete
       is counted, not only the assignments — a request, an order or a quote
       naming the workshop used to reach the delete and fail as a 500. */
    const found = await dependentsOf(tx, 'vendor', id);
    const blocking = found?.blocking ?? [];
    if (blocking.length > 0) {
      const assigned = blocking.find((d) => d.kind === 'assignment')?.count ?? 0;
      return reply.code(409).send({
        error: 'this vendor is making something',
        detail: `${phrase(blocking)} name this workshop. Deleting it would erase who made them. `
          + 'Retire the workshop instead — it hides it from the picker and leaves every record intact.',
        assignmentCount: assigned,
        dependents: blocking.map((d) => ({ kind: d.kind, noun: d.count === 1 ? d.noun[0] : d.noun[1], count: d.count })),
      });
    }

    await tx`delete from vendors where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /**
   * GET /v1/scripts/:id/vendor-assignments — who is making what, with the
   * denominator and the orphans.
   */
  app.get('/v1/scripts/:id/vendor-assignments', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const [script] = await tx<{ id: string }[]>`
      select id from scripts where id = ${scriptId}::uuid`;
    if (script === undefined) return reply.code(404).send({ error: 'script not found' });

    /*
     * THE DENOMINATOR IS THE DERIVATION, NOT A COUNT OF STORED ROWS.
     *
     * `deriveCostumes` is what EXISTS. /stages settled this — a stored look is
     * a DESCRIPTION of a costume and can outlive its subject, which is why it
     * reads "34 of 36 costumes described · 1 described a span that no longer
     * exists".
     */
    const { scenes, log } = await loadBreakdown(tx, scriptId);
    const spans = deriveCostumes(scenes, await userBoundaries(tx, scriptId, scenes, log));
    const liveKeys = new Set(
      spans.map((s) => s.changeKey).filter((k): k is string => typeof k === 'string'),
    );

    const rows = await tx<{
      id: string; change_key: string; vendor_id: string; vendor_name: string;
      vendor_retired_at: string | null; role: string; note: string | null;
      created_at: string; author_email: string | null;
    }[]>`
      select a.id, a.change_key, a.vendor_id, v.name as vendor_name,
             v.retired_at as vendor_retired_at, a.role, a.note, a.created_at,
             u.email as author_email
      from costume_vendor_assignments a
      join vendors v on v.id = a.vendor_id
      left join users u on u.id = a.created_by
      where a.script_id = ${scriptId}::uuid
      order by a.created_at asc`;

    const dto = (r: (typeof rows)[number]) => ({
      id: r.id,
      changeKey: r.change_key,
      vendorId: r.vendor_id,
      vendorName: r.vendor_name,
      vendorRetired: r.vendor_retired_at !== null,
      role: r.role,
      note: r.note,
      assignedBy: r.author_email,
      assignedAt: r.created_at,
    });

    /*
     * COLLECT, DO NOT APPLY. An assignment whose change key no longer resolves
     * is NOT re-keyed and NOT dropped: "this tailor was making a costume that
     * no longer exists" is a different fact from "this tailor has nothing
     * assigned", and only one of them means somebody should go and look.
     *
     * Counted rather than thrown, because continuing produces a TRUE BUT
     * PARTIAL answer — the coverage figure is right about the costumes that do
     * exist. The count travels on the interface rather than sitting in a log,
     * because the caller is what decides whether the answer meant anything.
     */
    const live = rows.filter((r) => liveKeys.has(r.change_key));
    const orphaned = rows.filter((r) => !liveKeys.has(r.change_key));

    return {
      scriptId,
      assignments: live.map(dto),
      /** Never folded into `assignments`, and in no count below. */
      orphanedAssignments: orphaned.map(dto),
      orphanedCount: orphaned.length,
      /** The denominator, and the numerator it makes honest. */
      costumesTotal: liveKeys.size,
      costumesAssigned: new Set(live.map((r) => r.change_key)).size,
    };
  }));

  /** POST /v1/scripts/:id/vendor-assignments — say who is making a costume. */
  app.post('/v1/scripts/:id/vendor-assignments', orgRoute(
    async ({ tx, membership, request, reply }) => {
      const scriptId = (request.params as { id: string }).id;
      if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
      const [script] = await tx<{ id: string }[]>`
        select id from scripts where id = ${scriptId}::uuid`;
      if (script === undefined) return reply.code(404).send({ error: 'script not found' });

      const body = (request.body ?? {}) as Record<string, unknown>;

      const changeKey = body['changeKey'];
      if (typeof changeKey !== 'string' || !CHANGE_KEY.test(changeKey)) {
        return reply.code(400).send({
          error: 'changeKey must be a derived costume key',
          detail:
            'Expected `c:CHARACTER:<p|m|a>:<key>`. A scenes row uuid is refused: rows are '
            + 'deleted and reinserted on every re-parse, so an assignment keyed on one '
            + 'would stop resolving silently.',
        });
      }

      const vendorId = body['vendorId'];
      if (typeof vendorId !== 'string' || !UUID.test(vendorId)) {
        return reply.code(400).send({ error: 'vendorId must be a uuid' });
      }
      const [vendor] = await tx<{ id: string; retired_at: string | null }[]>`
        select id, retired_at from vendors where id = ${vendorId}::uuid`;
      if (vendor === undefined) return reply.code(404).send({ error: 'vendor not found' });
      if (vendor.retired_at !== null) {
        return reply.code(409).send({
          error: 'that vendor is retired',
          detail:
            'A retired vendor keeps the assignments it already had, but nothing new is '
            + 'given to it. Un-retire it first if it is working again.',
        });
      }

      const role = body['role'] === undefined ? 'making' : body['role'];
      if (typeof role !== 'string' || !(ROLES as readonly string[]).includes(role)) {
        return reply.code(400).send({
          error: 'role must be one of the known roles', detail: ROLES.join(', '),
        });
      }

      const note = optionalText(body, 'note');
      if (note === 'bad') return reply.code(400).send({ error: 'note must be a string' });
      if (note !== null && note.length > ASSIGNMENT_NOTE_MAX) {
        return reply.code(400).send({
          error: `note must be ${ASSIGNMENT_NOTE_MAX} characters or fewer`,
        });
      }

      const [existing] = await tx<{ id: string }[]>`
        select id from costume_vendor_assignments
        where script_id = ${scriptId}::uuid and change_key = ${changeKey}
          and vendor_id = ${vendorId}::uuid and role = ${role}`;
      if (existing !== undefined) {
        return reply.code(409).send({
          error: 'already assigned',
          detail: 'That vendor already has this costume in that role.',
        });
      }

      const [row] = await tx<{ id: string; created_at: string }[]>`
        insert into costume_vendor_assignments
          (org_id, script_id, change_key, vendor_id, role, note, created_by)
        values (${membership.orgId}::uuid, ${scriptId}::uuid, ${changeKey},
                ${vendorId}::uuid, ${role}, ${note}, ${membership.userId}::uuid)
        returning id, created_at`;
      if (row === undefined) {
        throw new Error('impossible: the assignment insert returned no row and did not throw');
      }

      return reply.code(201).send({
        assignment: {
          id: row.id,
          changeKey,
          vendorId,
          role,
          note,
          assignedAt: row.created_at,
        },
      });
    },
  ));

  /** DELETE /v1/scripts/:id/vendor-assignments/:assignmentId — unassign. */
  app.delete('/v1/scripts/:id/vendor-assignments/:assignmentId', orgRoute(
    async ({ tx, request, reply }) => {
      const { id: scriptId, assignmentId } = request.params as {
        id: string; assignmentId: string;
      };
      if (!UUID.test(scriptId) || !UUID.test(assignmentId)) {
        return reply.code(400).send({ error: 'ids must be uuids' });
      }
      const [row] = await tx<{ id: string }[]>`
        select id from costume_vendor_assignments
        where id = ${assignmentId}::uuid and script_id = ${scriptId}::uuid`;
      if (row === undefined) return reply.code(404).send({ error: 'assignment not found' });

      await tx`delete from costume_vendor_assignments where id = ${assignmentId}::uuid`;
      return reply.code(204).send(undefined);
    },
  ));
}
