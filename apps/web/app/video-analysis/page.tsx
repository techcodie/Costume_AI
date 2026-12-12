/**
 * SIR'S VIDEO ANALYSIS (Content Studio › Video analysis, his 10 December file): a video and its transcript, his
 * checklist and counts, the script beside the video, names for the speakers, frames and their looks and garment
 * tags, scene boards, a mood board and a wish list. Studio-level: it reads no production and no script.
 *
 * The studio's saved analyses are read here (GET /v1/video-analyses), the one named by ?id=, and what is kept on
 * it (GET /v1/video-analyses/:id/curation). A failed read says so: an empty list would look exactly like a studio
 * that has saved nothing. ?tab= opens a tab; an address from before 10 December (?step=) opens where that work
 * now lives. A bare address reopens the analysis changed last, so the page does not open on an empty form while
 * work is saved; ?new=1 is the address of a new, unsaved analysis ("New analysis" writes it).
 */
import { redirect } from 'next/navigation';
import { PageShell } from '../../components/PageShell';
import { isDemoOrg, type CurrentOrg } from '../../components/SamplePrintNote';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { VideoAnalysisApp } from '../../components/va/VideoAnalysisApp';
import { apiFetch, readSession } from '../../lib/proxy';
import { latestAnalysis, vaTabOf, type SavedAnalysis, type SavedAnalysisItem, type VaCuration } from '../../lib/video-analysis';

export const dynamic = 'force-dynamic';

const TITLE = <>Video <em>analysis</em></>;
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
  if (transcriptId === null && id === null && one(sp['new']) !== '1') {
    const latest = latestAnalysis(list.body.analyses);
    if (latest !== null) {
      const to = new URLSearchParams({ id: latest.id });
      for (const k of ['tab', 'step']) { const v = one(sp[k]); if (v !== null) to.set(k, v); }
      redirect(`/video-analysis?${to.toString()}`);
    }
  }
  let initial: SavedAnalysis | null = null;
  let kept: VaCuration | null = null;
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
    if (initial !== null) {
      // What is kept on it; when this read fails the page reads it again, and says so if that fails too.
      const c = await apiFetch<{ curation: VaCuration }>(session, `/v1/video-analyses/${encodeURIComponent(initial.id)}/curation`).catch(() => null);
      kept = c !== null && c.ok && Array.isArray(c.body.curation?.scenes) ? c.body.curation : null;
    }
  }
  // A sample-data studio may fill made-up names (his "Fill sample names"); a failed read is not a sample studio.
  const org = await apiFetch<CurrentOrg>(session, '/v1/orgs/current').catch(() => null);
  const sample = org !== null && isDemoOrg(org);
  return (
    <PageShell active="video-analysis" title={TITLE} crumb="Content Studio · Video analysis" bare keepCrumbs>
      <VideoAnalysisApp initialItems={list.body.analyses} initial={initial} initialCuration={kept} missing={missing}
        tab={transcriptId !== null ? 'analyse' : vaTabOf(one(sp['tab']), one(sp['step']))} transcriptId={transcriptId} sample={sample} />
    </PageShell>
  );
}
