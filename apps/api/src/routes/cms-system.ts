/**
 * SIR'S OVERVIEW AND SYSTEM PAGES (0172, 0173): Dashboard, Usage analytics,
 * Login geography, Projects and characters, Notepad usage, Storage and
 * images, AI usage, Activity log, Admin audit log, Settings.
 *
 *   GET  /v1/admin/cms/dashboard                     his tiles, charts, attention list, health, latest activity
 *   GET  /v1/admin/cms/analytics                     DAU/WAU/MAU, who uses what, hours, devices, cohorts, logins
 *   GET  /v1/admin/cms/logins?days=7|30|90           every sign-in, with its place (the person's own)
 *   GET  /v1/admin/cms/projects[/:id]                every production; one production's characters
 *   POST /v1/admin/cms/projects/:id/next-stage
 *   GET  /v1/admin/cms/notepad                       counts and sizes, never a note's words
 *   PUT  /v1/admin/cms/notepad/:userId/limit         {limit | null}
 *   GET  /v1/admin/cms/storage                       modules, studios, duplicates
 *   POST /v1/admin/cms/storage/:orgId/quota          {gb}
 *   POST /v1/admin/cms/storage/scan                  objects nothing in the database names (read-only)
 *   POST /v1/admin/cms/storage/clean                 delete those older than a day
 *   GET  /v1/admin/cms/ai                            requests, tokens, dollars, errors, heaviest people
 *   GET  /v1/admin/cms/activity?days=                what people did
 *   GET  /v1/admin/cms/audit                         every change made from the panel
 *   GET  /v1/admin/cms/settings                      switches, plans, integrations, backups
 *   PUT  /v1/admin/cms/switches/:key                 {on}
 *   POST /v1/admin/cms/backups                       Back up now (the backup service runs it within a minute)
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { FEATURE_KEYS, FEATURE_NAMES, featureChain, isFeatureKey } from '../admin/features.js';
import type { Presence } from '../admin/connections.js';
import { entryOf, namesOf, readCatalogue } from '../billing/catalogue.js';
import { PLANS, STARTER_LIMITS, creditsOf, isPaidPlan } from '../billing/plans.js';
import { FEATURE_NAMES as CMS_FEATURES } from '../cms/features.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { cms, cmsJson, isReply } from './cms.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The prefixes the app writes objects under; the scan reads only these. */
const SCANNED = ['orgs/', 'kyc/', 'cms/'];
const DAY_MS = 86_400_000;

/**
 * What each plan allows, from the plans themselves (billing/plans.ts), and its name and monthly price from the
 * catalogue (0192); Starter is free with its own limits; a student studio has Studio's allowance and pays nothing.
 * A null limit is one the plan does not set ("No limit"), except on Enterprise, whose limits are agreed per studio.
 */
async function planFacts(tx: OrgTx): Promise<{ key: string; name: string; agreed: boolean; storageGb: number | null; generations: number | null; credits: number | null; seats: number | null; scripts: number | null; productions: number | null; priceInr: number | null }[]> {
  const catalogue = await readCatalogue(tx);
  const names = namesOf(catalogue);
  return (['starter', 'plus', 'gold', 'platinum', 'student', 'enterprise'] as const).map((key) => {
    const limits = key === 'enterprise' ? null : key === 'starter' ? STARTER_LIMITS : PLANS[key === 'student' ? 'plus' : key].limits;
    const price = isPaidPlan(key) ? entryOf(catalogue, key).monthlyMinor / 100 : null;
    return { key, name: names[key], agreed: limits === null, storageGb: limits?.storageGb ?? null, generations: limits?.generations ?? null,
      credits: limits === null ? null : creditsOf(limits), seats: limits?.seats ?? null,
      scripts: limits?.scripts ?? null, productions: limits?.productions ?? null, priceInr: key === 'student' || key === 'starter' ? 0 : price };
  });
}

export function registerCmsSystem(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: { storage: Storage; presence: Presence; backupAtUtc: string | null }): void {
  app.get('/v1/admin/cms/dashboard', orgRoute(async ({ tx, request, reply }) => {
    const v = await cms(tx, request, reply, async (sp) => {
      const [d] = await sp<{ v: Record<string, unknown> }[]>`select app.cms_dashboard() as v`;
      const [c] = await sp<{ v: Record<string, number> }[]>`select app.cms_counts() as v`;
      return { ...(d?.v ?? {}), counts: c?.v ?? {}, plans: await planFacts(sp) };
    });
    return v;
  }));

  app.get('/v1/admin/cms/analytics', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<Record<string, unknown>>(tx, request, reply, (sp) => sp`select app.cms_analytics() as v`);
    return isReply(v) ? v : { ...v, features: CMS_FEATURES };
  }));

  app.get('/v1/admin/cms/logins', orgRoute(async ({ tx, request, reply }) => {
    const days = Number((request.query as Record<string, unknown>)['days'] ?? 30);
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_logins(${Number.isInteger(days) ? days : 30}) as v`);
    return isReply(v) ? v : { logins: v };
  }));

  app.get('/v1/admin/cms/projects', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_projects() as v`);
    return isReply(v) ? v : { projects: v };
  }));

  app.get('/v1/admin/cms/projects/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such production.' });
    return cmsJson(tx, request, reply, (sp) => sp`select app.cms_project(${id}::uuid) as v`);
  }));

  app.post('/v1/admin/cms/projects/:id/next-stage', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such production.' });
    const v = await cmsJson<string>(tx, request, reply, (sp) => sp`select app.cms_project_next_stage(${id}::uuid) as v`);
    return isReply(v) ? v : { status: v };
  }));

  app.get('/v1/admin/cms/notepad', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_notepad() as v`)));

  app.put('/v1/admin/cms/notepad/:userId/limit', orgRoute(async ({ tx, request, reply }) => {
    const { userId } = request.params as { userId: string };
    if (!UUID.test(userId)) return reply.code(404).send({ error: 'There is no such person.' });
    const limit = (request.body as { limit?: unknown } | null)?.limit;
    if (limit !== null && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 0 || limit > 100000)) {
      return reply.code(400).send({ error: 'A limit is a whole number of notes, or none.' });
    }
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_set_notes_limit(${userId}::uuid, ${limit})`);
    return isReply(done) ? done : { limit };
  }));

  app.get('/v1/admin/cms/storage', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<Record<string, unknown>>(tx, request, reply, (sp) => sp`select app.cms_storage() as v`);
    return isReply(v) ? v : { ...v, plans: await planFacts(tx), canScan: options.storage.list !== undefined };
  }));

  app.post('/v1/admin/cms/storage/:orgId/quota', orgRoute(async ({ tx, request, reply }) => {
    const { orgId } = request.params as { orgId: string };
    if (!UUID.test(orgId)) return reply.code(404).send({ error: 'There is no such studio.' });
    const gb = (request.body as { gb?: unknown } | null)?.gb;
    if (typeof gb !== 'number' || !Number.isInteger(gb) || gb < 0 || gb > 10000) return reply.code(400).send({ error: 'Extra storage is a whole number of GB, 0 to 10,000.' });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_set_extra_storage(${orgId}::uuid, ${gb})`);
    return isReply(done) ? done : { extraGb: gb };
  }));

  /** Objects under the app's prefixes that no column in the database names. */
  const orphans = async (sp: OrgTx, olderThanMs: number): Promise<{ key: string; size: number }[]> => {
    const list = options.storage.list;
    if (list === undefined) throw Object.assign(new Error('This storage cannot be listed, so it cannot be scanned.'), { code: '22023' });
    const found: { key: string; size: number }[] = [];
    for (const prefix of SCANNED) {
      const known = new Set((await sp<{ k: string }[]>`select k from app.cms_known_keys(${prefix}) k`).map((r) => r.k));
      let token: string | undefined;
      for (let page = 0; page < 200; page += 1) {
        const got = await list.call(options.storage, prefix, token);
        const cutoff = Date.now() - olderThanMs;
        for (const o of got.keys) if (!known.has(o.key) && (olderThanMs === 0 || (o.modified !== null && Date.parse(o.modified) < cutoff))) found.push(o);
        if (got.next === null) break;
        token = got.next;
      }
    }
    return found;
  };

  app.post('/v1/admin/cms/storage/scan', orgRoute(async ({ tx, request, reply }) => {
    const done = await cms(tx, request, reply, async (sp) => {
      const found = await orphans(sp, 0);
      await sp`select app.cms_record('Storage', 'storage.scan', 'storage', 'orphans', ${JSON.stringify({ orphans: found.length })}::text::jsonb)`;
      return { orphans: found.length, bytes: found.reduce((n, o) => n + o.size, 0), sample: found.slice(0, 20).map((o) => o.key) };
    });
    return done;
  }));

  app.post('/v1/admin/cms/storage/clean', orgRoute(async ({ tx, request, reply }) => {
    const done = await cms(tx, request, reply, async (sp) => {
      const found = await orphans(sp, DAY_MS);
      // An object written in the last day may belong to an upload still being confirmed: `orphans` left those for the next clean.
      let removed = 0, bytes = 0;
      for (const o of found) {
        await options.storage.delete(o.key);
        removed += 1; bytes += o.size;
      }
      await sp`select app.cms_record('Storage', 'storage.clean', 'storage', 'orphans', ${JSON.stringify({ removed, bytes })}::text::jsonb)`;
      return { removed, bytes };
    });
    return done;
  }));

  app.get('/v1/admin/cms/ai', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<Record<string, unknown>>(tx, request, reply, (sp) => sp`select app.cms_ai() as v`);
    return isReply(v) ? v : { ...v, plans: await planFacts(tx) };
  }));

  app.get('/v1/admin/cms/activity', orgRoute(async ({ tx, request, reply }) => {
    const days = Number((request.query as Record<string, unknown>)['days'] ?? 7);
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_activity(${Number.isInteger(days) ? days : 7}) as v`);
    return isReply(v) ? v : { events: v };
  }));

  app.get('/v1/admin/cms/audit', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<unknown[]>(tx, request, reply, (sp) => sp`select app.cms_audit_list() as v`);
    return isReply(v) ? v : { entries: v };
  }));

  app.get('/v1/admin/cms/settings', orgRoute(async ({ tx, request, reply }) => {
    const v = await cms(tx, request, reply, async (sp) => {
      await sp`select app.require_cms('Settings')`;
      const feats = await sp<{ key: string; value: boolean }[]>`select key, value from app.features()`;
      const [approval] = await sp<{ v: boolean }[]>`select app.signups_need_approval() as v`;
      const [counts] = await sp<{ v: Record<string, number> }[]>`select app.cms_plan_counts() as v`;
      const [backups] = await sp<{ v: unknown }[]>`select app.admin_backups() as v`;
      const [asked] = await sp<{ v: string | null }[]>`select value #>> '{}' as v from platform_settings where key = 'backup.requestedAt'`;
      const [health] = await sp<{ v: unknown }[]>`select app.admin_health() as v`;
      const on: Record<string, boolean> = Object.fromEntries(feats.map((r) => [r.key, r.value]));
      return {
        switches: [
          ...FEATURE_KEYS.map((k) => {
            // A switch under another (AI pictures from mood-board notes, under AI pictures) is not live while the one above is off.
            const above = featureChain(k).slice(0, -1).find((p) => on[p] === false);
            return { key: k, name: FEATURE_NAMES[k], on: on[k] !== false, waitsFor: above === undefined ? null : FEATURE_NAMES[above] };
          }),
          { key: 'signupApproval', name: 'New sign-ups wait for approval', on: approval?.v === true, waitsFor: null },
        ],
        plans: (await planFacts(sp)).map((p) => ({ ...p, people: counts?.v?.[p.key] ?? 0 })),
        presence: options.presence,
        health: health?.v ?? null,
        backups: backups?.v ?? [], backupRequestedAt: asked?.v ?? null, backupAtUtc: options.backupAtUtc,
      };
    });
    return v;
  }));

  app.put('/v1/admin/cms/switches/:key', orgRoute(async ({ tx, request, reply }) => {
    const { key } = request.params as { key: string };
    const on = (request.body as { on?: unknown } | null)?.on;
    if (typeof on !== 'boolean') return reply.code(400).send({ error: 'Say on or off.' });
    const setting = key === 'signupApproval' ? 'signups.needApproval' : isFeatureKey(key) ? `feature.${key}` : null;
    if (setting === null) return reply.code(404).send({ error: 'There is no such switch.' });
    const done = await cms(tx, request, reply, async (sp) => {
      await sp`select app.require_cms('Settings')`;
      await sp`select app.set_platform_setting(${setting}, ${JSON.stringify(on)}::text::jsonb, ${null})`;
      return true;
    });
    return isReply(done) ? done : { key, on };
  }));

  app.post('/v1/admin/cms/backups', orgRoute(async ({ tx, request, reply }) => {
    const v = await cmsJson<string>(tx, request, reply, (sp) => sp`select app.cms_request_backup() as v`);
    return isReply(v) ? v : { requestedAt: v };
  }));
}
