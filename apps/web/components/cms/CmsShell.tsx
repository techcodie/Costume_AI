'use client';

/**
 * THE TEACHER'S CMS FRAME (design/uploads/costume-cms-7dec.html): his sidebar
 * (logo, "Find a section", eight groups, counts, the signed-in admin at the
 * foot), his top bar (page icon, title, line, the global search, the approval
 * bell), and the page under it. His `#ly` layer and toast live in
 * LayerProvider.
 *
 * His file shows a "Sample data" stamp because every figure in it is
 * generated. Nothing here is: every count is read from the database, so the
 * stamp is not drawn.
 *
 * Sir's 14 December Team management (0209): a team member's sidebar lists their
 * sections and nothing else, and a page outside them sends them to the first
 * one they have. That is the courtesy; the refusal is the API's
 * (app.cms_route_gate). His "Preview as" draws the same sidebar for the super
 * admin, with his bar to leave it.
 */
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { signOut } from '../../lib/sign-out';
import { getJson } from './api';
import { Av, Empty } from './bits';
import { presetTableQuery } from './CmsTable';
import { cx, fmt } from './format';
import { Icon } from './icons';
import { LayerOutlet, LayerProvider, useLayer } from './layer';
import { hrefOf, keyOfPath, NAV, sectionOf, sectionsOpening, SUPER_ADMIN_ONLY, TTL, type CmsKey, type CmsModule, type CmsPageKey, type NavDrop, type NavItem } from './nav';

/** `roleKey` is the admin role's key; `sections` are a team member's, and null for every other admin. */
export interface CmsMe { name: string; email: string; role: string; modules: CmsModule[]; roleKey?: string; sections?: string[] | null }
/** Sir's "Preview as": whose panel the super admin is looking at, and their sections. */
export interface Preview { name: string; sections: string[] }
/** The sidebar's figures by page, and (14 December) a drop-down's figures by `<page>.<category>`. */
export type Counts = Partial<Record<string, number>>;

interface CmsCtx {
  me: CmsMe; counts: Counts; refreshCounts: () => void; can: (m: CmsModule) => boolean;
  preview: Preview | null;
  /** False when none of their sections is a page of this panel, so there is nowhere to show them. */
  startPreview: (p: Preview) => boolean;
  endPreview: () => void;
}
const Ctx = createContext<CmsCtx | null>(null);

export function useCms(): CmsCtx {
  const v = useContext(Ctx);
  if (v === null) throw new Error('useCms outside <CmsShell>');
  return v;
}

interface Hit { kind: string; page: CmsKey; table: string; id: string; title: string; sub: string }

function GlobalSearch(): React.ReactElement {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits(null); return undefined; }
    let live = true;
    const h = window.setTimeout(() => {
      /* The first 100 characters, which is all the API reads (cms.ts). A long paste sent whole made an address the
         server refused outright (431), and the box showed no hits as if nothing matched. */
      void getJson<{ hits: Hit[] }>(`/api/admin/cms/search?q=${encodeURIComponent(t.slice(0, 100))}`).then((l) => { if (live) setHits(l.state === 'ok' ? l.value.hits : []); });
    }, 180);
    return () => { live = false; window.clearTimeout(h); };
  }, [q]);
  useEffect(() => {
    const off = (e: MouseEvent): void => { if (box.current !== null && !box.current.contains(e.target as Node)) setHits(null); };
    document.addEventListener('click', off);
    return () => document.removeEventListener('click', off);
  }, []);
  const open = (h: Hit): void => {
    presetTableQuery(h.table, h.title);
    setHits(null);
    setQ('');
    router.push(hrefOf(h.page));
  };
  return (
    <div className={cx('gs')} ref={box}>
      <Icon n="search" s={15} />
      <input id="gsi" aria-label="Search users, houses, projects, leads" placeholder="Search users, houses, projects, leads" value={q} onChange={(e) => setQ(e.target.value)} data-testid="cms-global-search" />
      {hits !== null ? (
        <div className={cx('gs-r')} data-testid="cms-global-results">
          {hits.length > 0 ? hits.slice(0, 10).map((h) => (
            <button key={`${h.kind}:${h.id}`} type="button" onClick={() => open(h)}>
              <Av n={h.title} sz={28} />
              <div><b>{h.title}</b><small style={{ margin: 0, display: 'block' }}>{h.sub}</small></div>
              <small>{h.kind}</small>
            </button>
          )) : <div className={cx('empty')}>No results</div>}
        </div>
      ) : null}
    </div>
  );
}

const CHEV = (s: number): React.ReactElement => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
);

/** His NARROW(): at 1100px and under the sidebar is icons only, and every group stays open. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 1100px)');
    const on = (): void => setNarrow(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

/**
 * His sidebar as his 14 December file leaves it (`side`, his line ~2008): every group folds, open while it holds the
 * page you are on or after you open it, all open while you search; Costume designers and Production houses carry a
 * drop-down of who they registered, by role, open on their own page; Email marketing carries his kinds of campaign,
 * open once you have been to it (his MKXO.mkemail), with Welcome emails folding its own three.
 * A figure shows whenever the item has one, 0 included, as his `cnt` does.
 */
function Sidebar({ active, counts, me, shown }: { active: CmsPageKey; counts: Counts; me: CmsMe; shown: (k: CmsKey) => boolean }): React.ReactElement {
  const [q, setQ] = useState('');
  const params = useSearchParams();
  // A page the sidebar does not list lights the item it is reached from, and opens that item's group.
  const on = sectionOf(active);
  const narrow = useNarrow();
  const [gopen, setGopen] = useState<Record<string, boolean>>({});
  const [dropX, setDropX] = useState<Record<string, boolean>>({});
  // His registration drop-downs close when you leave their page (RGX); Email marketing's stays open once visited (MKXO).
  const [mkSeen, setMkSeen] = useState(false);
  useEffect(() => {
    if (on === 'mkemail') setMkSeen(true);
    setDropX((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k === 'mkemail' || k.startsWith('mkemail|'))));
  }, [on]);
  const ql = q.toLowerCase();
  const holds = (items: NavItem[]): boolean => items.some((i) => i.k === on);
  const figure = (i: NavItem): React.ReactElement | null => {
    const n = i.count ? counts[i.k] : undefined;
    return n !== undefined ? <em className={i.hot ? cx('hot') : undefined}>{fmt(n)}</em> : null;
  };
  const chev = (key: string, open: boolean, label: string): React.ReactElement => (
    <button type="button" className={cx(open ? 'rgc2 o' : 'rgc2')} title="Show or hide" aria-label={label} aria-expanded={open}
      data-rgx={key} onClick={() => setDropX((x) => ({ ...x, [key]: !open }))}
      style={{ position: 'absolute', right: 6, top: 'calc(50% - 10px)', border: 0, background: 'none', padding: 0, cursor: 'pointer', color: 'inherit' }}>
      {CHEV(14)}
    </button>
  );
  return (
    <aside className={cx('sb')} id="sb">
      <div className={cx('sb-h')}><div className={cx('logo')}><Icon n="scissors" s={18} /></div><div><b>Costume CMS</b><small>Admin panel</small></div></div>
      <div className={cx('sb-s')}><input id="sbq" aria-label="Find a section" placeholder="Find a section" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <nav className={cx('sb-n')} aria-label="Admin sections">
        {NAV.map(([group, items]) => {
          const it = items.filter((i) => shown(i.k) && (ql === '' || i.l.toLowerCase().includes(ql) || group.toLowerCase().includes(ql)));
          if (it.length === 0) return null;
          const open = ql !== '' || narrow ? true : (gopen[group] ?? holds(items));
          const toggle = (): void => setGopen((g) => ({ ...g, [group]: !open }));
          return (
            <div key={group}>
              <div className={cx(open ? 'gl rgh o' : 'gl rgh')} role="button" tabIndex={0} aria-expanded={open} data-grp={group}
                onClick={toggle} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}>
                <span>{group}</span><i className={cx('rgc')}>{CHEV(12)}</i>
              </div>
              {open ? it.map((i) => {
                if (i.drop === undefined) {
                  return (
                    <Link key={i.k} href={hrefOf(i.k)} className={cx(i.k === on ? 'ni on' : 'ni')} aria-current={i.k === on ? 'page' : undefined} data-nav={i.k}>
                      <Icon n={i.i} /><span>{i.l}</span>{figure(i)}
                    </Link>
                  );
                }
                const param = i.drop[0]?.param ?? 'cat';
                const allCat = param === 'type' ? 'all' : 'All';
                const here = i.k === on;
                const cur = here ? params?.get(param) ?? allCat : null;
                const dOpen = ql !== '' ? true : (dropX[i.k] ?? (here || (i.k === 'mkemail' && mkSeen)));
                const line = (d: NavDrop): React.ReactElement => {
                  const href = `${hrefOf(i.k)}?${param}=${encodeURIComponent(d.cat)}`;
                  const lit = cur === d.cat;
                  const figureOf = counts[i.k] !== undefined ? <em>{fmt(counts[d.count] ?? 0)}</em> : null;
                  if (d.sub === undefined) {
                    return (
                      <Link key={d.cat} href={href} className={cx(lit ? 'ni rgi2 on' : 'ni rgi2')} data-nav-drop={`${i.k}|${d.cat}`}>
                        <span>{d.l}</span>{figureOf}
                      </Link>
                    );
                  }
                  const sKey = `${i.k}|${d.cat}`;
                  const sOpen = ql !== '' ? true : (dropX[sKey] ?? (cur !== null && (cur === d.cat || cur.startsWith(`${d.cat}:`))));
                  return (
                    <div key={d.cat}>
                      <div style={{ position: 'relative' }}>
                        <Link href={href} className={cx(lit ? 'ni rgi2 on' : 'ni rgi2')} data-nav-drop={sKey} style={{ paddingRight: 34 }}>
                          <span>{d.l}</span>{figureOf}
                        </Link>
                        {chev(sKey, sOpen, `Show or hide ${d.l.toLowerCase()}`)}
                      </div>
                      {sOpen ? <div className={cx('rgs2')} style={{ marginLeft: 10 }}>{d.sub.map(line)}</div> : null}
                    </div>
                  );
                };
                return (
                  <div key={i.k}>
                    <div style={{ position: 'relative' }}>
                      <Link href={hrefOf(i.k)} className={cx(here && cur === allCat ? 'ni rgp2 on' : 'ni rgp2')} aria-current={here ? 'page' : undefined} data-nav={i.k} style={{ paddingRight: 34 }}>
                        <Icon n={i.i} /><span>{i.l}</span>{figure(i)}
                      </Link>
                      {chev(i.k, dOpen, i.k === 'mkemail' ? 'Show or hide the kinds of email campaign' : `Show or hide who ${i.l.toLowerCase()} registered`)}
                    </div>
                    {dOpen ? <div className={cx('rgs2')}>{i.drop.map(line)}</div> : null}
                  </div>
                );
              }) : null}
            </div>
          );
        })}
      </nav>
      <div className={cx('sb-f')}><div className={cx('av')}>{(me.name[0] ?? '?').toUpperCase()}</div><div><b>{me.name}</b><small>{me.role}</small></div></div>
    </aside>
  );
}

/** His card glow follows the pointer; still under reduced motion. */
function useCardGlow(root: React.RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const el = root.current;
    if (el === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const move = (e: MouseEvent): void => {
      const c = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-card]');
      if (c === null || c === undefined) return;
      const r = c.getBoundingClientRect();
      c.style.setProperty('--cms-mx', `${e.clientX - r.left}px`);
      c.style.setProperty('--cms-my', `${e.clientY - r.top}px`);
    };
    el.addEventListener('mousemove', move);
    return () => el.removeEventListener('mousemove', move);
  }, [root]);
}

/**
 * A page outside the sections being shown: sir's hashchange rule, "This section is not part of <name>’s access", and
 * on to the first section they have. The first page of a visit moves without the sentence (a team member signing in
 * lands on the Dashboard whether or not it is theirs). While a preview is starting, its own navigation is under way.
 */
function Guard({ blocked, to, who, starting, children }: {
  blocked: boolean; to: string | null; who: string; starting: React.RefObject<string | null>; children: ReactNode;
}): React.ReactElement {
  const { toast } = useLayer();
  const router = useRouter();
  const first = useRef(true);
  useEffect(() => {
    const quiet = first.current;
    first.current = false;
    if (!blocked || to === null || starting.current !== null) return;
    if (!quiet) toast(`This section is not part of ${who} access`);
    router.replace(to);
  }, [blocked, to, who, starting, toast, router]);
  if (!blocked) return <>{children}</>;
  return (
    <div className={cx('card')} data-card data-testid="cms-not-yours">
      <Empty>{to === null ? 'Nothing in this panel is open to you yet. The super admin picks your sections on Team management.' : `This section is not part of ${who} access.`}</Empty>
    </div>
  );
}

const firstName = (n: string): string => n.trim().split(/\s+/)[0] ?? n;

export function CmsShell({ me, children }: { me: CmsMe; children: ReactNode }): React.ReactElement {
  const path = usePathname();
  const active = keyOfPath(path);
  const [counts, setCounts] = useState<Counts>({});
  const root = useRef<HTMLDivElement | null>(null);
  useCardGlow(root);
  const refreshCounts = useCallback(() => {
    void getJson<{ counts: Counts }>('/api/admin/cms/counts').then((l) => { if (l.state === 'ok') setCounts(l.value.counts); });
  }, []);
  useEffect(() => { refreshCounts(); }, [refreshCounts, path]);
  const main = useRef<HTMLElement | null>(null);
  useEffect(() => { main.current?.scrollTo({ top: 0 }); }, [path]);
  const can = useCallback((m: CmsModule) => me.modules.includes(m), [me.modules]);
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const superAdmin = me.roleKey === 'super_admin';
  // The sections shown: the previewed member's, a team member's own, or (null) every page there is.
  const allowed = useMemo<ReadonlySet<string> | null>(
    () => (preview !== null ? new Set(preview.sections) : me.roleKey === 'team' ? new Set(me.sections ?? []) : null),
    [preview, me.roleKey, me.sections],
  );
  const shown = useCallback(
    (k: CmsKey): boolean => (SUPER_ADMIN_ONLY.includes(k) ? superAdmin && preview === null : allowed === null || allowed.has(k)),
    [allowed, superAdmin, preview],
  );
  const firstShown = useMemo(() => NAV.flatMap(([, items]) => items).find((i) => shown(i.k))?.k ?? null, [shown]);
  const starting = useRef<string | null>(null);
  useEffect(() => { starting.current = null; }, [path]);
  const startPreview = useCallback((p: Preview): boolean => {
    const to = NAV.flatMap(([, items]) => items).find((i) => !SUPER_ADMIN_ONLY.includes(i.k) && p.sections.includes(i.k));
    if (to === undefined) return false;
    starting.current = hrefOf(to.k);
    setPreview(p);
    router.push(hrefOf(to.k));
    return true;
  }, [router]);
  const endPreview = useCallback(() => { setPreview(null); router.push(hrefOf('team')); }, [router]);
  const value = useMemo(() => ({ me, counts, refreshCounts, can, preview, startPreview, endPreview }), [me, counts, refreshCounts, can, preview, startPreview, endPreview]);
  const blocked = !sectionsOpening(active).some(shown);
  const [title, line, icon] = TTL[active];
  const pending = counts.approvals ?? 0;
  /* Marked, as the sign-in form marks itself, so a test waits for React before it types, clicks or attaches a file. */
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const [signingOut, setSigningOut] = useState(false);
  return (
    <Ctx.Provider value={value}>
      <LayerProvider>
        <div className={cx('root own app')} ref={root} data-testid="cms-root" data-hydrated={hydrated ? 'true' : 'false'}>
          <Sidebar active={active} counts={counts} me={me} shown={shown} />
          <div className={cx('rt')}>
            <header className={cx('tp')} id="tp">
              <div className={cx('tp-t')}><div className={cx('tp-i')}><Icon n={icon} /></div><h1 data-testid="cms-title">{title}</h1><span className={cx('tp-c')}>{line}</span></div>
              <div className={cx('tp-r')}>
                {/* The search reads Users and the bell opens the Approval queue: shown to whoever has those sections. */}
                {shown('users') ? <GlobalSearch /> : null}
                {shown('approvals') ? (
                  <Link className={cx('ib')} href="/admin/approvals" title="Approval queue" aria-label={`Approval queue, ${pending} waiting`}>
                    <Icon n="bell" />{pending > 0 ? <i data-testid="cms-bell-count">{fmt(pending)}</i> : null}
                  </Link>
                ) : null}
                {/* His frame had no way out of the account; the admin signs out here, in one click (lib/sign-out.ts). */}
                <button type="button" className={cx('btn g')} disabled={!hydrated || signingOut} data-testid="cms-sign-out"
                  onClick={() => { setSigningOut(true); void signOut(); }}>
                  Sign out
                </button>
              </div>
            </header>
            <main className={cx('mn')} id="mn" ref={main}>
              <Guard blocked={blocked} to={firstShown === null ? null : hrefOf(firstShown)} who={preview === null ? 'your' : `${firstName(preview.name)}’s`} starting={starting}>
                {children}
              </Guard>
            </main>
          </div>
          <LayerOutlet />
          {preview !== null ? (
            <div id="pvbar" data-testid="cms-preview-bar">
              <span>Viewing as <b>{preview.name}</b>, {fmt(preview.sections.length)} sections</span>
              <button type="button" onClick={endPreview}>Exit preview</button>
            </div>
          ) : null}
        </div>
      </LayerProvider>
    </Ctx.Provider>
  );
}
