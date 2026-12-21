/**
 * EVERY /admin PAGE IS SIR'S CMS (design/uploads/costume-cms-7dec.html; docs/cms.md).
 *
 * The frame is his: his sidebar, his top bar, his layer. Who may see it is the
 * server's decision, asked here once — GET /v1/admin/cms/me answers for a
 * platform administrator and refuses everyone else with one sentence, which is
 * what they read. A person who is not signed in gets the sign-in panel.
 */
/* The studio's stylesheets (../studio-sheets.ts), first, so this segment's own sheets follow them as before. */
import '../studio-sheets';
import type { ReactNode } from 'react';

import { CmsShell, type CmsMe } from '../../components/cms/CmsShell';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Costume <em>CMS</em></>;
  if (session === null) return <PageShell active="admin" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const me = await apiFetch<CmsMe & { error?: string }>(session, '/v1/admin/cms/me');
  if (!me.ok) {
    return (
      <PageShell active="admin" title={title} crumb="For the platform's administrators">
        <p className="prj__note" role="alert" data-testid="admin-refused">{me.body?.error ?? 'The admin panel could not be read. Refresh to try again.'}</p>
      </PageShell>
    );
  }
  const { name, email, role, modules, roleKey, sections } = me.body;
  return <CmsShell me={{ name, email, role, modules, roleKey, sections: sections ?? null }}>{children}</CmsShell>;
}
