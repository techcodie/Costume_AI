/**
 * Garment measurement specifications — the list.
 *
 * A sibling of /measurements, not a replacement: that page is the cast's
 * body measurements, one row per character. This page is one card per
 * GARMENT size chart, which is why it lives one level under the same
 * "Sizes & Measurements" area rather than getting its own Sidebar entry.
 */
import Link from 'next/link';

import { DevBanner } from '../../../components/DevBanner';
import { MeasurementSpecList } from '../../../components/MeasurementSpecList';
import { Sidebar } from '../../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { apiFetch, readSession } from '../../../lib/proxy';
import type { Character, MeasurementCategory, MeasurementSpecificationSummary } from '../../../lib/api';

export const dynamic = 'force-dynamic';

export default async function MeasurementSpecsPage(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
) {
  /* `?character=<id>` opens the list with the new-specification form already
     bound to that character — the costume sheet's "make one for Vesna". The
     id is decided against the cast the page hands over, never trusted. */
  const query = await searchParams;
  const linkedCharacter = typeof query['character'] === 'string' && query['character'].trim() !== ''
    ? query['character'].trim() : null;
  const session = await readSession();

  if (session === null) {
    return (
      <Shell>
        <NoSession />
      </Shell>
    );
  }

  try {
    const [specs, categories, characters] = await Promise.all([
      apiFetch<{ specifications: MeasurementSpecificationSummary[] }>(
        session, `/v1/projects/${session.projectId}/measurement-specifications`,
      ),
      apiFetch<{ categories: MeasurementCategory[] }>(session, '/v1/measurement-categories'),
      apiFetch<{ characters: Character[] }>(session, `/v1/projects/${session.projectId}/characters`),
    ]);

    if (!specs.ok) {
      return (
        <Shell>
          <ApiUnreachable what="a project with no specifications yet looks the same as one that failed to load." />
        </Shell>
      );
    }

    return (
      <Shell>
        <MeasurementSpecList
          categories={categories.ok ? categories.body.categories : []}
          characters={characters.ok ? characters.body.characters : []}
          initial={specs.body.specifications}
          linkedCharacterId={linkedCharacter}
        />
      </Shell>
    );
  } catch {
    return (
      <Shell>
        <ApiUnreachable what="a project with no specifications yet looks the same as one that failed to load." />
      </Shell>
    );
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <Sidebar active="sizes" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Sizes <em>&amp; Measurements</em>
          </h1>
          <div className="page-head__crumb">
            <Link className="link" href="/measurements">Cast measurements</Link> · Garment specifications
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
