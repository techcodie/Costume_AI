/**
 * THE REMAINING SECTIONS (prototype parity, Prompt 11), on 0110.
 *
 *   - Content Studio: every script in the org, with the parser's scenes and
 *     pages and the logline the team writes
 *   - Reports: a real count of every kind of printable document
 *   - Projects and Production Houses: status, cover, city, founding year, and
 *     the figures their cards show — every one counted from rows
 *   - Content Types and the Dashboard tiles
 *
 * New routes only; the existing project and house routes keep their shapes.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, attachImage, readFields, unknownFields } from '../library.js';
import type { Storage } from '../storage.js';
import { leftBehind } from '../cast/in-script.js';

const STATUSES = ['development', 'pre_production', 'shooting', 'post', 'wrapped'] as const;
const iso = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v));

export function registerSections(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  /* ── Content Studio ── */

  app.get('/v1/content-studio/scripts', orgRoute(async ({ tx }) => {
    const rows = await tx<Record<string, unknown>[]>`
      select s.id, s.filename, s.page_count, s.scene_count, s.created_at, s.project_id, p.title as project_title,
             p.content_type, ct.label as content_label, p.genre, l.logline, l.updated_at as logline_at,
             coalesce(nullif(btrim(u.display_name), ''), u.email) as logline_by
      from scripts s join projects p on p.id = s.project_id
      left join content_types ct on ct.key = p.content_type
      left join script_loglines l on l.script_id = s.id
      left join users u on u.id = l.updated_by
      order by s.created_at desc, s.id desc`;
    return {
      scripts: rows.map((r) => ({
        id: r['id'], filename: r['filename'], pageCount: r['page_count'], sceneCount: r['scene_count'], createdAt: iso(r['created_at']),
        projectId: r['project_id'], projectTitle: r['project_title'], contentType: r['content_type'], contentLabel: r['content_label'],
        genre: r['genre'] ?? [], logline: r['logline'], loglineAt: iso(r['logline_at']), loglineBy: r['logline_by'],
      })),
    };
  }));

  /** The team's logline for a script; sent empty, it is removed. */
  app.put('/v1/scripts/:id/logline', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['logline']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([{ key: 'logline', column: 'logline', kind: 'text', max: 300 }], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [s] = await tx<{ id: string }[]>`select id from scripts where id = ${id}::uuid`;
    if (s === undefined) return reply.code(404).send({ error: 'script not found' });
    const logline = (read.values.get('logline') ?? null) as string | null;
    if (logline === null) await tx`delete from script_loglines where script_id = ${id}::uuid`;
    else await tx`insert into script_loglines (script_id, org_id, logline, updated_by) values (${id}::uuid, ${membership.orgId}::uuid, ${logline}, ${membership.userId}::uuid)
      on conflict (script_id) do update set logline = excluded.logline, updated_by = excluded.updated_by, updated_at = now()`;
    return { logline };
  }));

  /* ── Reports: one count per printable kind, from the rows each one prints ── */

  app.get('/v1/reports/counts', orgRoute(async ({ tx }) => {
    const [c] = await tx<Record<string, number>[]>`
      select (select count(*)::int from projects where archived_at is null) as productions, -- Prompt 16: archived are listed only under Archived
             (select count(*)::int from scripts) as scripts,
             (select count(*)::int from characters) as characters,
             (select count(*)::int from scenes) as scenes,
             (select count(*)::int from measurement_specifications) as measurement_specs,
             (select count(*)::int from costumes) as costumes,
             (select count(*)::int from purchase_orders) as purchase_orders,
             (select count(*)::int from sales_bills) as sales_bills,
             (select count(*)::int from tech_packs) as tech_packs,
             (select count(*)::int from style_quotes) as quotes,
             (select count(*)::int from wardrobe_spend where superseded_by is null and voided_reason is null) as vouchers`;
    return { counts: c ?? {} };
  }));

  /* ── Projects ── */

  app.get('/v1/projects/overview', orgRoute(async ({ tx }) => {
    const rows = await tx<Record<string, unknown>[]>`
      select p.id, p.title, p.status, p.director, p.content_type, ct.label as content_label, p.cover_storage_key,
             h.name as house_name,
             (select max(s.scene_count) from scripts s where s.project_id = p.id) as scenes,
             -- The production's characters, as its roster counts them: every row but a name only an earlier reading
             -- printed (cast/in-script.ts). Preview36's project cards draw "Characters · scenes"; one count here.
             (select count(*)::int from characters c where c.project_id = p.id and not ${leftBehind(tx)}) as characters,
             (select count(*)::int from scripts s where s.project_id = p.id) as scripts,
             (select array_agg(s.id::text order by s.id) from scripts s where s.project_id = p.id) as script_ids,
             -- 0148: the scenes the team estimated before a script — an estimate, never the parser's count.
             d.planned_scenes
      from projects p left join production_houses h on h.id = p.production_house_id left join content_types ct on ct.key = p.content_type
      left join project_details d on d.project_id = p.id
      where p.archived_at is null
      order by lower(p.title), p.id`;
    return {
      projects: rows.map((r) => ({
        id: r['id'], title: r['title'], status: r['status'], director: r['director'], contentType: r['content_type'], contentLabel: r['content_label'], houseName: r['house_name'],
        plannedScenes: r['planned_scenes'] ?? null,
        scenes: r['scenes'], characters: r['characters'], scripts: r['scripts'], scriptIds: r['script_ids'] ?? [],
        coverUrl: r['cover_storage_key'] === null ? null : storage.presignDownload(r['cover_storage_key'] as string).url,
      })),
    };
  }));

  app.patch('/v1/projects/:id/status', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const read = readFields([{ key: 'status', column: 'status', kind: 'enum', options: STATUSES, required: true }], (request.body ?? {}) as Record<string, unknown>, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const done = await tx`update projects set status = ${read.values.get('status') as string} where id = ${id}::uuid returning id`;
    if (done.length === 0) return reply.code(404).send({ error: 'project not found' });
    return { status: read.values.get('status') };
  }));

  app.put('/v1/projects/:id/cover', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const attached = await attachImage(tx, storage, membership.orgId, id, (request.body ?? {}) as Record<string, unknown>);
    if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
    await tx`update projects set cover_storage_key = ${attached.image.storageKey}, cover_sha256 = ${attached.image.sha256},
      cover_media_type = ${attached.image.mediaType}, cover_byte_size = ${attached.image.byteSize} where id = ${id}::uuid`;
    return { coverUrl: storage.presignDownload(attached.image.storageKey).url };
  }));

  /* ── Production Houses ── */

  app.get('/v1/production-houses/overview', orgRoute(async ({ tx }) => {
    const houses = await tx<Record<string, unknown>[]>`
      select h.id, h.name, h.city, h.founded_year,
             (select count(*)::int from projects p where p.production_house_id = h.id and p.archived_at is null) as productions,
             (select count(*)::int from projects p where p.production_house_id = h.id and p.status = 'wrapped' and p.archived_at is null) as wrapped
      from production_houses h order by lower(h.name), h.id`;
    const projects = await tx<{ id: string; title: string; production_house_id: string; status: string }[]>`
      select id, title, production_house_id, status from projects where production_house_id is not null and archived_at is null order by lower(title), id`;
    return {
      houses: houses.map((h) => ({
        id: h['id'], name: h['name'], city: h['city'], foundedYear: h['founded_year'], productions: h['productions'], wrapped: h['wrapped'],
        projects: projects.filter((p) => p.production_house_id === h['id']).map((p) => ({ id: p.id, title: p.title, status: p.status })),
      })),
    };
  }));

  app.patch('/v1/production-houses/:id/place', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'house id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['city', 'foundedYear']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([{ key: 'city', column: 'city', kind: 'text', max: 120 }, { key: 'foundedYear', column: 'founded_year', kind: 'int', min: 1880, max: 2100 }], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [c, v] of read.values) { vals.push(v); sets.push(`"${c}" = $${vals.length}`); }
    vals.push(id);
    const done = await tx.unsafe(`update production_houses set ${sets.join(', ')} where id = $${vals.length}::uuid returning id`, vals as never[]);
    if (done.length === 0) return reply.code(404).send({ error: 'house not found' });
    return { ok: true };
  }));

  /* ── Content Types and the Dashboard ── */

  app.get('/v1/content-types/counts', orgRoute(async ({ tx }) => {
    const rows = await tx<{ content_type: string; n: number }[]>`
      select content_type, count(*)::int as n from projects where content_type is not null and archived_at is null group by content_type order by content_type`;
    return { counts: Object.fromEntries(rows.map((r) => [r.content_type, r.n])) };
  }));

  app.get('/v1/dashboard/tiles', orgRoute(async ({ tx }) => {
    const [t] = await tx<{ active: number; scenes: number; vendors: number }[]>`
      select (select count(*)::int from projects where status <> 'wrapped' and archived_at is null) as active,
             (select coalesce(sum(m), 0)::int from (select max(scene_count) as m from scripts group by project_id) x) as scenes,
             (select count(*)::int from vendors where retired_at is null) as vendors`;
    const spend = await tx<{ currency: string; total: string }[]>`
      select currency, sum(amount_minor)::text as total from wardrobe_spend
      where superseded_by is null and voided_reason is null and date_trunc('month', incurred_on) = date_trunc('month', current_date)
      group by currency order by currency`;
    return { activeProductions: t?.active ?? 0, scenesParsed: t?.scenes ?? 0, vendors: t?.vendors ?? 0,
      spendThisMonth: spend.map((s) => ({ currency: s.currency, totalMinor: Number(s.total) })) };
  }));
}
