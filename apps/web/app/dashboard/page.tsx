/**
 * The Dashboard. Server component, the same shape as Summary and History: read
 * the session, ask the REAL API, hand the result to a client component.
 *
 * No fixture, no fallback, no dev seed, and nothing computed here that the API
 * did not return.
 *
 * ── WHICH TILES EXIST, AND WHAT EACH ONE READS ──
 *
 *   Story days            /story-day   candidates.dayCount + days[].provenance
 *   Continuity questions  /continuity  questions.length, costumesTotal, asserts
 *   Spent to date         /spend       totalUsd, since, unpricedEvents (ORG-WIDE)
 *   Where this draft got  /stages      stages[].detail — the API's own wording
 *   Recent work           /history     entries[], parseHistoryComplete
 *
 * ── AND WHICH WERE CONSIDERED AND REFUSED ──
 *
 * `docs/what-is-built.md` §4 divides a zero into two kinds, and only one may be
 * rendered. These were all considered for a tile and left out:
 *
 *   non-speaking cast present   STRUCTURAL CONSTANT. Detection is parked with
 *                               evidence (parser-design §7); `scene_characters`
 *                               has no row with speaking = false. A tile would
 *                               read "no extras in this production".
 *   garment states              STRUCTURAL CONSTANT. Nothing writes the table.
 *   contingent garments         STRUCTURAL CONSTANT. 0 of 1,841 and 0 of 1,803.
 *   omitted scenes              STRUCTURAL CONSTANT. 0 on both scripts,
 *                               including the shooting script.
 *   tag categories 13 / 1       VOCABULARY, NOT DATA. It describes the seed.
 *   characters present          CONSTANT. `speaking` and `physically_present`
 *                               agree at character level (27 = 27, 30 = 30).
 *                               "Voice-only appearances" is the real figure
 *                               there, and no endpoint returns it.
 *   characters across >1 day    §3's second trap AND absent from every payload.
 *                               0 means there is one day, not "no risk". The
 *                               page would have to derive it, which rule 4
 *                               forbids.
 *   spend per production        `usage_events` has no script_id and no
 *                               project_id. Spend over time is answerable;
 *                               spend per production is not, so the tile that
 *                               exists says ORG-WIDE instead of filtering.
 *   scenes added this week      `scenes.created_at` is the LAST RE-PARSE, not
 *                               progress. The tile would report re-parses as
 *                               work.
 *   shooting-days estimate      That is `/summary`'s figure and it already
 *                               prints CANNOT ESTIMATE. A second copy here
 *                               would be a second answer to one question.
 *
 * Each of those is either permanently zero, a description of the seed, or a
 * number this page would have had to invent. `apps/web/README.md` rule 2: a
 * count is a claim.
 */
import { NoSession } from '../../components/StatePanels';
import { PageShell } from '../../components/PageShell';
import { HouseHeader } from '../../components/DesignerHouse';
import { DraftNav } from '../../components/DraftNav';
import { NoBreakdown, type BreakdownGap } from '../../components/NoBreakdown';
import {
  DashboardPage,
  type ContinuityResponse,
  type DashboardData,
  type HistoryResponse,
  type SpendResponse,
  type StagesResponse,
  type StoryDayResponse,
} from '../../components/DashboardPage';
import { apiFetch, readSession } from '../../lib/proxy';
import { countedAsCast, type Character } from '../../lib/api';
import type { Draft } from '../../components/DraftPicker';
import { ContinueCard } from '../../components/ContinueCard';
import { GettingStarted, type ChecklistData } from '../../components/GettingStarted';
import { HomeStart } from '../../components/HomeStart';
import { Tour } from '../../components/Tour';
import { DashboardTiles } from '../../components/Sections';

/**
 * THE CHECKLIST'S OTHER TWO FACTS — the roster's measured count and whether a
 * rate card exists. Read here, on the server, like every other figure on this
 * page. A failed read is null, which the checklist renders as "could not be
 * checked", never as "not done".
 */
async function loadChecklistExtras(): Promise<Pick<ChecklistData, 'measured' | 'ratesEntered'>> {
  const session = await readSession();
  if (session === null) return { measured: null, ratesEntered: null };
  const [roster, rates] = await Promise.all([
    apiFetch<{ characters?: Pick<Character, 'hasMeasurements' | 'leftBehind'>[] }>(
      session, `/v1/projects/${session.projectId}/characters`,
    ).catch(() => null),
    apiFetch<{ canEstimate?: boolean }>(
      session, `/v1/projects/${session.projectId}/rate-card`,
    ).catch(() => null),
  ]);
  /* The production's people (`countedAsCast`): a name only an earlier reading printed is nobody to measure now. */
  const characters = roster?.ok === true ? roster.body.characters?.filter(countedAsCast) : undefined;
  return {
    measured: characters === undefined ? null : {
      measured: characters.filter((c) => c.hasMeasurements).length,
      total: characters.length,
    },
    ratesEntered: rates?.ok === true && typeof rates.body.canEstimate === 'boolean'
      ? rates.body.canEstimate : null,
  };
}

export const dynamic = 'force-dynamic';

interface Loaded {
  data: DashboardData | null;
  drafts: Draft[];
  currentId: string | null;
  filename: string | null;
  /** Null when it loaded. Otherwise WHICH gap — a failure is not an absence. */
  gap: BreakdownGap | null;
  detail: string | null;
}

async function load(wanted: string | undefined): Promise<Loaded> {
  const empty: Loaded = {
    data: null, drafts: [], currentId: null, filename: null, gap: 'no-scripts', detail: null,
  };
  const session = await readSession();
  if (session === null) return empty;

  try {
    const listed = await apiFetch<{ scripts: Draft[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    // A FAILED LIST IS NOT AN EMPTY PROJECT. lib/proxy.ts says why at length.
    if (!listed.ok) return { ...empty, gap: 'failed', detail: 'The draft list could not be read.' };

    const drafts = listed.body.scripts ?? [];
    if (drafts.length === 0) return { ...empty, drafts, gap: 'no-scripts' };

    // The requested script, or the newest. An id naming nothing falls back
    // rather than 404ing the page — a stale link should still be useful.
    const current = drafts.find((d) => d.id === wanted) ?? drafts[0];
    if (current === undefined) return { ...empty, drafts, gap: 'no-scripts' };

    const base = `/v1/scripts/${current.id}`;
    const [storyDay, continuity, stages, history, spend] = await Promise.all([
      apiFetch<StoryDayResponse>(session, `${base}/story-day?projectId=${session.projectId}`),
      apiFetch<ContinuityResponse>(session, `${base}/continuity?projectId=${session.projectId}`),
      apiFetch<StagesResponse>(session, `${base}/stages?projectId=${session.projectId}`),
      apiFetch<HistoryResponse>(session, `${base}/history?projectId=${session.projectId}`),
      apiFetch<SpendResponse>(session, '/v1/spend'),
    ]);

    /*
     * 404 ON THE STAGE READ MEANS THIS DRAFT HAS NO BREAKDOWN — a real,
     * actionable state, and the other drafts may well have one. Anything else
     * is a FAILED REQUEST, and rendering it as "nothing here yet" is how a 500
     * from a missing migration read as "your scripts are gone".
     *
     * `/stages` is the one probed for this because it is the only one of the
     * five that answers for the draft as a whole.
     */
    if (!stages.ok) {
      return {
        ...empty,
        drafts,
        currentId: current.id,
        filename: current.filename ?? null,
        gap: stages.status === 404 ? 'draft-not-analysed' : 'failed',
        detail: stages.status === 404 ? null : `The stage request returned ${stages.status}.`,
      };
    }

    /*
     * A TILE WHOSE READ FAILED RENDERS ITS OWN REFUSAL RATHER THAN FAILING THE
     * PAGE. Four of these five are independent questions, and losing the spend
     * ledger is not a reason to withhold the story-day figure. Each null
     * becomes a NOT READ panel in the component, which is visibly different
     * from a zero.
     */
    return {
      data: {
        storyDay: storyDay.ok ? storyDay.body : null,
        continuity: continuity.ok ? continuity.body : null,
        stages: stages.body,
        history: history.ok ? history.body : null,
        spend: spend.ok ? spend.body : null,
      },
      drafts,
      currentId: current.id,
      filename: current.filename ?? null,
      gap: null,
      detail: null,
    };
  } catch (error) {
    return {
      ...empty,
      gap: 'failed',
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

export default async function Dashboard(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const session = await readSession();
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const { data, drafts, currentId, filename, gap, detail } = await load(wanted);
  const extras = session === null ? null : await loadChecklistExtras();
  const checklist: ChecklistData | null = extras === null || gap === 'failed' ? null : {
    hasScript: drafts.length > 0,
    stages: data?.stages?.stages ?? null,
    stagesFailed: drafts.length > 0 && data === null && gap !== 'draft-not-analysed',
    ...extras,
    scriptId: currentId,
  };
  const tour = params['tour'] === '1';

  return (
    <PageShell
      active="dashboard"
      title={<>Production <em>Home</em></>}
      crumb={<>{/* THE CRUMB MUST NOT CONTRADICT THE PANEL BELOW IT. `drafts` is
                empty both when there are none and when the read FAILED. */}
            {filename
              ?? (session === null ? 'Not signed in'
                : gap === 'failed' ? 'Could not be read'
                  : drafts.length === 0 ? 'No script yet'
                    : `${drafts.length} script${drafts.length === 1 ? '' : 's'} in this project`)}</>}
    >
      {/* Designer House's strip and tabs: preview36 took Dashboard out of the
          sidebar, so Production Home is reached as one of them (lib/designer-nav.ts). */}
      {session === null ? null : <HouseHeader active="home" />}
      {session === null ? <NoSession /> : <DashboardTiles />}

      {/* THE PICKER FIRST, so switching away from an unanalysed draft is
          possible without leaving the page. */}
      {/* The script strip is Scene Studio's (Update 2, Prompt 2b, C.2); here the
          state line names the script, so the picker shows only when there is a
          second draft to switch to. */}
      {drafts.length > 1 ? <DraftNav drafts={drafts} currentId={currentId} /> : null}

      {session !== null ? <ContinueCard /> : null}

      {/* Home before any script: what the app does, three steps, two ways in.
          Every other gap — a failed read, an unanalysed draft — keeps the
          shared panel, which says which one it is. */}
      {gap === 'no-scripts' && session !== null ? <HomeStart /> : null}
      {gap !== null && gap !== 'no-scripts' && session !== null ? (
        <NoBreakdown gap={gap} draftCount={drafts.length} detail={detail} />
      ) : null}

      {checklist !== null ? <GettingStarted data={checklist} /> : null}

      {data !== null ? <DashboardPage data={data} /> : null}

      {session !== null ? <Tour autostart={tour} /> : null}
    </PageShell>
  );
}
