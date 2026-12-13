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
 */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { signOut } from '../../lib/sign-out';
import { getJson } from './api';
import { Av } from './bits';
import { presetTableQuery } from './CmsTable';
import { cx, fmt } from './format';
import { Icon } from './icons';
import { LayerOutlet, LayerProvider } from './layer';
import { hrefOf, keyOfPath, NAV, OFF_NAV_HOME, TTL, type CmsKey, type CmsModule, type CmsPageKey } from './nav';

export interface CmsMe { name: string; email: string; role: string; modules: CmsModule[] }
export type Counts = Partial<Record<CmsKey, number>>;

interface CmsCtx { me: CmsMe; counts: Counts; refreshCounts: () => void; can: (m: CmsModule) => boolean }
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
      void getJson<{ hits: Hit[] }>(`/api/admin/cms/search?q=${encodeURIComponent(t)}`).then((l) => { if (live) setHits(l.state === 'ok' ? l.value.hits : []); });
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

function Sidebar({ active, counts, me }: { active: CmsPageKey; counts: Counts; me: CmsMe }): React.ReactElement {
  const [q, setQ] = useState('');
  const on = active === 'pageedit' || active === 'pdesign' ? OFF_NAV_HOME[active] : active;
  const ql = q.toLowerCase();
  return (
    <aside className={cx('sb')} id="sb">
      <div className={cx('sb-h')}><div className={cx('logo')}><Icon n="scissors" s={18} /></div><div><b>Costume CMS</b><small>Admin panel</small></div></div>
      <div className={cx('sb-s')}><input id="sbq" aria-label="Find a section" placeholder="Find a section" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <nav className={cx('sb-n')} aria-label="Admin sections">
        {NAV.map(([group, items]) => {
          const it = items.filter((i) => ql === '' || i.l.toLowerCase().includes(ql));
          if (it.length === 0) return null;
          return (
            <div key={group}>
              <div className={cx('gl')}>{group}</div>
              {it.map((i) => {
                const n = i.count ? counts[i.k] : undefined;
                return (
                  <Link key={i.k} href={hrefOf(i.k)} className={cx(i.k === on ? 'ni on' : 'ni')} aria-current={i.k === on ? 'page' : undefined} data-nav={i.k}>
                    <Icon n={i.i} /><span>{i.l}</span>
                    {n !== undefined && n > 0 ? <em className={i.hot ? cx('hot') : undefined}>{fmt(n)}</em> : null}
                  </Link>
                );
              })}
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
  const value = useMemo(() => ({ me, counts, refreshCounts, can }), [me, counts, refreshCounts, can]);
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
          <Sidebar active={active} counts={counts} me={me} />
          <div className={cx('rt')}>
            <header className={cx('tp')} id="tp">
              <div className={cx('tp-t')}><div className={cx('tp-i')}><Icon n={icon} /></div><h1 data-testid="cms-title">{title}</h1><span className={cx('tp-c')}>{line}</span></div>
              <div className={cx('tp-r')}>
                <GlobalSearch />
                <Link className={cx('ib')} href="/admin/approvals" title="Approval queue" aria-label={`Approval queue, ${pending} waiting`}>
                  <Icon n="bell" />{pending > 0 ? <i data-testid="cms-bell-count">{fmt(pending)}</i> : null}
                </Link>
                {/* His frame had no way out of the account; the admin signs out here, in one click (lib/sign-out.ts). */}
                <button type="button" className={cx('btn g')} disabled={!hydrated || signingOut} data-testid="cms-sign-out"
                  onClick={() => { setSigningOut(true); void signOut(); }}>
                  Sign out
                </button>
              </div>
            </header>
            <main className={cx('mn')} id="mn" ref={main}>{children}</main>
          </div>
          <LayerOutlet />
        </div>
      </LayerProvider>
    </Ctx.Provider>
  );
}
