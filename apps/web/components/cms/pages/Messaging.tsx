'use client';

/**
 * SIR'S MESSAGING (design/uploads/costume-cms-7dec.html: VIEWS.messaging and
 * its handlers): four figures, then Templates, Send a broadcast and History.
 * Everything is 0166's — his eight templates, and every message sent from the
 * panel, one row per channel per person (routes/cms-messaging.ts).
 *
 * Where this departs from his file, and why:
 *   - His "Delivered" is a percentage nobody can know: no provider reports
 *     delivery. What is known is whether the mail server took an email, so
 *     the figure is SENT, read from the outbox.
 *   - His "Messages (20 days)" counts his generated twenty days; this counts
 *     every message in History.
 *   - His audience's plans are the plan catalogue's names (0192), read from
 *     the server, so a renamed plan is offered by its new name; his "Pro plan"
 *     is not one of them. His "Stylist" is not offered: a stylist
 *     signs up as a Freelancer here, so that audience would always be empty.
 *   - WhatsApp and SMS have no provider connected: they are recorded as
 *     Failed with that reason, which History shows under the status. His
 *     note "Prototype: nothing is sent" is replaced by what does happen.
 */
import { useState } from 'react';

import { send, useRead } from '../api';
import { Btn, Chip, Empty, Note, Sw, Tabs } from '../bits';
import { Kpi } from '../charts';
import { CmsTable } from '../CmsTable';
import { colAt, cx, fmt, pctText, tS } from '../format';
import { FormModal, useLayer } from '../layer';
import { usePlanNames } from '../plan-names';

interface Template { id: string; key: string; name: string; ev: string; text: string; wa: boolean; em: boolean; sms: boolean }
interface Message { id: string; ts: string; ch: string; tpl: string; to: string; status: string; error: string | null; subject: string | null; body: string }
interface Answer { history: Message[]; templates: Template[] }

/** The audiences the API's app.cms_audience understands: everyone, each role, each of our plans. */
const ROLES = ['Production house', 'Costume designer', 'Tailor', 'Freelancer', 'Cast', 'Crew', 'Director', 'Student'] as const;
/** Each of our plans by the catalogue's name (0192), then Enterprise and Student, as app.cms_audience names them. */
const audiencesOf = (paid: readonly string[]): string[] => ['All users', ...ROLES, ...[...paid, 'Enterprise', 'Student'].map((p) => `${p} plan`)];
const CHANNELS = ['WhatsApp + Email + SMS', 'WhatsApp', 'Email', 'SMS'] as const;
const CH_FIELDS = [['WhatsApp', 'wa'], ['Email', 'em'], ['SMS', 'sms']] as const;

type Tab = 't' | 'b' | 'h';
let lastTab: Tab = 't';

export function Messaging(): React.ReactElement {
  const { open, toast } = useLayer();
  const [tab, setTab] = useState<Tab>(lastTab);
  const [load, reload] = useRead<Answer>('/api/admin/cms/messages');
  const AUDIENCES = audiencesOf(usePlanNames());
  const [aud, setAud] = useState<string>('All users');
  const [chan, setChan] = useState<string>(CHANNELS[0]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = (k: string): void => {
    const t: Tab = k === 'b' ? 'b' : k === 'h' ? 'h' : 't';
    lastTab = t;
    setTab(t);
  };

  if (load.state === 'loading') return <Empty>Reading messages…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const { history: h, templates } = load.value;
  const sent = h.filter((m) => m.status === 'Sent').length;
  const failed = h.filter((m) => m.status === 'Failed').length;

  const broadcast = async (): Promise<void> => {
    const body = msg.trim();
    if (body === '') { toast('Write a message first'); return; }
    setBusy(true);
    const r = await send<{ people: number; queued: number; failed: number }>('/api/admin/cms/messages', 'POST', { channels: chan, audience: aud, body });
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'Nothing was sent.'); return; }
    toast(`Broadcast queued for ${aud} (${fmt(r.value.people)} ${r.value.people === 1 ? 'person' : 'people'})`);
    setMsg('');
    reload();
    pick('h');
  };

  let body: React.ReactNode;
  if (tab === 't') {
    body = (
      <div className={cx('cg')} style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(min(300px,100%),1fr))' }} data-testid="cms-templates">
        {templates.map((m) => (
          <div key={m.id} className={cx('card')} style={{ boxShadow: 'inset 0 0 0 1px var(--cms-ln)' }} data-testid="cms-template" data-row={m.id}>
            <div className={cx('row')}><b>{m.name}</b><span className={cx('sp')} /><Chip t={m.ev} tone="v" /></div>
            <p className={cx('sub')} style={{ margin: '10px 0', minHeight: 54 }}>{m.text}</p>
            <div className={cx('row')} style={{ gap: 12, flexWrap: 'wrap' }}>
              {CH_FIELDS.map(([name, k]) => (
                <span key={k} className={cx('row')} style={{ gap: 6, fontSize: 12 }}>
                  <Sw on={m[k]} label={`${m.name} by ${name}`} onChange={(v) => {
                    void send(`/api/admin/cms/templates/${m.id}`, 'PUT', { [k]: v }).then((r) => {
                      if (r.error !== null) { toast(r.error); return; }
                      toast('Saved');
                      reload();
                    });
                  }} />{name}
                </span>
              ))}
            </div>
            <Btn c="g sm" style={{ marginTop: 10 }} testId="cms-template-edit" onClick={() => open(
              <FormModal title="Edit template" sub={m.name} vals={{ text: m.text }}
                fields={[{ k: 'text', l: 'Message text. Use {name}, {project}, {step}', t: 'textarea' }]}
                save={async (o) => {
                  const r = await send(`/api/admin/cms/templates/${m.id}`, 'PUT', { text: String(o['text'] ?? '') });
                  if (r.error !== null) return r.error;
                  toast('Template saved');
                  reload();
                  return null;
                }} />,
            )}>Edit text</Btn>
          </div>
        ))}
      </div>
    );
  } else if (tab === 'b') {
    body = (
      <div data-testid="cms-broadcast">
        <div className={cx('g2')} style={{ maxWidth: 760 }}>
          <div><label className={cx('fl')} htmlFor="bc_a">Audience</label>
            <select id="bc_a" value={aud} onChange={(e) => setAud(e.target.value)} data-testid="cms-broadcast-audience">{AUDIENCES.map((a) => <option key={a}>{a}</option>)}</select></div>
          <div><label className={cx('fl')} htmlFor="bc_c">Channels</label>
            <select id="bc_c" value={chan} onChange={(e) => setChan(e.target.value)} data-testid="cms-broadcast-channels">{CHANNELS.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="bc_m">Message</label>
            <textarea id="bc_m" rows={5} placeholder="Write the announcement. Keep it short for SMS." value={msg} onChange={(e) => setMsg(e.target.value)} data-testid="cms-broadcast-message" /></div>
          <div><Btn c="vi" i="send" onClick={() => void broadcast()} disabled={busy} testId="cms-broadcast-send">Queue broadcast</Btn></div>
        </div>
        <p className={cx('note')} style={{ marginTop: 14 }}>
          Email goes out through the mail outbox: History shows it Queued, then Sent once the mail server takes it. WhatsApp and SMS have no provider connected yet, so they are recorded as Failed, with that reason.
        </p>
      </div>
    );
  } else {
    body = (
      <CmsTable id="mh" name="messages" rows={h} search={['to', 'tpl', 'id']}
        filters={[{ k: 'ch', l: 'Channel' }, { k: 'status', l: 'Status' }, { k: 'tpl', l: 'Template' }]}
        cols={[
          { k: 'ts', l: 'When', f: (r) => tS(r.ts), v: (r) => Date.parse(r.ts) },
          { k: 'ch', l: 'Channel', f: (r) => <Chip t={r.ch} tone="v" /> },
          { k: 'tpl', l: 'Template' },
          { k: 'to', l: 'To' },
          { k: 'status', l: 'Status', f: (r) => <><Chip t={r.status} />{r.error === null ? null : <small className={cx('sub')} style={{ display: 'block', marginTop: 4 }} data-testid="cms-message-error">{r.error}</small>}</> },
        ]}
        actions={[{ l: 'Retry', if: (r) => r.status === 'Failed', fn: (r) => {
          void send<{ queued: number; failed: number }>(`/api/admin/cms/messages/${r.id}/retry`, 'POST').then((x) => {
            if (x.error !== null || x.value === null) { toast(x.error ?? 'Nothing was sent.'); return; }
            toast(x.value.queued > 0 ? 'Queued again' : 'Tried again: it failed again, and History says why');
            reload();
          });
        } }]} />
    );
  }

  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Messages" v={fmt(h.length)} d="all channels" k={colAt(0)} ico="mail" testId="cms-kpi-messages" /></div>
        <div className={cx('c3')}><Kpi l="Sent" v={pctText(sent, h.length)} d="taken by the mail server" k={colAt(2)} ico="check" testId="cms-kpi-sent" /></div>
        <div className={cx('c3')}><Kpi l="Failed" v={fmt(failed)} d="retry from History" k="#c33" ico="alert" testId="cms-kpi-failed" /></div>
        <div className={cx('c3')}><Kpi l="Templates" v={fmt(templates.length)} d="WhatsApp, email, SMS" k={colAt(3)} ico="note" testId="cms-kpi-templates" /></div>
      </div>
      <div className={cx('card')} data-card data-testid="cms-messaging">
        <Tabs cur={tab} onPick={pick} tabs={[{ k: 't', l: 'Templates', n: templates.length }, { k: 'b', l: 'Send a broadcast' }, { k: 'h', l: 'History', n: h.length }]} />
        {body}
      </div>
    </>
  );
}
