/**
 * The teacher's group pages: My Space, Design Studio, Content Studio,
 * Operations, Components and Resources, each opened from its card's title in
 * his side menu (components/studio/StudioHub.tsx).
 *
 * Design Studio's fixed words are sir's to change in Live editing (0228; key
 * "design-studio"). Only that group reads them and is wrapped in WordsProvider;
 * every other group renders as it did, with no provider, so its texts are the
 * design's own. The group's name, line and cards are the side menu's, not words.
 */
import { notFound } from 'next/navigation';

import { PageShell } from '../../../components/PageShell';
import type { SidebarMe } from '../../../components/Sidebar';
import { WordsProvider } from '../../../components/site/Words';
import { StudioHub } from '../../../components/studio/StudioHub';
import { NoSession } from '../../../components/StatePanels';
import type { NavCounts } from '../../../lib/nav';
import { apiFetch, readSession } from '../../../lib/proxy';
import { ROLE_SIDEBARS, isGuest, sidebarFor, visibleNavKeys } from '../../../lib/role-nav';
import { STUDIO_SIDE, studioTypeCards, type StudioGroup, type StudioTypeCard } from '../../../lib/studio';
import { toStudioGroups } from '../../../lib/studio-roles';
import { applyToRoleGroups, arrangeSide } from '../../../lib/site-menus';
import { readSiteMenus } from '../../../lib/site-server';
import { readPageWords } from '../../../lib/site-words-server';

/**
 * WHAT THIS ACCOUNT'S GROUP HOLDS: the same subjects as its side menu's card, drawn as his cards. A production house
 * invited to a studio has two in its My Space (Productions, Discussion room), and this page listed the designer's
 * fourteen, each opening on "could not be read" (the UI sweep, 9 December 2026). An account with a side menu of its
 * own gets its card's items, with his icon and caption wherever he drew the same subject; any other account sees his
 * group, less what its role cannot open. Null when this account has nothing in the group.
 */
function forAccount(his: StudioGroup, me: SidebarMe | null, site: Awaited<ReturnType<typeof readSiteMenus>>): StudioGroup | null {
  const persona = me?.persona ?? null;
  const guest = me !== null && isGuest(persona, me.role);
  if (guest || (persona !== null && ROLE_SIDEBARS[persona] !== undefined)) {
    const own = applyToRoleGroups(toStudioGroups(sidebarFor(persona, me?.role)), site).find((x) => x.slug === his.slug);
    if (own === undefined || own.items.length === 0) return null;
    return { ...his, items: own.items.map((i) => {
      const drawn = his.items.find((h) => h.key === i.key);
      return drawn === undefined ? i : { ...drawn, label: i.label, href: i.href };
    }) };
  }
  const visible = visibleNavKeys(persona, me?.role);
  if (visible === null) return his;
  const items = his.items.filter((i) => visible.has(i.key));
  return items.length === 0 ? null : { ...his, items };
}

export const dynamic = 'force-dynamic';

export default async function StudioGroupPage({ params, searchParams }: {
  params: Promise<{ group: string }>;
  searchParams: Promise<{ words?: string | string[] }>;
}): Promise<React.ReactElement> {
  const { group } = await params;
  /* His side menu as sir's CMS arranges it: a group hidden there has no page, and its items, names and order are the side menu's. */
  const site = await readSiteMenus();
  const side = arrangeSide(STUDIO_SIDE, site).filter((x) => x.hub !== false);
  const at = side.findIndex((x) => x.slug === group);
  const g = side[at];
  if (g === undefined) notFound();
  const session = await readSession();
  if (session === null) return <PageShell active={`studio-${g.slug}`} title={g.n} crumb="Not signed in"><NoSession /></PageShell>;
  const me = await apiFetch<SidebarMe>(session, '/v1/me').then((r) => (r.ok ? r.body : null)).catch(() => null);
  const shown = forAccount(g, me, site);
  /* A section with nothing in it for this account is not a page (404), and says so in words — see not-found.tsx. */
  if (shown === null) notFound();
  let counts: NavCounts | null = null;
  /* His content-type strip, on My Space and Content Studio as his file draws it. */
  let types: StudioTypeCard[] | null = null;
  {
    // A guest starts no production, so the strip of kinds to start one with is not theirs; and a guest's token is
    // refused the studio's counts (apps/api/src/auth/guests.ts), so they are not asked for.
    const guest = me !== null && isGuest(me.persona, me.role);
    const strip = (g.slug === 'my-space' || g.slug === 'content-studio') && !guest;
    const [r, ct, cc] = await Promise.all([
      guest ? null : apiFetch<{ counts?: NavCounts }>(session, `/v1/nav-counts?projectId=${encodeURIComponent(session.projectId)}`).catch(() => null),
      strip ? apiFetch<{ contentTypes: { key: string; label: string; description: string; enabled: boolean }[] }>(session, '/v1/content-types').catch(() => null) : null,
      strip ? apiFetch<{ counts: Record<string, number> }>(session, '/v1/content-types/counts').catch(() => null) : null,
    ]);
    counts = r !== null && r.ok ? r.body.counts ?? null : null;
    if (ct !== null && ct.ok) types = studioTypeCards(ct.body.contentTypes, cc !== null && cc.ok ? cc.body.counts : null);
  }
  const page = (
    <PageShell active={`studio-${g.slug}`} title={g.n} crumb={g.cap} bare>
      <StudioHub group={shown} number={at + 1} counts={counts} types={types} />
    </PageShell>
  );
  if (g.slug !== 'design-studio') return page;
  const words = await readPageWords('design-studio', (await searchParams).words === 'edit');
  return (
    <WordsProvider page="design-studio" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
      {page}
    </WordsProvider>
  );
}
