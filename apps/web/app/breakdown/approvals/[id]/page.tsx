/**
 * ONE VERSION OF THE COSTUME BREAKDOWN, AS IT WAS SENT FOR APPROVAL (0233).
 *
 * Sir, 18 December 2026: the analysis must come out as a document, be saved,
 * and go to the director for approval. This is that document: a print surface
 * on the studio's letterhead (no sidebar; "Print or save as PDF" is the export),
 * which the director opens from the bell, the mail or Needs you, and which the
 * costume team opens from Scene Studio and the production's Scenes tab.
 *
 * ── WHAT IT PRINTS IS FROZEN ──
 *
 * The version as it was sent — the same rows, by the same code, as the Master
 * Costume Breakdown (`components/breakdown/BreakdownSheet.tsx`) — read from the
 * stored document, never rebuilt from today's script. So what was approved is
 * what is printed, after any re-parse or edit. The document itself is
 * `components/breakdown/ApprovalDocument.tsx`, which a director's link
 * (`/breakdown/approvals/link/<token>`) prints too.
 *
 * ── WHO MAY OPEN IT ──
 *
 * Decided by the API alone (`GET /v1/portal/breakdown-approvals/:id`): the
 * studio's members, the production's director or producer, and the people it
 * was sent to. Anybody else gets the same words as for an address that holds
 * nothing.
 */
import type { Metadata } from 'next';
import Link from 'next/link';

import { hrefFor } from '../../../../lib/entities';
import { apiFetch, readSession, unreadable } from '../../../../lib/proxy';
import { readDocument, type OneVersion } from '../../../../lib/breakdown-approval';
import { ApprovalDocument } from '../../../../components/breakdown/ApprovalDocument';
import { NoSessionPrint } from '../../../../components/StatePanels';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'CostumeAI — Costume breakdown for approval' };

const NOT_HERE = 'No breakdown version here, or not one you can open.';

function Refusal({ testid, children }: { testid: string; children: React.ReactNode }): React.ReactElement {
  return (
    <main className="print-sheet">
      <p data-testid={testid}>{children}</p>
      <p className="no-print"><Link className="link" href="/">Back to the studio</Link></p>
    </main>
  );
}

export default async function BreakdownApprovalPage({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const session = await readSession();
  // The director arrives from a mailed link, often signed out: the refusal links to the way in and back.
  if (session === null) return <NoSessionPrint what="this breakdown" next={`/breakdown/approvals/${encodeURIComponent(id)}`} />;

  let read: { ok: boolean; status: number; body: unknown };
  try {
    read = await apiFetch<unknown>(session, `/v1/portal/breakdown-approvals/${encodeURIComponent(id)}`);
  } catch {
    return <Refusal testid="approval-unreachable">The breakdown could not be read, so nothing is printed. Reload to try again.</Refusal>;
  }
  if (!read.ok) {
    // A failed read is not an absent version: one goes in a binder, the other is a reload.
    if (unreadable(read)) return <Refusal testid="approval-unreachable">The breakdown could not be read, so nothing is printed. Reload to try again.</Refusal>;
    return <Refusal testid="approval-missing">{NOT_HERE}</Refusal>;
  }
  const one = read.body as OneVersion;
  const doc = readDocument(one.document);
  if (doc === null) {
    return (
      <Refusal testid="approval-format">
        This version was saved in a format this page does not print, so nothing is printed rather than part of it.
      </Refusal>
    );
  }
  const back = one.viewer === 'studio'
    ? (
      <>
        <Link className="link" href="/scene">← Scene Studio</Link>
        {' · '}
        <Link className="link" href={hrefFor('production', one.summary.projectId, { view: 'scenes', hash: 'breakdown-approvals' })}>Every version of this production</Link>
      </>
    )
    : <Link className="link" href="/portal/reviews">← Breakdowns for your approval</Link>;

  return (
    <ApprovalDocument
      one={one}
      doc={doc}
      nav={back}
      newerHref={one.summary.newer === null ? null : `/breakdown/approvals/${one.summary.newer.id}`}
      pdfHref={`/api/breakdown-approval-pdf/${encodeURIComponent(one.summary.id)}`}
    />
  );
}
