/**
 * The proposal as it was sent, as the production house reads it
 * (`GET /v1/portal/house/:projectId/proposal`). The mail's "Open the proposal"
 * link opens /projects/:id/proposal/print; the studio's own reads refuse a
 * house's guest token, so that page asks this instead when the caller is the
 * production's house. Server-side only: it reads the session.
 */
import type { Session } from './api';
import { apiFetch } from './proxy';

export interface HouseProposalDoc {
  project: { id: string; title: string; house: string | null };
  studio: string | null;
  status: 'sent' | 'accepted' | 'declined';
  /** The day it was sent, YYYY-MM-DD. */
  sentOn: string;
  title: string | null;
  /** The pages as edited in Send proposal; null when it was sent from the records instead. */
  body: string[] | null;
  watermark: string | null;
  intro: string | null;
  refs: string[];
  /** References picked when it was sent whose picture has since left its board. */
  refsGone: number;
  timeline: { when: string; what: string; detail: string }[];
  /** Pictures the pages or references name; `url` null when the file is no longer stored. */
  images: { id: string; url: string | null; label: string }[];
}

export async function loadHouseProposal(session: Session, projectId: string): Promise<HouseProposalDoc | null> {
  try {
    const r = await apiFetch<HouseProposalDoc>(session, `/v1/portal/house/${encodeURIComponent(projectId)}/proposal`);
    return r.ok ? r.body : null;
  } catch {
    return null;
  }
}
