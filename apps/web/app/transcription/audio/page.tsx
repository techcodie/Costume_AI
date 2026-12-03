/**
 * AUDIO TRANSCRIPTIONS (the teacher's Content Studio menu, 30 November 2026:
 * "Audio transcriptions · From recordings"). Video transcription's desk in its
 * audio mode: recordings uploaded rather than videos, transcribed by the same
 * job (ffmpeg reads the sound of either), typed, stamped from the player or
 * pasted, filed in the same folders and printed the same way.
 */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { TranscriptionDesk } from '../../../components/TranscriptionDesk';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function AudioTranscriptions({ searchParams }: {
  searchParams: Promise<{ tab?: string; transcript?: string }>;
}): Promise<React.ReactElement> {
  const { tab, transcript } = await searchParams;
  const session = await readSession();
  const title = <>Audio <em>transcriptions</em></>;
  if (session === null) return <PageShell active="audio-transcriptions" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="audio-transcriptions" title={title} crumb="Recordings to transcripts">
      <TranscriptionDesk
        orgId={session.orgId}
        media="audio"
        tab={tab === 'transcripts' ? 'transcripts' : 'videos'}
        transcriptId={transcript === undefined || transcript === '' ? null : transcript}
      />
    </PageShell>
  );
}
