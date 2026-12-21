/**
 * YOUR HOME (preview36 `renderRoleHome`) — Update 5, Prompt 6. A hero with
 * your first name and role, "Start here" tiles for your role (lib/roles.ts),
 * and your profile: your answers to your role's questions, as the server
 * keeps them. Edit them in /account.
 */
import Link from 'next/link';

import { FluentIcon } from '../../components/FluentIcon';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readRoles } from '../../lib/account-roles';
import { apiFetch, readSession } from '../../lib/proxy';
import { tileIcon } from '../../lib/area-icons';
import { LOOKS, ROLES } from '../../lib/roles';
import { hrefFor } from '../../lib/entities';
import { NeedsYou } from '../../components/NeedsYou';
import { PanelBoundary } from '../../components/PanelBoundary';

/* Home and Your account light "Who uses Costume AI" in the side menu (lib/nav.ts ROLE_ITEMS), and the breadcrumb named
   that page as their section, which neither is part of (the picture tour, 21 December 2026). Their section is Home. */
const HOME_SECTION = { name: 'Home', href: '/home' };

export const dynamic = 'force-dynamic';

interface Me { displayName: string | null; email: string; persona: string | null; role?: string; answers: Record<string, string | string[]>; verified: boolean }

/**
 * A GUEST'S OWN PAGE FOR A STUDIO TILE. A guest of the studio — cast, crew, a
 * director, a production house — is refused the studio's pages (the API's
 * guest allow-list), so on their Home a tile opens the page of their own
 * portal that their sidebar shows (lib/role-nav.ts), and a tile with no such
 * page is not drawn: a tile that opens a refusal is a promise the page cannot
 * keep (Update 5, found by journey J.6).
 */
function guestHref(persona: string | null, href: string): string | undefined {
  if (href === LOOKS) return persona === 'cast' ? '/portal/cast' : persona === 'production' ? '/portal/house' : '/portal/reviews';
  if (persona === 'cast' && href === '/measurements') return '/me/measurements';
  if (persona === 'cast' && href === '/moodboards') return '/me/moodboards';
  return undefined;
}

export default async function Home(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="roles" section={HOME_SECTION} title="Your home" crumb="Not signed in"><NoSession /></PageShell>;
  const [me, roles] = await Promise.all([apiFetch<Me>(session, '/v1/me').catch(() => null), readRoles()]);
  if (me === null || !me.ok) {
    return <PageShell active="roles" section={HOME_SECTION} title="Your home" crumb="Could not be read"><p className="prj__note" role="alert" data-testid="home-unread">Who you are could not be read. Refresh to try again.</p></PageShell>;
  }
  const def = ROLES.find((r) => r.key === (me.body.persona ?? 'designer')) ?? ROLES.find((r) => r.key === 'designer');
  const first = (me.body.displayName ?? me.body.email).split(/\s+/)[0] ?? '';
  const looks = hrefFor('production', session.projectId, { view: 'looks' });
  const guest = me.body.role === 'guest';
  const tiles = (def?.tiles ?? []).flatMap((t) => {
    if (!guest) return [{ tile: t, href: t.href === LOOKS ? looks : t.href }];
    const own = guestHref(me.body.persona, t.href);
    return own === undefined ? [] : [{ tile: t, href: own }];
  });
  // The questions are the API's (GET /v1/roles); unread, the profile says so rather than showing none.
  const questions = roles?.find((r) => r.key === def?.key)?.questions ?? null;
  const answered = (questions ?? []).filter((q) => me.body.answers[q.key] !== undefined);
  return (
    <PageShell active="roles" section={HOME_SECTION} title={<>Hello, <em>{first}</em></>} crumb={def?.label ?? 'Your home'}>
      {/* Update 5, Prompt 15d: what is waiting for you, at the top of Home. */}
      <PanelBoundary testid="needs-failed"><NeedsYou /></PanelBoundary>
      <div className="rol" data-testid="home" data-persona={me.body.persona ?? ''}>
        <section className="rol__home" aria-label="Start here">
          <p className="rol__about">{def?.label} · {def?.description}</p>
          <h4 className="rol__start">Start here</h4>
          <ul className="rol__tiles">
            {tiles.map(({ tile: t, href }) => (
              <li key={t.name}>
                <Link className="rol__tile" href={href} data-testid="home-tile"><FluentIcon name={tileIcon(t.href)} size={28} /><b>{t.name}</b><small>{t.what}</small></Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="rol__home" aria-label="Your profile" data-testid="home-profile">
          <h4 className="rol__start">Your profile</h4>
          {questions === null ? <p className="prj__note" role="alert">Your role&rsquo;s questions could not be read.</p> : answered.length === 0 ? <p className="know__hint">You have not answered your role&rsquo;s questions yet.</p> : (
            <dl className="hpf__facts">
              {answered.map((q) => {
                const a = me.body.answers[q.key];
                return <div key={q.key} data-testid="home-answer" data-question={q.key}><dt>{q.label}</dt><dd>{Array.isArray(a) ? a.join(', ') : a}</dd></div>;
              })}
            </dl>
          )}
          <p><Link href="/account" data-testid="home-account">Your account and answers</Link></p>
        </section>
      </div>
    </PageShell>
  );
}
