/**
 * What sir's 7 December Send proposal page reads, in the shapes the API
 * answers (routes/proposal-editor.ts, routes/production-records.ts), and the
 * words it says about where a proposal stands. Shared by the server page and
 * its client components.
 */

export type StudioTab = 'prep' | 'tpl' | 'send' | 'drf';
export const STUDIO_TABS: readonly StudioTab[] = ['prep', 'tpl', 'send', 'drf'];

export function tabOf(v: string | undefined): StudioTab {
  return (STUDIO_TABS as readonly string[]).includes(v ?? '') ? (v as StudioTab) : 'prep';
}

/** A production's proposal as GET /v1/projects/:id/records/proposal answers it. */
export interface KeptProposal {
  status: string;
  sentOn: string;
  intro: string;
  timeline: { id: string; when: string; what: string; detail: string }[];
  title: string | null;
  templateKey: string | null;
  body: string[] | null;
  bodySavedAt: string | null;
  watermark: string | null;
  signingChecks: string[];
  sending: { mailId: string; state: string; error: string | null } | null;
}

/** One proposal of the studio, as GET /v1/proposals/list answers it. */
export interface ProposalRow {
  projectId: string;
  projectTitle: string;
  houseName: string | null;
  status: string;
  sending: boolean;
  sentAt: string | null;
  decidedAt: string | null;
  viewedAt: string | null;
  updatedAt: string;
  title: string | null;
  templateKey: string | null;
  pages: number | null;
  bodySavedAt: string | null;
  /** 0200: how many times the house pressed "Print or save as PDF" on it (sir's "downloaded"). */
  downloads: number;
}

/** The production whose proposal is open in the editor. */
export interface OpenProduction {
  id: string;
  title: string;
  contentType: string | null;
  houseName: string | null;
}

export const dayWords = (iso: string | null): string => (iso === null ? '' : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }));

/** Where a proposal stands, in words. */
export function standingWords(r: Pick<ProposalRow, 'status' | 'sending' | 'sentAt' | 'decidedAt' | 'viewedAt'>): string {
  if (r.status === 'accepted') return `Accepted ${dayWords(r.decidedAt)}`;
  if (r.status === 'declined') return `Declined ${dayWords(r.decidedAt)}`;
  if (r.status === 'sent') return r.viewedAt === null ? `Sent ${dayWords(r.sentAt)} · not opened yet` : `Sent ${dayWords(r.sentAt)} · opened ${dayWords(r.viewedAt)}`;
  return r.sending ? 'Being sent' : 'Draft';
}

/** The title a proposal shows: its own, or the production's with his "· costume proposal". */
export const proposalTitle = (r: Pick<ProposalRow, 'title' | 'projectTitle'>): string => r.title ?? `${r.projectTitle} · costume proposal`;
