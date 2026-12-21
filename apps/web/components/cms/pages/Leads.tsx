'use client';

/**
 * SIR'S LEADS (`VIEWS.leads`, `ldDrawer`): his six stages as a pipeline
 * (kanban) and a table, his four KPI tiles, and the drawer with Move stage
 * and Message. Read from app.cms_leads() (0168).
 *
 * A lead is made by the event itself: a Consult us request, a call booked
 * about a demo, prices or customising, and a shop order. A consult budget is
 * what the person typed ("₹25–30 lakh") and is shown as words; it is never
 * turned into a figure, so "in pipeline" adds up only the values given as one.
 *
 * Where this departs from his file, and why: "Edit lead" sets the value, the
 * owner (an admin), the next follow-up, the city and the phone. His drawer
 * shows those fields; without a way to set them, Owner and Follow-up would
 * stay empty and "Overdue follow-ups" would always read 0.
 */
import { useState } from 'react';

import { getJson, send, useRead } from '../api';
import { Chip, Kv, Nm, Tabs } from '../bits';
import { Kpi } from '../charts';
import { useCms } from '../CmsShell';
import { CmsTable, type Col } from '../CmsTable';
import { cx, dS, fmt, pctText } from '../format';
import { Icon } from '../icons';
import { Drawer, FormModal, useLayer, type FormValues } from '../layer';
import { Reading, rs, sentWords } from './commerce-common';

interface Lead {
  id: string; ref: string; name: string; org: string; type: string; src: string; valueMinor: number | null; budget: string | null;
  stage: string; ownerId: string | null; owner: string; city: string; phone: string; email: string; at: string; next: string | null; origin: string | null;
}
interface Admin { id: string; name: string }
interface LeadsData { leads: Lead[]; admins: Admin[]; today: string }

const PATH = '/api/admin/cms/leads';
const STAGES = ['New', 'Contacted', 'Proposal', 'Negotiation', 'Won', 'Lost'] as const;
const open = (l: Lead): boolean => l.stage !== 'Won' && l.stage !== 'Lost';
const valueWords = (l: Lead): string => (l.valueMinor !== null ? rs(l.valueMinor) : l.budget !== null ? `${l.budget} (as written)` : 'no value yet');
const sumOf = (a: Lead[]): number => a.reduce((x, l) => x + (l.valueMinor ?? 0), 0);

export function LeadsPage(): React.ReactElement {
  const [load, reload] = useRead<LeadsData>(PATH);
  return <Reading load={load}>{(d) => <Leads d={d} reload={reload} />}</Reading>;
}

function LeadDrawer({ l, d, onStage, onMessage, onEdit }: {
  l: Lead; d: LeadsData; onStage: (l: Lead, s: string) => void; onMessage: (l: Lead) => void; onEdit: (l: Lead) => void;
}): React.ReactElement {
  const overdue = open(l) && l.next !== null && l.next < d.today;
  return (
    <Drawer title={l.name} sub={`${l.ref}${l.org === '' ? '' : ` · ${l.org}`}`} testId="lead-drawer"
      foot={<>
        <button type="button" className={cx('btn g')} onClick={() => onMessage(l)} data-testid="lead-message"><Icon n="mail" s={13} /> Message</button>
        <button type="button" className={cx('btn g')} onClick={() => onEdit(l)} data-testid="lead-edit"><Icon n="pen" s={13} /> Edit lead</button>
      </>}>
      <Kv a={[
        ['Type', l.type], ['Source', l.src], ['Value', valueWords(l)], ['Stage', <Chip key="s" t={l.stage} />],
        ['Owner', l.owner === '' ? 'Unassigned' : l.owner], ['City', l.city === '' ? '-' : l.city], ['Phone', l.phone === '' ? '-' : l.phone],
        ['Created', dS(l.at)], ['Next follow-up', l.next === null ? '-' : overdue ? <span key="n" className={cx('chip ch-r')}>Overdue · {dS(l.next)}</span> : dS(l.next)],
        ['Came from', l.origin ?? '-'],
      ]} />
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Move stage</h4>
      <div className={cx('tg')} data-testid="lead-stages">
        {STAGES.map((s) => (
          <button key={s} type="button" className={cx(`btn ${s === l.stage ? 'vi' : 'g'} sm`)} aria-pressed={s === l.stage} data-stage={s}
            onClick={() => { if (s !== l.stage) onStage(l, s); }}>{s}</button>
        ))}
      </div>
    </Drawer>
  );
}

function Leads({ d, reload }: { d: LeadsData; reload: () => void }): React.ReactElement {
  const [tab, setTab] = useState<'k' | 't'>('k');
  const layer = useLayer();
  const { refreshCounts } = useCms();

  /* After a change, the page reads again and his drawer opens again on the lead as it is now. */
  const again = async (id: string): Promise<void> => {
    reload();
    refreshCounts();
    const l = await getJson<LeadsData>(PATH);
    const now = l.state === 'ok' ? l.value.leads.find((x) => x.id === id) : undefined;
    if (l.state === 'ok' && now !== undefined) drawer(now, l.value);
  };
  const onStage = (l: Lead, s: string): void => {
    void send(`${PATH}/${encodeURIComponent(l.id)}/stage`, 'POST', { stage: s }).then(async (r) => {
      if (r.error !== null) { layer.toast(r.error); return; }
      layer.toast(`${l.name} moved to ${s}`);
      await again(l.id);
    });
  };
  /* His msgUser: channel, subject, message — sent on the lead's own email and phone. */
  const onMessage = (l: Lead): void => {
    layer.open(
      <FormModal title={`Message ${l.name}`} sub="Sent on the channels you pick" label="Send"
        fields={[
          { k: 'ch', l: 'Channel', t: 'select', o: ['WhatsApp + Email + SMS', 'WhatsApp', 'Email', 'SMS'], half: true },
          { k: 'sub', l: 'Subject', half: true },
          { k: 'body', l: 'Message', t: 'textarea', ph: 'Write your message' },
        ]}
        save={async (o: FormValues) => {
          const text = String(o['body'] ?? '');
          if (text.trim() === '') return 'Write a message first';
          const r = await send<{ queued: number; failed: number }>(`${PATH}/${encodeURIComponent(l.id)}/message`, 'POST', { channels: o['ch'], subject: o['sub'], body: text });
          if (r.error !== null) return r.error;
          layer.toast(r.value === null ? 'Sent' : sentWords(r.value));
          return null;
        }} />,
    );
  };
  const onEdit = (l: Lead): void => {
    const owners = ['Unassigned', ...d.admins.map((a) => a.name)];
    layer.open(
      <FormModal title="Edit lead" sub={`${l.ref} · ${l.name}`}
        fields={[
          { k: 'value', l: 'Value in rupees (blank if not known)', half: true, ph: l.budget ?? '' },
          { k: 'owner', l: 'Owner', t: 'select', o: owners, half: true },
          { k: 'next', l: 'Next follow-up', t: 'date', half: true },
          { k: 'city', l: 'City', half: true },
          { k: 'phone', l: 'Phone', half: true },
        ]}
        vals={{ value: l.valueMinor === null ? '' : String(l.valueMinor / 100), owner: l.owner === '' ? 'Unassigned' : l.owner, next: l.next ?? '', city: l.city, phone: l.phone }}
        save={async (o: FormValues) => {
          const raw = String(o['value'] ?? '').replace(/[₹,\s]/g, '');
          const value = raw === '' ? null : Number(raw);
          if (value !== null && !Number.isFinite(value)) return 'The value is a number of rupees.';
          const ownerId = d.admins.find((a) => a.name === o['owner'])?.id ?? null;
          const r = await send(`${PATH}/${encodeURIComponent(l.id)}`, 'PUT', { value, ownerId, next: o['next'] === '' ? null : o['next'], city: o['city'], phone: o['phone'] });
          if (r.error !== null) return r.error;
          layer.toast('Saved');
          void again(l.id);
          return null;
        }} />,
    );
  };
  const drawer = (l: Lead, data: LeadsData = d): void => layer.open(<LeadDrawer l={l} d={data} onStage={onStage} onMessage={onMessage} onEdit={onEdit} />);

  const openLeads = d.leads.filter(open);
  const won = d.leads.filter((l) => l.stage === 'Won');
  const lost = d.leads.filter((l) => l.stage === 'Lost').length;
  const unvalued = openLeads.filter((l) => l.valueMinor === null).length;
  const cols: Col<Lead>[] = [
    { k: 'name', l: 'Lead', f: (r) => <Nm n={r.name} s={`${r.ref}${r.org === '' ? '' : ` · ${r.org}`}`} /> },
    { k: 'type', l: 'Type' },
    { k: 'src', l: 'Source' },
    { k: 'value', l: 'Value', a: 'right', f: (r) => (r.valueMinor !== null ? rs(r.valueMinor) : r.budget ?? '-'), v: (r) => r.valueMinor ?? -1 },
    { k: 'owner', l: 'Owner', f: (r) => (r.owner === '' ? <span className={cx('sub')}>Unassigned</span> : r.owner) },
    { k: 'next', l: 'Follow-up', f: (r) => (r.next === null ? '-' : open(r) && r.next < d.today ? <span className={cx('chip ch-r')}>Overdue</span> : dS(r.next)), v: (r) => r.next ?? '' },
    { k: 'stage', l: 'Stage', f: (r) => <Chip t={r.stage} /> },
  ];
  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Open leads" v={fmt(openLeads.length)} d={`${rs(sumOf(openLeads))} in pipeline${unvalued > 0 ? ` · ${fmt(unvalued)} with no value yet` : ''}`} k="#d2603a" ico="target" testId="kpi-open" /></div>
        <div className={cx('c3')}><Kpi l="Won" v={fmt(won.length)} d={rs(sumOf(won))} k="#1f9a7b" ico="check" testId="kpi-won" /></div>
        <div className={cx('c3')}><Kpi l="Win rate" v={pctText(won.length, won.length + lost)} d="of closed leads" k="#8b6cf0" ico="chart" testId="kpi-winrate" /></div>
        <div className={cx('c3')}><Kpi l="Overdue follow-ups" v={fmt(openLeads.filter((l) => l.next !== null && l.next < d.today).length)} d="need a call today" k="#c33" ico="alert" testId="kpi-overdue" /></div>
      </div>
      <div className={cx('card')} data-card>
        <Tabs tabs={[{ k: 'k', l: 'Pipeline' }, { k: 't', l: 'Table', n: d.leads.length }]} cur={tab} onPick={(k) => setTab(k === 't' ? 't' : 'k')} />
        {tab === 'k' ? (
          <div className={cx('kb')} role="region" aria-label="Lead pipeline" tabIndex={0} data-testid="lead-pipeline">
            {STAGES.map((s) => {
              const a = d.leads.filter((l) => l.stage === s);
              return (
                <div key={s} className={cx('kc')} data-column={s}>
                  <h4>{s}<em>{a.length}</em></h4>
                  <small className={cx('sub')}>{rs(sumOf(a))}</small>
                  {a.slice(0, 8).map((l) => (
                    <button key={l.id} type="button" className={cx('kd')} data-lead={l.id} onClick={() => drawer(l)}>
                      <b>{l.name}</b><small>{l.type} · {valueWords(l)}</small>
                    </button>
                  ))}
                  {a.length > 8 ? <small className={cx('sub')}>+{a.length - 8} more, see Table</small> : null}
                </div>
              );
            })}
          </div>
        ) : (
          <CmsTable<Lead> id="ld" name="leads" rows={d.leads} cols={cols}
            filters={[{ k: 'stage', l: 'Stage' }, { k: 'src', l: 'Source' }, { k: 'type', l: 'Type' }, { k: 'owner', l: 'Owner' }]}
            search={['name', 'org', 'ref', 'type']} onRow={(r) => drawer(r)}
            actions={[{ l: 'View', i: 'eye', fn: (r) => drawer(r) }]} />
        )}
      </div>
    </>
  );
}
