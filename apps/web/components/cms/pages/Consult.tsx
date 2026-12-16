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
 *   - Scope is asked by his 10 December design wizard only; the others read "-".
 *
 * 0190 · his 10 December pages: a call booked on Ask us more shows its slot, how,
 * the production house and the caller's role; a call the person cancelled reads
 * Cancelled and moves no further. A wizard request shows its answers, and its
 * script PDF opens from a one-minute link (opening it is audited; the file is
 * never shown in the table). "Call hours" sets the times people can book.
 *
 * 0229 · Design reviews, a tab added at the end of his: the filing dossiers designers send from the Fashion Law
 * Library to the Styleit team or the Admin (DesignReviews.tsx). Its read is its own, so neither read blanks the other.
 */
import { useState } from 'react';

import { AI_DOSSIERS, clockWords, dayTime, type CallHours } from '../../../lib/consult';
import { getJson, send, useRead } from '../api';
import { Chip, Kv, Nm, Note, Tabs } from '../bits';
import { Kpi } from '../charts';
import { useCms } from '../CmsShell';
import { CmsTable, type Col } from '../CmsTable';
import { ago, colAt, cx, fmt, tS } from '../format';
import { Icon } from '../icons';
import { Drawer, useLayer } from '../layer';
import { PageBar, Reading, sentWords } from './commerce-common';
import { DesignReviews, DesignReviewsAlone, lawReviewsTab, useLawReviews, type LawReviewsRead } from './DesignReviews';

interface Request {
  id: string; kind: 'consult' | 'call'; ref: string; type: string; who: string; role: string; org: string; title: string | null; scope: string;
  budget: string; chan: string; at: string; status: string; message: string | null; contact: string; email: string; phone: string | null;
  /** 0190 · a request's own answers, and whether a script PDF is attached. */
  details?: Record<string, unknown>; production?: string | null; hasScript?: boolean;
  /** 0190 · a call booked on Ask us more (or from the wizard's last step). */
  topic?: string; slot?: string | null; minutes?: number; mode?: string | null; house?: string | null; asA?: string | null;
  requestId?: string | null; cancelledAt?: string | null;
}
interface Care { id: string; subject: string; body: string; contact: string | null; page: string | null; org: string; from: string; at: string; status: string }
interface ConsultData { requests: Request[]; care: Care[]; hours?: CallHours | null }

/** His questions' names for a request's stored answers (the API's labels; a key not here shows as itself). */
const ANSWER: Readonly<Record<string, string>> = {
  kind: 'Production', industry: 'Industry', genres: 'Genres', want: 'Looking for', characters: 'Total characters', cast: 'Characters', refs: 'References',
  songs: 'Songs', scenes: 'Scenes', locations: 'Locations', shootDays: 'Shoot days', exactBudget: 'Exact budget', timeline: 'Timeline', scope: 'Scope', remarks: 'Remarks',
  characterNotes: 'Characters', world: 'World and look', beats: 'Scene beats', tone: 'Tone and notes', ideas: 'Script ideas', genreMix: 'Genre mix',
  deliverAs: 'Deliver as', implement: 'Services to implement', services: 'Which services', items: 'What to make', pieces: 'Pieces', scripts: 'Scripts',
};
const SCOPE: Readonly<Record<string, string>> = { design: 'Design only', make: 'Design and manufacture' };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const HALF_HOURS: readonly string[] = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`);

/** One stored answer in words: a character row as "name · role · from–to%", a list joined, a service key by its name. */
function answerWords(key: string, v: unknown): string {
  if (Array.isArray(v)) {
    return v.map((x) => {
      if (typeof x === 'string') return key === 'implement' ? AI_DOSSIERS.find((d) => d.key === x)?.name ?? x : x;
      if (x !== null && typeof x === 'object') {
        const r = x as Record<string, unknown>;
        const part = (k: string): string => (typeof r[k] === 'string' && r[k] !== '' ? String(r[k]) : '');
        return [part('name'), part('role'), part('look'), typeof r['from'] === 'number' && typeof r['to'] === 'number' ? `${r['from']}–${r['to']}%` : '', part('ref')]
          .filter((w) => w !== '').join(' · ');
      }
      return String(x);
    }).join(key === 'cast' ? '\n' : ', ');
  }
  if (key === 'scope' && typeof v === 'string') return SCOPE[v] ?? v;
  return typeof v === 'string' || typeof v === 'number' ? String(v) : JSON.stringify(v);
}

const PATH = '/api/admin/cms/consult';
const TYPES = ['Movie project', 'Call booking', 'Script request', 'AI services'] as const;
/* His drawer's steps, and where each of his statuses sits on them. */
const STEPS = ['Received', 'In review', 'Quoted', 'In progress', 'Done'] as const;
const AT: Record<string, number> = { New: 0, 'In review': 1, Quoted: 2, Scheduled: 3, Done: 4, Closed: 4, Cancelled: 4 };

export function ConsultPage(): React.ReactElement {
  const [load, reload] = useRead<ConsultData>(PATH);
  const reviews = useLawReviews();
  return (
    <>
      <PageBar t="Consult us" />
      <Reading load={load}>{(d) => <Consult d={d} reload={reload} reviews={reviews} />}</Reading>
      {load.state === 'refused' ? <DesignReviewsAlone read={reviews} /> : null}
    </>
  );
}

function RequestDrawer({ c, onNext, onClose, onScript }: {
  c: Request; onNext: (c: Request) => void; onClose: (c: Request) => void; onScript: (c: Request) => void;
}): React.ReactElement {
  const at = AT[c.status] ?? 0;
  const ended = c.status === 'Done' || c.status === 'Closed' || c.status === 'Cancelled';
  const answers = Object.entries(c.details ?? {}).filter(([, v]) => v !== null && v !== '' && !(Array.isArray(v) && v.length === 0));
  return (
    <Drawer title={c.ref} sub={`${c.type} · ${c.who}`} testId="consult-drawer"
      foot={<>
        <button type="button" className={cx('btn vi')} disabled={ended} onClick={() => onNext(c)} data-testid="consult-next">Send next update</button>
        <button type="button" className={cx('btn g')} disabled={c.status === 'Closed' || c.status === 'Cancelled'} onClick={() => onClose(c)} data-testid="consult-close">Close request</button>
      </>}>
      <Kv a={[
        ['From', c.who], ['Role', c.role], ['Type', c.type], ['Subject', c.title ?? '-'], ['Scope', c.scope], ['Budget', c.budget],
        ['Updates sent via', c.chan], ['Received', tS(c.at)], ['Status', <Chip key="s" t={c.status} />],
      ]} />
      {c.slot === null || c.slot === undefined ? null : (
        <div style={{ marginTop: 12 }} data-testid="consult-booking">
          <Kv a={[
            ['Call', `${dayTime(c.slot)} IST`], ['Length', `${c.minutes ?? '-'} minutes`], ['How', c.mode ?? '-'], ['About', c.topic ?? '-'],
            ['Production house', c.house ?? '-'], ['Calling as', c.asA ?? '-'],
            ...(c.requestId === null || c.requestId === undefined ? [] : [['Booked from', 'Their Consult us request'] as [string, string]]),
            ...(c.cancelledAt === null || c.cancelledAt === undefined ? [] : [['Cancelled', tS(c.cancelledAt)] as [string, string]]),
          ]} />
        </div>
      )}
      {c.type === 'Script request' || c.hasScript === true ? <p className={cx('note')} style={{ marginTop: 12 }}>Scripts are visible to the admin team only and are never shown to other users.</p> : null}
      {c.hasScript === true ? (
        <button type="button" className={cx('btn vi')} style={{ marginTop: 8 }} onClick={() => onScript(c)} data-testid="consult-open-script">Open script</button>
      ) : null}
      {answers.length === 0 ? null : (
        <>
          <h4 className={cx('ch')} style={{ marginTop: 16 }}>Their answers</h4>
          <div className={cx('lst')} data-testid="consult-answers">
            {answers.map(([k, v]) => (
              <div key={k} className={cx('li')} style={{ display: 'block' }} data-answer={k}>
                <small>{ANSWER[k] ?? k}</small><b style={{ display: 'block', whiteSpace: 'pre-wrap', fontWeight: 500 }}>{answerWords(k, v)}</b>
              </div>
            ))}
          </div>
        </>
      )}
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>What they wrote</h4>
      <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 6px' }}>{c.message ?? (c.hasScript === true ? 'No brief: the script PDF is attached instead.' : '-')}</p>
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
      {c.status === 'Cancelled' ? <Note>Cancelled by the person: the time is free again for others to book.</Note> : null}
    </Drawer>
  );
}

/** His call hours: the days and times a consulting call can be booked (India time), in half hours. */
function HoursCard({ hours, onSaved }: { hours: CallHours | null | undefined; onSaved: () => void }): React.ReactElement {
  const start: CallHours = hours ?? { days: [1, 2, 3, 4, 5, 6], opens: '10:00', closes: '18:00', breakFrom: '13:00', breakTo: '14:00' };
  const [h, setH] = useState<CallHours>(start);
  const [brk, setBrk] = useState(start.breakFrom !== undefined);
  const [busy, setBusy] = useState(false);
  const layer = useLayer();
  const toggle = (d: number): void => setH((x) => ({ ...x, days: x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d].sort((a, b) => a - b) }));
  const save = (): void => {
    setBusy(true);
    const body: CallHours = { days: h.days, opens: h.opens, closes: h.closes, ...(brk ? { breakFrom: h.breakFrom ?? '13:00', breakTo: h.breakTo ?? '14:00' } : {}) };
    void send<{ hoursInWords: string }>(`${PATH}/hours`, 'PUT', body).then((r) => {
      setBusy(false);
      layer.toast(r.error ?? `Call hours saved: ${r.value?.hoursInWords ?? ''}`);
      if (r.error === null) onSaved();
    });
  };
  const pick = (k: 'opens' | 'closes' | 'breakFrom' | 'breakTo', fallback: string): React.ReactElement => (
    <select value={h[k] ?? fallback} onChange={(e) => setH((x) => ({ ...x, [k]: e.target.value }))} aria-label={k} data-testid={`consult-hours-${k}`}>
      {HALF_HOURS.map((t) => <option key={t} value={t}>{clockWords(t)}</option>)}
    </select>
  );
  return (
    <div className={cx('card')} style={{ marginBottom: 14 }} data-card data-testid="consult-hours">
      <div className={cx('row')}><b>Call hours</b><span className={cx('sp')} /><small className={cx('sub')}>India time · calls start on the half hour</small></div>
      <div className={cx('row')} style={{ marginTop: 10, flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Days">
        {DAYS.map((d, i) => (
          <button key={d} type="button" className={cx(h.days.includes(i + 1) ? 'btn vi' : 'btn g')} aria-pressed={h.days.includes(i + 1)}
            onClick={() => toggle(i + 1)} data-testid="consult-hours-day" data-day={i + 1}>{d}</button>
        ))}
      </div>
      <div className={cx('g2')} style={{ marginTop: 10 }}>
        <div><label className={cx('fl')}>Opens</label>{pick('opens', '10:00')}</div>
        <div><label className={cx('fl')}>Closes</label>{pick('closes', '18:00')}</div>
      </div>
      <label className={cx('row')} style={{ marginTop: 10, gap: 8 }}>
        <input type="checkbox" checked={brk} onChange={(e) => setBrk(e.target.checked)} data-testid="consult-hours-break" /> A break in the day
      </label>
      {brk ? (
        <div className={cx('g2')} style={{ marginTop: 6 }}>
          <div><label className={cx('fl')}>Break from</label>{pick('breakFrom', '13:00')}</div>
          <div><label className={cx('fl')}>Break to</label>{pick('breakTo', '14:00')}</div>
        </div>
      ) : null}
      <div className={cx('row')} style={{ marginTop: 12 }}>
        <span className={cx('sp')} />
        <button type="button" className={cx('btn vi')} disabled={busy} onClick={save} data-testid="consult-hours-save">Save call hours</button>
      </div>
    </div>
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

function Consult({ d, reload, reviews }: { d: ConsultData; reload: () => void; reviews: LawReviewsRead }): React.ReactElement {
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
  const onScript = (c: Request): void => {
    // A minute's link, asked for at the click: never kept on the page, never in the table.
    void getJson<{ url: string }>(`${PATH}/${encodeURIComponent(c.id)}/script`).then((l) => {
      if (l.state === 'refused') { layer.toast(l.error); return; }
      if (l.state !== 'ok') return;
      window.open(l.value.url, '_blank', 'noopener');
    });
  };
  const drawer = (c: Request): void => layer.open(<RequestDrawer c={c} onNext={onNext} onClose={onClose} onScript={onScript} />);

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
    lawReviewsTab(reviews[0]),
  ];
  return (
    <>
      <HoursCard key={JSON.stringify(d.hours ?? null)} hours={d.hours} onSaved={reload} />
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        {TYPES.map((t, i) => {
          const of = d.requests.filter((r) => r.type === t);
          return <div key={t} className={cx('c3')}><Kpi l={t === 'AI services' ? t : `${t}s`} v={fmt(of.length)} d={`${fmt(of.filter((r) => r.status === 'New').length)} new`} k={colAt(i)} ico="chat" testId={`kpi-${t.toLowerCase().replace(/\s+/g, '-')}`} /></div>;
        })}
      </div>
      <div className={cx('card')} data-card>
        <Tabs tabs={tabs} cur={tab} onPick={setTab} />
        {tab === 'reviews' ? <DesignReviews read={reviews} /> : tab === 'care' ? (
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
