/**
 * WHO USES COSTUME AI (preview36 layer 18: the eight roles, their sign-up
 * questions and their homes). `?role=` chooses one; each has its tiles to the
 * pages that role uses today, and your own answers (components/RoleProfile.tsx).
 * Accounts per role are not built (D17), and the page says so first.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { RoleProfile } from '../../components/RoleProfile';
import { SectionTabs } from '../../components/SectionTabs';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import { LOOKS, ROLES, isRoleKey, roleOf } from '../../lib/roles';

export const dynamic = 'force-dynamic';

export default async function Roles({ searchParams }: { searchParams: Promise<{ role?: string }> }): Promise<React.ReactElement> {
  const { role } = await searchParams;
  const session = await readSession();
  const title = <>Who uses <em>Costume AI</em></>;
  if (session === null) return <PageShell active="roles" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const me = await apiFetch<{ userId: string }>(session, '/v1/me').catch(() => null);
  const userId = me?.ok === true ? me.body.userId : '';
  const key = isRoleKey(role) ? role : 'designer';
  const def = roleOf(key);
  const looks = `/projects/${encodeURIComponent(session.projectId)}/looks`;
  return (
    <PageShell active="roles" title={title} crumb="Eight roles, and where each starts">
      <div className="rol" data-testid="roles">
        <p className="prj__note" data-testid="roles-not-built">
          Accounts for each role are not built yet (D17): everyone signs in to the same kind of account and sees every page.
          A role here shows where it starts, and keeps your answers in this browser; it does not change what you can see.
        </p>
        <SectionTabs tabs={ROLES.map((r) => ({ key: r.key, label: r.label, href: `/roles?role=${r.key}` }))} active={key} label="Roles" testid="role-tab" />
        <section className="rol__home" aria-label={def.label} data-testid="role-home" data-role={key}>
          <h3 className="rol__name">{def.label}</h3>
          <p className="rol__about">{def.description}</p>
          <h4 className="rol__start">Start here</h4>
          <ul className="rol__tiles">
            {def.tiles.map((t) => (
              <li key={t.name}>
                <Link className="rol__tile" href={t.href === LOOKS ? looks : t.href} data-testid="role-tile">
                  <b>{t.name}</b>
                  <small>{t.what}</small>
                </Link>
              </li>
            ))}
          </ul>
          {key === 'tailor' ? <p className="know__hint">A workshop&rsquo;s own desk opens from the link its designer sends it.</p> : null}
        </section>
        <RoleProfile orgId={session.orgId} userId={userId} role={key} />
      </div>
    </PageShell>
  );
}
