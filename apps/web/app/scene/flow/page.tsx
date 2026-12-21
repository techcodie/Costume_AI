/**
 * COSTUME FLOW — Scene Studio's view of the whole cast at once.
 *
 * Server component, the same shape as Scene Studio and Character Scripts: the
 * session, the draft from `?script=` by identity (newest as the fallback), and
 * the breakdown from the REAL API — every page of it.
 *
 * Three reads beyond the scenes, each allowed to fail on its own:
 *
 *   breakdown export   costume N of M and the story days. Unread, the chart
 *                      still shows who is in which scene and says the
 *                      numbering is UNKNOWN — never "no costumes".
 *   budget             only for WHY each costume starts (the span's rule).
 *                      Unread, a change is still drawn and its reason is said
 *                      to be unread.
 *
 * Nothing is computed here that a lib does not already compute: the chart is
 * built by lib/costume-flow.ts from the same payloads the costume plot and the
 * character script read.
 */
import { NoSession } from '../../../components/StatePanels';
import { PageShell } from '../../../components/PageShell';
import { CostumeFlow } from '../../../components/CostumeFlow';
import { FlowContinuity } from '../../../components/FlowContinuity';
import { DraftNav } from '../../../components/DraftNav';
import type { Draft } from '../../../components/DraftPicker';
import { SceneStudioTabs } from '../../../components/SceneStudioTabs';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import { SceneListingFailed } from '../../../lib/scene-listing';
import { loadAllScenes } from '../../../lib/scenes';
import { costumeFactsFrom, type CostumeFacts } from '../../../lib/character-script';
import { costumeFlow } from '../../../lib/costume-flow';
import type { BreakdownExport } from '../../../lib/breakdown-export';
import type { Scene } from '../../../lib/api';

export const dynamic = 'force-dynamic';

interface Loaded {
  unreachable: boolean;
  /** The scenes were REFUSED (a 4xx): its own state, never an empty chart. */
  refused: number | null;
  drafts: Draft[];
  chosen: Draft | null;
  scenes: Scene[];
  costumes: CostumeFacts | null;
  /** Costume span key -> the rule that started it. Null when unread. */
  rules: Record<string, string> | null;
}

const NOTHING: Loaded = {
  unreachable: false, refused: null, drafts: [], chosen: null, scenes: [], costumes: null, rules: null,
};

async function load(requested: string | null): Promise<Loaded> {
  const session = await readSession();
  if (session === null) return NOTHING;
  try {
    const listed = await apiFetch<{ scripts: Draft[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    // A 500 IS NOT AN EMPTY LIST — lib/proxy.ts `unreadable`.
    if (!listed.ok) return { ...NOTHING, unreachable: unreadable(listed) };
    const drafts = listed.body.scripts ?? [];
    // BY IDENTITY, newest only as the fallback.
    const chosen = (requested === null ? undefined : drafts.find((d) => d.id === requested))
      ?? drafts[0] ?? null;
    if (chosen === null) return { ...NOTHING, drafts };

    const [listing, exported, budget] = await Promise.all([
      loadAllScenes(session, chosen.id).then(
        (scenes) => ({ ok: true as const, status: 200, scenes }),
        (error: unknown) => {
          if (error instanceof SceneListingFailed) {
            return { ok: false as const, status: error.status, scenes: [] as Scene[] };
          }
          throw error;
        },
      ),
      apiFetch<BreakdownExport>(
        session, `/v1/scripts/${chosen.id}/breakdown-export?projectId=${session.projectId}`,
      ),
      apiFetch<{ costumes?: { id: string; startedBy: string }[] }>(
        session, `/v1/scripts/${chosen.id}/budget?projectId=${session.projectId}`,
      ),
    ]);
    if (!listing.ok) {
      return unreadable(listing)
        ? { ...NOTHING, drafts, chosen, unreachable: true }
        : { ...NOTHING, drafts, chosen, refused: listing.status };
    }

    let rules: Record<string, string> | null = null;
    if (budget.ok) {
      rules = {};
      for (const costume of budget.body.costumes ?? []) rules[costume.id] = costume.startedBy;
    }
    return {
      unreachable: false,
      refused: null,
      drafts,
      chosen,
      scenes: listing.scenes,
      costumes: exported.ok ? costumeFactsFrom(exported.body) : null,
      rules,
    };
  } catch {
    // Reachability is a STATE. An empty chart would read as a script nobody speaks in.
    return { ...NOTHING, unreachable: true };
  }
}

export default async function CostumeFlowPage(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const session = await readSession();
  const params = await searchParams;
  const rawScript = params['script'];
  const requested = typeof rawScript === 'string' && rawScript !== '' ? rawScript : null;
  const { unreachable, refused, drafts, chosen, scenes, costumes, rules } = await load(requested);

  return (
    <PageShell
      active="scene"
      title={<>Scene Studio <em>Costume Flow</em></>}
      crumb={chosen?.filename ?? (session === null ? 'NOT SIGNED IN' : 'NO SCRIPT LOADED')}
    >
      {session === null ? (
        <NoSession />
      ) : unreachable ? (
        <section className="panel panel--error" data-testid="api-unreachable">
          <div className="panel__eyebrow">
            <span className="panel__eyebrow-mark" aria-hidden="true">⊘</span> API UNREACHABLE
          </div>
          <h2 className="panel__headline">Cannot reach the breakdown service</h2>
          <p className="panel__primary">Start the API, then reload</p>
          <p className="panel__detail">
            Nothing is shown rather than an empty chart, because a costume flow with nobody in it
            looks exactly like a script where nobody speaks.
          </p>
        </section>
      ) : refused !== null ? (
        <section className="panel panel--error" data-testid="flow-refused">
          <div className="panel__eyebrow">
            <span className="panel__eyebrow-mark" aria-hidden="true">⊘</span> NOT READ
          </div>
          <h2 className="panel__headline">This script&rsquo;s scenes could not be read</h2>
          <p className="panel__detail">
            The breakdown service refused the request ({refused}). Nothing is shown, because an
            empty chart here would read as a script where nobody speaks.{' '}
            <a className="link" href="/scene">Back to Scene Studio</a>
          </p>
        </section>
      ) : chosen === null ? (
        <section className="panel panel--empty" data-testid="flow-no-script">
          <div className="panel__eyebrow">NO SCRIPT YET</div>
          <h2 className="panel__headline">Upload a script to see its costume flow</h2>
          <p className="panel__detail">
            The costume flow is built from the breakdown. <a className="link" href="/scene">Open
            Scene Studio</a> and upload a script first.
          </p>
        </section>
      ) : (
        <>
          <SceneStudioTabs active="flow" scriptId={chosen.id} />
          {drafts.length > 0 ? (
            <div className="no-print"><DraftNav drafts={drafts} currentId={chosen.id} /></div>
          ) : null}
          <CostumeFlow
            key={chosen.id}
            model={costumeFlow(scenes, costumes, rules)}
            scriptId={chosen.id}
            headingsTimed={costumes?.headingsTimed ?? null}
          />
          {/* Sir's open questions, at the foot of the flow: the workspace's
              panel, the same read and the same split. */}
          <div className="no-print"><FlowContinuity scriptId={chosen.id} /></div>
        </>
      )}
    </PageShell>
  );
}
