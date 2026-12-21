/**
 * /breakdown/approvals/link/<token> — ONE VERSION OF THE BREAKDOWN, OPENED BY
 * A DIRECTOR WHO HAS NO ACCOUNT HERE (0233).
 *
 * The costume team sends the version as a link, to a named director at an
 * address. The link is the whole credential: no session is read or needed, and
 * what it opens is chosen by the server from the link alone — this version, its
 * decisions and what changed since the version before, and nothing else. The
 * director prints it, or approves it, or asks for changes, as the person named
 * on the link.
 *
 * The secret is in the address, so the page sends no referrer (the workshop
 * link's page does the same) and asks not to be indexed. It links nowhere a
 * session would be needed: a newer version is named, never linked, because
 * this link does not open it.
 *
 * Rendering this page does not tell the costume team the link was opened: a
 * chat app previewing the pasted link renders it too. The page says so itself,
 * from the browser, once the document is on screen (ReportLinkOpened). Whether
 * that browser is the team's own is decided by the report's route, not here:
 * the session cookies are sameSite strict, so a link clicked in webmail or a
 * chat site renders this page without them, and only the report carries them.
 * The note below is a courtesy for the same-site case and decides nothing.
 */
import type { Metadata } from 'next';
import { cookies } from 'next/headers';

import { API_BASE, SESSION_COOKIE } from '../../../../../lib/api';
import { utcDateTime } from '../../../../../lib/format';
import { readDocument, teamHoldsLink, type OneVersion } from '../../../../../lib/breakdown-approval';
import { ApprovalDocument } from '../../../../../components/breakdown/ApprovalDocument';
import { ReportLinkOpened } from '../../../../../components/breakdown/ReportLinkOpened';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'CostumeAI — Costume breakdown for approval',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

/** The API's own words for a link nobody holds; every malformed, unknown or foreign token gets these. */
const NOT_HERE = 'No breakdown version here, or not one you can open.';

/**
 * Whether the cookies sent WITH THIS RENDER are a session for the studio that made the link. Only the on-page note
 * reads it: a page reached cross-site renders without the Strict cookies, so false here proves nothing, and the
 * opening is decided by the report's route (app/api/breakdown-links/[token]/opened), which does receive them.
 */
async function renderedForTheTeam(token: string): Promise<boolean> {
  const jar = await cookies();
  return teamHoldsLink({ token: jar.get(SESSION_COOKIE.token)?.value, org: jar.get(SESSION_COOKIE.org)?.value }, token);
}

function Refusal({ testid, children }: { testid: string; children: React.ReactNode }): React.ReactElement {
  return (
    <main className="print-sheet">
      <p data-testid={testid}>{children}</p>
    </main>
  );
}

export default async function BreakdownLinkPage({ params }: { params: Promise<{ token: string }> }): Promise<React.ReactElement> {
  const { token } = await params;
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/v1/breakdown-links/${encodeURIComponent(token)}`, { cache: 'no-store' });
  } catch {
    return <Refusal testid="approval-unreachable">The breakdown could not be read, so nothing is printed. Reload to try again.</Refusal>;
  }
  const body = (await response.json().catch(() => null)) as (OneVersion & { error?: unknown }) | null;
  if (response.status === 404) {
    return <Refusal testid="approval-link-unknown">{NOT_HERE} If the costume team sent you this link, ask them for a new one.</Refusal>;
  }
  // Expired, or withdrawn by the costume team: the API's own words say which.
  if (response.status === 410) {
    return (
      <Refusal testid="approval-link-closed">
        {typeof body?.error === 'string' ? body.error : 'This link no longer opens the breakdown. Ask the costume team for a new one.'}
      </Refusal>
    );
  }
  // A failed read is not an absent version: it is a reload, and it says so.
  if (!response.ok || body === null) {
    return <Refusal testid="approval-unreachable">The breakdown could not be read, so nothing is printed. Reload to try again.</Refusal>;
  }
  const doc = readDocument(body.document);
  if (doc === null) {
    return (
      <Refusal testid="approval-format">
        This version was saved in a format this page does not print, so nothing is printed rather than part of it.
      </Refusal>
    );
  }
  const team = await renderedForTheTeam(token);
  const nav = body.link === undefined ? null : (
    <>
      <span data-testid="approval-link-note">
        Sent to {body.link.name} by link: it opens version {body.summary.version} of this breakdown only, and works until {utcDateTime(body.link.expiresAt)}.
      </span>
      {team ? (
        <span data-testid="approval-link-team">
          {' '}You are signed in to the studio that sent it, so opening it here is not counted as {body.link.name} opening it.
        </span>
      ) : null}
    </>
  );
  return (
    <>
      <ApprovalDocument
        one={body}
        doc={doc}
        nav={nav}
        newerHref={null}
        decideAction={`/api/breakdown-links/${encodeURIComponent(token)}/decisions`}
        pdfHref={`/api/breakdown-links/${encodeURIComponent(token)}/pdf`}
      />
      {/* Always: the route it reports to says whether this browser is the team's. */}
      <ReportLinkOpened action={`/api/breakdown-links/${encodeURIComponent(token)}/opened`} />
    </>
  );
}
