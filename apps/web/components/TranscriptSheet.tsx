'use client';

/**
 * A TRANSCRIPT, PRINTED (preview36's transcript "on your letterhead as a
 * PDF"): the organisation's name, the video, the folder and the day, then
 * every line with its time. The same printed-sheet look as a bill, with the
 * same three looks to choose from. Read from the server (Update 5, Prompt 5),
 * and found by id.
 */
import { PrintButtonClient } from '../app/measurements/specs/[id]/print/PrintButtonClient';
import { EMPTY_TRANSCRIPTION, TRANSCRIPTION, isAudio, mediaOfTranscript, transcriptionBase, type TranscriptionDoc } from '../lib/transcripts';
import { useKeptCollection } from '../lib/use-kept-collection';
import { provenanceLine, useTranscription } from '../lib/use-transcription';
import { PrintTemplatePicker } from './PrintTemplatePicker';

export function TranscriptSheet({ orgId, orgName, transcriptId }: { orgId: string; orgName: string; transcriptId: string }): React.ReactElement {
  const { state, value: doc } = useKeptCollection<TranscriptionDoc>(TRANSCRIPTION, null, EMPTY_TRANSCRIPTION);
  // Who wrote the lines (Update 5, Prompt 10d): the team, or a speech service and when.
  const { status } = useTranscription(transcriptId);
  if (state === 'loading') return <main className="print-sheet"><p className="no-print">Reading the transcript…</p></main>;
  if (state === 'unavailable') return <main className="print-sheet"><p role="alert">The transcripts could not be read; refresh to try again.</p></main>;
  const t = doc.transcripts.find((x) => x.id === transcriptId);
  if (t === undefined) return <main className="print-sheet"><p data-testid="transcript-print-missing">No such transcript.</p></main>;
  const video = doc.videos.find((v) => v.id === t.videoId);
  // A recording's transcript goes back to Audio transcriptions, and says it is of a recording.
  const audio = video !== undefined && isAudio(video);
  const back = `${transcriptionBase(mediaOfTranscript(doc, t))}?transcript=${encodeURIComponent(transcriptId)}`;
  return (
    <main className="print-sheet" data-testid="transcript-print">
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref={back} backLabel="Back to the transcript" /><PrintTemplatePicker /></div>
      <header className="print-sheet__header">
        <p className="print-sheet__org">{orgName}</p>
        <h1 className="print-sheet__title">Transcript</h1>
        <dl className="print-sheet__meta">
          <dt>Of</dt><dd data-testid="transcript-print-title">{t.title}</dd>
          <dt>{audio ? 'Recording' : 'Video'}</dt><dd>{video === undefined ? 'Removed' : audio ? 'Uploaded recording' : video.url === '' ? 'Uploaded video' : video.url}</dd>
          <dt>Folder</dt><dd>{t.folder.trim() === '' ? 'Transcripts' : t.folder}</dd>
          <dt>Written</dt><dd>{new Date(t.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</dd>
        </dl>
      </header>
      {t.lines.length === 0 ? <p className="print-sheet__unset">No lines in this transcript yet.</p> : (
        <table className="print-sheet__table print-sheet__block">
          <thead><tr><th scope="col">Time</th><th scope="col">What is said</th></tr></thead>
          <tbody>
            {t.lines.map((l) => (
              <tr key={l.id} data-testid="transcript-print-line" data-line={l.id}>
                <td className="print-sheet__value">{l.at}</td>
                <td>{l.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="print-sheet__footer" data-testid="transcript-print-provenance">{status === null ? 'Reading who wrote these lines…' : provenanceLine(status)}</p>
    </main>
  );
}
