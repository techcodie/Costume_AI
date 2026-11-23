import Link from 'next/link';
import { notFound } from 'next/navigation';

import { MeasurementSpecEditor } from '../../../../components/MeasurementSpecEditor';
import { ConnectedLayout } from '../../../../components/ConnectedPanel';
import { RecordElsewhere } from '../../../../components/RecordElsewhere';
import { findElsewhere } from '../../../../lib/elsewhere';
import { hrefFor } from '../../../../lib/entities';
import { PageShell } from '../../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../../components/StatePanels';
import { apiFetch, readSession, unreadable } from '../../../../lib/proxy';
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
  let missing = false;
  try {
    const result = await apiFetch<MeasurementSpecificationDetail>(
      session, `/v1/measurement-specifications/${id}?projectId=${session.projectId}`,
    );
    /*
     * DECIDED HERE, THROWN BELOW. `notFound()` works by throwing, and this
     * used to call it inside the try — so the catch that exists for a dead
     * API swallowed the not-found and rendered "Cannot reach the breakdown
     * service · Start the API, then reload" for a specification that simply
     * does not exist. The API had answered; the page said it had not. Found
     * by driving a deep link to an unknown id.
     */
    missing = result.status === 404;
    /*
     * A 5xx is the API failing, not the specification being absent. It fell
     * through to the `notFound()` below, so a specification that exists read
     * as one that does not — the inverse of the defect above, and as false.
     */
    unreachable = unreadable(result);
    detail = result.ok ? result.body : null;
  } catch {
    unreachable = true;
  }
  if (missing) {
    /* Update 5, Prompt 15b: a specification in another production is one switch away, not "not found". */
    const where = await findElsewhere(session, 'specification', id);
    if (where === null) notFound();
    return <Shell crumb={where.label}><RecordElsewhere where={where} noun="Specification" href={hrefFor('specification', id)} /></Shell>;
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
      {/* Update 5, Prompt 15b: the specification's Connected rail. */}
      {/* Beneath, not beside: the fitting canvas needs the width (ConnectedLayout). */}
      <ConnectedLayout kind="specification" id={detail.id} below>
      <MeasurementSpecEditor
        initial={detail}
        categories={categories.ok ? categories.body.categories : []}
        poms={poms.ok ? poms.body.poms : []}
        characters={characters.ok ? characters.body.characters : []}
        scripts={scripts.ok ? scripts.body.scripts : []}
      />
      </ConnectedLayout>
    </Shell>
  );
}

function Shell({ crumb, children }: { crumb: string; children: React.ReactNode }) {
  return (
    <PageShell
      active="sizes"
      title={<>Sizes <em>&amp; Measurements</em></>}
      crumb={<><Link className="link" href="/measurements/specs">← Specifications</Link> · {crumb}</>}
      item={crumb}
    >
      {children}
    </PageShell>
  );
}
