/**
 * A TAILOR'S PROFILE — the hero and the nine-tab bar (design 9759–9812), shared
 * by every tab's page. Server-rendered: the vendor row, the hero's media and the
 * tab counts are read once, here, and each tab renders its own panel below.
 *
 * ── THE HERO SAYS ONLY WHAT IS STORED ──
 *
 * Each stat — rating, reviews, active orders, delivered, average turnaround, on
 * time — appears only when there is something to compute it from, and says how
 * many rows it is from. The design's "LIVE WORKSHOP · 2:18" video and its
 * "Mandatory verification" caption are not copied: a video is a link the team
 * added, opened in a new tab, captioned with who added it and when.
 *
 * ── TABS ARE URLS ──
 *
 * `/vendors/[id]`, `/clientele`, `/guide`, `/moodboard`, … A tab not built yet
 * renders as a disabled tab ("built next"), never as a link to nothing.
 */
import Link from 'next/link';

import { apiFetch, readSession } from '../lib/proxy';
import { KIND_LABEL, TAILOR_TABS, addedBy, teamRating, type TailorProfile, type TailorVendor } from '../lib/tailors';
import { ApiUnreachable, NoSession } from './StatePanels';
import { Monogram } from './Monogram';
import { PageShell } from './PageShell';
import { TailorHeroActions } from './TailorHeroActions';

export async function TailorProfileFrame({ id, tab, children }: {
  id: string;
  tab: string;
  children: (vendor: TailorVendor, projectId: string) => React.ReactNode;
}): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) {
    return (
      <PageShell active="vendors" title={<>Tailor <em>Network</em></>} crumb="NOT SIGNED IN">
        <NoSession />
      </PageShell>
    );
  }
  let vendor: TailorVendor | undefined;
  let profile: TailorProfile | null = null;
  let clientCount: number | null = null;
  let patternCount: number | null = null;
  let openRequests: number | null = null;
  let unreachable = false;
  try {
    const [list, prof, clients, derived, pats, reqs] = await Promise.all([
      apiFetch<{ vendors?: TailorVendor[] }>(session, '/v1/vendors'),
      apiFetch<TailorProfile>(session, `/v1/vendors/${encodeURIComponent(id)}/profile`),
      apiFetch<{ count?: number }>(session, `/v1/vendors/${encodeURIComponent(id)}/clients`),
      apiFetch<{ count?: number }>(session, `/v1/vendors/${encodeURIComponent(id)}/clientele?projectId=${session.projectId}`),
      apiFetch<{ count?: number }>(session, `/v1/patterns?vendorId=${encodeURIComponent(id)}`),
      apiFetch<{ open?: number }>(session, `/v1/projects/${session.projectId}/material-requests?vendorId=${encodeURIComponent(id)}`),
    ]);
    patternCount = pats.ok ? (pats.body.count ?? 0) : null;
    openRequests = reqs.ok ? (reqs.body.open ?? 0) : null;
    if (!list.ok) throw new Error(String(list.status));
    vendor = (list.body.vendors ?? []).find((v) => v.id === id);
    profile = prof.ok ? prof.body : null;
    clientCount = clients.ok && derived.ok ? (clients.body.count ?? 0) + (derived.body.count ?? 0) : null;
  } catch {
    unreachable = true;
  }

  if (unreachable || vendor === undefined) {
    return (
      <PageShell active="vendors" title={<>Tailor <em>Network</em></>} crumb={unreachable ? 'COULD NOT BE READ' : 'NOT FOUND'}>
        {unreachable ? <ApiUnreachable what="this workshop" /> : (
          <section className="panel" data-testid="tailor-not-found">
            <p>That workshop is not in this organisation&rsquo;s list. <Link href="/vendors">Back to the Tailor Network</Link></p>
          </section>
        )}
      </PageShell>
    );
  }

  const s = vendor.stats;
  const rating = teamRating(s);
  const stats: { label: string; value: string; from: string; testid: string }[] = [];
  if (s.reviewAverage !== null) stats.push({ label: 'Rating', value: `★ ${s.reviewAverage.toFixed(1)}`, from: `from ${s.reviewCount} review${s.reviewCount === 1 ? '' : 's'} by your team`, testid: 'rating' });
  if (s.reviewCount > 0) stats.push({ label: 'Reviews', value: String(s.reviewCount), from: 'by your team', testid: 'reviews' });
  if (s.activeOrders > 0) stats.push({ label: 'Active orders', value: String(s.activeOrders), from: 'sent, accepted, in progress or ready', testid: 'active' });
  if (s.deliveredOrders > 0) stats.push({ label: 'Delivered', value: String(s.deliveredOrders), from: 'orders marked delivered', testid: 'delivered' });
  if (s.avgTurnaroundDays !== null) stats.push({ label: 'Avg. turnaround', value: `${s.avgTurnaroundDays} days`, from: `from ${s.turnaroundFrom} delivered order${s.turnaroundFrom === 1 ? '' : 's'}`, testid: 'turnaround' });
  if (s.onTime !== null) stats.push({ label: 'On time', value: `${s.onTime.n} of ${s.onTime.of}`, from: 'delivered by the due date', testid: 'on-time' });

  const counts: Record<string, number | null> = { clientele: clientCount, patterns: patternCount };

  return (
    <PageShell
      active="vendors"
      item={vendor.name}
      title={<>{vendor.name.split(' ').slice(0, -1).join(' ')} <em>{vendor.name.split(' ').slice(-1)[0]}</em></>}
      crumb={`${(KIND_LABEL[vendor.kind] ?? vendor.kind).toUpperCase()}${vendor.city === null ? '' : ` · ${vendor.city.toUpperCase()}`}`}
    >
      <Link href="/vendors" className="tprof__back" data-testid="tprof-back">‹ Back to Tailor Network</Link>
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
            <h2 className="tprof__name" data-testid="tprof-name">{vendor.name}</h2>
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
          {vendor.city === null ? null : <span className="tprof__location">{vendor.city}</span>}
          {stats.length === 0 ? (
            <p className="tprof__nostats" data-testid="tprof-no-stats">
              No orders or reviews yet — the figures appear here as they are recorded. {rating === null ? '' : rating}
            </p>
          ) : (
            <dl className="tprof__stats">
              {stats.map((st) => (
                <div key={st.label} className="tprof__stat" data-testid={`tprof-stat-${st.testid}`}>
                  <dt>{st.label}</dt>
                  <dd>{st.value}</dd>
                  <small>{st.from}</small>
                </div>
              ))}
            </dl>
          )}
        </div>

        <TailorHeroActions vendorId={vendor.id} vendorName={vendor.name} standing={vendor.standing} />
      </section>

      <nav className="tprof__tabs" aria-label="Workshop sections" data-testid="tprof-tabs">
        {TAILOR_TABS.map((t) => {
          const n = counts[t.key];
          const label = t.key === 'requests'
            ? <>{t.label}{openRequests === null ? null : <span className="tprof__tab-num">{openRequests} open</span>}</>
            : <>{t.label}{n === null || n === undefined ? null : <span className="tprof__tab-num">{n}</span>}</>;
          if (!t.built) {
            return (
              <span key={t.key} className="tprof__tab is-disabled" aria-disabled="true" data-testid={`tprof-tab-${t.key}`}>
                {label}<span className="tprof__soon">built next</span>
              </span>
            );
          }
          return (
            <Link key={t.key} href={`/vendors/${vendor.id}${t.path}`} className={`tprof__tab${tab === t.key ? ' is-current' : ''}`}
              aria-current={tab === t.key ? 'page' : undefined} data-testid={`tprof-tab-${t.key}`}>
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="tprof__screen" data-testid={`tprof-screen-${tab}`}>
        {children(vendor, session.projectId)}
      </div>
    </PageShell>
  );
}
