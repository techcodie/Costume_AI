'use client';

/**
 * SIR'S USERS PAGE (VIEWS.users, userDrawer, editUser, msgUser in
 * design/uploads/costume-cms-7dec.html): every registered account with its
 * use, storage and activity, read now from the database.
 *
 * Where it departs from his file, it says the truth instead:
 *   - Role is one of OUR eight sign-up roles (his file adds "Stylist", which
 *     no account can be).
 *   - Plan is the person's studio's plan, by the catalogue's names (0192: an
 *     administrator renames the paid plans), and Student; Enterprise is
 *     agreed per studio on Production houses.
 *   - Suspend asks for a reason (it ends their sessions; the log keeps why).
 */
import { useMemo, useState } from 'react';

import { send, useRead } from '../api';
import { Btn, Chip, Empty, Kv, Mini, Nm, Tabs } from '../bits';
import { CmsTable, type Col } from '../CmsTable';
import { useCms } from '../CmsShell';
import { ago, cx, dS, fmt, gb, mbOf, tS } from '../format';
import { HBars } from '../charts';
import { ConfirmBox, Drawer, FormModal, useLayer, type FormValues } from '../layer';
import { usePlanNames } from '../plan-names';

export const ROLES = ['Production house', 'Costume designer', 'Tailor', 'Freelancer', 'Cast', 'Crew', 'Director', 'Student'] as const;
/** The plans a person can be put on: the catalogue's paid plans, then Student. */
function usePlans(): string[] {
  return [...usePlanNames(), 'Student'];
}
const KYC = ['Verified', 'Pending', 'Rejected', 'Not submitted'] as const;
export const CHANNELS = ['WhatsApp + Email + SMS', 'WhatsApp', 'Email', 'SMS'] as const;

export interface UserRow {
  id: string; name: string; email: string; phone: string | null; role: string; country: string; state: string; city: string;
  plan: string; planKey: string | null; status: string; kyc: string; ft: number; images: number; bytes: number; notes: number; ai: number;
  joined: string; seen: string | null; admin: boolean;
}

interface UserDetail extends Omit<UserRow, 'ft'> {
  disabledReason: string | null; projects: number; logins: number; storageGb: number | null;
  storage: { l: string; bytes: number; images: number }[];
  features: { f: string; n: number }[];
  activity: { id: string; act: string; mod: string; dev: string; ip: string | null; at: string }[];
  orgs: { orgId: string; name: string; role: string }[];
}

/** His msgUser: channel, subject, message — sent through the CMS's messaging (email for real; WhatsApp and SMS say they are not connected). */
export function MessageForm({ ids, label }: { ids: string[]; label: string }): React.ReactElement {
  const { toast } = useLayer();
  return (
    <FormModal title={`Message ${label}`} sub="Sent on their chosen channels" label="Send" testId="cms-message-form"
      fields={[{ k: 'ch', l: 'Channel', t: 'select', o: CHANNELS, half: true }, { k: 'sub', l: 'Subject', half: true }, { k: 'body', l: 'Message', t: 'textarea', ph: 'Write your message' }]}
      save={async (o: FormValues) => {
        const body = String(o['body'] ?? '').trim();
        if (body === '') return 'Write a message first';
        const r = await send<{ queued: number; failed: number }>('/api/admin/cms/messages', 'POST', { channels: o['ch'], to: ids, subject: o['sub'] || null, body });
        if (r.error !== null) return r.error;
        const q = r.value?.queued ?? 0, f = r.value?.failed ?? 0;
        toast(f === 0 ? `Message queued on ${String(o['ch'])}` : q === 0 ? 'Not sent: those channels are not connected yet. See History in Messaging.' : `Email queued; ${f} not sent on channels that are not connected yet`);
        return null;
      }} />
  );
}

function EditUser({ u, done }: { u: UserDetail; done: () => void }): React.ReactElement {
  const known = usePlans();
  const plans = known.includes(u.plan) ? known : [u.plan, ...known];
  return (
    <FormModal title="Edit user" sub={u.email} testId="cms-edit-user"
      fields={[
        { k: 'name', l: 'Name', half: true }, { k: 'email', l: 'Email', half: true },
        { k: 'role', l: 'Role', t: 'select', o: ROLES.includes(u.role as (typeof ROLES)[number]) ? ROLES : [u.role, ...ROLES], half: true },
        { k: 'plan', l: 'Plan', t: 'select', o: plans, half: true },
        { k: 'city', l: 'City', half: true }, { k: 'kyc', l: 'KYC', t: 'select', o: KYC, half: true },
        { k: 'state', l: 'State or region', half: true }, { k: 'country', l: 'Country', half: true },
        { k: 'phone', l: 'Phone', half: true },
      ]}
      vals={{ name: u.name, email: u.email, role: u.role, plan: u.plan, city: u.city ?? '', kyc: u.kyc, state: u.state ?? '', country: u.country ?? '', phone: u.phone ?? '' }}
      save={async (o) => {
        const r = await send(`/api/admin/cms/users/${u.id}`, 'PATCH', { ...o, plan: o['plan'] === u.plan ? undefined : o['plan'] });
        if (r.error !== null) return r.error;
        done();
        return null;
      }} />
  );
}

function UserDrawer({ id, onChange }: { id: string; onChange: () => void }): React.ReactElement {
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [load, reload] = useRead<UserDetail>(`/api/admin/cms/users/${id}`);
  const [tab, setTab] = useState('o');
  if (load.state !== 'ok') return <Drawer title="Reading…">{load.state === 'refused' ? <Empty>{load.error}</Empty> : null}</Drawer>;
  const u = load.value;
  const changed = (): void => { reload(); onChange(); refreshCounts(); };
  const usedMb = mbOf(u.bytes);
  const allowMb = u.storageGb === null ? null : u.storageGb * 1024;
  const maxF = Math.max(1, ...u.features.map((f) => f.n));
  const reopen = (): void => open(<UserDrawer id={id} onChange={onChange} />);
  return (
    <Drawer title={u.name} sub={`${u.role} · ${u.city || 'City not given'}`} testId="cms-user-drawer"
      foot={<>
        <Btn i="pen" onClick={() => open(<EditUser u={u} done={() => { changed(); toast('Saved'); reopen(); }} />)}>Edit</Btn>
        {u.status === 'Suspended'
          ? <Btn c="ok" testId="cms-user-reactivate" onClick={() => { void send(`/api/admin/cms/users/${u.id}/activate`, 'POST', {}).then((r) => { if (r.error !== null) { toast(r.error); return; } toast(`${u.name} is now Active`); changed(); }); }}>Reactivate</Btn>
          : <Btn c="no" testId="cms-user-suspend" onClick={() => open(<ConfirmBox msg={`Suspend ${u.name}? They are signed out everywhere and cannot sign in.`} label="Suspend" reason
              onYes={async (reason) => { const r = await send(`/api/admin/cms/users/${u.id}/suspend`, 'POST', { reason }); if (r.error !== null) return r.error; toast(`${u.name} is now Suspended`); changed(); reopen(); return null; }} />)}>Suspend</Btn>}
        <Btn i="key" onClick={() => { void send<{ sentTo: string }>(`/api/admin/cms/users/${u.id}/password-link`, 'POST', {}).then((r) => toast(r.error ?? `Reset link sent by email to ${r.value?.sentTo ?? u.email}`)); }}>Reset password</Btn>
        <Btn i="mail" onClick={() => open(<MessageForm ids={[u.id]} label={u.name} />)}>Message</Btn>
        <a className={cx('btn g')} href={`/api/admin/cms/users/${u.id}/export`} download onClick={() => toast(`Data export prepared for ${u.name}`)}>Export data</a>
      </>}>
      <Tabs tabs={[{ k: 'o', l: 'Overview' }, { k: 'f', l: 'Features', n: u.features.length }, { k: 'a', l: 'Activity' }, { k: 's', l: 'Storage' }]} cur={tab} onPick={setTab} />
      {tab === 'o' ? (
        <div>
          <Mini a={[['Projects', u.projects], ['Images', fmt(u.images)], ['Notes', u.notes]]} />
          <Mini a={[['AI requests', u.ai], ['Storage', gb(usedMb)], ['Logins', u.logins]]} />
          <Kv a={[
            ['Email', u.email], ['Phone', u.phone ?? '-'], ['Plan', <Chip key="p" t={u.plan} />], ['Status', <Chip key="s" t={u.status} />],
            ['KYC', <Chip key="k" t={u.kyc} />], ['Joined', dS(u.joined)], ['Last seen', ago(u.seen, Date.now())],
            ['Country', u.country || '-'], ['State', u.state || '-'], ['City', u.city || '-'],
          ]} />
          {u.status === 'Suspended' && u.disabledReason !== null ? <p className={cx('note')} style={{ marginTop: 12 }}>Suspended: {u.disabledReason}</p> : null}
        </div>
      ) : null}
      {tab === 'f' ? (
        <div>
          <p className={cx('sub')}>Times each feature was opened by this user.</p>
          {u.features.length === 0 ? <Empty>No pages opened yet.</Empty> : (
            <div className={cx('lst')}>
              {u.features.map((f) => (
                <div key={f.f} className={cx('li')}><b>{f.f}</b><span className={cx('sp')} />
                  <div className={cx('bar')} style={{ width: 120 }}><i style={{ width: `${(f.n / maxF) * 100}%` }} /></div>
                  <span className={cx('mono sub')} style={{ width: 30, textAlign: 'right' }}>{f.n}</span></div>
              ))}
            </div>
          )}
        </div>
      ) : null}
      {tab === 'a' ? (
        u.activity.length === 0 ? <Empty>Nothing recorded yet.</Empty> : (
          <div className={cx('lst')}>
            {u.activity.map((l) => (
              <div key={l.id} className={cx('li')}><div><b>{l.act}</b><small>{l.mod} · {l.dev}{l.ip !== null ? ` · ${l.ip}` : ''}</small></div><span className={cx('sp')} /><span className={cx('sub')}>{tS(l.at)}</span></div>
            ))}
          </div>
        )
      ) : null}
      {tab === 's' ? (
        <div>
          <p className={cx('sub')}>{gb(usedMb)} used{allowMb === null ? ` (${u.plan} plan: agreed per studio)` : ` of ${u.storageGb ?? 0} GB (${u.plan} plan)`}</p>
          {allowMb !== null ? <div className={cx('bar')} style={{ height: 10, marginBottom: 12 }}><i style={{ width: `${Math.min(100, (usedMb / allowMb) * 100)}%` }} /></div> : null}
          {u.storage.length === 0 ? <Empty>No uploads yet.</Empty> : <HBars items={u.storage.map((s) => ({ l: s.l, v: s.bytes }))} f={(v) => gb(mbOf(v))} />}
        </div>
      ) : null}
    </Drawer>
  );
}

/** One person's drawer opened from elsewhere in the panel (the activity log's Open user). */
export function UserDrawerById({ id }: { id: string }): React.ReactElement {
  return <UserDrawer id={id} onChange={() => undefined} />;
}

/**
 * Add user and Change plan are components of their own so their Plan list is the live one. Built as an element at
 * the click, a dialog kept the list the catalogue had answered by then: opened before it answered, Plan offered only
 * "Student", for as long as the dialog stayed open (18 December).
 */
function AddUser({ save }: { save: (o: FormValues) => Promise<string | null> }): React.ReactElement {
  const plans = usePlans();
  return (
    <FormModal title="Add user" sub="Creates an account and emails an invite" testId="cms-add-user"
      fields={[{ k: 'name', l: 'Name', half: true }, { k: 'email', l: 'Email', t: 'email', half: true }, { k: 'role', l: 'Role', t: 'select', o: ROLES, half: true }, { k: 'plan', l: 'Plan', t: 'select', o: plans, half: true }]}
      save={save} />
  );
}

function ChangePlan({ n, save }: { n: number; save: (o: FormValues) => Promise<string | null> }): React.ReactElement {
  const plans = usePlans();
  return <FormModal title={`Change plan for ${n}`} sub="Each person's studio moves to this plan" fields={[{ k: 'plan', l: 'Plan', t: 'select', o: plans }]} save={save} />;
}

export function UsersPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [load, reload] = useRead<{ users: UserRow[] }>('/api/admin/cms/users');
  /* Read here too, so the plan dialogs below open with the catalogue's list already known (plan-names.ts). */
  usePlans();
  const rows = useMemo(() => (load.state === 'ok' ? load.value.users : []), [load]);
  const now = Date.now();
  const openUser = (r: UserRow): void => open(<UserDrawer id={r.id} onChange={reload} />);
  const cols: Col<UserRow>[] = [
    { k: 'name', l: 'User', f: (r) => <Nm n={r.name} s={r.email} />, v: (r) => r.name },
    { k: 'role', l: 'Role', f: (r) => <Chip t={r.role} tone="v" /> },
    { k: 'country', l: 'Country' }, { k: 'state', l: 'State' }, { k: 'city', l: 'City' },
    { k: 'plan', l: 'Plan', f: (r) => <Chip t={r.plan} /> },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
    { k: 'kyc', l: 'KYC', f: (r) => <Chip t={r.kyc} /> },
    { k: 'ft', l: 'Features', a: 'right' }, { k: 'images', l: 'Images', a: 'right', f: (r) => fmt(r.images) },
    { k: 'bytes', l: 'Storage', a: 'right', f: (r) => gb(mbOf(r.bytes)) },
    { k: 'notes', l: 'Notes', a: 'right' }, { k: 'ai', l: 'AI', a: 'right' },
    { k: 'seen', l: 'Last seen', f: (r) => ago(r.seen, now), v: (r) => (r.seen === null ? 0 : Date.parse(r.seen)) },
  ];
  const bulk = async (action: 'suspend' | 'activate' | 'plan', ids: string[], extra: Record<string, unknown>): Promise<string | null> => {
    const r = await send('/api/admin/cms/users/bulk', 'POST', { ids, action, ...extra });
    if (r.error !== null) return r.error;
    reload(); refreshCounts();
    return null;
  };
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  return (
    <div className={cx('card')} data-card>
      <CmsTable<UserRow> id="users" name="users" rows={rows} cols={cols} size={12} search={['name', 'email', 'id', 'role', 'city']}
        filters={[{ k: 'role', l: 'Role' }, { k: 'status', l: 'Status' }, { k: 'plan', l: 'Plan' }, { k: 'kyc', l: 'KYC' }, { k: 'country', l: 'Country' }, { k: 'state', l: 'State or region' }, { k: 'city', l: 'City' }]}
        add="Add user"
        onAdd={() => open(
          <AddUser
            save={async (o) => {
              if (String(o['name'] ?? '').trim() === '' || String(o['email'] ?? '').trim() === '') return 'Name and email are needed';
              const r = await send('/api/admin/cms/users', 'POST', o);
              if (r.error !== null) return r.error;
              toast(`Invite sent to ${String(o['email'])}`); reload(); refreshCounts();
              return null;
            }} />)}
        onRow={openUser}
        actions={[{ l: 'View', i: 'eye', ico: true, fn: openUser }]}
        bulk={[
          { l: 'Suspend', fn: (ids) => { open(<ConfirmBox msg={`Suspend ${ids.length} accounts? They are signed out everywhere.`} label="Suspend" reason
              onYes={async (reason) => { const e = await bulk('suspend', ids, { reason }); if (e === null) toast(`${ids.length} suspended`); return e; }} />); } },
          { l: 'Activate', fn: async (ids) => { const e = await bulk('activate', ids, {}); toast(e ?? `${ids.length} activated`); } },
          { l: 'Change plan', fn: (ids) => { open(<ChangePlan n={ids.length}
              save={async (o) => { const e = await bulk('plan', ids, { plan: o['plan'] }); if (e === null) toast(`Plan changed to ${String(o['plan'])}`); return e; }} />); } },
          { l: 'Message', fn: (ids) => { open(<MessageForm ids={ids} label={ids.length > 1 ? `${ids.length} users` : rows.find((r) => r.id === ids[0])?.name ?? '1 user'} />); } },
        ]} />
    </div>
  );
}
