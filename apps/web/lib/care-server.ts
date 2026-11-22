/**
 * READING THE CARE DETAILS ON THE SERVER — Update 5, Prompt 12.
 *
 * `readCareState` is the chrome's read (PageShell, once per page, beside its
 * other reads): the details and how many training videos are published, or
 * `unread` when the API did not answer — a failed read is never shown as
 * "no details". `readPublicCare` is for a visitor with no session (a
 * signed-out /care): the API's `GET /v1/care/public`, which needs no token.
 */
import { API_BASE } from './api';
import { isCareContacts, type CareContacts, type CareState } from './care';
import { apiFetch, readSession } from './proxy';

export async function readCareState(): Promise<CareState> {
  const session = await readSession();
  if (session === null) return { status: 'off' };
  try {
    const r = await apiFetch<{ contacts?: unknown; trainingVideos?: unknown }>(session, '/v1/care');
    if (!r.ok || !isCareContacts(r.body.contacts) || typeof r.body.trainingVideos !== 'number') return { status: 'unread' };
    return { status: 'ready', contacts: r.body.contacts, trainingVideos: r.body.trainingVideos };
  } catch {
    return { status: 'unread' };
  }
}

/** The four details for anyone; null when they could not be read. */
export async function readPublicCare(): Promise<CareContacts | null> {
  try {
    const r = await fetch(`${API_BASE}/v1/care/public`, { cache: 'no-store' });
    if (!r.ok) return null;
    const body = await r.json() as { contacts?: unknown };
    return isCareContacts(body.contacts) ? body.contacts : null;
  } catch {
    return null;
  }
}
