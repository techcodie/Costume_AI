'use client';

/**
 * SIR'S SETTINGS (VIEWS.settings): Roles and permissions, Feature flags,
 * Plans and quotas, Integrations, Backups, Admin team — each real.
 *
 *   Roles and permissions  enforced by the database on every panel page.
 *   Feature flags          the platform's switches: off closes the routes
 *                          they cover with one sentence; "New sign-ups wait
 *                          for approval" fills his approval queue.
 *   Plans and quotas       OUR plans and what each allows, from billing. The
 *                          name, monthly and yearly price, ribbon and whether
 *                          it is offered are edited here (0192's catalogue);
 *                          a plan's limits come with a release, so they are
 *                          shown, not typed into here.
 *   Integrations           connected or not, by whether the server is set up
 *                          for it, and the health checks' own latest state.
 *                          WhatsApp and SMS have no provider yet.
 *   Backups                the backup service's own runs; Back up now asks it
 *                          to run within a minute. Restoring is an engineer's
 *                          job on the server, so it is not a button here.
 *   Admin team             invite, change role, remove. This product has no
 *                          two-step sign-in, and the column says so.
 *
 * Two tabs beyond his: the company and policy texts and the care details,
 * which the console kept and the site reads.
 */
import { useSearchParams } from 'next/navigation';
import { Fragment, useState } from 'react';

import { AdminHealth } from '../../admin/AdminConsole';
import { AdminCareSettings } from '../../AdminCareSettings';
import { AdminOrgs } from '../../AdminOrgs';
import { Legacy } from '../Legacy';
import { VoiceStatus } from '../VoiceStatus';
import { AdminSettings } from '../../AdminSettings';
import { send, useRead } from '../api';
import { Btn, Chip, Empty, Nm, Sw, Tabs } from '../bits';
import { CmsTable, type Col } from '../CmsTable';
import { useCms } from '../CmsShell';
import { ago, cx, fmt, tS } from '../format';
import { ConfirmBox, FormModal, useLayer } from '../layer';
import { PlansAndPrices } from './Payments';

interface Matrix { roles: string[]; modules: string[]; matrix: { role: string; module: string; allowed: boolean }[] }
/**
 * A plan's facts (GET /v1/admin/cms/settings). A null limit is "no limit", unless the plan is
 * `agreed` (Enterprise), when every limit is agreed per studio. Credits are images at 5 each (0192).
 */
interface Plan {
  key: string; name: string; agreed: boolean; storageGb: number | null; generations: number | null; credits: number | null;
  seats: number | null; scripts: number | null; productions: number | null; priceInr: number | null; people: number;
}
interface Presence { email: boolean; payments: boolean; anthropic: boolean; openai: boolean; compat: boolean; elevenlabs: boolean; aiText: boolean; aiImages: boolean; transcription: boolean; stockPictures: boolean; redis: boolean }
interface HealthCheck { check: string; state: string; checkedAt: string }
interface SettingsData {
  switches: { key: string; name: string; on: boolean; waitsFor?: string | null }[]; plans: Plan[]; presence: Presence; health: { latest: HealthCheck[] } | null;
  backups: { id: string; startedAt: string; finishedAt: string | null; ok: boolean | null; byteSize: number | null; detail: string | null }[];
  backupRequestedAt: string | null; backupAtUtc: string | null;
}
interface Admin { id: string; name: string; email: string; role: string; status: string; lastSeenAt: string | null }

const ROLES = ['Super admin', 'Content manager', 'Support', 'Finance', 'Moderator', 'Analyst'] as const;

function RolesTab(): React.ReactElement {
  const { toast } = useLayer();
  const [load, reload] = useRead<Matrix>('/api/admin/cms/roles');
  if (load.state !== 'ok') return <Empty>{load.state === 'refused' ? load.error : 'Reading…'}</Empty>;
  const m = load.value;
  const allowed = (r: string, mod: string): boolean => r === 'Super admin' || m.matrix.some((x) => x.role === r && x.module === mod && x.allowed);
  return (
    <div className={cx('tw')}>
      <table><thead><tr><th>Role</th>{m.modules.map((mod) => <th key={mod} style={{ textAlign: 'center' }}>{mod}</th>)}</tr></thead>
        <tbody>{m.roles.map((r) => (
          <tr key={r}><td><b>{r}</b></td>{m.modules.map((mod) => (
            <td key={mod} style={{ textAlign: 'center' }}>
              <Sw on={allowed(r, mod)} disabled={r === 'Super admin'} label={`${r}: ${mod}`}
                onChange={(on) => { void send('/api/admin/cms/roles', 'PUT', { role: r, module: mod, allowed: on }).then((x) => { toast(x.error ?? 'Saved'); reload(); }); }} />
            </td>
          ))}</tr>
        ))}</tbody></table>
    </div>
  );
}

function TeamTab(): React.ReactElement {
  const { open, toast } = useLayer();
  const { me } = useCms();
  const [load, reload] = useRead<{ admins: Admin[]; invites: Admin[] }>('/api/admin/cms/admins');
  const rows = load.state === 'ok' ? [...load.value.admins, ...load.value.invites] : [];
  const now = Date.now();
  if (load.state === 'refused') return <Empty>{load.error}</Empty>;
  const cols: Col<Admin>[] = [
    { k: 'name', l: 'Admin', f: (r) => <Nm n={r.name} s={r.email} /> }, { k: 'role', l: 'Role', f: (r) => <Chip t={r.role} /> },
    { k: '_2fa', l: '2-step sign-in', s: false, f: () => <span className={cx('chip ch-a')} title="This product has no two-step sign-in yet">Off</span> },
    { k: 'lastSeenAt', l: 'Last seen', f: (r) => (r.status === 'Invited' ? '-' : ago(r.lastSeenAt, now)) }, { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  return (
    <CmsTable<Admin> id="ad" name="admin team" rows={rows} cols={cols} search={['name', 'email']} filters={[{ k: 'role', l: 'Role' }]}
      add="Invite admin"
      onAdd={() => open(<FormModal title="Invite admin" sub="They get an email invite" fields={[{ k: 'name', l: 'Name', half: true }, { k: 'email', l: 'Email', t: 'email', half: true }, { k: 'role', l: 'Role', t: 'select', o: ROLES }]} vals={{ role: 'Support' }}
        save={async (o) => { if (String(o['email'] ?? '').trim() === '') return 'Email is needed'; const r = await send<{ result: string }>('/api/admin/cms/admins', 'POST', o); if (r.error !== null) return r.error; toast(r.value?.result === 'granted' ? 'Added to the team' : 'Invite sent'); reload(); return null; }} />)}
      actions={[
        { l: 'Change role', if: (r) => r.role !== 'Super admin' && r.email !== me.email, fn: (r) => open(<FormModal title={`Role for ${r.name}`} fields={[{ k: 'role', l: 'Role', t: 'select', o: ROLES.filter((x) => x !== 'Super admin') }]} vals={{ role: r.role }}
          save={async (o) => { const x = await send('/api/admin/cms/admins', 'POST', { email: r.email, name: r.name, role: o['role'] }); if (x.error !== null) return x.error; toast('Saved'); reload(); return null; }} />) },
        { l: 'Remove', c: 'no', fn: (r) => {
          if (r.role === 'Super admin') { toast('Super admins cannot be removed here'); return; }
          open(<ConfirmBox msg={`Remove ${r.name}?`} label="Remove" onYes={async () => { const x = await send(`/api/admin/cms/admins/${encodeURIComponent(r.email)}`, 'DELETE'); if (x.error !== null) return x.error; reload(); return null; }} />);
        } },
      ]} />
  );
}

const INTEGRATIONS: { name: string; kind: string; on: (p: Presence) => boolean | null; check?: string }[] = [
  { name: 'Email (SMTP)', kind: 'Messaging', on: (p) => p.email, check: 'smtp' },
  { name: 'WhatsApp Business API', kind: 'Messaging', on: () => null },
  { name: 'SMS gateway', kind: 'Messaging', on: () => null },
  { name: 'Razorpay payments', kind: 'Payments', on: (p) => p.payments, check: 'razorpay' },
  { name: 'Claude API', kind: 'AI', on: (p) => p.anthropic, check: 'anthropic' },
  { name: 'OpenAI API', kind: 'AI', on: (p) => p.openai, check: 'openai' },
  // Groq, Gemini, OpenRouter or xAI through LLM_BASE_URL (LLM_PROVIDER=compat), for trying the AI features on a free key.
  { name: 'OpenAI-compatible AI API', kind: 'AI', on: (p) => p.compat, check: 'llm_compat' },
  { name: 'AI pictures', kind: 'AI', on: (p) => p.aiImages },
  { name: 'Transcription', kind: 'AI', on: (p) => p.transcription },
  // The natural voice under SPEECH_PROVIDER=elevenlabs, and listening under TRANSCRIBE_PROVIDER=elevenlabs: set up when its key is.
  { name: 'ElevenLabs voice and listening', kind: 'AI', on: (p) => p.elevenlabs },
  { name: 'Stock pictures', kind: 'Pictures', on: (p) => p.stockPictures },
  { name: 'Cloud image storage', kind: 'Storage', on: () => true, check: 'storage' },
  { name: 'Background jobs', kind: 'System', on: (p) => p.redis, check: 'redis' },
];

const SETTINGS_TABS: readonly string[] = ['roles', 'flags', 'plans', 'integ', 'bk', 'team', 'company'];

export function SettingsPage(): React.ReactElement {
  const { open, toast } = useLayer();
  /* `?tab=` opens one tab (the old /admin/backups and /admin/features addresses mean Backups and Feature flags). */
  const asked = useSearchParams()?.get('tab') ?? null;
  const [tab, setTab] = useState(() => (asked !== null && SETTINGS_TABS.includes(asked) ? asked : 'roles'));
  const [load, reload] = useRead<SettingsData>('/api/admin/cms/settings');
  /* Moves when the natural-voice switch does: the voice in use beside it is read again. */
  const [voiceMoved, setVoiceMoved] = useState(0);
  const s = load.state === 'ok' ? load.value : null;
  const checks: HealthCheck[] = s?.health?.latest ?? [];
  const stateOf = (key: string | undefined): string | null => {
    if (key === undefined) return null;
    const c = checks.find((x) => x.check === key);
    return c?.state ?? null;
  };
  let body: React.ReactElement;
  if (tab === 'roles') body = <RolesTab />;
  else if (tab === 'team') body = <TeamTab />;
  else if (tab === 'company') body = <><AdminSettings /><AdminCareSettings /></>;
  else if (s === null) body = <Empty>{load.state === 'refused' ? load.error : 'Reading…'}</Empty>;
  else if (tab === 'flags') {
    body = (
      <div className={cx('cg')} style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))' }}>
        {s.switches.map((f) => (
          <Fragment key={f.key}>
            <div className={cx('li')} style={{ padding: '12px 14px' }} data-switch={f.key}>
              <div><b>{f.name}</b><small>{f.key === 'signupApproval' ? 'Fills the approval queue with new sign-ups' : !f.on ? 'Turned off: the screens say so' : typeof f.waitsFor === 'string' ? `On, but waits for ${f.waitsFor}, which is off` : 'Live for everyone'}</small></div>
              <span className={cx('sp')} />
              <Sw on={f.on} label={f.name} onChange={(on) => {
                void send(`/api/admin/cms/switches/${f.key}`, 'PUT', { on }).then((r) => { toast(r.error ?? `${f.name} ${on ? 'is on' : 'is off'}`); reload(); if (f.key === 'aiVoice') setVoiceMoved((n) => n + 1); });
              }} />
            </div>
            {/* Beside the natural-voice switch: the voice members hear now, why, and Test voice. */}
            {f.key === 'aiVoice' ? <VoiceStatus version={voiceMoved} /> : null}
          </Fragment>
        ))}
      </div>
    );
  } else if (tab === 'plans') {
    body = (
      <>
        <PlansAndPrices />
        <h4 className={cx('ch')} style={{ marginTop: 18 }}>What each plan allows</h4>
        <p className={cx('note')}>A plan’s limits come with a release, so they are shown here as they are. The price is the monthly one, before GST.</p>
        <div className={cx('cg')} style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))' }}>
          {s.plans.map((p) => (
            <div key={p.key} className={cx('card')} style={{ boxShadow: 'inset 0 0 0 1px var(--cms-ln)' }}>
              <div className={cx('row')}><b style={{ font: '700 20px var(--cms-fh)' }}>{p.name}</b><span className={cx('sp')} /><Chip t={p.name} /></div>
              <div className={cx('g2')} style={{ marginTop: 12 }}>
                {([['Team seats', p.seats], ['Image credits / month', p.credits], ['Storage (GB)', p.storageGb], ['Productions', p.productions], ['Scripts', p.scripts], ['Price per month (₹)', p.priceInr]] as const).map(([l, v]) => (
                  <div key={l}><label className={cx('fl')}>{l}</label><input type="text" readOnly value={v !== null ? fmt(v) : p.agreed ? 'Agreed per studio' : l.startsWith('Price') ? 'Free' : 'No limit'} /></div>
                ))}
              </div>
              <p className={cx('sub')} style={{ marginTop: 10 }}>{p.people} users on this plan</p>
            </div>
          ))}
        </div>
        <h4 className={cx('ch')} style={{ marginTop: 18 }}>Each studio's plan, trial and limits</h4>
        <Legacy><AdminOrgs /></Legacy>
      </>
    );
  } else if (tab === 'integ') {
    body = (
      <div className={cx('lst')}>
        {INTEGRATIONS.map((x) => {
          const on = x.on(s.presence), st = stateOf(x.check);
          const words = on === null ? 'No provider connected' : !on ? 'Not set up on the server' : st === 'failing' ? 'Set up, and its check is failing' : st === 'ok' ? 'Connected, its check passes' : 'Set up';
          return (
            <div key={x.name} className={cx('li')} style={{ padding: '12px 14px' }}>
              <span className={cx('live')} style={on === true && st !== 'failing' ? undefined : { background: st === 'failing' ? '#c33' : '#bbb', animation: 'none' }} />
              <div><b>{x.name}</b><small>{x.kind} · {words}</small></div><span className={cx('sp')} />
              <Chip t={on === true ? (st === 'failing' ? 'Error' : 'Connected') : 'Not connected'} />
            </div>
          );
        })}
        <h4 className={cx('ch')} style={{ marginTop: 18 }}>Every check, the last seven days</h4>
        <Legacy><AdminHealth /></Legacy>
      </div>
    );
  } else {
    body = (
      <>
        <div className={cx('row')} style={{ marginBottom: 12 }}>
          <span className={cx('sub')}>{s.backupAtUtc !== null ? `A backup runs every day at ${s.backupAtUtc} UTC and is kept for 14 days.` : 'Backups run every day and are kept for 14 days.'}
            {s.backupRequestedAt !== null ? ` A backup was asked for at ${tS(s.backupRequestedAt)}.` : ''}</span>
          <span className={cx('sp')} />
          <Btn c="vi" i="db" onClick={() => open(<ConfirmBox msg="Back up the whole database now? The backup service starts within a minute." label="Back up now"
            onYes={async () => { const r = await send('/api/admin/cms/backups', 'POST', {}); if (r.error !== null) return r.error; toast('Backup asked for. It starts within a minute.'); reload(); return null; }} />)}>Back up now</Btn>
        </div>
        {s.backups.length === 0 ? <Empty>No backup has run yet. The backup service runs beside the server; until it runs, this list is empty.</Empty> : (
          <div className={cx('lst')}>
            {s.backups.map((b) => (
              <div key={b.id} className={cx('li')}><div><b>{tS(b.startedAt)}</b><small>{b.byteSize === null ? '' : `${(b.byteSize / 1073741824).toFixed(2)} GB`}{b.detail !== null ? ` · ${b.detail}` : ''}</small></div>
                <span className={cx('sp')} /><Chip t={b.ok === null ? 'Running' : b.ok ? 'Completed' : 'Failed'} /></div>
            ))}
          </div>
        )}
        <p className={cx('sub')} style={{ marginTop: 10 }}>Restoring a backup replaces the live data, so it is done on the server by an engineer, never from this page.</p>
      </>
    );
  }
  return (
    <div className={cx('card')} data-card>
      <Tabs tabs={[{ k: 'roles', l: 'Roles and permissions' }, { k: 'flags', l: 'Feature flags', n: s?.switches.length }, { k: 'plans', l: 'Plans and quotas' },
        { k: 'integ', l: 'Integrations' }, { k: 'bk', l: 'Backups' }, { k: 'team', l: 'Admin team' }, { k: 'company', l: 'Company and policies' }]} cur={tab} onPick={setTab} />
      {body}
    </div>
  );
}
