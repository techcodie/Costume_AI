/**
 * A TRANSCRIPT, PRINTED — on the organisation's letterhead, as a bill is.
 * Signed out, it refuses before it reads anything; so does a guest of the studio, for whom Video transcription is
 * not open (as PageShell says on /transcription). The transcript itself is read from the server by the sheet
 * (components/TranscriptSheet.tsx).
 */
import type { Metadata } from 'next';

import { NoSessionPrint, NotOpenPrint } from '../../../components/StatePanels';
import { TranscriptSheet } from '../../../components/TranscriptSheet';
import { apiFetch, readSession } from '../../../lib/proxy';
import { guestMayOpen, isGuest } from '../../../lib/role-nav';
import type { CurrentOrg } from '../../../components/SamplePrintNote';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Transcript — print' };

export default async function TranscriptPrint({ searchParams }: { searchParams: Promise<{ transcript?: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this transcript" />;
  const me = await apiFetch<{ persona: string | null; role: string | null }>(session, '/v1/me').catch(() => null);
  if (me?.ok === true && me.body !== null && isGuest(me.body.persona, me.body.role) && !guestMayOpen('transcription')) {
    return <NotOpenPrint what="this transcript" />;
  }
  const { transcript } = await searchParams;
  if (transcript === undefined || transcript.trim() === '') {
    return (
      <main className="print-sheet">
        <p data-testid="transcript-print-none">
          No transcript is chosen, so nothing is printed. Open Video transcription, pick a transcript and press Print.
        </p>
      </main>
    );
  }
  const org = await apiFetch<CurrentOrg>(session, '/v1/orgs/current').catch(() => null);
  const orgName = org?.ok === true && org.body !== null ? org.body.name : 'Costume department';
  return <TranscriptSheet orgId={session.orgId} orgName={orgName} transcriptId={transcript} />;
}
