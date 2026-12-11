/**
 * WHO USES COSTUME AI (preview36 layer 18): the eight roles, what each does and
 * where each starts — the public explanation, linked from /sign-in (Update 5,
 * Prompt 6). Your own role's home, with your answers, is /home.
 *
 * A guest of a studio (cast, crew, a director invited to one production) is
 * refused the studio's own pages, so for a guest the tiles say where each role
 * starts without linking there: a tile that opens a refusal is a promise the
 * page cannot keep, the same rule as Home's tiles.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { SectionTabs } from '../../components/SectionTabs';
import { apiFetch, readSession } from '../../lib/proxy';
import { LOOKS, ROLES, isRoleKey, roleOf } from '../../lib/roles';
import { hrefFor } from '../../lib/entities';
import { isGuest } from '../../lib/role-nav';

export const dynamic = 'force-dynamic';

export default async function Roles({ searchParams }: { searchParams: Promise<{ role?: string }> }): Promise<React.ReactElement> {
  const { role } = await searchParams;
  const session = await readSession();
  const title = <>Who uses <em>Costume AI</em></>;
  const key = isRoleKey(role) ? role : 'designer';
  const def = roleOf(key);
  const looks = session === null ? '/sign-in' : hrefFor('production', session.projectId, { view: 'looks' });
  const me = session === null ? null : await apiFetch<{ persona: string | null; role?: string }>(session, '/v1/me').catch(() => null);
  const guest = me !== null && me.ok && isGuest(me.body.persona, me.body.role ?? null);
  return (
    <PageShell active="roles" title={title} crumb="Eight roles, and where each starts">
      <div className="rol" data-testid="roles">
        <p className="prj__note" data-testid="roles-accounts">
          Everyone signs up as one of these roles and sees what that role uses.{' '}
          {session === null
            ? <Link href={`/sign-up/${key}`} data-testid="roles-sign-up">Create a {def.label.toLowerCase()} account</Link>
            : <Link href="/home" data-testid="roles-home">Your own home</Link>}
        </p>
        {guest ? (
          <p className="know__hint" data-testid="roles-guest">
            You were invited to one production as a guest, so the pages below belong to the studio&rsquo;s own team. Yours are in the menu.
          </p>
        ) : null}
        <SectionTabs tabs={ROLES.map((r) => ({ key: r.key, label: r.label, href: `/roles?role=${r.key}` }))} active={key} label="Roles" testid="role-tab" />
        <section className="rol__home" aria-label={def.label} data-testid="role-home" data-role={key}>
          <h3 className="rol__name">{def.label}</h3>
          <p className="rol__about">{def.description}</p>
          <h4 className="rol__start">Start here</h4>
          <ul className="rol__tiles">
            {def.tiles.map((t) => (
              <li key={t.name}>
                {guest ? (
                  <div className="rol__tile rol__tile--plain" data-testid="role-tile">
                    <b>{t.name}</b>
                    <small>{t.what}</small>
                  </div>
                ) : (
                  <Link className="rol__tile" href={t.href === LOOKS ? looks : t.href} data-testid="role-tile">
                    <b>{t.name}</b>
                    <small>{t.what}</small>
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {key === 'tailor' ? <p className="know__hint">A workshop&rsquo;s own desk opens from the link its designer sends it.</p> : null}
        </section>
      </div>
    </PageShell>
  );
}
