/**
 * Creative talent: one profile — portfolio, jobs and reviews, and preview36's
 * Hire, Messages, Documents & notes and Charges (components/TalentExtras.tsx).
 */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { TalentProfile } from '../../../components/TalentMarket';
import { loadProjects } from '../../../lib/project-profile';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const productions = session === null ? null : await loadProjects(session);
  return (
    <PageShell active="graphic-designers" title={<>Graphic <em>Designers</em></>} crumb={session === null ? 'Not signed in' : 'Creative talent'}>
      {session === null ? <NoSession /> : (
        <TalentProfile
          id={(await params).id}
          orgId={session.orgId}
          productions={productions?.ok === true ? productions.value.map((p) => ({ id: p.id, title: p.title })) : []}
        />
      )}
    </PageShell>
  );
}
