'use client';

/**
 * SIR'S CONSULT US REQUESTS (`VIEWS.consult`, `csDrawer`): Movie projects,
 * Call bookings, Script requests and AI services, his statuses, "Updates via",
 * and the drawer with "Progress shown to the customer", Send next update and
 * Close request. Read from app.cms_consult() (0168): consult_requests and
 * call_requests together.
 *
 * Send next update moves the request one of his steps and sends the update on
 * the channels the person chose (email goes; WhatsApp and SMS are recorded as
 * not connected). The person reads the same five steps on their own page.
 *
 * Where this departs from his file, and why:
 *   - Consult us also takes Merchandise and "Ask us more" requests, which his
 *     four types do not name. They keep their menu's names and an "Other" tab
 *     appears when there are any, so no request is hidden.
 *   - "Support messages" is a tab of its own: what people send from Customer
 *     care used to be answered here, and it still is.
 *   - The drawer shows what the person wrote and where to reply: his file
 *     does not, and nobody can answer a request they cannot read.
 *   - Scope is not asked by the Consult us form, so it reads "-".
 */
import { useState } from 'react';

import { getJson, send, useRead } from '../api';
import { Chip, Kv, Nm, Note, Tabs } from '../bits';
import { Kpi } from '../charts';
import { useCms } from '../CmsShell';
import { CmsTable, type Col } from '../CmsTable';
import { ago, colAt, cx, fmt, tS } from '../format';
import { Icon } from '../icons';
import { Drawer, useLayer } from '../layer';
import { PageBar, Reading, sentWords } from './commerce-common';

interface Request {
  id: string; kind: 'consult' | 'call'; ref: string; type: string; who: string; role: string; org: string; title: string | null; scope: string;
  budget: string; chan: string; at: string; status: string; message: string; contact: string; email: string; phone: string | null;
}
interface Care { id: string; subject: string; body: string; contact: string | null; page: string | null; org: string; from: string; at: string; status: string }
interface ConsultData { requests: Request[]; care: Care[] }

const PATH = '/api/admin/cms/consult';
const TYPES = ['Movie project', 'Call booking', 'Script request', 'AI services'] as const;
/* His drawer's steps, and where each of his statuses sits on them. */
const STEPS = ['Received', 'In review', 'Quoted', 'In progress', 'Done'] as const;
const AT: Record<string, number> = { New: 0, 'In review': 1, Quoted: 2, Scheduled: 3, Done: 4, Closed: 4 };

export function ConsultPage(): React.ReactElement {
  const [load, reload] = useRead<ConsultData>(PATH);
  return (
    <>
      <PageBar t="Consult us" />
      <Reading load={load}>{(d) => <Consult d={d} reload={reload} />}</Reading>
    </>
  );
}

function RequestDrawer({ c, onNext, onClose }: { c: Request; onNext: (c: Request) => void; onClose: (c: Request) => void }): React.ReactElement {
  const at = AT[c.status] ?? 0;
  const ended = c.status === 'Done' || c.status === 'Closed';
  return (
    <Drawer title={c.ref} sub={`${c.type} · ${c.who}`} testId="consult-drawer"
      foot={<>
        <button type="button" className={cx('btn vi')} disabled={ended} onClick={() => onNext(c)} data-testid="consult-next">Send next update</button>
        <button type="button" className={cx('btn g')} disabled={c.status === 'Closed'} onClick={() => onClose(c)} data-testid="consult-close">Close request</button>
      </>}>
      <Kv a={[
        ['From', c.who], ['Role', c.role], ['Type', c.type], ['Subject', c.title ?? '-'], ['Scope', c.scope], ['Budget', c.budget],
        ['Updates sent via', c.chan], ['Received', tS(c.at)], ['Status', <Chip key="s" t={c.status} />],
      ]} />
      {c.type === 'Script request' ? <p className={cx('note')} style={{ marginTop: 12 }}>Scripts are visible to the admin team only and are never shown to other users.</p> : null}
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>What they wrote</h4>
      <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 6px' }}>{c.message}</p>
      <small className={cx('sub')}>Reply to {c.contact} · {c.email}{c.phone === null ? '' : ` · ${c.phone}`} · {c.org}</small>
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Progress shown to the customer</h4>
      <div className={cx('lst')} data-testid="consult-progress">
        {STEPS.map((s, i) => (
          <div key={s} className={cx('li')} data-step={s} data-done={i <= at ? 'true' : 'false'}>
            <span style={{ color: i <= at ? '#1f9a7b' : '#bbb' }}><Icon n={i <= at ? 'check' : 'clock'} s={14} /></span><b>{s}</b>
          </div>
        ))}
      </div>
      {c.status === 'Closed' ? <Note>Closed: the customer sees the request as closed.</Note> : null}
    </Drawer>
  );
}

function CareDrawer({ m, onHandled }: { m: Care; onHandled: (m: Care) => void }): React.ReactElement {
  return (
    <Drawer title={m.subject} sub={`${m.from} · ${m.org}`} testId="care-drawer"
      foot={m.status === 'New' ? <button type="button" className={cx('btn ok')} onClick={() => onHandled(m)} data-testid="care-handled">Mark handled</button> : undefined}>
      <Kv a={[['From', m.from], ['Studio', m.org], ['Sent', tS(m.at)], ['Reply to', m.contact ?? '-'], ['From the page', m.page ?? '-'], ['Status', <Chip key="s" t={m.status} />]]} />
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Message</h4>
      <p style={{ whiteSpace: 'pre-wrap' }}>{m.body}</p>
    </Drawer>
  );
}

function Consult({ d, reload }: { d: ConsultData; reload: () => void }): React.ReactElement {
  const [tab, setTab] = useState<string>('all');
  const layer = useLayer();
  const { refreshCounts } = useCms();
  const now = Date.now();

  const again = async (id: string): Promise<void> => {
    reload();
    refreshCounts();
    const l = await getJson<ConsultData>(PATH);
    const c = l.state === 'ok' ? l.value.requests.find((x) => x.id === id) : undefined;
    if (c !== undefined) drawer(c);
  };
  const onNext = (c: Request): void => {
    void send<{ status: string; chan: string; queued: number; failed: number }>(`${PATH}/${c.kind}/${encodeURIComponent(c.id)}/next`, 'POST').then(async (r) => {
      if (r.error !== null || r.value === null) { layer.toast(r.error ?? 'Nothing was changed.'); return; }
      layer.toast(`Moved to ${r.value.status}. Update on ${r.value.chan}: ${sentWords(r.value)}`);
      await again(c.id);
    });
  };
  const onClose = (c: Request): void => {
    void send(`${PATH}/${c.kind}/${encodeURIComponent(c.id)}/close`, 'POST').then(async (r) => {
      if (r.error !== null) { layer.toast(r.error); return; }
      layer.toast('Closed');
      await again(c.id);
    });
  };
  const onHandled = (m: Care): void => {
    void send(`/api/admin/cms/care/${encodeURIComponent(m.id)}/handled`, 'POST').then((r) => {
      layer.toast(r.error ?? 'Marked handled');
      if (r.error === null) { layer.close(); reload(); }
    });
  };
  const drawer = (c: Request): void => layer.open(<RequestDrawer c={c} onNext={onNext} onClose={onClose} />);

  const other = d.requests.filter((r) => !(TYPES as readonly string[]).includes(r.type));
  const shown = tab === 'all' ? d.requests : tab === 'other' ? other : d.requests.filter((r) => r.type === tab);
  const cols: Col<Request>[] = [
    { k: 'ref', l: 'Request', f: (r) => <Nm n={r.ref} s={ago(r.at, now)} />, v: (r) => r.ref },
    { k: 'type', l: 'Type', f: (r) => <span className={cx('chip ch-v')}>{r.type}</span> },
    { k: 'who', l: 'From', f: (r) => <Nm n={r.who} s={r.role} /> },
    { k: 'title', l: 'Subject', f: (r) => r.title ?? '-' },
    { k: 'scope', l: 'Scope' },
    { k: 'budget', l: 'Budget' },
    { k: 'chan', l: 'Updates via' },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  const careCols: Col<Care>[] = [
    { k: 'subject', l: 'Message', f: (r) => <Nm n={r.subject} s={`${r.from} · ${r.org}`} /> },
    { k: 'at', l: 'Sent', f: (r) => ago(r.at, now) },
    { k: 'contact', l: 'Reply to', f: (r) => r.contact ?? '-' },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  const tabs = [
    { k: 'all', l: 'All', n: d.requests.length },
    ...TYPES.map((t) => ({ k: t, l: t, n: d.requests.filter((r) => r.type === t).length })),
    ...(other.length > 0 ? [{ k: 'other', l: 'Other', n: other.length }] : []),
    { k: 'care', l: 'Support messages', n: d.care.filter((m) => m.status === 'New').length },
  ];
  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        {TYPES.map((t, i) => {
          const of = d.requests.filter((r) => r.type === t);
          return <div key={t} className={cx('c3')}><Kpi l={t === 'AI services' ? t : `${t}s`} v={fmt(of.length)} d={`${fmt(of.filter((r) => r.status === 'New').length)} new`} k={colAt(i)} ico="chat" testId={`kpi-${t.toLowerCase().replace(/\s+/g, '-')}`} /></div>;
        })}
      </div>
      <div className={cx('card')} data-card>
        <Tabs tabs={tabs} cur={tab} onPick={setTab} />
        {tab === 'care' ? (
          <CmsTable<Care> id="care" name="support messages" rows={d.care} cols={careCols} filters={[{ k: 'status', l: 'Status' }]} search={['subject', 'from', 'org']}
            onRow={(m) => layer.open(<CareDrawer m={m} onHandled={onHandled} />)}
            actions={[{ l: 'Mark handled', c: 'ok', if: (m) => m.status === 'New', fn: onHandled }]} />
        ) : (
          <CmsTable<Request> id="cs" name="consult" rows={shown} cols={cols}
            filters={[{ k: 'status', l: 'Status' }, { k: 'chan', l: 'Updates via' }, { k: 'scope', l: 'Scope' }]}
            search={['ref', 'who', 'title']} onRow={drawer}
            actions={[{ l: 'View', i: 'eye', fn: drawer }]} />
        )}
      </div>
    </>
  );
}
