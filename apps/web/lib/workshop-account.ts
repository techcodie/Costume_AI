/**
 * A TAILOR'S OWN ACCOUNT AND ITS WORKSHOP'S DESK, web side (D34) — preview36
 * completion, 23 November 2026.
 *
 * A tailor signed in to their own account keeps the desk a studio's link
 * opens, once (POST /v1/me/workshop-desks); afterwards their account opens it
 * (POST /v1/me/workshop-desks/:linkId/open), which answers with the same kind
 * of token the link gives. That token goes in the desk's own cookie,
 * `costume_tailor`, set exactly as the link's way in sets it
 * (app/api/tailor-enter), and the whole desk at /tailor works unchanged.
 */
import type { NextResponse } from 'next/server';

import type { Session } from './api';
import { apiFetch } from './proxy';
import { TAILOR_COOKIE } from './tailor-session';

export interface KeptDesk { linkId: string; studio: string; workshop: string; keptSince: string }

/** A desk address `next` may name: a /tailor page, never this page itself and never another site. */
export function deskNext(raw: string | null | undefined): string {
  return typeof raw === 'string' && /^\/tailor(?:\/[A-Za-z0-9-]+)*$/.test(raw) && !raw.startsWith('/tailor/open') ? raw : '/tailor';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Open a desk the account keeps; on success the desk's cookie is set on `response`. */
export async function openKeptDesk(session: Session, linkId: string, forwardedProto: string | null, response: () => NextResponse): Promise<NextResponse | { error: string; status: number }> {
  if (!UUID.test(linkId)) return { error: 'No desk kept on your account has that address.', status: 404 };
  const r = await apiFetch<{ token?: string; expiresInSeconds?: number; secure?: boolean; error?: string }>(
    session, `/v1/me/workshop-desks/${encodeURIComponent(linkId)}/open`,
    { method: 'POST', body: '{}', headers: forwardedProto === null ? {} : { 'x-forwarded-proto': forwardedProto } },
  ).catch(() => null);
  if (r === null) return { error: 'The desk could not be reached. Nothing changed — try again.', status: 503 };
  const answer = r.body ?? {};
  if (!r.ok || typeof answer.token !== 'string') return { error: answer.error ?? 'This desk could not be opened.', status: r.status };
  const out = response();
  out.cookies.set(TAILOR_COOKIE, answer.token, {
    httpOnly: true, sameSite: 'strict', path: '/',
    maxAge: typeof answer.expiresInSeconds === 'number' ? answer.expiresInSeconds : 2 * 60 * 60,
    secure: answer.secure === true,
  });
  return out;
}
