/**
 * The teacher's group pages: My Space, Design Studio, Content Studio,
 * Operations, Components and Resources, each opened from its card's title in
 * his side menu (components/studio/StudioHub.tsx).
 */
import { notFound } from 'next/navigation';

import { PageShell } from '../../../components/PageShell';
import { StudioHub } from '../../../components/studio/StudioHub';
import { NoSession } from '../../../components/StatePanels';
import type { NavCounts } from '../../../lib/nav';
import { apiFetch, readSession } from '../../../lib/proxy';
import { STUDIO_SIDE, studioTypeCards, type StudioTypeCard } from '../../../lib/studio';
import { arrangeSide } from '../../../lib/site-menus';
import { readSiteMenus } from '../../../lib/site-server';

export const dynamic = 'force-dynamic';

export default async function StudioGroupPage({ params }: { params: Promise<{ group: string }> }): Promise<React.ReactElement> {
  const { group } = await params;
  /* His side menu as sir's CMS arranges it: a group hidden there has no page, and its items, names and order are the side menu's. */
  const side = arrangeSide(STUDIO_SIDE, await readSiteMenus()).filter((x) => x.hub !== false);
  const at = side.findIndex((x) => x.slug === group);
  const g = side[at];
  if (g === undefined) notFound();
  const session = await readSession();
  if (session === null) return <PageShell active={`studio-${g.slug}`} title={g.n} crumb="Not signed in"><NoSession /></PageShell>;
  let counts: NavCounts | null = null;
  /* His content-type strip, on My Space and Content Studio as his file draws it. */
  let types: StudioTypeCard[] | null = null;
  {
    const strip = g.slug === 'my-space' || g.slug === 'content-studio';
    const [r, ct, cc] = await Promise.all([
      apiFetch<{ counts?: NavCounts }>(session, `/v1/nav-counts?projectId=${encodeURIComponent(session.projectId)}`).catch(() => null),
      strip ? apiFetch<{ contentTypes: { key: string; label: string; description: string; enabled: boolean }[] }>(session, '/v1/content-types').catch(() => null) : null,
      strip ? apiFetch<{ counts: Record<string, number> }>(session, '/v1/content-types/counts').catch(() => null) : null,
    ]);
    counts = r !== null && r.ok ? r.body.counts ?? null : null;
    if (ct !== null && ct.ok) types = studioTypeCards(ct.body.contentTypes, cc !== null && cc.ok ? cc.body.counts : null);
  }
  return (
    <PageShell active={`studio-${g.slug}`} title={g.n} crumb={g.cap} bare>
      <StudioHub group={g} number={at + 1} counts={counts} types={types} />
    </PageShell>
  );
}
