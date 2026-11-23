/**
 * THE CARE DETAILS, FOR EVERY PAGE AND FOR THE PLATFORM'S ADMINISTRATORS —
 * Update 5, Prompt 12 (D19, D39; 0129).
 *
 *   GET /v1/care                   the four details and how many training videos are published,
 *                                  for every signed-in member (the care strip, the popover, the
 *                                  sidebar's line, /care)
 *   GET /v1/care/public            the four details with no session (a signed-out /care; the
 *                                  sign-in page's help, Prompt 18) — through app.public_care,
 *                                  which returns these four keys by name and nothing else
 *   GET /v1/admin/care             the four, with when each was last set (platform administrators)
 *   PUT /v1/admin/care/:key        {value} — one detail; the phone alone may be cleared (null)
 *
 * Writes go through 0133's reasoned `app.set_platform_setting` (Prompt 16:
 * a `reason` with every change, kept in `admin_audit`); the database's CHECKs
 * (0129) refuse a bad value again by name. The company's details and the
 * policies are Prompt 11's routes (admin-plans.ts), on the same settings table.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { CARE_KEYS, contactsFrom, isCareKey, readCareValue, type CareContacts } from '../care/settings.js';
import { REASON_REQUIRED, readReason } from '../admin/reason.js';

/** Run a SECURITY DEFINER call in a savepoint, its refusals mapped to statuses (as research.ts does). */
export async function viaCareFunction<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    const status = e.code === '42501' ? 403 : e.code === 'P0002' ? 404 : e.code === '23514' || e.code === '22023' ? 400 : 0;
    if (status === 0) throw error;
    return reply.code(status).send({ error: e.message ?? 'refused' });
  }
}

/** The four details, read under the member's organisation context (0128's read policy). */
export async function readCare(tx: OrgTx): Promise<CareContacts> {
  const rows = await tx<{ key: string; value: unknown }[]>`select key, value from platform_settings where key = any(${[...CARE_KEYS]}::text[])`;
  return contactsFrom(rows);
}

export function registerCareSettings(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql): void {
  app.get('/v1/care', orgRoute(async ({ tx }) => {
    const contacts = await readCare(tx);
    // The policy shows a member published videos only.
    const [n] = await tx<{ n: number }[]>`select count(*)::int as n from training_videos`;
    return { contacts, trainingVideos: n?.n ?? 0 };
  }));

  /*
   * NO SESSION: isPublicAuthPath lets this one GET through. It reads only
   * through app.public_care (SECURITY DEFINER, the four care keys by name), so
   * a request with no organisation reaches no table.
   */
  app.get('/v1/care/public', async (_request: FastifyRequest, reply: FastifyReply) => {
    const rows = await sql<{ key: string; value: unknown }[]>`select key, value from app.public_care()`;
    return reply.header('cache-control', 'no-store').send({ contacts: contactsFrom(rows) });
  });

  app.get('/v1/admin/care', orgRoute(async ({ tx, reply }) => {
    const done = await viaCareFunction(tx, reply, async (sp) => {
      await sp`select app.require_care_admin()`;
      return sp<{ key: string; value: unknown; updated_at: Date }[]>`
        select key, value, updated_at from platform_settings where key = any(${[...CARE_KEYS]}::text[])`;
    });
    if (!Array.isArray(done)) return done;
    const contacts = contactsFrom(done);
    const at = new Map(done.map((r) => [r.key, new Date(r.updated_at).toISOString()]));
    return { contacts, updatedAt: Object.fromEntries(CARE_KEYS.map((k) => [k, at.get(k) ?? null])) };
  }));

  app.put('/v1/admin/care/:key', orgRoute(async ({ tx, request, reply }) => {
    const { key } = request.params as { key: string };
    const allowed = await viaCareFunction(tx, reply, async (sp) => { await sp`select app.require_care_admin()`; return 'ok' as const; });
    if (allowed !== 'ok') return allowed;
    if (!isCareKey(key)) return reply.code(404).send({ error: 'There is no such setting.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const body = (request.body ?? {}) as Record<string, unknown>;
    if (typeof body !== 'object' || Array.isArray(body)) return reply.code(400).send({ error: 'Send {"value": …}.' });
    const unknown = Object.keys(body).filter((k) => k !== 'value' && k !== 'reason');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    if (!('value' in body)) return reply.code(400).send({ error: 'Send {"value": …}.' });
    const read = readCareValue(key, body['value']);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    /*
     * Encoded ONCE, by the driver: `json()` types the parameter as jsonb and
     * serialises it. A string already passed through JSON.stringify is
     * encoded twice — the stored value then carries its own quotes, which is
     * how the first version of this route stored `"\"a@b.c\""`. A cleared
     * phone is SQL NULL, never a JSON null (0129 refuses one).
     */
    const value = read.value;
    const done = await viaCareFunction(tx, reply, async (sp) => {
      if (value === null) await sp`select app.set_platform_setting(${key}, null, ${reason})`;
      else await sp`select app.set_platform_setting(${key}, ${sp.json(value)}, ${reason})`;
      return 'ok' as const;
    });
    if (done !== 'ok') return done;
    return { key, value: read.value, contacts: await readCare(tx) };
  }));
}
