/**
 * SIR'S VIDEO ANALYSIS (Content Studio › Video Analysis, his 7 December file): a video, its transcript, what
 * is counted from the transcript, a model's analysis and speaker estimate beside the counts, and a script
 * written from it. Studio-level: it reads no production and no script.
 *
 * The studio's saved analyses are read here (GET /v1/video-analyses), and the one named by ?id=. A failed
 * read says so: an empty list would look exactly like a studio that has saved nothing.
 */
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { VideoAnalysisApp } from '../../components/va/VideoAnalysisApp';
import { apiFetch, readSession } from '../../lib/proxy';
import { vaStepOf, type SavedAnalysis, type SavedAnalysisItem } from '../../lib/video-analysis';

export const dynamic = 'force-dynamic';

const TITLE = <>Video <em>Analysis</em></>;
const one = (v: string | string[] | undefined): string | null => (typeof v === 'string' && v !== '' ? v : null);

export default async function VideoAnalysisPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const sp = await searchParams;
  const session = await readSession();
  if (session === null) {
    return <PageShell active="video-analysis" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  }
  const list = await apiFetch<{ analyses: SavedAnalysisItem[] }>(session, '/v1/video-analyses').catch(() => null);
  if (list !== null && list.status === 403) {
    // A guest's token reaches only what is shared with them: the API says so, and so does the page.
    const said = (list.body as unknown as { error?: unknown }).error;
    return (
      <PageShell active="video-analysis" title={TITLE} crumb="Content Studio">
        <p className="know__hint" data-testid="va-refused">{typeof said === 'string' ? said : 'Video Analysis is for the studio’s own team.'}</p>
      </PageShell>
    );
  }
  if (list === null || !list.ok || !Array.isArray(list.body.analyses)) {
    return (
      <PageShell active="video-analysis" title={TITLE} crumb="Content Studio">
        <ApiUnreachable what="an empty Video Analysis looks exactly like a studio that has saved nothing." />
      </PageShell>
    );
  }
  // ?transcript= opens a new draft for the transcript it brings in; otherwise ?id= opens a saved analysis.
  const transcriptId = one(sp['transcript']);
  const id = transcriptId === null ? one(sp['id']) : null;
  let initial: SavedAnalysis | null = null;
  let missing = false;
  if (id !== null) {
    const read = await apiFetch<{ analysis: SavedAnalysis }>(session, `/v1/video-analyses/${encodeURIComponent(id)}`).catch(() => null);
    if (read === null || (!read.ok && read.status !== 404)) {
      return (
        <PageShell active="video-analysis" title={TITLE} crumb="Content Studio">
          <ApiUnreachable what="the analysis could not be read, and an empty one would look like it had nothing in it." />
        </PageShell>
      );
    }
    if (read.ok) initial = read.body.analysis; else missing = true;
  }
  return (
    <PageShell active="video-analysis" title={TITLE} crumb="Content Studio · Video Analysis" bare keepCrumbs>
      <VideoAnalysisApp initialItems={list.body.analyses} initial={initial} missing={missing}
        step={transcriptId !== null ? 'tr' : vaStepOf(one(sp['step']))} transcriptId={transcriptId} />
    </PageShell>
  );
}
