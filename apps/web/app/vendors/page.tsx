/**
 * The Tailor Network — the design's library of workshops (prototype parity,
 * Prompt 3), with today's directory table one toggle away. Migration 0072 and
 * 0094–0098, routes in `apps/api/src/routes/vendors.ts` and `tailor-network.ts`.
 *
 * ── WHY THIS PAGE DOES NOT SAY "VERIFIED" ──
 *
 * The design calls these "Verified tailors" and its counts were invented. There
 * is no verification mechanism, no credential and nobody to do any verifying, so
 * the word appears nowhere here and the database refuses the value. Where the
 * design printed a badge, the tile prints the standing a member set, with who.
 * `apps/web/tests/tailor-network.spec.ts` asserts the word's absence.
 *
 * ── THE SHELL IS SERVER-RENDERED; THE LIST IS NOT ──
 *
 * The library is edited on the same screen it is read on, so it fetches
 * client-side and keeps its three states in the component. `?assigned=1` (the
 * design's Scene Studio "Tailors" tab, as a link) narrows to the workshops
 * assigned to a costume in THIS production; those ids are read on the server
 * from the assignments the production actually has.
 */
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { PageShell } from '../../components/PageShell';
import { WordsProvider } from '../../components/site/Words';
import { TailorLibrary } from '../../components/TailorLibrary';
import { apiFetch, readSession } from '../../lib/proxy';
import { CATEGORIES } from '../../lib/tailors';
import { readPageWords } from '../../lib/site-words-server';

export const dynamic = 'force-dynamic';

export default async function Vendors({ searchParams }: {
  searchParams: Promise<{ assigned?: string; category?: string; words?: string | string[] }>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const { assigned, category, words: wordsAsked } = await searchParams;
  const start = CATEGORIES.find((c) => c.key === category)?.key ?? 'all';
  let assignedIds: string[] | null = null;
  let unreachable = false;
  if (session !== null && assigned === '1') {
    try {
      const scripts = await apiFetch<{ scripts?: { id: string }[] }>(session, `/v1/projects/${session.projectId}/scripts`);
      if (!scripts.ok) throw new Error(String(scripts.status));
      const ids = new Set<string>();
      for (const s of scripts.body.scripts ?? []) {
        const a = await apiFetch<{ assignments?: { vendorId: string }[] }>(
          session, `/v1/scripts/${s.id}/vendor-assignments?projectId=${session.projectId}`);
        if (!a.ok) throw new Error(String(a.status));
        for (const row of a.body.assignments ?? []) ids.add(row.vendorId);
      }
      assignedIds = [...ids];
    } catch {
      // A failed read is said as one, never shown as "no tailors on this production".
      unreachable = true;
    }
  }

  const title = <>Tailor <em>Network</em></>;
  if (session === null) return <PageShell active="vendors" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  if (unreachable) {
    return (
      <PageShell active="vendors" title={title} crumb="This production house’s own list">
        <ApiUnreachable what="the assignments in this production" />
      </PageShell>
    );
  }
  const words = await readPageWords('tailor-network', wordsAsked === 'edit');
  return (
    <WordsProvider page="tailor-network" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
      <PageShell active="vendors" title={title} crumb="This production house’s own list">
        <TailorLibrary key={start} assigned={assignedIds} start={start} />
      </PageShell>
    </WordsProvider>
  );
}
