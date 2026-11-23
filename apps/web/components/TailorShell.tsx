/**
 * THE WORKSHOP'S DESK — the frame every /tailor page renders inside (Update 3,
 * Prompt 4b; preview25 `renderTD`, design line 16429, tailor branch).
 *
 * The sidebar, a top bar of Glossary and Notepad, the workshop's own hero —
 * its name, "<city> · <phone>", its categories and services — the status tiles
 * (on Inbox, Orders board and Cost breakup only, as the design), and the ten
 * tabs, each a URL. Server-rendered from GET /v1/tailor/me; each tab renders its
 * own panel below.
 *
 * ── TWO SIGN-INS, NEVER MIXED ──
 *
 * This reads the WORKSHOP's cookie only. With none — or one the API no longer
 * accepts — it renders the way-in page, which says so; when the browser holds a
 * MEMBER's sign-in instead, it says that too and links to the member pages,
 * rather than offering a form that would sign the member out.
 *
 * preview25's "Articles" in the top bar is a member's saved-articles library;
 * a workshop has none, so it is not here.
 */
import Link from 'next/link';

import { STATUSES, STATUS_LABEL, type RequestStatus } from '../lib/tailor-requests';
import { DESK_TABS } from '../lib/tailors';
import { hasMemberCookie, deskFetch, readTailorSession } from '../lib/tailor-session';
import type { DeskMe } from '../lib/desk';
import { CurrentTabInView } from './CurrentTabInView';
import { DeskNav } from './DeskNav';
import { CategoryTag } from './TailorCatalogue';
import { Monogram } from './Monogram';
import { NavIcon } from './NavIcon';
import { NavBrand } from './Sidebar';
import { Tally } from './Tally';

/** The page a browser without a workshop session gets on any /tailor route. */
export function DeskGate({ closed, member, signedOut = false }: {
  closed: boolean; member: boolean; signedOut?: boolean;
}): React.ReactElement {
  return (
    <main className="desk__gate" id="main" data-testid="desk-no-session">
      <NavBrand version="Studio · Workshop" />
      <h1 className="page-head__title">Tailor <em>Desk</em></h1>
      <p data-testid="desk-gate-sentence">
        {signedOut ? 'You are signed out of the desk.'
          : closed ? 'This desk’s link no longer opens it — it was revoked, or the workshop is no longer active.'
            : 'This is a workshop’s desk. It opens from the link a production sends the workshop.'}
        {' '}Ask the production for {closed || signedOut ? 'a new link' : 'your link'} if you need one.
      </p>
      {member ? (
        <p className="desk__gate-member" data-testid="desk-member-browser">
          This browser is signed in as a member of a production, not as a workshop. <Link href="/dashboard">Go to the production’s pages</Link>.
          {/* A tailor's own account keeps its desk (D34; preview36 completion). */}
          {' '}Or <Link href="/tailor/open" data-testid="desk-gate-kept">open a desk kept on your account</Link>.
        </p>
      ) : null}
    </main>
  );
}

/** A desk print page without a workshop session: refused in words, never printed empty. */
export function DeskPrintGate({ what, closed }: { what: string; closed: boolean }): React.ReactElement {
  return (
    <main className="print-sheet">
      <p data-testid="desk-print-no-session">
        <b>{closed ? 'This desk’s link no longer opens it,' : 'The desk is not open in this browser,'}</b> so {what} is not
        printed. Open the desk from the link the production sent, then come back to this page. An empty sheet and a
        refused one look identical on paper.
      </p>
    </main>
  );
}

/** A desk print page whose read failed: said, never printed empty. */
export function DeskPrintFailed({ what }: { what: string }): React.ReactElement {
  return (
    <main className="print-sheet">
      <section className="panel panel--error" data-testid="desk-print-failed" role="alert">
        <h2>{what[0]?.toUpperCase()}{what.slice(1)} could not be read</h2>
        <p>Nothing is printed rather than an empty sheet. Try again in a moment.</p>
      </section>
    </main>
  );
}

export async function TailorShell({ tab, kpis = false, activeStatus = null, item, children }: {
  /** Which tab this page is — a DESK_TABS key, or 'request' / 'glossary'. */
  tab: string;
  /** The status tiles: on Inbox, Orders board and Cost breakup, as the design shows them. Each opens the inbox at that status. */
  kpis?: boolean;
  /** The inbox's `?status=`: its tile is lit, and opens the whole inbox again. */
  activeStatus?: RequestStatus | null;
  /** The last breadcrumb, on an open request. */
  item?: string;
  children: (me: DeskMe) => React.ReactNode;
}): Promise<React.ReactElement> {
  const session = await readTailorSession();
  if (session === null) return <DeskGate closed={false} member={await hasMemberCookie()} />;
  let me: DeskMe | null = null;
  let failed = false;
  try {
    const r = await deskFetch<DeskMe>(session, '/me');
    if (r.status === 401) return <DeskGate closed member={await hasMemberCookie()} />;
    if (r.ok) me = r.body; else failed = true;
  } catch {
    failed = true;
  }
  if (me === null || failed) {
    return (
      <main className="desk__gate" id="main">
        <NavBrand version="Studio · Workshop" />
        <section className="panel panel--error" data-testid="desk-failed" role="alert">
          <h2>The desk could not be read</h2>
          <p>Nothing on it is lost — this is a failed request, not an empty desk. Try again in a moment.</p>
        </section>
      </main>
    );
  }
  const w = me.workshop;
  const where = [w.city, w.phone].filter((x): x is string => x !== null && x.trim() !== '').join(' · ');
  return (
    <div className="shell">
      <a className="pageshell__skip" href="#main">Skip to content</a>
      <DeskNav active={tab} workshop={w.name} counts={me.counts} />
      <main className="main" id="main" tabIndex={-1}>
        {me.demo ? (
          <div className="demo-banner" role="note" data-testid="demo-banner">
            <b>SAMPLE DATA</b>
            <span>Every figure on every screen is demo data entered by a script, not a real production&rsquo;s.</span>
          </div>
        ) : null}
        <nav className="menubar desk__topbar" aria-label="Desk tools" data-testid="desk-topbar">
          <div className="menubar__items">
            <Link className={`menubar__link${tab === 'glossary' ? ' is-current' : ''}`} href="/tailor/glossary" data-testid="desk-top-glossary">
              <NavIcon name="dh-glossary" /> Glossary
            </Link>
            <Link className={`menubar__link${tab === 'notes' ? ' is-current' : ''}`} href="/tailor/notes" data-testid="desk-top-notes">
              <NavIcon name="history" /> Notepad
            </Link>
          </div>
        </nav>
        <p className="desk__crumbs">
          <span>My Space</span> <span aria-hidden="true">›</span> <Link href="/tailor">Tailor Desk</Link>
          {item === undefined ? null : <><span aria-hidden="true"> › </span><b>{item}</b></>}
        </p>
        <header className="page-head pageshell__head">
          <div className="pageshell__titles">
            <h1 className="page-head__title">Tailor Desk <em>· Jobs · gallery · clients · vendors</em></h1>
          </div>
        </header>
        <section className="desk__hero" data-testid="desk-hero" data-vendor={w.id}>
          <Monogram name={w.name} size="lg" />
          <div className="desk__hero-text">
            <h2 className="desk__name" data-testid="desk-name">{w.name}</h2>
            <p className="desk__where" data-testid="desk-where">
              {where === '' ? <>No city or phone yet — add them under <Link href="/tailor/services">Services &amp; categories</Link>.</> : where}
            </p>
            {me.categories.length === 0 ? null : (
              <div className="tcat__tags-row" data-testid="desk-hero-categories">
                {me.categories.map((c) => <CategoryTag key={c} tag={c} />)}
              </div>
            )}
            {me.services.length === 0 ? null : (
              <div className="desk__chips" data-testid="desk-hero-services">
                {me.services.map((s) => <span key={s} className="desk__chip">{s}</span>)}
              </div>
            )}
          </div>
        </section>
        {kpis ? (
          <dl className="trq__kpis" data-testid="desk-kpis">
            {STATUSES.map((s) => {
              const on = activeStatus === s;
              return (
                <div key={s} className={`trq__kpi is-${s}${on ? ' is-on' : ''}`} data-testid={`desk-kpi-${s}`}>
                  <dt>
                    <Link className="trq__kpi-hit" href={on ? '/tailor' : `/tailor?status=${s}`} aria-current={on ? 'true' : undefined}
                      data-testid={`desk-kpi-${s}-link`}>
                      {STATUS_LABEL[s]}<span className="visually-hidden">{on ? ' — showing only these; show every status' : ' — show only these'}</span>
                    </Link>
                  </dt>
                  <dd><Tally value={me.statuses[s] ?? 0} /></dd>
                </div>
              );
            })}
          </dl>
        ) : null}
        <nav className="tprof__tabs desk__tabs" id="desk-tabs" aria-label="Desk sections" data-testid="desk-tabs">
          {DESK_TABS.map((t) => {
            const n = t.count === undefined ? undefined : me.counts[t.count];
            return (
              <Link key={t.key} href={`/tailor${t.path}`} className={`tprof__tab${tab === t.key ? ' is-current' : ''}`}
                aria-current={tab === t.key ? 'page' : undefined} data-testid={`desk-tab-${t.key}`}>
                <NavIcon name={t.icon} />
                {t.label}
                {n === undefined ? null : <span className="tprof__tab-num" data-testid={`desk-tab-${t.key}-count`}>{n}</span>}
              </Link>
            );
          })}
        </nav>
        <CurrentTabInView stripId="desk-tabs" />
        <div className="desk__screen" data-testid={`desk-screen-${tab}`}>{children(me)}</div>
      </main>
    </div>
  );
}
