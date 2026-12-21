/**
 * CHARACTER SCRIPTS — Scene Studio's view of one person at a time.
 *
 * Server component, same shape as Scene Studio: the session, the draft from
 * `?script=` by identity (newest as the fallback), and the breakdown from the
 * REAL API — every page of it, because a character's script missing the scenes
 * past the first 200 would be the worst kind of short: one nobody can see.
 *
 * `?character=` is a roster key (the parser's normalised name). It is passed
 * through untouched; the component decides whether this draft has anybody by
 * that name, and says so when it does not.
 */
import { NoSession } from '../../../components/StatePanels';
import { PageShell } from '../../../components/PageShell';
import { CharacterScript } from '../../../components/CharacterScript';
import type { CastMember } from '../../../components/CastPage';
import { DraftNav } from '../../../components/DraftNav';
import type { Draft } from '../../../components/DraftPicker';
import { SceneStudioTabs } from '../../../components/SceneStudioTabs';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import { SceneListingFailed } from '../../../lib/scene-listing';
import { loadAllScenes } from '../../../lib/scenes';
import { costumeFactsFrom, type CostumeFacts } from '../../../lib/character-script';
import { planFactsFrom, type PlanFacts } from '../../../lib/character-grid';
import type { BreakdownExport } from '../../../lib/breakdown-export';
import type { PlanView } from '../../../lib/budget-plan';
import type { Scene } from '../../../lib/api';

export const dynamic = 'force-dynamic';

interface Loaded {
  unreachable: boolean;
  /**
   * The scenes were REFUSED (a 4xx) rather than unreachable. Its own state:
   * rendered as empty, it would say nobody speaks in a script that was simply
   * not read.
   */
  refused: number | null;
  drafts: Draft[];
  chosen: Draft | null;
  scenes: Scene[];
  /** Null when the cast could not be read — then no profile links, rather than none found. */
  profiles: Record<string, string> | null;
  /** Null when the breakdown export could not be read — then UNKNOWN, never "no changes". */
  costumes: CostumeFacts | null;
  /** Null when the budget plan could not be read — then the money is UNKNOWN, never "not priced". */
  plan: PlanFacts | null;
}

const NOTHING: Loaded = {
  unreachable: false, refused: null, drafts: [], chosen: null, scenes: [], profiles: null, costumes: null, plan: null,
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
    // BY IDENTITY, newest only as the fallback — never "the first row" by itself.
    const chosen = (requested === null ? undefined : drafts.find((d) => d.id === requested))
      ?? drafts[0] ?? null;
    if (chosen === null) return { ...NOTHING, drafts };

    const [listing, cast, exported, planned] = await Promise.all([
      loadAllScenes(session, chosen.id).then(
        (scenes) => ({ ok: true as const, status: 200, scenes }),
        (error: unknown) => {
          if (error instanceof SceneListingFailed) {
            return { ok: false as const, status: error.status, scenes: [] as Scene[] };
          }
          throw error;
        },
      ),
      apiFetch<{ cast: CastMember[] }>(
        session, `/v1/scripts/${chosen.id}/cast?projectId=${session.projectId}`,
      ),
      /* The costume changes and story days — the same payload the costume
         plot prints, so the two cannot number a change differently. */
      apiFetch<BreakdownExport>(
        session, `/v1/scripts/${chosen.id}/breakdown-export?projectId=${session.projectId}`,
      ),
      /* The budget plan: each costume's lines and the cast's tiers, for the
         grid's standing and money. Read on the server and cut down to a few
         numbers a costume (lib/character-grid.ts `planFactsFrom`). */
      apiFetch<PlanView>(
        session, `/v1/scripts/${chosen.id}/budget-plan?projectId=${session.projectId}`,
      ),
    ]);
    if (!listing.ok) {
      return unreadable(listing)
        ? { ...NOTHING, drafts, chosen, unreachable: true }
        : { ...NOTHING, drafts, chosen, refused: listing.status };
    }

    let profiles: Record<string, string> | null = null;
    if (cast.ok) {
      profiles = {};
      for (const member of cast.body.cast ?? []) {
        if (member.id !== null) profiles[member.normalized] = member.id;
      }
    }
    return {
      unreachable: false,
      refused: null,
      drafts,
      chosen,
      scenes: listing.scenes,
      profiles,
      costumes: exported.ok ? costumeFactsFrom(exported.body) : null,
      plan: planned.ok && Array.isArray(planned.body.costumes) ? planFactsFrom(planned.body) : null,
    };
  } catch {
    // Reachability is a STATE. An empty list here would read as a draft with no cast.
    return { ...NOTHING, unreachable: true };
  }
}

export default async function CharacterScriptPage(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const session = await readSession();
  const params = await searchParams;
  const rawScript = params['script'];
  const rawCharacter = params['character'];
  const requested = typeof rawScript === 'string' && rawScript !== '' ? rawScript : null;
  const character = typeof rawCharacter === 'string' && rawCharacter !== '' ? rawCharacter : null;
  const { unreachable, refused, drafts, chosen, scenes, profiles, costumes, plan } = await load(requested);

  return (
    <PageShell
      active="scene"
      title={<>Scene Studio <em>Characters</em></>}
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
            Nothing is shown rather than an empty cast, because a character list with nobody on
            it looks exactly like a script where nobody speaks.
          </p>
        </section>
      ) : refused !== null ? (
        <section className="panel panel--error" data-testid="sides-refused">
          <div className="panel__eyebrow">
            <span className="panel__eyebrow-mark" aria-hidden="true">⊘</span> NOT READ
          </div>
          <h2 className="panel__headline">This script&rsquo;s scenes could not be read</h2>
          <p className="panel__detail">
            The breakdown service refused the request ({refused}). Nothing is shown, because an
            empty cast here would read as a script where nobody speaks.{' '}
            <a className="link" href="/scene">Back to Scene Studio</a>
          </p>
        </section>
      ) : chosen === null ? (
        <section className="panel panel--empty" data-testid="sides-no-script">
          <div className="panel__eyebrow">NO SCRIPT YET</div>
          <h2 className="panel__headline">Upload a script to read each character&rsquo;s part</h2>
          <p className="panel__detail">
            Character scripts are built from the breakdown. <a className="link" href="/scene">Open
            Scene Studio</a> and upload a script first.
          </p>
        </section>
      ) : (
        <>
          <SceneStudioTabs active="scripts" scriptId={chosen.id} />
          {/* The draft picker is a control, not part of the part: it stays off paper. */}
          {drafts.length > 0 ? (
            <div className="no-print"><DraftNav drafts={drafts} currentId={chosen.id} /></div>
          ) : null}
          <CharacterScript
            /* A NEW DRAFT IS A NEW SCRIPT. Keyed so switching drafts starts the
               view fresh instead of carrying one draft's state into another. */
            key={chosen.id}
            scriptId={chosen.id}
            scenes={scenes}
            initialKey={character}
            profiles={profiles}
            costumes={costumes}
            plan={plan}
          />
        </>
      )}
    </PageShell>
  );
}
