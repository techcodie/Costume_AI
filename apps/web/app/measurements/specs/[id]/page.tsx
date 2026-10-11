import Link from 'next/link';
import { notFound } from 'next/navigation';

import { DevBanner } from '../../../../components/DevBanner';
import { MeasurementSpecEditor } from '../../../../components/MeasurementSpecEditor';
import { Sidebar } from '../../../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../../../components/StatePanels';
import { apiFetch, readSession } from '../../../../lib/proxy';
import type {
  Character, MeasurementCategory, MeasurementSpecificationDetail, PomDefinition, ScriptSummary,
} from '../../../../lib/api';

export const dynamic = 'force-dynamic';

export default async function MeasurementSpecPage(
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const session = await readSession();

  if (session === null) {
    return (
      <Shell crumb="not signed in">
        <NoSession />
      </Shell>
    );
  }

  let detail: MeasurementSpecificationDetail | null = null;
  let unreachable = false;
  try {
    const result = await apiFetch<MeasurementSpecificationDetail>(
      session, `/v1/measurement-specifications/${id}?projectId=${session.projectId}`,
    );
    if (result.status === 404) notFound();
    detail = result.ok ? result.body : null;
  } catch {
    unreachable = true;
  }

  if (unreachable) {
    return (
      <Shell crumb="unreachable">
        <ApiUnreachable what="a specification with no POMs yet looks the same as one that failed to load." />
      </Shell>
    );
  }
  if (detail === null) notFound();

  const [categories, poms, characters, scripts] = await Promise.all([
    apiFetch<{ categories: MeasurementCategory[] }>(session, '/v1/measurement-categories'),
    apiFetch<{ poms: PomDefinition[] }>(session, '/v1/pom-definitions'),
    apiFetch<{ characters: Character[] }>(session, `/v1/projects/${detail.projectId}/characters`),
    apiFetch<{ scripts: ScriptSummary[] }>(session, `/v1/projects/${detail.projectId}/scripts`),
  ]);

  return (
    <Shell crumb={detail.name}>
      <MeasurementSpecEditor
        initial={detail}
        categories={categories.ok ? categories.body.categories : []}
        poms={poms.ok ? poms.body.poms : []}
        characters={characters.ok ? characters.body.characters : []}
        scripts={scripts.ok ? scripts.body.scripts : []}
      />
    </Shell>
  );
}

function Shell({ crumb, children }: { crumb: string; children: React.ReactNode }) {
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
            <Link className="link" href="/measurements/specs">← Specifications</Link> · {crumb}
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
