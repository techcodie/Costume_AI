'use client';

/**
 * SIR'S SYSTEM PAGES: Storage and images (VIEWS.storage), AI usage
 * (VIEWS.ai), Activity log (VIEWS.logs, lgDrawer) and Admin audit log
 * (VIEWS.audit) — read now.
 *
 * Storage: what is stored and where; "Raise quota" adds gigabytes on top of a
 * studio's plan, and the upload limit counts them at once. The orphan scan
 * lists what the bucket holds that no record names; cleaning deletes only
 * those, and only ones older than a day. Duplicates are reported, not
 * removed. Thumbnails are not made by this product, so there is nothing to
 * rebuild — his button says so rather than pretending.
 *
 * AI usage: requests, tokens and dollars as each call recorded them; error
 * rates where a job records failing. The cost is in US dollars because that
 * is what is recorded; a rupee figure would need an exchange rate nobody set.
 */
import { useEffect, useMemo, useState } from 'react';

import { send, useRead } from '../api';
import { Btn, Chip, Empty, Kv, Nm, Note, Sw } from '../bits';
import { CmsTable, type Col } from '../CmsTable';
import { Donut, HBars, Kpi, LineChart } from '../charts';
import { colAt, cx, fmt, gb, mbOf, tS } from '../format';
import { ConfirmBox, Drawer, FormModal, useLayer } from '../layer';
import { AiBudgets } from '../../AiBudgets';
import { Legacy } from '../Legacy';
import { UserDrawerById } from './Users';

/** A plan's facts (cms-system.ts planFacts): images a month and the same in credits; null limits are agreed per studio. */
interface Plan { key: string; name: string; storageGb: number | null; generations: number | null; credits: number | null }
interface Account { id: string; name: string; owner: string | null; plan: string; planKey: string; extraGb: number | null; customGb: number | null; images: number; bytes: number }
interface StorageData { modules: { l: string; bytes: number; images: number }[]; accounts: Account[]; duplicates: { groups: number; extraCopies: number; bytes: number }; keys: number; plans: Plan[]; canScan: boolean }

const allowGb = (a: Account, plans: Plan[]): number | null => {
  const base = a.planKey === 'enterprise' ? a.customGb : plans.find((p) => p.key === a.planKey)?.storageGb ?? null;
  return base === null ? null : base + (a.extraGb ?? 0);
};

export function StoragePage(): React.ReactElement {
  const { open, toast } = useLayer();
  const [load, reload] = useRead<StorageData>('/api/admin/cms/storage');
  const [scan, setScan] = useState<{ orphans: number; bytes: number } | null>(null);
  if (load.state === 'loading') return <Empty>Reading…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  const s = load.value;
  const bytes = s.accounts.reduce((n, a) => n + a.bytes, 0);
  const images = s.accounts.reduce((n, a) => n + a.images, 0);
  const over = s.accounts.filter((a) => { const g = allowGb(a, s.plans); return g !== null && a.bytes > g * 1073741824; });
  const runScan = async (): Promise<void> => {
    const r = await send<{ orphans: number; bytes: number }>('/api/admin/cms/storage/scan', 'POST', {});
    if (r.error !== null) { toast(r.error); return; }
    setScan(r.value); toast(`Found ${fmt(r.value?.orphans ?? 0)} orphan files`);
  };
  const cols: Col<Account>[] = [
    { k: 'name', l: 'Studio', f: (r) => <Nm n={r.name} s={r.owner ?? ''} /> }, { k: 'plan', l: 'Plan', f: (r) => <Chip t={r.plan} /> },
    { k: 'images', l: 'Images', a: 'right', f: (r) => fmt(r.images) }, { k: 'bytes', l: 'Used', a: 'right', f: (r) => gb(mbOf(r.bytes)) },
    { k: '_q', l: 'Quota', s: false, f: (r) => {
      const g = allowGb(r, s.plans);
      if (g === null) return <span className={cx('sub')}>Agreed</span>;
      const p = Math.min(100, Math.round((r.bytes / (g * 1073741824)) * 100));
      return <div className={cx('row')}><div className={cx('bar')} style={{ width: 120 }}><i style={{ width: `${p}%`, ...(p > 90 ? { background: '#c33' } : {}) }} /></div><span className={cx('mono sub')}>{p}% of {g} GB</span></div>;
    } },
  ];
  return (
    <div className={cx('bento')}>
      <div className={cx('c3')}><Kpi l="Images stored" v={fmt(images)} d="users, library and catalogue" k="#2c9bb5" ico="image" /></div>
      <div className={cx('c3')}><Kpi l="Space used" v={gb(mbOf(bytes))} d={`${fmt(s.keys)} files the records name`} k="#8b6cf0" ico="db" /></div>
      <div className={cx('c3')}><Kpi l="Orphan images" v={scan === null ? '—' : fmt(scan.orphans)} d={scan === null ? 'run the scan to count' : `${gb(mbOf(scan.bytes))} not linked to anything`} k="#d98a1d" ico="alert" /></div>
      <div className={cx('c3')}><Kpi l="Over quota" v={fmt(over.length)} d="studios" k="#c33" ico="users" /></div>
      <div className={cx('card c6')} data-card><h3>GB by module</h3>
        {s.modules.length === 0 ? <Empty>Nothing stored yet.</Empty> : <HBars items={s.modules.map((m, i) => ({ l: m.l, v: m.bytes, c: colAt(i) }))} f={(v) => gb(mbOf(v))} />}</div>
      <div className={cx('card c6')} data-card><h3>Largest accounts<small>GB</small></h3>
        {s.accounts.length === 0 ? <Empty>No studios yet.</Empty> : <HBars items={s.accounts.slice(0, 8).map((a) => ({ l: a.name, v: a.bytes, c: '#8b6cf0' }))} f={(v) => gb(mbOf(v))} />}</div>
      <div className={cx('card c12')} data-card><h3>Clean up</h3>
        <div className={cx('row')} style={{ flexWrap: 'wrap', gap: 10 }}>
          <Btn disabled={!s.canScan} onClick={() => void runScan()}>Find orphan images</Btn>
          <Btn disabled={!s.canScan || scan === null || scan.orphans === 0} onClick={() => open(<ConfirmBox msg={`Delete ${fmt(scan?.orphans ?? 0)} orphan files? Files written in the last day are kept for the next clean.`} label="Yes, go ahead"
            onYes={async () => { const r = await send<{ removed: number }>('/api/admin/cms/storage/clean', 'POST', {}); if (r.error !== null) return r.error; toast(`Cleaned ${fmt(r.value?.removed ?? 0)} orphan files`); setScan(null); reload(); return null; }} />)}>
            Delete {scan === null ? '' : fmt(scan.orphans)} orphan images</Btn>
          <Btn disabled title="This product does not make thumbnails, so there are none to rebuild">Rebuild thumbnails</Btn>
          <span className={cx('sub')}>Duplicate files: {fmt(s.duplicates.extraCopies)} extra copies in {fmt(s.duplicates.groups)} groups ({gb(mbOf(s.duplicates.bytes))}).</span>
        </div></div>
      <div className={cx('card c12')} data-card><h3>Storage per studio</h3>
        <CmsTable<Account> id="st" name="storage" rows={s.accounts} cols={cols} size={8} search={['name', 'owner', 'id']} filters={[{ k: 'plan', l: 'Plan' }]}
          actions={[{ l: 'Raise quota', fn: (r) => open(<FormModal title={`Raise quota for ${r.name}`} sub="Gigabytes on top of the plan. 0 removes the extra." fields={[{ k: 'g', l: 'Extra storage in GB', t: 'number' }]} vals={{ g: r.extraGb ?? 5 }}
            save={async (o) => { const g = Number(o['g']); const x = await send(`/api/admin/cms/storage/${r.id}/quota`, 'POST', { gb: g }); if (x.error !== null) return x.error; toast(g > 0 ? `Added ${g} GB` : 'Extra storage removed'); reload(); return null; }} />) }]} /></div>
    </div>
  );
}

interface Ai {
  daily: number[]; features: { kind: string; req: number; tin: number; tout: number; usd: number }[];
  errors: { transcription: { failed: number; all: number }; analysis: { failed: number; all: number; latencyMs: number | null } };
  since: string | null; people: { id: string; name: string; role: string; plan: string; planKey: string | null; req: number; images: number }[]; plans: Plan[];
}
const KIND_WORDS: Record<string, string> = { analysis: 'Scene analysis', look: 'Costume looks', image: 'Image generation', attribute_choice: 'Garment attributes', research: 'Scene research', ask: 'Costume AI chat', transcription: 'Transcription', video_analysis: 'Video analysis', speech: 'Answers read aloud (voice)' };

export function AiPage(): React.ReactElement {
  const [load] = useRead<Ai>('/api/admin/cms/ai');
  if (load.state === 'loading') return <Empty>Reading…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  const a = load.value;
  const req = a.features.reduce((n, f) => n + f.req, 0), usd = a.features.reduce((n, f) => n + f.usd, 0);
  const tokens = a.features.reduce((n, f) => n + f.tin + f.tout, 0);
  const failed = a.errors.transcription.failed + a.errors.analysis.failed, jobs = a.errors.transcription.all + a.errors.analysis.all;
  type P = Ai['people'][number] & { limit: string };
  const people: P[] = a.people.map((p) => {
    const plan = a.plans.find((x) => x.key === p.planKey);
    // The allowance is stated in credits (0192): images over images is the same share, and the credits are what a person reads.
    if (plan === undefined || plan.generations === null || plan.credits === null) return { ...p, limit: 'Agreed' };
    const share = plan.generations > 0 ? Math.round((p.images / plan.generations) * 100) : p.images > 0 ? 100 : 0;
    return { ...p, limit: `${share}% of ${fmt(plan.credits)} image credits` };
  });
  return (
    <div className={cx('bento')}>
      <div className={cx('c3')}><Kpi l="Requests (30 days)" v={fmt(req)} d="all AI features" k="#e0527a" ico="cpu" sp={a.daily.slice(-12)} /></div>
      <div className={cx('c3')}><Kpi l="Estimated cost" v={`$${usd.toFixed(2)}`} d={req > 0 ? `$${(usd / req).toFixed(4)} per request` : 'no requests yet'} k="#d98a1d" ico="coin" /></div>
      <div className={cx('c3')}><Kpi l="Tokens in and out" v={`${(tokens / 1e6).toFixed(2)} M`} d="30 days" k="#8b6cf0" ico="chart" /></div>
      <div className={cx('c3')}><Kpi l="Error rate" v={jobs > 0 ? `${((failed / jobs) * 100).toFixed(1)}%` : '—'} d={jobs > 0 ? `${failed} of ${jobs} jobs that record failing` : 'no recorded jobs yet'} k="#c33" ico="alert" /></div>
      <div className={cx('card c8')} data-card><h3>Requests per day</h3><LineChart series={[{ n: 'Requests', c: '#e0527a', d: a.daily }]} labels={a.daily.map((_, i) => i + 1)} h={210} /></div>
      <div className={cx('card c4')} data-card><h3>Cost by feature<small>US dollars</small></h3>
        {a.features.length === 0 ? <Empty>No AI requests yet.</Empty> : <Donut items={a.features.map((f, i) => ({ l: KIND_WORDS[f.kind] ?? f.kind, v: Math.round(f.usd * 100) / 100, c: colAt(i) }))} u="$" s={120} centre={`$${usd.toFixed(2)}`} />}</div>
      <div className={cx('card c12')} data-card><h3>By feature</h3>
        <div className={cx('tw')}><table><thead><tr><th>Feature</th><th style={{ textAlign: 'right' }}>Requests</th><th style={{ textAlign: 'right' }}>Tokens in</th><th style={{ textAlign: 'right' }}>Tokens out</th><th style={{ textAlign: 'right' }}>Cost</th></tr></thead>
          <tbody>{a.features.length === 0 ? <tr><td colSpan={5} className={cx('empty')}><span className={cx('empty-t')}>No AI requests in the last 30 days.</span></td></tr> : a.features.map((f) => (
            <tr key={f.kind}><td><b>{KIND_WORDS[f.kind] ?? f.kind}</b></td><td style={{ textAlign: 'right' }}>{fmt(f.req)}</td><td style={{ textAlign: 'right' }}>{(f.tin / 1e6).toFixed(2)} M</td>
              <td style={{ textAlign: 'right' }}>{(f.tout / 1e6).toFixed(2)} M</td><td style={{ textAlign: 'right' }}>${f.usd.toFixed(2)}</td></tr>
          ))}</tbody></table></div>
        {a.errors.analysis.latencyMs !== null ? <p className={cx('sub')} style={{ marginTop: 8 }}>Scene analysis takes {(a.errors.analysis.latencyMs / 1000).toFixed(1)} s on average.</p> : null}</div>
      <div className={cx('card c12')} data-card><h3>Heaviest users<small>{a.since === null ? 'counted from the first request after the CMS went live' : `counted since ${tS(a.since)}`}</small></h3>
        <CmsTable<P> id="aiu" name="AI users" rows={people} size={6} search={['name', 'id']} filters={[{ k: 'plan', l: 'Plan' }, { k: 'role', l: 'Role' }]}
          cols={[{ k: 'name', l: 'User', f: (r) => <Nm n={r.name} s={r.role} /> }, { k: 'plan', l: 'Plan', f: (r) => <Chip t={r.plan} /> }, { k: 'req', l: 'Requests', a: 'right' }, { k: 'limit', l: 'Plan limit' }]} /></div>
      <div className={cx('c12')}><h3 className={cx('ch')}>Each studio's monthly AI cap</h3><Legacy><AiBudgets /></Legacy></div>
    </div>
  );
}

interface Ev { id: string; ts: string; uid: string | null; user: string; role: string; mod: string; act: string; ent: string; dev: string; ip: string; sev: string; ms: number | null }

function EventDrawer({ l }: { l: Ev }): React.ReactElement {
  const { open } = useLayer();
  return (
    <Drawer title={l.act} sub={tS(l.ts)} foot={l.uid !== null ? <Btn onClick={() => open(<UserDrawerById id={l.uid ?? ''} />)}>Open user</Btn> : undefined}>
      <Kv a={[['User', l.user], ['Role', l.role], ['Module', l.mod], ['Item', l.ent], ['Time', tS(l.ts)], ['Device', l.dev], ['IP address', l.ip], ['Duration', l.ms === null ? '-' : `${l.ms} ms`], ['Level', <Chip key="v" t={l.sev} />]]} />
    </Drawer>
  );
}

export function LogsPage(): React.ReactElement {
  const { open } = useLayer();
  const [live, setLive] = useState(false);
  const [load, reload] = useRead<{ events: Ev[] }>('/api/admin/cms/activity?days=7');
  useEffect(() => { if (!live) return undefined; const t = window.setInterval(reload, 3000); return () => window.clearInterval(t); }, [live, reload]);
  const rows = useMemo(() => (load.state === 'ok' ? load.value.events : []), [load]);
  const show = (l: Ev): void => open(<EventDrawer l={l} />);
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Events (7 days)" v={fmt(rows.length)} d="all modules" k="#8b6cf0" ico="list" /></div>
        <div className={cx('c3')}><Kpi l="Active users" v={fmt(new Set(rows.map((r) => r.uid)).size)} d="in the log" k="#1f9a7b" ico="users" /></div>
        <div className={cx('c3')}><Kpi l="Warnings" v={fmt(rows.filter((r) => r.sev === 'Warning').length)} d="failed logins" k="#d98a1d" ico="alert" /></div>
        <div className={cx('c3')}><Kpi l="Errors" v={fmt(rows.filter((r) => r.sev === 'Error').length)} d="need a look" k="#c33" ico="flag" /></div>
      </div>
      <div className={cx('card')} data-card>
        <div className={cx('row')} style={{ marginBottom: 8 }}>
          <label className={cx('row')} style={{ gap: 8, fontSize: 12.5, fontWeight: 600 }}><Sw on={live} onChange={setLive} label="Live tail" />Live tail</label>
          <span className={cx('sub')}>New events appear at the top every few seconds.</span>
        </div>
        <CmsTable<Ev> id="lg" name="activity log" rows={rows} size={15} search={['user', 'act', 'mod', 'ent', 'ip', 'uid']}
          filters={[{ k: 'mod', l: 'Module' }, { k: 'act', l: 'Action' }, { k: 'sev', l: 'Level' }, { k: 'role', l: 'Role' }, { k: 'dev', l: 'Device' }]}
          cols={[{ k: 'ts', l: 'Time', f: (r) => tS(r.ts), v: (r) => Date.parse(r.ts) }, { k: 'user', l: 'User', f: (r) => <Nm n={r.user} s={r.role} /> },
            { k: 'mod', l: 'Module' }, { k: 'act', l: 'Action' }, { k: 'ent', l: 'Item' }, { k: 'dev', l: 'Device' }, { k: 'ip', l: 'IP' }, { k: 'sev', l: 'Level', f: (r) => <Chip t={r.sev} /> }]}
          onRow={show} actions={[{ l: 'View', i: 'eye', ico: true, fn: show }]} />
      </div>
    </>
  );
}

interface Entry { id: string; ts: string; admin: string; action: string; kind: string; target: string; reason: string | null; ip: string | null }
/** His audit log says what was done in words; the stored action is a dotted code. */
const ACTION_WORDS: Record<string, string> = {
  'user.edit': 'Edited user', 'user.create': 'Added user', 'user.disable': 'Suspended user', 'user.enable': 'Reactivated user', 'user.export': 'Exported user data',
  'user.password.link': 'Sent a password link', 'user.signup.approve': 'Approved sign-up', 'user.signup.reject': 'Rejected sign-up',
  'kyc.verify': 'Approved KYC', 'kyc.reject': 'Rejected KYC', 'kyc.view': 'Opened a KYC document', 'house.create': 'Added production house',
  'house.verify': 'Verified house', 'house.unverify': 'Removed house verification', 'house.edit': 'Edited house', 'org.plan.set': 'Changed plan',
  'org.read_only.set': 'Changed studio read-only', 'role.permission.set': 'Changed permission', 'admin.grant': 'Added admin', 'admin.invite': 'Invited admin',
  'admin.remove': 'Removed admin', 'feature.set': 'Toggled feature flag', 'setting.set': 'Changed setting', 'message.send': 'Sent message',
  'message.broadcast': 'Sent broadcast', 'template.edit': 'Edited message template', 'storage.quota': 'Raised storage quota', 'storage.scan': 'Scanned for orphan images',
  'storage.clean': 'Cleaned orphan images', 'backup.request': 'Asked for a backup', 'project.stage': 'Moved project stage', 'note_limit.set': 'Set notes limit',
  'tailor_request.advance': 'Moved tailor request', 'workshop.verify': 'Verified workshop', 'workshop.unverify': 'Removed workshop verification',
};
const words = (a: string): string => ACTION_WORDS[a] ?? a.split('.').map((w) => w.replace(/_/g, ' ')).join(' ');

export function AuditPage(): React.ReactElement {
  const [load] = useRead<{ entries: Entry[] }>('/api/admin/cms/audit');
  const rows = useMemo(() => (load.state === 'ok' ? load.value.entries.map((e) => ({ ...e, act: words(e.action), item: `${e.kind} ${e.target}` })) : []), [load]);
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  type R = (typeof rows)[number];
  return (
    <>
      <Note>Every change made in this panel is recorded here, including the ones you make while testing it.</Note>
      <div className={cx('card')} data-card>
        <CmsTable<R> id="au" name="audit log" rows={rows} size={15} search={['act', 'item', 'admin', 'id', 'reason']}
          filters={[{ k: 'admin', l: 'Admin' }, { k: 'act', l: 'Action' }]}
          cols={[{ k: 'ts', l: 'Time', f: (r) => tS(r.ts), v: (r) => Date.parse(r.ts) }, { k: 'admin', l: 'Admin', f: (r) => <Nm n={r.admin} s="" /> },
            { k: 'act', l: 'Action', f: (r) => <span title={r.reason ?? undefined}>{r.act}{r.reason !== null ? <small className={cx('sub')} style={{ display: 'block' }}>{r.reason}</small> : null}</span> },
            { k: 'item', l: 'Item' }, { k: 'ip', l: 'IP', f: (r) => r.ip ?? '-' }]} />
      </div>
    </>
  );
}
