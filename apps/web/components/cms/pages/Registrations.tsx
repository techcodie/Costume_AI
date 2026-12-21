'use client';

/**
 * SIR'S 14 DECEMBER REGISTRATIONS (People → Registrations): Overview, Costume
 * designers, Production houses, Freelancers by category, Cast, Crew,
 * Directors, Students, Brands, Instagram brands, and the registered houses and
 * tailors his Overview's tabs open. Read from the database (0206).
 *
 * Where it departs from his file, it says the truth instead:
 *   - Who registered whom is what the sign-up recorded from 14 December on:
 *     a person who signed up from a studio's invitation is registered under
 *     the production house it came from, else the costume designer who sent
 *     it. Accounts made before that say "Not recorded" — never a guess.
 *   - His Unique IDs (CD-US-1156A) are generated in his file; here an account
 *     shows the start of its own id, and a brand its BR- / IG- number.
 *   - Hold: our accounts are active or suspended; there is no hold, and the
 *     button says so. Suspend asks for a reason, as on Users.
 *   - Mail opens the panel's Message form (email is sent; WhatsApp and SMS say
 *     they are not connected). WhatsApp opens a chat when the account has a
 *     phone number, and says there is none when it has not.
 *   - Send invite records that the brand was invited; the invite itself is a
 *     direct message somebody sends on Instagram.
 *   - Export copies the list as CSV, as every table here does.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';

import { send, useRead, type Load } from '../api';
import { Av, Chip, Empty, Nm, Tabs } from '../bits';
import { CmsTable, type Col } from '../CmsTable';
import { useCms } from '../CmsShell';
import { ago, cx, dS, fmt, hue } from '../format';
import { Icon } from '../icons';
import { ConfirmBox, FormModal, useLayer } from '../layer';
import { hrefOf, RCD_CATS, RPH_CATS, type CmsKey } from '../nav';
import { rs } from './commerce-common';
import { HouseDrawer, type House as HouseRow } from './Houses';
import type { Workshop } from './Tailors';
import { MessageForm } from './Users';

export interface Person {
  id: string; name: string; email: string; phone: string | null; city: string; role: string; plan: string; kyc: string; status: string;
  joined: string; admin: boolean; via: 'self' | 'invitation' | 'admin' | null; regKind: 'PH' | 'CD' | 'admin' | 'other' | null;
  regId: string | null; regName: string | null; regRole: string | null; specialisation: unknown;
}
export interface RegHouse {
  id: string; name: string; type: string; city: string; ownerId: string; contact: string; email: string; phone: string | null; verified: string;
  status: string; plan: string; projects: number; joined: string; via: Person['via']; regKind: Person['regKind']; regId: string | null; regName: string | null; regRole: string | null;
}
interface RegData {
  people: Person[]; houses: RegHouse[];
  freelancers: { total: number; verified: number; cats: { c: string; n: number }[] };
  brands: { total: number; verified: number; pending: number };
  insta: { total: number; onboarded: number; invited: number };
  workshops: number; housesVerified: number; pending: Record<string, number>;
}
const REGS = '/api/admin/cms/registrations';

/** How a person came to be registered, in his words where his file has them. */
export function regText(p: { via: Person['via']; regName: string | null; regKind: Person['regKind'] }): string {
  if (p.via === null) return 'Not recorded';
  if (p.via === 'self') return 'Directly';
  if (p.via === 'admin') return 'CostumeAI admin team';
  return p.regName ?? 'An account that has since gone';
}
const uid = (id: string): string => id.slice(0, 8);

function Uid({ v, ru }: { v: string; ru?: boolean }): React.ReactElement {
  return <>{ru === true ? <span className={cx('ru')} title="Registered user">RU</span> : null}<span className={cx('uidc')}>{v}</span></>;
}

/** His `cdBtn` and `cdWab`: Mail through the panel, WhatsApp when there is a number. */
function MailBtn({ ids, label, email }: { ids: string[]; label: string; email: string }): React.ReactElement {
  const { open } = useLayer();
  return (
    <button type="button" className={cx('cdb')} title={`Mail ${email}`} aria-label={`Mail ${label}`} data-cmail={ids.join(',')}
      onClick={(e) => { e.stopPropagation(); open(<MessageForm ids={ids} label={label} />); }}>
      <Icon n="mail" s={13} />
    </button>
  );
}
const WA_PATH = 'M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm0 18.15c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24s8.24 3.7 8.24 8.24-3.7 8.24-8.24 8.24zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07s.88 2.4 1.01 2.56c.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.23-.17-.48-.29z';
function WaBtn({ name, phone }: { name: string; phone: string | null }): React.ReactElement {
  const digits = (phone ?? '').replace(/\D/g, '');
  const glyph = <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={WA_PATH} /></svg>;
  if (digits === '') return <span className={cx('cdb wa')} title="No phone number on this account" style={{ opacity: 0.4, cursor: 'default' }}>{glyph}</span>;
  const href = `https://wa.me/${digits}?text=${encodeURIComponent(`Hi ${name}, this is the Costume AI Studio team. `)}`;
  return <a className={cx('cdb wa')} href={href} target="_blank" rel="noopener noreferrer" title={`WhatsApp ${phone ?? ''}`} aria-label={`WhatsApp ${name}`} onClick={(e) => e.stopPropagation()}>{glyph}</a>;
}

/** His account control (`acctSeg`): Active and Suspend are real; there is no hold on our accounts. */
function AcctSeg({ id, name, status, changed }: { id: string; name: string; status: string; changed: () => void }): React.ReactElement {
  const { open, toast } = useLayer();
  const go = async (action: 'activate' | 'suspend', reason: string | null): Promise<string | null> => {
    const r = await send('/api/admin/cms/users/bulk', 'POST', { ids: [id], action, ...(reason === null ? {} : { reason }) });
    if (r.error !== null) return r.error;
    toast(`${name}: ${action === 'activate' ? 'activated' : 'suspended'}`);
    changed();
    return null;
  };
  return (
    <span className={cx('acs')} onClick={(e) => e.stopPropagation()} role="group" aria-label={`Account of ${name}`}>
      <button type="button" className={cx(status === 'Active' ? 'a on' : 'a')} title={status === 'Active' ? 'Active (current)' : status === 'Suspended' ? 'Activate' : `${status}: decided in the Approval queue`}
        disabled={status !== 'Suspended'} data-cst="Active" onClick={() => { void go('activate', null).then((e) => { if (e !== null) toast(e); }); }}>Active</button>
      <button type="button" className={cx('h')} title="There is no hold on our accounts: an account is active or suspended" disabled data-cst="On hold">Hold</button>
      <button type="button" className={cx(status === 'Suspended' ? 's on' : 's')} title={status === 'Suspended' ? 'Suspended (current)' : 'Suspend'} disabled={status === 'Suspended'} data-cst="Suspended"
        onClick={() => open(<ConfirmBox msg={`Suspend ${name}? They are signed out everywhere.`} label="Suspend" reason onYes={async (reason) => go('suspend', reason)} />)}>Suspend</button>
    </span>
  );
}

/** His tab row across the Registrations pages, each with its figure. */
function RegTabs({ cur, d }: { cur: CmsKey; d: RegData }): React.ReactElement {
  const router = useRouter();
  const tabs = [
    { k: 'regs', l: 'Overview', n: fmt(d.people.length + d.brands.total + d.insta.total) },
    { k: 'regfree', l: 'Freelancers', n: fmt(d.freelancers.total) },
    { k: 'regbrand', l: 'Brands', n: fmt(d.brands.total) },
    { k: 'reginsta', l: 'Instagram brands', n: fmt(d.insta.total) },
    { k: 'reghouse', l: 'Production houses', n: fmt(d.houses.length) },
    { k: 'regtail', l: 'Tailors', n: fmt(d.workshops) },
  ];
  return <Tabs tabs={tabs} cur={cur} onPick={(k) => router.push(hrefOf(k as CmsKey))} />;
}

function Refused({ load }: { load: Load<unknown> }): React.ReactElement | null {
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  if (load.state === 'loading') return <div className={cx('card')} data-card><Empty>Reading…</Empty></div>;
  return null;
}

/* ───────────── Overview ───────────── */

export function RegsPage(): React.ReactElement {
  const router = useRouter();
  const [load] = useRead<RegData>(REGS);
  if (load.state !== 'ok') return <Refused load={load} />;
  const d = load.value;
  const outside = ['Freelancer', 'Production house', 'Tailor'];
  const individuals = d.people.filter((p) => !p.admin && !outside.includes(p.role)).length;
  const pend = (roles: string[]): number => roles.reduce((n, r) => n + (d.pending[r] ?? 0), 0);
  const indRoles = Object.keys(d.pending).filter((r) => !outside.includes(r));
  const rows: [string, number, number, string][] = [
    ['Individuals', individuals, pend(indRoles), '#8b6cf0'],
    ['Freelancers', d.freelancers.total, pend(['Freelancer']), '#1f9a7b'],
    ['Brands', d.brands.total, d.brands.pending, '#b24fc4'],
    ['Instagram brands', d.insta.total, 0, '#e0783a'],
    ['Production houses', d.houses.length, pend(['Production house']), '#3b7bdc'],
    ['Tailors', d.workshops, pend(['Tailor']), '#d2a03a'],
  ];
  const most = Math.max(1, ...rows.map((r) => r[1]));
  const cats = d.freelancers.cats;
  const top = Math.max(1, ...cats.map((c) => c.n));
  const card = (l: string, n: number, sub: string, key: CmsKey): React.ReactElement => (
    <button type="button" onClick={() => router.push(hrefOf(key))} data-testid={`reg-kpi-${key}`}><small>{l}</small><b>{fmt(n)}</b><i>{sub}</i></button>
  );
  return (
    <div className={cx('card')} data-card>
      <RegTabs cur="regs" d={d} />
      <div className={cx('rg-k')}>
        {card('Total registered', d.people.length + d.brands.total + d.insta.total, 'all types, all time', 'regs')}
        {card('Freelancers', d.freelancers.total, `${fmt(d.freelancers.verified)} verified, ${fmt(cats.length)} categories`, 'regfree')}
        {card('Brands', d.brands.total, `${fmt(d.brands.verified)} verified`, 'regbrand')}
        {card('Instagram brands', d.insta.total, `${fmt(d.insta.onboarded)} onboarded, ${fmt(d.insta.invited)} invited`, 'reginsta')}
        {card('Production houses', d.houses.length, `${fmt(d.housesVerified)} verified`, 'reghouse')}
        {card('Tailors', d.workshops, 'workshops in the network', 'regtail')}
      </div>
      <div className={cx('ov-grid')}>
        <div>
          <h3 className={cx('ch')}>Registrations by type</h3>
          <div className={cx('lst')}>
            {rows.map(([l, n, p, c]) => (
              <div key={l} className={cx('li')} style={{ padding: '12px 14px', display: 'block' }} data-regtype={l}>
                <div className={cx('row')}>
                  <b>{l}</b><span className={cx('sp')} />
                  {p > 0 ? <span className={cx('chip ch-a')}>{fmt(p)} awaiting approval</span> : null}
                  <b style={{ font: '700 18px var(--cms-fh)' }}>{fmt(n)}</b>
                </div>
                <div className={cx('rg-bar')} style={{ marginTop: 8 }}><span style={{ width: `${Math.round((n / most) * 100)}%`, background: c }} /></div>
              </div>
            ))}
          </div>
          <div className={cx('row')} style={{ marginTop: 12 }}><Link className={cx('btn vi')} href="/admin/approvals">Open approval queue</Link></div>
        </div>
        <div>
          <h3 className={cx('ch')}>Freelancers by category</h3>
          {cats.length > 0 ? (
            <div className={cx('lst')}>
              {cats.map((c) => (
                <Link key={c.c} className={cx('li')} href={`${hrefOf('regfree')}?cat=${encodeURIComponent(c.c)}`} data-regcat={c.c}
                  style={{ all: 'unset', boxSizing: 'border-box', display: 'block', width: '100%', padding: '9px 12px', cursor: 'pointer' }}>
                  <div className={cx('row')}><b style={{ fontSize: 12.5 }}>{c.c}</b><span className={cx('sp')} /><b>{fmt(c.n)}</b></div>
                  <div className={cx('rg-bar')} style={{ marginTop: 6 }}><span style={{ width: `${Math.round((c.n / top) * 100)}%`, background: 'linear-gradient(90deg,#8b6cf0,#e0783a)' }} /></div>
                </Link>
              ))}
            </div>
          ) : <Empty>No freelancer has made a profile yet.</Empty>}
        </div>
      </div>
    </div>
  );
}

/* ───────────── Costume designers and Production houses: who each one registered ───────────── */

interface Parent { id: string; name: string; city: string; type: string; plan: string; email: string; phone: string | null; ru: boolean; acctId: string; status: string; uidText: string }
interface Kid { id: string; name: string; city: string; role: string; email: string; phone: string | null; status: string; rows: [string, string][]; uidText: string; ru: boolean }

const kidOfPerson = (p: Person): Kid => ({
  id: p.id, name: p.name, city: p.city, role: p.role, email: p.email, phone: p.phone, status: p.status, uidText: uid(p.id), ru: false,
  rows: [['Role', p.role], ['Plan', p.plan], ['KYC', p.kyc], ['Joined', dS(p.joined)]],
});
const kidOfHouse = (h: RegHouse): Kid => ({
  id: h.ownerId, name: h.name, city: h.city, role: 'Production house', email: h.email, phone: h.phone, status: h.status, uidText: uid(h.id), ru: true,
  rows: [['Type', h.type], ['Projects', fmt(h.projects)], ['Verified', h.verified]],
});

/** His `rgCard`: the registered person's card under the authority that registered them. */
function KidCard({ k, changed }: { k: Kid; changed: () => void }): React.ReactElement {
  const h = hue(k.id) % 360;
  return (
    <div className={cx('gxc')} data-kid={k.id}>
      <div className={cx('gxh')} style={{ background: `linear-gradient(135deg,hsl(${h} 85% 93%),hsl(${(h + 50) % 360} 90% 97%))` }}>
        <div className={cx('nm')}><Av n={k.name} /><div><b>{k.name}</b><small>{k.city}</small></div></div>
        <div className={cx('gxu')}><Uid v={k.uidText} ru={k.ru} /></div>
      </div>
      <div className={cx('gxb')}>{k.rows.filter((r) => r[1] !== '').map(([l, v]) => <div key={l} className={cx('gxr')}><span>{l}</span><b>{v}</b></div>)}</div>
      <div className={cx('cdc')}>
        <div className={cx('cdr')}><span className={cx('cdt')} title={k.email}>{k.email}</span><MailBtn ids={[k.id]} label={k.name} email={k.email} /></div>
        <div className={cx('cdr')}><span className={cx('cdt')}>{k.phone ?? 'No phone number'}</span><WaBtn name={k.name} phone={k.phone} /></div>
        <div className={cx('cdr')} style={{ paddingTop: 4 }}><AcctSeg id={k.id} name={k.name} status={k.status} changed={changed} /></div>
      </div>
    </div>
  );
}

function AccPage({ which }: { which: 'rcd' | 'rph' }): React.ReactElement {
  const params = useSearchParams();
  const { toast } = useLayer();
  const { refreshCounts } = useCms();
  const [load, reload] = useRead<RegData>(REGS);
  const [openRows, setOpenRows] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState('');
  const catsDef = which === 'rcd' ? RCD_CATS : RPH_CATS;
  const given = params?.get('cat') ?? 'All';
  const cat = catsDef.some(([c]) => c === given) ? given : 'All';
  const changed = (): void => { reload(); refreshCounts(); };

  const model = useMemo(() => {
    if (load.state !== 'ok') return null;
    const d = load.value;
    const kind = which === 'rcd' ? 'CD' : 'PH';
    const parents: Parent[] = which === 'rcd'
      ? d.people.filter((p) => p.role === 'Costume designer').map((p) => ({ id: p.id, name: p.name, city: p.city, type: '', plan: p.plan, email: p.email, phone: p.phone, ru: false, acctId: p.id, status: p.status, uidText: uid(p.id) }))
      : d.houses.map((h) => ({ id: h.id, name: h.name, city: h.city, type: h.type, plan: h.plan, email: h.email, phone: h.phone, ru: true, acctId: h.ownerId, status: h.status, uidText: uid(h.id) }));
    const all: { regId: string; kid: Kid }[] = [
      ...d.people.filter((p) => p.regKind === kind && p.regId !== null).map((p) => ({ regId: p.regId ?? '', kid: kidOfPerson(p) })),
      ...(which === 'rcd' ? d.houses.filter((h) => h.regKind === 'CD' && h.regId !== null).map((h) => ({ regId: h.regId ?? '', kid: kidOfHouse(h) })) : []),
    ];
    return { parents, all };
  }, [load, which]);

  if (load.state !== 'ok' || model === null) return <Refused load={load} />;
  const { parents, all } = model;
  const kidsOf = (id: string): Kid[] => all.filter((x) => x.regId === id).map((x) => x.kid);
  const count = (c: string): number => all.filter((x) => c === 'All' || x.kid.role === c).length;
  const ql = q.trim().toLowerCase();
  let rows = parents.map((p) => ({ p, k: kidsOf(p.id).filter((u) => cat === 'All' || u.role === cat) })).filter((x) => cat === 'All' || x.k.length > 0);
  if (ql !== '') {
    rows = rows.filter((x) => [x.p.name, x.p.uidText, x.p.city].some((v) => v.toLowerCase().includes(ql))
      || x.k.some((u) => [u.name, u.uidText, u.email].some((v) => v.toLowerCase().includes(ql))));
  }
  rows.sort((a, b) => b.k.length - a.k.length || a.p.name.localeCompare(b.p.name));
  const label = which === 'rph' ? 'production house' : 'costume designer';
  const nobody = parents.filter((p) => kidsOf(p.id).length === 0).length;
  const copyCsv = (): void => {
    const qt = (v: string): string => `"${v.replace(/"/g, '""')}"`;
    const lines = [[which === 'rph' ? 'Production house' : 'Costume designer', 'ID', 'Registered', 'Role', 'Email', 'Phone'].map(qt).join(',')];
    for (const r of rows) {
      if (r.k.length === 0) lines.push([r.p.name, r.p.uidText, '', '', '', ''].map(qt).join(','));
      for (const u of r.k) lines.push([r.p.name, r.p.uidText, u.name, u.role, u.email, u.phone ?? ''].map(qt).join(','));
    }
    navigator.clipboard.writeText(lines.join('\n')).then(() => toast('CSV copied to clipboard'), () => toast('Copy blocked by the browser'));
  };
  return (
    <div className={cx('card')} data-card>
      <div className={cx('rg-k')} style={{ marginBottom: 12 }}>
        <div className={cx('rg-c')} data-testid="acc-parents"><small>{which === 'rph' ? 'Production houses' : 'Costume designers'}</small><b>{fmt(parents.length)}</b><em>{fmt(parents.filter((p) => p.status === 'Active').length)} active</em></div>
        <div className={cx('rg-c')} data-testid="acc-registered"><small>Registered under them</small><b>{fmt(count('All'))}</b><em>people on the platform</em></div>
        <div className={cx('rg-c')}><small>With nobody yet</small><b>{fmt(nobody)}</b><em>no registrations so far</em></div>
      </div>
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>
        A person is registered under a {label} when they signed up from that {label}&rsquo;s invitation. We record it from 14 December 2026; nobody who signed up before then is counted under anyone.
      </p>
      <div className={cx('acchips')}>
        {[['All', 'All people'] as const, ...catsDef].map(([c, l]) => (
          <Link key={c} href={c === 'All' ? hrefOf(which) : `${hrefOf(which)}?cat=${encodeURIComponent(c)}`} className={cat === c ? cx('on') : undefined}
            onClick={() => setOpenRows({})} data-acccat={c}>{l}<em>{fmt(count(c))}</em></Link>
        ))}
      </div>
      <div className={cx('tbar')}>
        <div className={cx('q')}><Icon n="search" s={14} /><input className={cx('in')} aria-label={`Search ${label}s or the people under them`} placeholder={`Search ${label}s or the people under them`}
          value={q} onChange={(e) => setQ(e.target.value)} data-testid={`acc-search-${which}`} /></div>
        <button type="button" className={cx('btn g sm')} onClick={() => setOpenRows(Object.fromEntries(parents.map((p) => [p.id, true])))}>Open all</button>
        <button type="button" className={cx('btn g sm')} onClick={() => setOpenRows({})}>Close all</button>
        <button type="button" className={cx('btn g sm')} onClick={copyCsv}><Icon n="copy" s={13} /> Copy CSV</button>
      </div>
      <div id="acl" data-testid={`acc-list-${which}`}>
        {rows.length === 0 ? <div className={cx('empty')} style={{ padding: 26, textAlign: 'center' }}>{parents.length === 0 ? `No ${label} has registered yet.` : 'Nobody matches.'}</div> : rows.map(({ p, k }) => {
          const isOpen = openRows[p.id] === true;
          const toggle = (): void => setOpenRows((o) => ({ ...o, [p.id]: !isOpen }));
          return (
            <div key={p.id} className={cx(isOpen ? 'acr o' : 'acr')} data-acc={p.id}>
              {/* The row opens on a click anywhere outside its own buttons; the keyboard opens it with the chevron, a real
                  button. The row itself is not a button, because it holds the mail, WhatsApp and status buttons and a
                  button inside a button is announced as neither. */}
              <div className={cx('acp')} data-testid="acc-row"
                onClick={(e) => { if ((e.target as HTMLElement).closest('button,a,select,input')) return; toggle(); }}>
                <Av n={p.name} />
                <div className={cx('acn')}><b>{p.name}</b><small><Uid v={p.uidText} ru={p.ru} /><span>{[p.city, p.type, p.plan].filter((x) => x !== '').join(' · ')}</span></small></div>
                <span className={cx(k.length > 0 ? 'acc-n' : 'acc-n z')} data-testid="acc-n">{fmt(k.length)} registered</span>
                <span className={cx('acq')}><MailBtn ids={[p.acctId]} label={p.name} email={p.email} /><WaBtn name={p.name} phone={p.phone} /></span>
                <AcctSeg id={p.acctId} name={p.name} status={p.status} changed={changed} />
                <button type="button" className={cx(isOpen ? 'rgc o' : 'rgc')} aria-expanded={isOpen} data-testid="acc-head" onClick={toggle}
                  aria-label={`${isOpen ? 'Hide' : 'Show'} who ${p.name} registered`}><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>
              </div>
              {isOpen ? (
                <div className={cx('acb')}>
                  {k.length > 0 ? (
                    <>
                      <div className={cx('gxg acg')}>{k.map((u) => <KidCard key={u.id} k={u} changed={changed} />)}</div>
                      <div className={cx('acf')}><MailAll ids={k.map((u) => u.id)} /></div>
                    </>
                  ) : <div className={cx('empty')} style={{ padding: '12px 16px' }}>Nobody has been registered under this {label} yet.</div>}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MailAll({ ids }: { ids: string[] }): React.ReactElement {
  const { open } = useLayer();
  return <button type="button" className={cx('btn g sm')} onClick={() => open(<MessageForm ids={ids} label={`${ids.length} people`} />)}><Icon n="mail" s={13} /> Mail all {fmt(ids.length)}</button>;
}

export function RcdPage(): React.ReactElement { return <AccPage which="rcd" />; }
export function RphPage(): React.ReactElement { return <AccPage which="rph" />; }

/* ───────────── Cast, Crew, Directors, Students ───────────── */

type PersonRow = Person & { regTxt: string; uidText: string };
const ROLE_PAGES: Record<'rcast' | 'rcrew' | 'rdir' | 'rstu', [string, string]> = {
  rcast: ['Cast', 'Cast'], rcrew: ['Crew', 'Crew'], rdir: ['Director', 'Directors'], rstu: ['Student', 'Students'],
};

function RolePage({ k }: { k: keyof typeof ROLE_PAGES }): React.ReactElement {
  const { refreshCounts } = useCms();
  const [load, reload] = useRead<RegData>(REGS);
  const [role, pl] = ROLE_PAGES[k];
  const rows = useMemo<PersonRow[]>(() => (load.state === 'ok' ? load.value.people.filter((p) => p.role === role).map((p) => ({ ...p, regTxt: regText(p), uidText: uid(p.id) })) : []), [load, role]);
  if (load.state !== 'ok') return <Refused load={load} />;
  const changed = (): void => { reload(); refreshCounts(); };
  const one = pl.replace(/s$/, '');
  const cols: Col<PersonRow>[] = [
    { k: 'name', l: one, f: (r) => <Nm n={r.name} s={[r.uidText, r.city].filter((x) => x !== '').join(' · ')} /> },
    { k: 'uidText', l: 'Unique ID', f: (r) => <Uid v={r.uidText} /> },
    { k: 'plan', l: 'Plan' }, { k: 'kyc', l: 'KYC' },
    { k: 'regTxt', l: 'Registered by', f: (r) => (r.via === 'invitation' || r.via === 'admin'
      ? <><b style={{ fontWeight: 600 }}>{r.regTxt}</b><small style={{ display: 'block', color: 'var(--cms-faint)' }}>{r.via === 'admin' ? 'Added from this panel' : r.regKind === 'PH' ? 'Production house' : r.regKind === 'CD' ? 'Costume designer' : r.regRole ?? 'Invitation'}</small></>
      : <span style={{ color: 'var(--cms-faint)' }} title={r.via === null ? 'Signed up before we recorded who registered whom' : undefined}>{r.regTxt}</span>) },
    { k: 'joined', l: 'Joined', f: (r) => dS(r.joined), v: (r) => Date.parse(r.joined) },
    { k: '_', l: 'Contact', s: false, f: (r) => (
      <div className={cx('ctc')}>
        <div className={cx('cdr')}><span className={cx('cdt')} title={r.email}>{r.email}</span><MailBtn ids={[r.id]} label={r.name} email={r.email} /></div>
        <div className={cx('cdr')}><span className={cx('cdt')}>{r.phone ?? 'No phone number'}</span><WaBtn name={r.name} phone={r.phone} /></div>
      </div>
    ) },
    { k: 'status', l: 'Account', s: false, f: (r) => <AcctSeg id={r.id} name={r.name} status={r.status} changed={changed} /> },
  ];
  return (
    <div className={cx('card')} data-card>
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>
        Everyone registered as {pl.toLowerCase()}. Some were registered by a production house or a costume designer, the rest signed up directly. Accounts made before 14 December 2026 say Not recorded: who registered them was not kept then.
      </p>
      <CmsTable<PersonRow> id={`rr_${k}`} name={pl.toLowerCase()} rows={rows} cols={cols} size={12} search={['name', 'email', 'id', 'city', 'regTxt', 'uidText']}
        filters={[{ k: 'city', l: 'City' }, { k: 'plan', l: 'Plan' }, { k: 'kyc', l: 'KYC' }, { k: 'regTxt', l: 'Registered by' }, { k: 'status', l: 'Account' }]} />
    </div>
  );
}
export function RcastPage(): React.ReactElement { return <RolePage k="rcast" />; }
export function RcrewPage(): React.ReactElement { return <RolePage k="rcrew" />; }
export function RdirPage(): React.ReactElement { return <RolePage k="rdir" />; }
export function RstuPage(): React.ReactElement { return <RolePage k="rstu" />; }

/* ───────────── Freelancers by category ───────────── */

interface Profile { id: string; name: string; role: string; category: string; city: string; rate: string; ratePer: string | null; exp: number | null; avail: string; rating: number | null; done: number; verified: string; status: string; sample: boolean }

export function RegFreePage(): React.ReactElement {
  const params = useSearchParams();
  const { toast } = useLayer();
  const [regs] = useRead<RegData>(REGS);
  const [load, reload] = useRead<{ profiles: Profile[] }>('/api/admin/cms/freelancers');
  const all = useMemo(() => (load.state === 'ok' ? load.value.profiles.filter((p) => !p.sample) : []), [load]);
  const [picked, setPicked] = useState<string | null>(null);
  if (regs.state !== 'ok') return <Refused load={regs} />;
  if (load.state !== 'ok') return <Refused load={load} />;
  const cats = [...new Set(all.map((f) => f.role))].sort((a, b) => all.filter((f) => f.role === b).length - all.filter((f) => f.role === a).length || a.localeCompare(b));
  const want = picked ?? params?.get('cat') ?? 'All';
  const cat = want === 'All' || cats.includes(want) ? want : 'All';
  const rows = all.filter((f) => cat === 'All' || f.role === cat);
  const act = async (p: Profile, patch: Record<string, boolean>, msg: string): Promise<void> => {
    const r = await send(`/api/admin/cms/freelancers/${encodeURIComponent(p.id)}`, 'PATCH', patch);
    toast(r.error ?? msg);
    if (r.error === null) reload();
  };
  const cols: Col<Profile>[] = [
    { k: 'name', l: 'Freelancer', f: (r) => <Nm n={r.name} s={[uid(r.id), r.city].filter((x) => x !== '').join(' · ')} /> },
    { k: 'role', l: 'Category', f: (r) => <span className={cx('chip ch-v')}>{r.role}</span> },
    { k: 'exp', l: 'Years', a: 'right', f: (r) => (r.exp === null ? '-' : String(r.exp)), v: (r) => r.exp ?? -1 },
    { k: 'rate', l: 'Rate', a: 'right', f: (r) => (r.rate ? `${r.rate}${r.ratePer ? ` / ${r.ratePer}` : ''}` : '-') },
    { k: 'rating', l: 'Rating', a: 'right', f: (r) => (r.rating === null ? 'No reviews' : `${r.rating} ★`), v: (r) => r.rating ?? -1 },
    { k: 'done', l: 'Gigs done', a: 'right' },
    { k: 'verified', l: 'Verification', f: (r) => <Chip t={r.verified} /> },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  return (
    <div className={cx('card')} data-card>
      <RegTabs cur="regfree" d={regs.value} />
      <div className={cx('rg-cat')}>
        {['All', ...cats].map((c) => (
          <button key={c} type="button" className={cat === c ? cx('on') : undefined} onClick={() => setPicked(c)} data-rfc={c}>
            {c}<em>{fmt(c === 'All' ? all.length : all.filter((f) => f.role === c).length)}</em>
          </button>
        ))}
      </div>
      <CmsTable<Profile> id="rf" name="registered freelancers" rows={rows} cols={cols} search={['name', 'id', 'role', 'city']}
        filters={[{ k: 'verified', l: 'Verification' }, { k: 'status', l: 'Status' }, { k: 'city', l: 'City' }, { k: 'avail', l: 'Availability' }]}
        actions={[
          { l: 'Verify', c: 'ok', if: (r) => r.verified !== 'Verified', fn: (r) => { void act(r, { verified: true }, 'Verified'); } },
          { l: 'Hide', if: (r) => r.status === 'Live', fn: (r) => { void act(r, { hidden: true }, 'Hidden'); } },
        ]} />
    </div>
  );
}

/* ───────────── Brands ───────────── */

interface Brand { id: string; ref: string; name: string; city: string; type: string; products: number; salesMinor: number; status: string; channel: 'brand' | 'instagram'; instagram: string | null }
const BRAND_TYPES = ['Brand', 'Budding designer', 'Made-to-measure maker'] as const;

export function RegBrandPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [regs, reloadRegs] = useRead<RegData>(REGS);
  const [load, reload] = useRead<{ brands: Brand[] }>('/api/admin/cms/shop');
  if (regs.state !== 'ok') return <Refused load={regs} />;
  const changed = (): void => { reload(); reloadRegs(); refreshCounts(); };
  const act = async (b: Brand, verb: 'verify' | 'suspend', msg: string): Promise<void> => {
    const r = await send(`/api/admin/cms/shop/brands/${encodeURIComponent(b.id)}/${verb}`, 'POST');
    toast(r.error ?? msg);
    if (r.error === null) changed();
  };
  const cols: Col<Brand>[] = [
    { k: 'name', l: 'Brand', f: (r) => <Nm n={r.name} s={[r.ref, r.city].filter((x) => x !== '').join(' · ')} /> },
    { k: 'ref', l: 'Unique ID', f: (r) => <Uid v={r.ref} ru /> },
    { k: 'type', l: 'Type' },
    { k: 'products', l: 'Products', a: 'right' },
    { k: 'sales', l: 'Sales', a: 'right', f: (r) => rs(r.salesMinor), v: (r) => r.salesMinor },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  return (
    <div className={cx('card')} data-card>
      <RegTabs cur="regbrand" d={regs.value} />
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>Brands, budding designers and made-to-measure makers who sell in the Shop. Their products are managed in Shop.</p>
      {load.state === 'ok' ? (
        <CmsTable<Brand> id="rb" name="brands" rows={load.value.brands} cols={cols} search={['name', 'ref', 'city']}
          filters={[{ k: 'type', l: 'Type' }, { k: 'status', l: 'Status' }, { k: 'city', l: 'City' }]}
          add="Add a brand"
          onAdd={() => open(<FormModal title="Add a brand" sub="Creates the brand, then it can list products in the Shop" testId="reg-add-brand"
            fields={[{ k: 'name', l: 'Brand name', half: true }, { k: 'city', l: 'City', half: true }, { k: 'type', l: 'Type', t: 'select', o: BRAND_TYPES, half: true }, { k: 'status', l: 'Status', t: 'select', o: ['Verified', 'Pending'], half: true }]}
            vals={{ type: 'Brand', status: 'Pending' }}
            save={async (o) => {
              const name = String(o['name'] ?? '').trim();
              if (name === '') return 'Add a brand name';
              const r = await send<{ id: string }>('/api/admin/cms/shop/brands', 'POST', { name, city: String(o['city'] ?? ''), type: o['type'] });
              if (r.error !== null) return r.error;
              const id = r.value?.id;
              if (o['status'] === 'Verified' && id !== undefined) {
                const v = await send(`/api/admin/cms/shop/brands/${encodeURIComponent(id)}/verify`, 'POST');
                if (v.error !== null) { toast(`Brand added, but it could not be verified: ${v.error}`); changed(); return null; }
              }
              toast('Brand added'); changed();
              return null;
            }} />)}
          actions={[
            { l: 'Verify', c: 'ok', if: (r) => r.status !== 'Verified', fn: (r) => { void act(r, 'verify', 'Verified'); } },
            { l: 'Suspend', c: 'no', if: (r) => r.status === 'Verified', fn: (r) => { void act(r, 'suspend', 'Suspended'); } },
          ]} />
      ) : load.state === 'refused' ? <Empty>{load.error}</Empty> : <Empty>Reading…</Empty>}
    </div>
  );
}

/* ───────────── Instagram brands ───────────── */

interface Insta { id: string; ref: string; handle: string; name: string; followers: number; cat: string; city: string; products: number; status: string; last: string | null; brandId: string | null; added: string }
const STAGES = ['Not contacted', 'Invited', 'Interested', 'Onboarded', 'Declined'] as const;
/** His seven Shop categories (SC), which an Instagram brand is filed under. */
const SHOP_CATS = ['Menswear', 'Womenswear', 'Kidswear', 'Accessories', 'Footwear', 'Ethnic', 'Streetwear'] as const;

export function RegInstaPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [regs, reloadRegs] = useRead<RegData>(REGS);
  const [load, reload] = useRead<Insta[]>('/api/admin/cms/instagram-brands');
  if (regs.state !== 'ok') return <Refused load={regs} />;
  if (load.state !== 'ok') return <Refused load={load} />;
  const rows = load.value;
  const now = Date.now();
  const changed = (): void => { reload(); reloadRegs(); refreshCounts(); };
  const step = async (r: Insta, verb: 'invite' | 'interested' | 'declined' | 'onboard', msg: string): Promise<void> => {
    const x = await send(`/api/admin/cms/instagram-brands/${encodeURIComponent(r.id)}/${verb}`, 'POST');
    toast(x.error ?? msg);
    if (x.error === null) changed();
  };
  const cols: Col<Insta>[] = [
    { k: 'handle', l: 'Brand', f: (r) => <Nm n={r.name} s={[`@${r.handle}`, r.city].filter((x) => x !== '').join(' · ')} />, v: (r) => r.name },
    { k: 'ref', l: 'Unique ID', f: (r) => <Uid v={r.ref} ru={r.status === 'Onboarded'} /> },
    { k: 'cat', l: 'Category' },
    { k: 'followers', l: 'Followers', a: 'right', f: (r) => fmt(r.followers) },
    { k: 'products', l: 'Products seen', a: 'right', f: (r) => fmt(r.products) },
    { k: 'last', l: 'Last contact', f: (r) => (r.last === null ? 'Not yet' : ago(r.last, now)), v: (r) => (r.last === null ? 0 : Date.parse(r.last)) },
    { k: 'status', l: 'Stage', f: (r) => <Chip t={r.status} /> },
  ];
  return (
    <div className={cx('card')} data-card>
      <RegTabs cur="reginsta" d={regs.value} />
      <div className={cx('rg-k')} style={{ marginBottom: 10 }}>
        {STAGES.map((s) => <button key={s} type="button" style={{ cursor: 'default' }} data-stage={s}><small>{s}</small><b>{fmt(rows.filter((r) => r.status === s).length)}</b></button>)}
      </div>
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>
        Brands we found on Instagram. Invite them, track replies, and move them into Brands once they register. The invite is a direct message you send on Instagram; Send invite records that it went.
      </p>
      <CmsTable<Insta> id="ri" name="Instagram brands" rows={rows} cols={cols} search={['handle', 'name', 'ref']}
        filters={[{ k: 'status', l: 'Stage', o: STAGES }, { k: 'cat', l: 'Category' }, { k: 'city', l: 'City' }]}
        add="Add Instagram brand"
        onAdd={() => open(<FormModal title="Add Instagram brand" sub="Track a brand you want to bring onto the Shop" testId="reg-add-insta"
          fields={[{ k: 'handle', l: 'Instagram handle', ph: 'brandname', half: true }, { k: 'followers', l: 'Followers', t: 'number', half: true },
            { k: 'cat', l: 'Category', t: 'select', o: SHOP_CATS, half: true }, { k: 'city', l: 'City', half: true },
            { k: 'products', l: 'Products seen on their page', t: 'number', half: true }]}
          vals={{ cat: SHOP_CATS[0], followers: 0, products: 0 }}
          save={async (o) => {
            const handle = String(o['handle'] ?? '').trim().replace(/^@/, '');
            if (handle === '') return 'Add the Instagram handle';
            const r = await send('/api/admin/cms/instagram-brands', 'POST', { handle, followers: o['followers'], products: o['products'], category: o['cat'], city: o['city'] });
            if (r.error !== null) return r.error;
            toast('Added'); changed();
            return null;
          }} />)}
        actions={[
          { l: 'Send invite', if: (r) => r.status === 'Not contacted' || r.status === 'Declined', fn: (r) => { void step(r, 'invite', `Marked invited. Send @${r.handle} the invite on Instagram.`); } },
          { l: 'Mark interested', if: (r) => r.status === 'Invited', fn: (r) => { void step(r, 'interested', 'Updated'); } },
          { l: 'Onboard as brand', c: 'ok', if: (r) => r.status === 'Interested' || r.status === 'Invited', fn: (r) => { void step(r, 'onboard', `${r.name} added to Brands, pending verification`); } },
          { l: 'Declined', c: 'no', if: (r) => r.status !== 'Onboarded' && r.status !== 'Declined', fn: (r) => { void step(r, 'declined', 'Marked declined'); } },
        ]} />
    </div>
  );
}

/* ───────────── Registered production houses and tailors (his Overview's tabs) ───────────── */

export function RegHousePage(): React.ReactElement {
  const { open } = useLayer();
  const { refreshCounts } = useCms();
  const [regs, reloadRegs] = useRead<RegData>(REGS);
  const [load, reload] = useRead<{ houses: HouseRow[] }>('/api/admin/cms/houses');
  if (regs.state !== 'ok') return <Refused load={regs} />;
  const changed = (): void => { reload(); reloadRegs(); refreshCounts(); };
  const show = (h: HouseRow): void => open(<HouseDrawer h={h} changed={changed} />);
  const cols: Col<HouseRow>[] = [
    { k: 'name', l: 'House', f: (r) => <Nm n={r.name} s={[uid(r.id), r.city].filter((x) => x !== '').join(' · ')} /> },
    { k: 'type', l: 'Type' },
    { k: 'projects', l: 'Projects', a: 'right' }, { k: 'team', l: 'Team', a: 'right' },
    { k: 'plan', l: 'Plan', f: (r) => <Chip t={r.plan} /> },
    { k: 'verified', l: 'Verification', f: (r) => <Chip t={r.verified} /> },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  return (
    <div className={cx('card')} data-card>
      <RegTabs cur="reghouse" d={regs.value} />
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>Production houses, studios and agencies registered with us.</p>
      {load.state === 'ok' ? (
        <CmsTable<HouseRow> id="rh" name="registered houses" rows={load.value.houses} cols={cols} search={['name', 'id', 'city', 'contact']}
          filters={[{ k: 'type', l: 'Type' }, { k: 'verified', l: 'Verification' }, { k: 'plan', l: 'Plan' }, { k: 'city', l: 'City' }]}
          onRow={show} actions={[{ l: 'View', i: 'eye', fn: show }]} />
      ) : load.state === 'refused' ? <Empty>{load.error}</Empty> : <Empty>Reading…</Empty>}
    </div>
  );
}

export function RegTailPage(): React.ReactElement {
  const [regs] = useRead<RegData>(REGS);
  const [load] = useRead<{ workshops: Workshop[] }>('/api/admin/cms/tailors');
  if (regs.state !== 'ok') return <Refused load={regs} />;
  const cols: Col<Workshop>[] = [
    { k: 'name', l: 'Workshop', f: (r) => <Nm n={r.name} s={[r.owner, r.city].filter((x) => x !== '').join(' · ')} /> },
    { k: 'skill', l: 'Skill', f: (r) => r.skill || '-' },
    { k: 'rating', l: 'Rating', a: 'right', f: (r) => (r.rating === null ? 'No reviews' : `${r.rating} ★`), v: (r) => r.rating ?? -1 },
  ];
  return (
    <div className={cx('card')} data-card>
      <RegTabs cur="regtail" d={regs.value} />
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>Tailors and workshops in the network.</p>
      {load.state === 'ok' ? (
        <CmsTable<Workshop> id="rt2" name="registered tailors" rows={load.value.workshops} cols={cols} search={['name', 'id', 'city', 'skill']}
          filters={[{ k: 'city', l: 'City' }, { k: 'skill', l: 'Skill' }]} />
      ) : load.state === 'refused' ? <Empty>{load.error}</Empty> : <Empty>Reading…</Empty>}
    </div>
  );
}
