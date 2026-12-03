/**
 * VIDEO TRANSCRIPTION (preview36: the last item of the designer's My Space).
 * Two tabs, Videos and Transcripts; `?transcript=` opens one to write. Saved for
 * the team; transcribing automatically is not connected
 * (components/TranscriptionDesk.tsx).
 */
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { TranscriptionDesk } from '../../components/TranscriptionDesk';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Transcription({ searchParams }: {
  searchParams: Promise<{ tab?: string; transcript?: string; link?: string }>;
}): Promise<React.ReactElement> {
  const { tab, transcript, link } = await searchParams;
  const session = await readSession();
  const title = <>Video <em>transcription</em></>;
  if (session === null) return <PageShell active="transcription" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="transcription" title={title} crumb="Videos to transcripts">
      <TranscriptionDesk
        orgId={session.orgId}
        tab={tab === 'transcripts' ? 'transcripts' : 'videos'}
        transcriptId={transcript === undefined || transcript === '' ? null : transcript}
        initialLink={typeof link === 'string' ? link.slice(0, 500) : ''}
      />
    </PageShell>
  );
}
