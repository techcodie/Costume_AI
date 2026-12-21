/**
 * WHAT A PERSON GIVES SIR'S CMS ABOUT THEMSELVES (0165), and nothing about anybody else:
 *
 *   GET  /v1/me/place     their phone, country, state and city; their short name and when their password was set (0181)
 *   PUT  /v1/me/place     {phone, country, state, city, callName?}: callName left out is left as it is
 *   GET  /v1/me/kyc         their KYC state and which documents are in
 *   POST /v1/me/kyc         {kind: 'aadhaar' | 'pan', dataUrl}: one picture or PDF, 5 MB at most
 *   POST /v1/events/page    {path}: a page they opened, for his Usage analytics
 *
 * A KYC document is stored under the person's own key (kyc/<user>/<sha256>)
 * and read back only by an admin, through a link that lasts minutes and is
 * written in the audit log (routes/cms-people.ts).
 */
import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { deviceOf } from '../cms/device.js';
import { featureOf } from '../cms/features.js';
import { pagePathForEvents } from '../log-redact.js';
import type { Storage } from '../storage.js';

const KINDS = new Set(['aadhaar', 'pan']);
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
export const KYC_MAX_BYTES = 5 * 1024 * 1024;
const PHONE = /^\+?[0-9][0-9 ()-]{5,22}$/;
/** 0181 · sir's "What should we call you?": 60 characters at most (users_call_name_usable). */
export const CALL_NAME_MAX = 60;
export const CALL_NAME_REFUSED = `What we call you is ${CALL_NAME_MAX} characters at most.`;

const place = (v: unknown): string | null | undefined => {
  if (v === undefined) return undefined;
  if (v === null || (typeof v === 'string' && v.trim() === '')) return null;
  return typeof v === 'string' && v.trim().length <= 80 ? v.trim() : undefined;
};

export function registerMeCms(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  app.get('/v1/me/place', orgRoute(async ({ tx }) => (await tx<{ v: unknown }[]>`select app.me_profile() as v`)[0]?.v ?? {}));

  app.put('/v1/me/place', orgRoute(async ({ tx, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const phone = place(b['phone']);
    if (phone === undefined || (phone !== null && !PHONE.test(phone))) return reply.code(400).send({ error: 'Write the phone number with digits, and a + for the country code.' });
    const country = place(b['country']), state = place(b['state']), city = place(b['city']);
    if (country === undefined || state === undefined || city === undefined) return reply.code(400).send({ error: 'Country, state and city are 80 characters at most.' });
    const raw = b['callName'];
    const call = raw === undefined ? undefined : raw === null ? null : typeof raw === 'string' && raw.trim().length <= CALL_NAME_MAX ? raw.trim() : false;
    if (call === false) return reply.code(400).send({ error: CALL_NAME_REFUSED });
    await tx`select app.me_set_profile(${phone}, ${country}, ${state}, ${city})`;
    // Blank or null clears it (the full name is used again); left out, it is not touched.
    if (call !== undefined) await tx`select app.me_set_call_name(${call})`;
    return { saved: true };
  }));

  app.get('/v1/me/kyc', orgRoute(async ({ tx }) => (await tx<{ v: unknown }[]>`select app.kyc_mine() as v`)[0]?.v ?? {}));

  app.post('/v1/me/kyc', { bodyLimit: Math.ceil(KYC_MAX_BYTES * 1.4) + 1024 }, orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const kind = b['kind'];
    if (typeof kind !== 'string' || !KINDS.has(kind)) return reply.code(400).send({ error: 'Say whether this is the Aadhaar or the PAN card.' });
    const m = typeof b['dataUrl'] === 'string' ? /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(b['dataUrl']) : null;
    const type = m?.[1] ?? '';
    if (m === null || !TYPES.has(type)) return reply.code(400).send({ error: 'Upload a JPG, PNG, WebP or PDF.' });
    const bytes = Buffer.from(m[2] ?? '', 'base64');
    if (bytes.length === 0 || bytes.length > KYC_MAX_BYTES) return reply.code(400).send({ error: 'A document is 5 MB at most.' });
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = `kyc/${membership.userId}/${sha}`;
    await storage.put(key, new Uint8Array(bytes), type);
    const [row] = await tx<{ old: string | null }[]>`select app.kyc_submit(${kind}, ${key}, ${sha}, ${bytes.length}, ${type}) as old`;
    if (row?.old != null) await storage.delete(row.old).catch(() => undefined);
    return reply.code(201).send({ kind, status: 'pending' });
  }));

  app.post('/v1/events/page', orgRoute(async ({ tx, request, reply }) => {
    const raw = (request.body as { path?: unknown } | null)?.path;
    if (typeof raw !== 'string' || !raw.startsWith('/') || raw.length > 400) return reply.code(400).send({ error: 'Send the page’s path.' });
    const [pathname = '/'] = raw.split('#');
    const bare = pathname.split('?')[0] ?? '/';
    // The CMS itself, the API and the sign-in pages are not features anyone uses.
    if (bare.startsWith('/admin') || bare.startsWith('/api') || bare === '/sign-in' || bare === '/sign-up') return { recorded: false };
    const module = featureOf(pathname);
    // The path without its query: a query can carry what somebody typed. Design mapping keeps its one word. A page
    // whose path is a credential (an invitation, a reset, a join link, a director's link) is kept without it.
    const stored = module === 'Design mapping' ? '/scene-research?mod=design' : pagePathForEvents(bare).slice(0, 200);
    // A page no feature claims is "Other" in the module column; its action reads "Opened a page", not "Opened Other".
    const action = module === 'Other' ? 'Opened a page' : `Opened ${module}`;
    const [row] = await tx<{ v: boolean }[]>`select app.record_user_event(${module}, ${action}, ${null}, ${stored}, 'info', ${request.ip ?? ''}, ${deviceOf(request.headers['user-agent'])}, ${null}) as v`;
    return { recorded: row?.v === true, module };
  }));
}
