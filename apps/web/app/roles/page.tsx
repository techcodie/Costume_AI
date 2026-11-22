/**
 * WHO USES COSTUME AI (preview36 layer 18): the eight roles, what each does and
 * where each starts — the public explanation, linked from /sign-in (Update 5,
 * Prompt 6). Your own role's home, with your answers, is /home.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { SectionTabs } from '../../components/SectionTabs';
import { readSession } from '../../lib/proxy';
import { LOOKS, ROLES, isRoleKey, roleOf } from '../../lib/roles';
import { hrefFor } from '../../lib/entities';

export const dynamic = 'force-dynamic';

export default async function Roles({ searchParams }: { searchParams: Promise<{ role?: string }> }): Promise<React.ReactElement> {
  const { role } = await searchParams;
  const session = await readSession();
  const title = <>Who uses <em>Costume AI</em></>;
  const key = isRoleKey(role) ? role : 'designer';
  const def = roleOf(key);
  const looks = session === null ? '/sign-in' : hrefFor('production', session.projectId, { view: 'looks' });
  return (
    <PageShell active="roles" title={title} crumb="Eight roles, and where each starts">
      <div className="rol" data-testid="roles">
        <p className="prj__note" data-testid="roles-accounts">
          Everyone signs up as one of these roles and sees what that role uses.{' '}
          {session === null
            ? <Link href={`/sign-up/${key}`} data-testid="roles-sign-up">Create a {def.label.toLowerCase()} account</Link>
            : <Link href="/home" data-testid="roles-home">Your own home</Link>}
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
      </div>
    </PageShell>
  );
}
