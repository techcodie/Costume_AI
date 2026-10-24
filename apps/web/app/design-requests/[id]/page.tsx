/**
 * One Design Request — the structured ask a designer built from a Moodboard
 * reference and its annotations, editable before anything is generated, and
 * the place a generated concept (if any) is kept. Reached from a reference's
 * detail panel; not its own sidebar item, the same way a costume detail page
 * is reached from the costume list and not from the nav directly.
 */
import Link from 'next/link';

import { DevBanner } from '../../../components/DevBanner';
import { Sidebar } from '../../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { DesignRequestWorkspace } from '../../../components/DesignRequestWorkspace';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import type { DesignRequest } from '../../../lib/api';

export const dynamic = 'force-dynamic';

export default async function DesignRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const { id } = await params;

  let detail: DesignRequest | null = null;
  let notFound = false;
  let apiUnreachable = false;
  if (session !== null) {
    try {
      const result = await apiFetch<DesignRequest>(
        session,
        `/v1/design-requests/${id}?projectId=${session.projectId}`,
      );
      if (result.ok) detail = result.body;
      else if (result.status === 404) notFound = true;
      apiUnreachable = unreadable(result);
    } catch {
      apiUnreachable = true;
    }
  }

  return (
    <div className="shell">
      <Sidebar active="moodboard" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Design <em>Request</em>
          </h1>
          <div className="page-head__crumb">
            <Link href="/moodboards">Moodboards</Link>
            {detail?.reference !== null && detail?.reference !== undefined
              ? <> · <Link href="/moodboards">{detail.reference.moodboardName}</Link></>
              : null}
          </div>
        </header>

        {session === null ? (
          <NoSession />
        ) : apiUnreachable ? (
          <ApiUnreachable what="a design request that failed to load looks exactly like one that was never created." />
        ) : notFound || detail === null ? (
          <section className="panel panel--empty" data-testid="design-request-not-found">
            <div className="panel__eyebrow">NOT FOUND</div>
            <h2 className="panel__headline">This design request does not exist, or is not yours</h2>
            <p className="panel__detail">
              <Link href="/moodboards">Back to Moodboards</Link>
            </p>
          </section>
        ) : (
          <DesignRequestWorkspace initial={detail} />
        )}
      </main>
    </div>
  );
}
