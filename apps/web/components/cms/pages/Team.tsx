'use client';

/**
 * SIR'S 14 DECEMBER TEAM MANAGEMENT (VIEWS.team, VIEWS.teamedit, tmPreview; 0209).
 *
 * The admin team as the database holds it: every admin and every waiting
 * invitation, with the details the super admin keeps for each, and the
 * sections each team member may open. The API enforces those sections on every
 * admin route (app.cms_route_gate); the sidebar only follows it.
 *
 * Where it departs from his file, it says the truth instead:
 *   - Everybody signs in with their work email and a password. Signing in with
 *     a mobile OTP is not built, so "How they sign in" says so.
 *   - Nobody types a password for someone else: a new member is invited by
 *     email and chooses their own, and Reset password emails them a link.
 *   - Only the last four digits of an Aadhaar number are kept. The Aadhaar and
 *     PAN card images and the resume are not uploaded here.
 *   - "Works from" is typed: his list of outlets is his own company's.
 *   - The super admin opens everything and is not edited here. An admin with
 *     one of the older roles (Support, Finance…) keeps that role until moved
 *     to the team.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';

import { send, useRead } from '../api';
import { Btn, Chip, Empty, Nm } from '../bits';
import { Kpi } from '../charts';
import { useCms } from '../CmsShell';
import { CmsTable, type Col } from '../CmsTable';
import { cx, dS, fmt, sum } from '../format';
import { Icon } from '../icons';
import { ConfirmBox, Modal, useLayer } from '../layer';
import { rs } from './commerce-common';

type Kyc = 'pending' | 'verified' | 'rejected';
interface Profile {
  roleTitle: string; mobile: string | null; sections: string[];
  kyc: { status: Kyc; pan: string | null; aadhaarLast4: string | null };
  address: { line1: string | null; line2: string | null; city: string | null; state: string | null; pin: string | null; stay: string | null };
  altPhone: string | null; emergencyName: string | null; emergencyPhone: string | null;
  work: { days: string[]; from: string; to: string; brk: string | null; mode: string; place: string | null };
  salaryMinor: number; payday: string; updatedAt: string;
}
interface TeamRow {
  id: string; email: string; name: string; roleKey: string; role: string; status: 'Active' | 'Suspended' | 'Invited';
  joinedAt: string; lastSeenAt: string | null; profile: Profile | null;
}
interface Section { key: string; label: string; group: string; opens: boolean }
interface TeamData { members: TeamRow[]; sections: Section[] }

const PATH = '/api/admin/cms/team';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const STAYS = ['Own home', 'Rented home', 'With family', 'PG or hostel', 'Company accommodation'] as const;
const MODES = ['Office', 'Hybrid', 'Remote'] as const;
const PAYDAYS = ['1st', '5th', '7th', 'Last working day'] as const;
const KYC_WORD: Record<Kyc, string> = { pending: 'Pending', verified: 'Verified', rejected: 'Rejected' };
/** His presets, by section key; a key this panel has no section for is left out, as his `filter(x=>all.includes(x))`. */
const PRESETS: readonly (readonly [string, readonly string[] | null])[] = [
  ['Support', ['users', 'approvals', 'regs', 'regfree', 'regbrand', 'reginsta', 'consult', 'messaging', 'orders']],
  ['Content editor', ['menus', 'live', 'designstudio', 'merch', 'components', 'pcards', 'market', 'shop']],
  ['Accounts', ['orders', 'analytics', 'shop', 'market']],
  ['Sales', ['leads', 'consult', 'proposals', 'orders', 'houses']],
  ['Everything', null],
];

const isInvite = (r: TeamRow): boolean => r.status === 'Invited';
const editable = (r: TeamRow): boolean => r.roleKey !== 'super_admin';

/** "Mon to Sat" for a run of days, as his list does for Monday to Saturday; otherwise the days themselves. */
function daysText(days: readonly string[]): string {
  const at = days.map((d) => DAYS.indexOf(d as (typeof DAYS)[number])).sort((a, b) => a - b);
  const run = at.length >= 3 && at.every((x, i) => i === 0 || x === (at[i - 1] ?? -2) + 1);
  return run ? `${DAYS[at[0] ?? 0] ?? ''} to ${DAYS[at[at.length - 1] ?? 0] ?? ''}` : days.join(', ');
}

function loginText(r: TeamRow): string {
  if (isInvite(r)) return 'Invite sent';
  return r.lastSeenAt === null ? 'Not signed in yet' : `Last seen ${dS(r.lastSeenAt)}`;
}

function accessText(r: TeamRow, total: number): string {
  if (r.roleKey === 'super_admin') return 'Every section';
  if (r.roleKey === 'team') return `${fmt(r.profile?.sections.length ?? 0)} of ${fmt(total)} sections`;
  return `${r.role} role`;
}

export function TeamPage(): React.ReactElement {
  const [load, reload] = useRead<TeamData>(PATH);
  const router = useRouter();
  const { startPreview, refreshCounts } = useCms();
  const { open, toast } = useLayer();
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  if (load.state !== 'ok') return <div className={cx('card')} data-card><Empty>Reading…</Empty></div>;
  const { members: T, sections } = load.value;
  const kept = T.filter((m) => m.status !== 'Suspended' && m.profile !== null);
  const pay = sum(kept, (m) => m.profile?.salaryMinor ?? 0);
  const edit = (r: TeamRow): void => router.push(`/admin/teamedit?email=${encodeURIComponent(r.email)}`);
  const account = async (r: TeamRow, action: 'suspend' | 'activate', reason: string | null): Promise<string | null> => {
    const res = await send('/api/admin/cms/users/bulk', 'POST', { ids: [r.id], action, ...(reason === null ? {} : { reason }) });
    if (res.error !== null) return res.error;
    toast(action === 'suspend' ? `${r.name} can no longer sign in` : 'Reactivated');
    reload();
    refreshCounts();
    return null;
  };
  const cols: Col<TeamRow>[] = [
    { k: 'name', l: 'Member', f: (r) => <Nm n={r.name} s={`${r.email} · ${r.profile?.roleTitle ?? r.role}`} /> },
    { k: 'login', l: 'Login', v: loginText, f: (r) => <span className={cx('chip ch-v')}>{loginText(r)}</span> },
    { k: 'access', l: 'Access', v: (r) => accessText(r, sections.length) },
    { k: 'work', l: 'Timings', v: (r) => (r.profile === null ? 'Not recorded' : `${daysText(r.profile.work.days)} · ${r.profile.work.from} to ${r.profile.work.to}`) },
    { k: 'salary', l: 'Approved salary', a: 'right', v: (r) => r.profile?.salaryMinor ?? -1, f: (r) => (r.profile === null ? 'Not recorded' : `${rs(r.profile.salaryMinor)} / month`) },
    { k: 'kyc', l: 'KYC', v: (r) => (r.profile === null ? 'Not recorded' : KYC_WORD[r.profile.kyc.status]), f: (r) => (r.profile === null ? 'Not recorded' : <Chip t={KYC_WORD[r.profile.kyc.status]} />) },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Team members" v={fmt(T.length)} d={`${fmt(T.filter((m) => m.status === 'Active').length)} active`} k="#8b6cf0" ico="users" testId="team-members" /></div>
        <div className={cx('c3')}><Kpi l="Waiting for first login" v={fmt(T.filter(isInvite).length)} d="invite sent" k="#d98a1d" ico="mail" testId="team-waiting" /></div>
        <div className={cx('c3')}><Kpi l="KYC pending" v={fmt(T.filter((m) => m.profile !== null && m.profile.kyc.status !== 'verified').length)} d="Aadhaar and PAN to check" k="#d2603a" ico="shield" testId="team-kyc" /></div>
        <div className={cx('c3')}><Kpi l="Monthly payroll" v={rs(pay)} d="approved salaries" k="#1f9a7b" ico="coin" testId="team-payroll" /></div>
      </div>
      <div className={cx('card')} data-card>
        <p className={cx('sub')} style={{ margin: '0 0 10px' }}>
          Give each person their own login and pick exactly which sections of this panel they can open. Their KYC, address, timings and approved
          salary are kept here. Only the super admin sees this page. Everyone signs in with their work email and a password they choose.
        </p>
        <CmsTable<TeamRow> id="tm" name="team" rows={T} cols={cols} search={['name', 'email', 'role']}
          filters={[{ k: 'status', l: 'Status' }, { k: 'kyc', l: 'KYC' }]}
          add="Add team member" onAdd={() => router.push('/admin/teamedit')}
          onRow={(r) => { if (editable(r)) edit(r); }}
          actions={[
            { l: 'Edit', i: 'pen', if: editable, fn: edit },
            {
              l: 'Preview as', i: 'eye', if: (r) => r.roleKey === 'team' && r.profile !== null,
              fn: (r) => { if (!startPreview({ name: r.name, sections: r.profile?.sections ?? [] })) toast(`None of ${r.name}’s sections is a page of this panel yet`); },
            },
            {
              l: 'Reset password', if: (r) => !isInvite(r) && r.status === 'Active' && editable(r),
              fn: (r) => { void send<{ sentTo: string }>(`/api/admin/cms/users/${r.id}/password-link`, 'POST', {}).then((x) => toast(x.error ?? `Reset link sent by email to ${x.value?.sentTo ?? r.email}`)); },
            },
            {
              l: 'Suspend', c: 'no', if: (r) => r.status === 'Active' && editable(r),
              fn: (r) => open(<ConfirmBox msg={`Suspend ${r.name}? They are signed out everywhere and cannot sign in.`} label="Suspend" reason onYes={async (why) => account(r, 'suspend', why)} />),
            },
            { l: 'Reactivate', c: 'ok', if: (r) => r.status === 'Suspended', fn: (r) => { void account(r, 'activate', null).then((e) => { if (e !== null) toast(e); }); } },
          ]} />
      </div>
    </>
  );
}

/* ── one team member: his VIEWS.teamedit ── */

interface Form {
  name: string; email: string; roleTitle: string; mobile: string; sections: string[]; kyc: Kyc; pan: string; aadhaar: string;
  line1: string; line2: string; city: string; state: string; pin: string; stay: string; altPhone: string; emergencyName: string; emergencyPhone: string;
  days: string[]; from: string; to: string; brk: string; mode: string; place: string; salary: string; payday: string; team: boolean;
}

function formOf(r: TeamRow | null): Form {
  const p = r?.profile ?? null;
  return {
    name: r?.name === r?.email ? '' : r?.name ?? '', email: r?.email ?? '', roleTitle: p?.roleTitle ?? '', mobile: p?.mobile ?? '',
    sections: p?.sections ?? [], kyc: p?.kyc.status ?? 'pending', pan: p?.kyc.pan ?? '', aadhaar: '',
    line1: p?.address.line1 ?? '', line2: p?.address.line2 ?? '', city: p?.address.city ?? '', state: p?.address.state ?? '', pin: p?.address.pin ?? '',
    stay: p?.address.stay ?? '', altPhone: p?.altPhone ?? '', emergencyName: p?.emergencyName ?? '', emergencyPhone: p?.emergencyPhone ?? '',
    days: p?.work.days ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], from: p?.work.from ?? '10:00', to: p?.work.to ?? '19:00', brk: p?.work.brk ?? '',
    mode: p?.work.mode ?? 'Office', place: p?.work.place ?? '', salary: p === null ? '' : String(p.salaryMinor / 100), payday: p?.payday ?? '1st',
    team: r === null || r.roleKey === 'team',
  };
}

const onlyDigits = (v: string, n: number): string => v.replace(/\D/g, '').slice(0, n);
/** The fields that are typed text. */
type Text = { [K in keyof Form]: Form[K] extends string ? K : never }[keyof Form];

export function TeamEditPage(): React.ReactElement {
  const params = useSearchParams();
  const email = params?.get('email') ?? null;
  const [load] = useRead<TeamData>(PATH);
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  if (load.state !== 'ok') return <div className={cx('card')} data-card><Empty>Reading…</Empty></div>;
  const row = email === null ? null : load.value.members.find((m) => m.email === email.toLowerCase());
  if (row === undefined) return <div className={cx('card')} data-card><Empty>Open a team member from Team management.</Empty></div>;
  if (row !== null && !editable(row)) return <div className={cx('card')} data-card><Empty>The super admin opens every section; there is nothing to pick.</Empty></div>;
  return <Editor key={email ?? 'new'} row={row} sections={load.value.sections} />;
}

function Editor({ row, sections }: { row: TeamRow | null; sections: Section[] }): React.ReactElement {
  const router = useRouter();
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [f, setF] = useState<Form>(() => formOf(row));
  const [busy, setBusy] = useState(false);
  const isNew = row === null;
  const set = <K extends keyof Form>(k: K, v: Form[K]): void => setF((x) => ({ ...x, [k]: v }));
  const setText = (k: Text, v: string): void => setF((x) => ({ ...x, [k]: v }));
  const all = useMemo(() => sections.map((s) => s.key), [sections]);
  const groups = useMemo(() => {
    const out: [string, Section[]][] = [];
    for (const s of sections) {
      const g = out.find(([n]) => n === s.group);
      if (g === undefined) out.push([s.group, [s]]); else g[1].push(s);
    }
    return out;
  }, [sections]);
  const kept = row?.profile?.kyc.aadhaarLast4 ?? null;
  const back = (): void => router.push('/admin/team');

  const save = async (): Promise<void> => {
    setBusy(true);
    const salary = f.salary.trim() === '' ? null : Number(f.salary);
    const r = await send<{ result: 'saved' | 'invited' | 'granted' }>(PATH, 'POST', {
      email: f.email, name: f.name, team: f.team,
      profile: {
        roleTitle: f.roleTitle, mobile: f.mobile, sections: f.sections, kyc: f.kyc, pan: f.pan, aadhaar: f.aadhaar, aadhaarKept: kept !== null,
        line1: f.line1, line2: f.line2, city: f.city, state: f.state, pin: f.pin, stay: f.stay, altPhone: f.altPhone,
        emergencyName: f.emergencyName, emergencyPhone: f.emergencyPhone, days: f.days, from: f.from, to: f.to, brk: f.brk, mode: f.mode,
        place: f.place, salary, payday: f.payday,
      },
    });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    refreshCounts();
    const result = r.value?.result ?? 'saved';
    back();
    if (result === 'saved') { toast('Saved'); return; }
    // His tmCreds, without a password: the email has gone, and they choose their own.
    open(
      <Modal title="Invite sent" testId="team-invited"
        sub={result === 'granted'
          ? `${f.email} already has an account, so they can open the admin panel now. An email has told them.`
          : `An email has gone to ${f.email}. They create their account with that address and choose their own password.`}>
        <div className={cx('lst')}>
          <div className={cx('li')}><b>{f.name.trim() === '' ? f.email : f.name.trim()}</b><span className={cx('sp')} /><span className={cx('chip ch-v')}>Email and password</span></div>
          <div className={cx('li')}><span className={cx('sub')}>Email</span><span className={cx('sp')} /><b className={cx('mono')}>{f.email}</b></div>
          <div className={cx('li')}><span className={cx('sub')}>Sections</span><span className={cx('sp')} /><b>{fmt(f.sections.length)}</b></div>
        </div>
      </Modal>,
    );
  };

  const field = (l: string, k: Text, o: { ph?: string; t?: string; full?: boolean; max?: number; inp?: 'numeric'; dis?: string; on?: (v: string) => string } = {}): React.ReactElement => (
    <div className={o.full === true ? cx('full') : undefined}>
      <label className={cx('fl')} htmlFor={`tm-${k}`}>{l}</label>
      <input id={`tm-${k}`} type={o.t ?? 'text'} value={f[k]} placeholder={o.ph} maxLength={o.max} inputMode={o.inp}
        disabled={o.dis !== undefined} title={o.dis}
        onChange={(e) => setText(k, o.on === undefined ? e.target.value : o.on(e.target.value))} />
    </div>
  );
  const pick = (l: string, k: 'kyc' | 'stay' | 'mode' | 'payday', opts: readonly (readonly [string, string])[]): React.ReactElement => (
    <div>
      <label className={cx('fl')} htmlFor={`tm-${k}`}>{l}</label>
      <select id={`tm-${k}`} value={f[k]} onChange={(e) => { if (k === 'kyc') set('kyc', e.target.value as Kyc); else setText(k, e.target.value); }}>
        {opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </div>
  );
  const same = (xs: readonly string[]): (readonly [string, string])[] => xs.map((x) => [x, x] as const);
  const notBuilt = (l: string, why: string): React.ReactElement => (
    <div className={cx('full')}><label className={cx('fl')}>{l}</label><div className={cx('tm-up')}><span className={cx('sub')}>{why}</span></div></div>
  );
  const toggleGroup = (keys: string[]): void => {
    const on = keys.every((k) => f.sections.includes(k));
    set('sections', on ? f.sections.filter((k) => !keys.includes(k)) : [...new Set([...f.sections, ...keys])]);
  };
  const preset = (keys: readonly string[] | null): void => set('sections', keys === null ? [...all] : keys.filter((k) => all.includes(k)));
  const saveLabel = isNew ? 'Add member and send login' : 'Save changes';

  return (
    <div data-testid="team-edit">
      <div className={cx('row')} style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        <Btn onClick={back}>← Back to Team management</Btn>
        <b style={{ font: '700 18px var(--cms-fh)', letterSpacing: '.05em', textTransform: 'uppercase' }}>{row === null ? 'New team member' : row.name}</b>
        {row === null ? null : <Chip t={row.status} />}
        <span className={cx('sp')} />
        <Btn onClick={back}>Cancel</Btn>
        <Btn c="vi" disabled={busy} onClick={() => void save()} testId="team-save">{saveLabel}</Btn>
      </div>

      <div className={cx('card tm-sec')} data-card>
        <h3><Icon n="users" s={15} /> Who they are</h3>
        <div className={cx('tm-g')}>
          {field('Full name', 'name', isNew ? {} : { dis: 'Their name is the one on their account or invitation' })}
          {field('What they do (role)', 'roleTitle', { ph: 'e.g. Customer support lead', max: 80 })}
          {row === null ? null : (
            <div><label className={cx('fl')} htmlFor="tm-added">{isInvite(row) ? 'Invited on' : 'Account since'}</label><input id="tm-added" type="text" value={dS(row.joinedAt)} disabled /></div>
          )}
        </div>
      </div>

      <div className={cx('card tm-sec')} data-card>
        <h3><Icon n="lock" s={15} /> Login</h3>
        <div className={cx('tm-g')}>
          <div>
            <label className={cx('fl')} htmlFor="tm-login">How they sign in</label>
            <select id="tm-login" value="Email and password" disabled title="Signing in with a mobile OTP is not built yet"><option>Email and password</option></select>
          </div>
          {field('Work email', 'email', isNew ? { t: 'email', ph: 'name@company.in' } : { t: 'email', dis: 'The email is their login; add a new member for a new email' })}
          {field('Mobile number', 'mobile', { max: 10, inp: 'numeric', ph: '10 digits', on: (v) => onlyDigits(v, 10) })}
        </div>
        <p className={cx('sub')} style={{ margin: '10px 0 0' }}>
          They sign in with the work email and a password they choose. {isNew ? 'Saving sends them an invitation to create their account with this email.' : 'Reset password on the team list emails them a link to choose a new one.'} Signing in with a mobile OTP is not built yet.
        </p>
      </div>

      <div className={cx('card tm-sec')} data-card>
        <h3><Icon n="shield" s={15} /> What they can open <small data-testid="team-access-count">{fmt(f.sections.length)} of {fmt(all.length)} sections</small></h3>
        {row !== null && row.roleKey !== 'team' ? (
          <label className={cx('row')} style={{ marginBottom: 10, gap: 8, font: '600 12.5px var(--cms-fb)' }}>
            <input type="checkbox" checked={f.team} onChange={(e) => set('team', e.target.checked)} style={{ width: 'auto' }} data-testid="team-move" />
            {`Move them to the team. Until then their ${row.role} role decides what they open, and these sections are only kept.`}
          </label>
        ) : null}
        <div className={cx('tm-pre')}>
          {PRESETS.map(([n, keys]) => <button key={n} type="button" className={cx('btn g sm')} data-tmpre={n} onClick={() => preset(keys)}>{n}</button>)}
          <button type="button" className={cx('btn g sm')} data-tmpre="None" onClick={() => set('sections', [])}>Clear all</button>
        </div>
        <div className={cx('tm-acc')}>
          {groups.map(([g, items]) => {
            const keys = items.map((i) => i.key);
            return (
              <div key={g} className={cx('tm-ag')}>
                <b><span style={{ flex: 1 }}>{g}</span><button type="button" className={cx('btn g sm')} data-tmgrp={g} onClick={() => toggleGroup(keys)}>{keys.every((k) => f.sections.includes(k)) ? 'None' : 'All'}</button></b>
                {items.map((i) => (
                  <label key={i.key}>
                    <input type="checkbox" data-tacc={i.key} checked={f.sections.includes(i.key)}
                      onChange={(e) => set('sections', e.target.checked ? [...f.sections, i.key] : f.sections.filter((k) => k !== i.key))} />
                    {i.label}
                  </label>
                ))}
              </div>
            );
          })}
        </div>
        <p className={cx('sub')} style={{ margin: '10px 0 0' }}>
          Team management always stays with the super admin. Use &quot;Preview as&quot; on the team list to see the panel exactly as they will.
        </p>
      </div>

      <div className={cx('card tm-sec')} data-card>
        <h3><Icon n="shield" s={15} /> KYC <span style={{ marginLeft: 8 }}><Chip t={KYC_WORD[f.kyc]} /></span></h3>
        <div className={cx('tm-g')}>
          {field('Aadhaar number', 'aadhaar', {
            max: 14, inp: 'numeric', ph: kept === null ? '12 digits' : `Kept: •••• •••• ${kept}. Type a new number to replace it`,
            on: (v) => onlyDigits(v, 12).replace(/(\d{4})(?=\d)/g, '$1 '),
          })}
          {field('PAN number', 'pan', { max: 10, ph: 'ABCDE1234F', on: (v) => v.toUpperCase() })}
          {notBuilt('Aadhaar and PAN cards', 'Uploading the card images is not built. Only the PAN and the last four digits of the Aadhaar number are kept.')}
          {pick('KYC status', 'kyc', (['pending', 'verified', 'rejected'] as const).map((k) => [k, KYC_WORD[k]] as const))}
        </div>
      </div>

      <div className={cx('card tm-sec')} data-card>
        <h3><Icon n="building" s={15} /> Address and contact</h3>
        <div className={cx('tm-g')}>
          {field('Address line 1', 'line1', { full: true, max: 200 })}
          {field('Address line 2 and landmark', 'line2', { full: true, max: 200 })}
          {field('City', 'city', { max: 80 })}
          {field('State', 'state', { max: 80 })}
          {field('Pincode', 'pin', { max: 6, inp: 'numeric', on: (v) => onlyDigits(v, 6) })}
          {pick('Where they stay', 'stay', [['', 'Not recorded'], ...same(STAYS)])}
          {field('Alternate contact number', 'altPhone', { max: 10, inp: 'numeric', on: (v) => onlyDigits(v, 10) })}
          {field('Emergency contact name', 'emergencyName', { max: 120 })}
          {field('Emergency contact number', 'emergencyPhone', { max: 10, inp: 'numeric', on: (v) => onlyDigits(v, 10) })}
        </div>
      </div>

      <div className={cx('card tm-sec')} data-card>
        <h3><Icon n="cal" s={15} /> Work timings</h3>
        <div className={cx('tm-g')}>
          <div className={cx('full')}>
            <label className={cx('fl')}>Working days</label>
            <div className={cx('tm-days')}>
              {DAYS.map((d) => (
                <button key={d} type="button" data-tday={d} aria-pressed={f.days.includes(d)} className={f.days.includes(d) ? cx('on') : undefined}
                  onClick={() => set('days', f.days.includes(d) ? f.days.filter((x) => x !== d) : DAYS.filter((x) => f.days.includes(x) || x === d))}>{d}</button>
              ))}
            </div>
          </div>
          {field('Starts', 'from', { t: 'time' })}
          {field('Ends', 'to', { t: 'time' })}
          {field('Break', 'brk', { ph: '13:30 to 14:15', max: 40 })}
          {pick('Work mode', 'mode', same(MODES))}
          {field('Works from', 'place', { ph: 'e.g. Head office', max: 80 })}
        </div>
      </div>

      <div className={cx('card tm-sec')} data-card>
        <h3><Icon n="coin" s={15} /> Salary and resume</h3>
        <div className={cx('tm-g')}>
          {field('Approved monthly salary (₹)', 'salary', { t: 'number', inp: 'numeric' })}
          {pick('Paid on', 'payday', same(PAYDAYS))}
          {notBuilt('Resume (PDF or Word)', 'Uploading a resume is not built.')}
        </div>
      </div>

      <div className={cx('row')} style={{ justifyContent: 'flex-end', gap: 8, marginBottom: 30 }}>
        <Btn onClick={back}>Cancel</Btn>
        <Btn c="vi" disabled={busy} onClick={() => void save()}>{saveLabel}</Btn>
      </div>
    </div>
  );
}
