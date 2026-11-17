/**
 * A TRANSCRIPT, PRINTED — on the organisation's letterhead, as a bill is.
 * Signed out, it refuses before it reads anything. The transcript itself is
 * kept in this browser, so the sheet is read there (components/TranscriptSheet.tsx).
 */
import type { Metadata } from 'next';

import { NoSessionPrint } from '../../../components/StatePanels';
import { TranscriptSheet } from '../../../components/TranscriptSheet';
import { apiFetch, readSession } from '../../../lib/proxy';
import type { CurrentOrg } from '../../../components/SamplePrintNote';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Transcript — print' };

export default async function TranscriptPrint({ searchParams }: { searchParams: Promise<{ transcript?: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this transcript" />;
  const { transcript } = await searchParams;
  const org = await apiFetch<CurrentOrg>(session, '/v1/orgs/current').catch(() => null);
  const orgName = org?.ok === true && org.body !== null ? org.body.name : 'Costume department';
  return <TranscriptSheet orgId={session.orgId} orgName={orgName} transcriptId={transcript ?? ''} />;
}
