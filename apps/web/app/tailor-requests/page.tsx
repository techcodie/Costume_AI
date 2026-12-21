/**
 * TAILOR REQUESTS — sir's 7 December page (components/people/TailorStudio.tsx):
 * Directory, Catalogues, Send requests and Track orders, by `?pill=`. A request
 * being written — `?new=1`, or any of the deep links below — opens under Send
 * requests in the app's own form and inbox (components/TailorRequestsInbox.tsx);
 * `?tab=requests` opens that inbox — every request with its replies, its
 * Gallery and its Orders board — without a form.
 *
 * Before it: what your team has sent to workshops, with their replies
 * (and, on a tailor's own account, first what designers have sent the desks it
 * keeps: components/WorkshopRequests.tsx, D34; preview36 completion)
 * (preview25's "Tailor Requests" under My Space; Update 3, Prompt 3b).
 *
 * Read on the client from one table. The filters are the address's:
 * `?vendorId=` for one workshop (the profile's Message opens it so), `?project=`
 * for one production, and `?new=1` opens the New request form — with `&like=`
 * a piece of that workshop's catalogue, by id, which the form names in its
 * subject and note ("a piece like this", from the catalogue's lightbox) — or
 * `&change=` a costume's change key, which the form starts with chosen (a
 * costume's next step, "Send to a workshop"; Appendix J, J.1 step 5).
 * `?tab=gallery` or `?tab=board` opens on preview36's Gallery or Orders board.
 */
import Link from 'next/link';

import { TailorStudio, type TailorPill } from '../../components/people/TailorStudio';
import { StudioIcon } from '../../components/studio/StudioIcon';
import { TailorRequestsInbox } from '../../components/TailorRequestsInbox';
import { WorkshopRequests } from '../../components/WorkshopRequests';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import { loadProjectTitles } from '../../lib/project-profile';

export const dynamic = 'force-dynamic';

/** The page's name: its own head says it, and the breadcrumb leaves out a crumb that would say it again. */
const NAME = 'Tailor Requests';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A derived costume change, `c:CHARACTER:<scene key>` — the shape the API's request route accepts. */
const CHANGE_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;

export default async function TailorRequestsPage({ searchParams }: {
  searchParams: Promise<{ vendorId?: string; project?: string; new?: string; like?: string; change?: string; tab?: string; pill?: string }>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const q = await searchParams;
  const vendorId = typeof q.vendorId === 'string' && UUID.test(q.vendorId) ? q.vendorId : null;
  const project = typeof q.project === 'string' && UUID.test(q.project) ? q.project : null;
  const like = vendorId !== null && typeof q.like === 'string' && UUID.test(q.like) ? q.like : null;
  const change = typeof q.change === 'string' && CHANGE_KEY.test(q.change) ? q.change : null;
  /* `?tab=`: preview36's three tabs — Requests (the default), Gallery, Orders board. */
  const tab = q.tab === 'gallery' ? 'gallery' : q.tab === 'board' ? 'board' : 'requests';
  if (session === null) {
    return (
      <PageShell active="tailor-requests" title={<>Tailor <em>Requests</em></>} crumb="Not signed in">
        <NoSession />
      </PageShell>
    );
  }
  /* Names for the filter badges and the form, matched by id. A failed read leaves them unnamed, never wrong. */
  const [vendors, projects, me] = await Promise.all([
    apiFetch<{ vendors?: { id: string; name: string }[] }>(session, '/v1/vendors').catch(() => null),
    loadProjectTitles(session),
    apiFetch<{ persona?: string | null }>(session, '/v1/me').catch(() => null),
  ]);
  /* A tailor's own account: what designers sent its workshop comes first (the tile's promise; D34). */
  const tailor = me !== null && me.ok && me.body.persona === 'tailor';
  const vendorName = vendorId === null || vendors === null || !vendors.ok ? null
    : (vendors.body.vendors ?? []).find((v) => v.id === vendorId)?.name ?? null;
  const titleOf = (id: string | null): string | null => (id === null || !projects.ok ? null
    : projects.value.find((p) => p.id === id)?.title ?? null);
  /* The app's form and inbox: asked for by `?new=1`, or by a deep link that names a workshop, a production, a piece, a costume or a tab. */
  const composing = q.new === '1' || vendorId !== null || project !== null || change !== null || q.tab === 'requests' || q.tab === 'gallery' || q.tab === 'board';
  const asked = q.pill;
  const pill: TailorPill = composing ? 'req' : asked === 'cats' || asked === 'req' || asked === 'trk' ? asked : 'dir';
  /* A tailor's own account is the workshop, not a studio choosing one: its desk first, then the inbox, as before. */
  if (tailor) {
    return (
      <PageShell active="tailor-requests" title={<>Tailor <em>Requests</em></>}
        crumb={`${vendorId === null ? 'Every workshop' : (vendorName ?? 'One workshop')} · ${project === null ? 'every production' : (titleOf(project) ?? 'one production')}`}>
        <WorkshopRequests session={session} />
        <TailorRequestsInbox vendorId={vendorId} vendorName={vendorName} project={project} projectTitle={titleOf(project)}
          productionTitle={titleOf(session.projectId)} openNew={q.new === '1'} likePieceId={like} carryChangeKey={change} initialTab={tab} />
      </PageShell>
    );
  }
  return (
    <PageShell active="tailor-requests" title={<>Tailor <em>Requests</em></>} bare keepCrumbs named={NAME}
      crumb={`${vendorId === null ? 'Every workshop' : (vendorName ?? 'One workshop')} · ${project === null ? 'every production' : (titleOf(project) ?? 'one production')}`}>
      <div className="sv-abp sv-sup sv-tnp sv-own" data-testid="s7-tailor-page">
        <div className="sv-sp-head">
          <span className="sv-sp-logo"><StudioIcon n="users" s={12} sw={2} /></span>
          <h1 className="sv-sp-title">{NAME}</h1>
          <span className="sv-ms-sub">My Space · verified workshops, catalogues, patterns, quotes and orders</span>
          <Link className="sv-x sv-sp-x sv-a" href="/studio/my-space" data-testid="s7-tailor-close">✕ Close</Link>
        </div>
        <TailorStudio pill={pill} compose={composing ? (
          <TailorRequestsInbox vendorId={vendorId} vendorName={vendorName} project={project} projectTitle={titleOf(project)}
            productionTitle={titleOf(session.projectId)} openNew={q.new === '1'} likePieceId={like} carryChangeKey={change} initialTab={tab} />
        ) : null} />
      </div>
    </PageShell>
  );
}
