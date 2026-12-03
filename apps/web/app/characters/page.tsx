/**
 * CHARACTERS — the teacher's Characters tab ("CostumeAI · Projects,
 * Characters & Scene Studio", 2 December 2026; components/pc/CharactersList.tsx):
 * every production's characters, each the parser's, with the budget plan's
 * money for them and how much of them is measured.
 *
 * A 500 is not an empty roster: a failed read says so, and never shows the
 * "no characters yet" panel, which would read as a fact about the scripts.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { CharactersList } from '../../components/pc/CharactersList';
import type { PcCharacter, PcPlan, WorkspacesAnswer } from '../../components/pc/CharacterCard';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function CharactersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  /* The search and the production filter live in the address, so opening a character and pressing Back keeps your place. */
  const params = await searchParams;
  const one = (v: string | string[] | undefined): string => (typeof v === 'string' ? v : '');
  const session = await readSession();
  if (session === null) {
    return <PageShell active="characters" title={<>Characters <em>Cast Roster</em></>} crumb="not signed in"><NoSession /></PageShell>;
  }
  const [chars, ws] = await Promise.all([
    apiFetch<{ characters?: PcCharacter[]; measureTotal?: number }>(session, '/v1/studio/characters').catch(() => null),
    apiFetch<WorkspacesAnswer>(session, '/v1/budget/workspaces').catch(() => null),
  ]);
  if (chars === null || !chars.ok) {
    return (
      <PageShell active="characters" title={<>Characters <em>Cast Roster</em></>} crumb="unreachable">
        <ApiUnreachable what="an empty roster looks exactly like a production whose script has not been uploaded." />
      </PageShell>
    );
  }
  /* The plan's figures, by production and character name; a production whose budget could not be read has none. */
  let plans: Record<string, Record<string, PcPlan>> | null = null;
  if (ws !== null && ws.ok) {
    plans = {};
    for (const p of ws.body.productions ?? []) {
      if (!p.readable) continue;
      plans[p.projectId] = Object.fromEntries((p.byCharacter ?? []).map((x) => [x.name.toUpperCase(), { plannedMinor: x.plannedMinor, costumes: x.costumes, unpriced: x.unpriced, standing: x.standing }]));
    }
  }
  return (
    <PageShell active="characters" title={<>Characters <em>Cast Roster</em></>} crumb="Every production" bare keepCrumbs>
      <div className="pc-root pc-own">
        <div className="pc-wrap">
          <div className="pc-row" style={{ marginBottom: 6 }}>
            <h1 className="visually-hidden">Characters</h1>
            <span className="pc-sp" />
            <Link className="pc-btn pc-a" href="/cast" data-testid="characters-tab-cast">Cast &amp; Mood →</Link>
            <Link className="pc-btn pc-a" href="/measurements" data-testid="characters-measure-cast">Measure the cast →</Link>
          </div>
          <CharactersList characters={chars.body.characters ?? []} plans={plans} measureTotal={chars.body.measureTotal ?? 21} currentProjectId={session.projectId}
            initialQ={one(params['q'])} initialProduction={one(params['production'])} />
        </div>
      </div>
    </PageShell>
  );
}
