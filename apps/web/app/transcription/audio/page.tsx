/**
 * AUDIO TRANSCRIPTIONS (the teacher's Content Studio menu; drawn as his prototype draws it). Video transcription's
 * recordings and transcripts in their audio form: the same kept collection, transcription job and printed page.
 */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { AudioStudio } from '../../../components/AudioStudio';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function AudioTranscriptions({ searchParams }: {
  searchParams: Promise<{ transcript?: string }>;
}): Promise<React.ReactElement> {
  const { transcript } = await searchParams;
  const session = await readSession();
  const title = <>Audio <em>transcriptions</em></>;
  if (session === null) return <PageShell active="audio-transcriptions" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="audio-transcriptions" title={title} crumb="Content Studio · load a cassette, read it back">
      <AudioStudio orgId={session.orgId} transcriptId={transcript === undefined || transcript === '' ? null : transcript} />
    </PageShell>
  );
}
