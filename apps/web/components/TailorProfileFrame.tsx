/**
 * A WORKSHOP'S PROFILE — the hero, the nine tabs and the "Working on" bar
 * (preview25 `openTailorProfile`, design line 16160; Update 3, Prompt 3b),
 * shared by every tab's page. Server-rendered: the vendor row, the hero's media
 * and the tab counts are read once, here, and each tab renders its own panel.
 *
 * ── THE HERO SAYS ONLY WHAT IS STORED ──
 *
 * Each stat — your team's average, reviews, active orders, delivered, average
 * turnaround, on time — appears only when there is something to compute it
 * from, and says how many rows it is from. The design's "LIVE WORKSHOP · 2:18"
 * video, its "Verified workshop" badge and its stars are not copied: a video is
 * a link the team added, captioned with who added it and when, and the rating is
 * "4.5 of 5" in words.
 *
 * ── EVERY TAB SENDS, AND THE BAR SAYS WHERE TO ──
 *
 * Below the tabs, as in the design, the Working-on bar names the production
 * every send is tagged to. Changing it changes the session's production — the
 * same cookie every page reads — so each tab below follows.
 *
 * ── TABS ARE URLS, AND THEIR COUNTS ARE ROWS ──
 *
 * Patterns N, Raw Material N open, Inventory N we're sending, Budgeting N lines:
 * each a count of rows the tab itself lists, or nothing when it cannot be read.
 */
import Link from 'next/link';

import { apiFetch, readSession } from '../lib/proxy';
import { loadProjectTitles } from '../lib/project-profile';
import { KIND_LABEL, TAILOR_TABS, addedBy, type TailorProfile, type TailorVendor } from '../lib/tailors';
import { ApiUnreachable, NoSession } from './StatePanels';
import { CurrentTabInView } from './CurrentTabInView';
import { Monogram } from './Monogram';
import { NavIcon } from './NavIcon';
import { PageShell } from './PageShell';
import { TailorHeroActions } from './TailorHeroActions';
import { TailorWorkingOn } from './TailorWorkingOn';
import { hrefFor, viewOptions } from '../lib/entities';
import { ConnectedLayout } from './ConnectedPanel';

export async function TailorProfileFrame({ id, tab, children }: {
  id: string;
  tab: string;
  /** The tab's panel, given the workshop and the Working-on production (its title when it could be read). */
  children: (vendor: TailorVendor, projectId: string, projectTitle: string | null) => React.ReactNode;
}): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) {
    return (
      <PageShell active="vendors" title={<>Tailor <em>Network</em></>} crumb="Not signed in">
        <NoSession />
      </PageShell>
    );
  }
  const vid = encodeURIComponent(id);
  let vendor: TailorVendor | undefined;
  let profile: TailorProfile | null = null;
  const counts: Record<string, string | null> = {};
  let latestOpenId: string | null = null;
  let projects: { id: string; title: string }[] = [];
  let unreachable = false;
  try {
    const [list, prof, pats, raw, inv, lines, reqs, prods] = await Promise.all([
      apiFetch<{ vendors?: TailorVendor[] }>(session, '/v1/vendors'),
      apiFetch<TailorProfile>(session, `/v1/vendors/${vid}/profile`),
      apiFetch<{ count?: number }>(session, `/v1/patterns?vendorId=${vid}`),
      apiFetch<{ open?: number }>(session, `/v1/projects/${session.projectId}/material-requests?vendorId=${vid}`),
      apiFetch<{ count?: number }>(session, `/v1/inventory?dispatchVendorId=${vid}`),
      apiFetch<{ lines?: unknown[] }>(session, `/v1/vendors/${vid}/budget-lines?projectId=${session.projectId}`),
      apiFetch<{ latestOpenId?: string | null }>(session, `/v1/vendors/${vid}/request-counts`),
      loadProjectTitles(session),
    ]);
    if (!list.ok) throw new Error(String(list.status));
    vendor = (list.body.vendors ?? []).find((v) => v.id === id);
    profile = prof.ok ? prof.body : null;
    counts['patterns'] = pats.ok ? String(pats.body.count ?? 0) : null;
    counts['raw-material'] = raw.ok ? `${raw.body.open ?? 0} open` : null;
    counts['inventory'] = inv.ok ? String(inv.body.count ?? 0) : null;
    const lineCount = lines.ok ? (lines.body.lines ?? []).length : null;
    counts['budgeting'] = lineCount === null ? null : `${lineCount} line${lineCount === 1 ? '' : 's'}`;
    latestOpenId = reqs.ok ? (reqs.body.latestOpenId ?? null) : null;
    projects = prods.ok ? prods.value : [];
  } catch {
    unreachable = true;
  }

  if (unreachable || vendor === undefined) {
    return (
      <PageShell active="vendors" title={<>Tailor <em>Network</em></>} crumb={unreachable ? 'Could not be read' : 'Not found'}>
        {unreachable ? <ApiUnreachable what="this workshop" /> : (
          <section className="panel" data-testid="tailor-not-found">
            <p>That workshop is not in this organisation&rsquo;s list. <Link href="/vendors">Back to the Tailor Network</Link></p>
          </section>
        )}
      </PageShell>
    );
  }

  const s = vendor.stats;
  const stats: { label: string; value: string; from: string; testid: string }[] = [];
  if (s.reviewAverage !== null) stats.push({ label: 'Team average', value: `${s.reviewAverage.toFixed(1)} of 5`, from: `from ${s.reviewCount} review${s.reviewCount === 1 ? '' : 's'} by your team`, testid: 'rating' });
  if (s.reviewCount > 0) stats.push({ label: 'Reviews', value: String(s.reviewCount), from: 'by your team', testid: 'reviews' });
  if (s.activeOrders > 0) stats.push({ label: 'Active orders', value: String(s.activeOrders), from: 'sent, accepted, in progress or ready', testid: 'active' });
  if (s.deliveredOrders > 0) stats.push({ label: 'Delivered', value: String(s.deliveredOrders), from: 'orders marked delivered', testid: 'delivered' });
  if (s.avgTurnaroundDays !== null) stats.push({ label: 'Avg. turnaround', value: `${s.avgTurnaroundDays} days`, from: `from ${s.turnaroundFrom} delivered order${s.turnaroundFrom === 1 ? '' : 's'}`, testid: 'turnaround' });
  if (s.onTime !== null) stats.push({ label: 'On time', value: `${s.onTime.n} of ${s.onTime.of}`, from: 'delivered by the due date', testid: 'on-time' });

  return (
    <PageShell
      active="vendors"
      item={vendor.name}
      title={<>{vendor.name.split(' ').slice(0, -1).join(' ')} <em>{vendor.name.split(' ').slice(-1)[0]}</em></>}
      crumb={`${KIND_LABEL[vendor.kind] ?? vendor.kind}${vendor.city === null ? '' : ` · ${vendor.city}`}`}
    >
      {/* No "‹ Back to Tailor Network" of its own (before the deploy, 23 November 2026):
          the breadcrumb right above already has Back and Tailor Network. preview36 draws
          both (15578, 11358); the user asked for one. */}
      {/* Update 5, Prompt 15b: the workshop's Connected rail, beside every tab. */}
      <ConnectedLayout kind="vendor" id={vendor.id}>
      <section className="tprof__hero" data-testid="tprof-hero" data-vendor={vendor.id}>
        <div className="tprof__media">
          <div className="tprof__cover">
            {profile?.coverUrl == null ? <Monogram name={vendor.name} size="fill" /> : (
              <img src={profile.coverUrl} alt={`${vendor.name} — cover`} />
            )}
            {profile?.videoUrl == null ? null : (
              <a className="tprof__play" href={profile.videoUrl} target="_blank" rel="noopener noreferrer"
                data-testid="tprof-video">
                <span aria-hidden="true">▶</span>
                <span className="visually-hidden">Open the workshop walkthrough video (new tab)</span>
              </a>
            )}
          </div>
          {profile?.videoUrl == null ? (
            <p className="tprof__media-note">No workshop video linked. Add a link under Workshop details.</p>
          ) : (
            <div className="tprof__media-foot">
              <b>Workshop walkthrough</b>
              <small>Link added by {addedBy(profile.videoSetBy ?? 'a member', profile.videoSetAt)}</small>
            </div>
          )}
        </div>

        <div className="tprof__info">
          <div className="tprof__name-row">
            {/* The page's head line above is the workshop's name; the card said it a second time, a line below (sir,
                20 December: a page names itself once). It stays for a screen reader, as the card's heading. */}
            <h2 className="tprof__name visually-hidden" data-testid="tprof-name">{vendor.name}</h2>
            {vendor.standing === 'preferred' ? (
              <span className="tprof__standing" data-testid="tprof-standing"
                aria-label={`Preferred — set by ${vendor.standingSetBy ?? 'a member'}`}
                title={`Set by ${vendor.standingSetBy ?? 'a member'}`}>Preferred</span>
            ) : vendor.standing === 'do_not_use' ? (
              <span className="tprof__standing is-warn" data-testid="tprof-standing"
                aria-label={`Do not use — set by ${vendor.standingSetBy ?? 'a member'}`}
                title={`Set by ${vendor.standingSetBy ?? 'a member'}${vendor.standingNote === null ? '' : `: ${vendor.standingNote}`}`}>
                Do not use
              </span>
            ) : null}
          </div>
          {vendor.tagline === null ? null : <p className="tprof__tagline">{vendor.tagline}</p>}
          {vendor.about === null ? null : <p className="tprof__about" data-testid="tprof-about">{vendor.about}</p>}
          {vendor.city === null ? null : <span className="tprof__location">{vendor.city}</span>}
          {stats.length === 0 ? (
            <p className="tprof__nostats" data-testid="tprof-no-stats">
              No orders or reviews yet — the figures appear here as they are recorded.
            </p>
          ) : (
            <dl className="tprof__stats">
              {stats.map((st) => (
                <div key={st.label} className="tprof__stat" data-testid={`tprof-stat-${st.testid}`}>
                  <dt>{st.label}</dt>
                  <dd>{st.value}</dd>
                  <dd className="tprof__stat-from"><small>{st.from}</small></dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <TailorHeroActions vendorId={vendor.id} vendorName={vendor.name} standing={vendor.standing}
          messageHref={latestOpenId === null ? `/tailor-requests?vendorId=${vendor.id}&new=1` : hrefFor('tailor-request', latestOpenId)} />
      </section>

      <nav className="tprof__tabs" id="tprof-tabs" aria-label="Workshop sections" data-testid="tprof-tabs">
        {TAILOR_TABS.map((t) => {
          const n = counts[t.key] ?? null;
          return (
            <Link key={t.key} href={hrefFor('vendor', vendor.id, viewOptions(t.path))} className={`tprof__tab${tab === t.key ? ' is-current' : ''}`}
              aria-current={tab === t.key ? 'page' : undefined} data-testid={`tprof-tab-${t.key}`}>
              <NavIcon name={t.icon} />
              {t.label}
              {n === null ? null : <span className="tprof__tab-num" data-testid={`tprof-tab-${t.key}-count`}>{n}</span>}
            </Link>
          );
        })}
      </nav>
      <CurrentTabInView stripId="tprof-tabs" />

      <TailorWorkingOn vendorName={vendor.name} projects={projects} projectId={session.projectId} />

      <div className="tprof__screen" data-testid={`tprof-screen-${tab}`}>
        {children(vendor, session.projectId, projects.find((p) => p.id === session.projectId)?.title ?? null)}
      </div>
      </ConnectedLayout>
    </PageShell>
  );
}
