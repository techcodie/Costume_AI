'use client';

/**
 * SIR'S TAILOR NETWORK (VIEWS.tailors): Workshops and Tailor requests, read
 * now. A workshop is an account that signed up as a tailor: its name, area,
 * specialities and monthly capacity are the ones it gave at sign-up; its
 * rating and jobs come from the studios that work with it, through the
 * workshop desk. A request's amount is the studio's own budget for it, in its
 * own currency. Next step moves a studio's request on, and is audited.
 * Adding a workshop is inviting its tailor (Users, Add user, role Tailor).
 */
import { useMemo, useState } from 'react';

import { send, useRead } from '../api';
import { Chip, Empty, Nm, Tabs } from '../bits';
import { CmsTable, type Col } from '../CmsTable';
import { useCms } from '../CmsShell';
import { Kpi } from '../charts';
import { ago, cx, fmt, sum } from '../format';
import { FormModal, useLayer } from '../layer';
import { useEditCard } from '../EditCard';

interface Workshop { id: string; name: string; owner: string; city: string; skill: string; capacity: string | null; rating: number | null; jobs: number; status: string; joined: string }
interface Request { id: string; client: string; workshop: string; garment: string; qty: number | null; amount: number | null; currency: string | null; at: string; status: string }

const money = (minor: number | null, currency: string | null): string => {
  if (minor === null) return '-';
  const v = minor / 100;
  return currency === 'INR' || currency === null ? `₹${fmt(Math.round(v))}` : `${currency} ${fmt(Math.round(v))}`;
};

export function TailorsPage(): React.ReactElement {
  const editCard = useEditCard('ws');
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [tab, setTab] = useState('w');
  const [load, reload] = useRead<{ workshops: Workshop[]; requests: Request[] }>('/api/admin/cms/tailors');
  const data = useMemo(() => (load.state === 'ok' ? load.value : { workshops: [], requests: [] }), [load]);
  const now = Date.now();
  const inWork = data.requests.filter((r) => r.status === 'In progress');
  const inr = data.requests.filter((r) => r.currency === 'INR' || r.currency === null);

  const wsCols: Col<Workshop>[] = [
    { k: 'name', l: 'Workshop', f: (r) => <Nm n={r.name} s={r.owner} /> }, { k: 'city', l: 'City' }, { k: 'skill', l: 'Specialism', f: (r) => r.skill || '-' },
    { k: 'rating', l: 'Rating', a: 'right', f: (r) => (r.rating === null ? 'No reviews' : `${r.rating} ★`), v: (r) => r.rating ?? -1 },
    { k: 'capacity', l: 'Capacity', a: 'right', f: (r) => (r.capacity === null ? '-' : `${r.capacity} / mo`) },
    { k: 'jobs', l: 'Jobs', a: 'right' }, { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  const rqCols: Col<Request>[] = [
    { k: 'id', l: 'Request', f: (r) => <Nm n={r.garment} s={ago(r.at, now)} />, v: (r) => r.garment },
    { k: 'client', l: 'Client' }, { k: 'workshop', l: 'Workshop' },
    { k: 'qty', l: 'Qty', a: 'right', f: (r) => (r.qty === null ? '-' : fmt(r.qty)) },
    { k: 'amount', l: 'Amount', a: 'right', f: (r) => money(r.amount, r.currency) },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  const verify = async (w: Workshop, verified: boolean): Promise<void> => {
    const r = await send(`/api/admin/cms/workshops/${w.id}`, 'POST', { verified });
    toast(r.error ?? (verified ? 'Verified' : 'Verification removed'));
    if (r.error === null) { reload(); refreshCounts(); }
  };

  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Workshops" v={fmt(data.workshops.length)} d={`${data.workshops.filter((w) => w.status === 'Verified').length} verified`} k="#d2603a" ico="scissors" /></div>
        <div className={cx('c3')}><Kpi l="Requests" v={fmt(data.requests.length)} d={`${inWork.length} in progress`} k="#8b6cf0" ico="list" /></div>
        <div className={cx('c3')}><Kpi l="Pieces in work" v={fmt(sum(inWork, (r) => r.qty ?? 0))} d="across workshops" k="#1f9a7b" ico="box" /></div>
        <div className={cx('c3')}><Kpi l="Order value" v={`₹${fmt(Math.round(sum(inr, (r) => r.amount ?? 0) / 100))}`} d="requests priced in rupees" k="#d98a1d" ico="coin" /></div>
      </div>
      <div className={cx('card')} data-card>
        <Tabs tabs={[{ k: 'w', l: 'Workshops', n: fmt(data.workshops.length) }, { k: 'r', l: 'Tailor requests', n: fmt(data.requests.length) }]} cur={tab} onPick={setTab} />
        {tab === 'w' ? (
          <CmsTable<Workshop> id="ws" name="workshops" rows={data.workshops} cols={wsCols} search={['name', 'city', 'skill']}
            filters={[{ k: 'city', l: 'City' }, { k: 'status', l: 'Status' }, { k: 'skill', l: 'Skill' }]}
            add="Add workshop"
            onAdd={() => open(<FormModal title="Add workshop" sub="Invites the tailor who runs it; their workshop appears here once they sign in"
              fields={[{ k: 'name', l: 'Tailor’s name', half: true }, { k: 'email', l: 'Email', t: 'email', half: true }, { k: 'city', l: 'City', half: true }]}
              save={async (o) => {
                const r = await send('/api/admin/cms/users', 'POST', { name: o['name'], email: o['email'], role: 'Tailor', city: o['city'] });
                if (r.error !== null) return r.error;
                toast('Workshop added'); reload(); refreshCounts();
                return null;
              }} />)}
            actions={[
              { l: 'Edit card', i: 'pen', ico: true, fn: (r) => editCard({ id: r.id, name: r.name, skill: r.skill, capacity: Number((r.capacity ?? '').replace(/[^0-9].*$/, '')) || 0, city: r.city, rating: r.rating ?? 'New', status: r.status }) },
              { l: 'Verify', c: 'ok', if: (r) => r.status !== 'Verified', fn: (r) => void verify(r, true) },
              { l: 'Remove verification', if: (r) => r.status === 'Verified', fn: (r) => void verify(r, false) },
            ]} />
        ) : (
          <CmsTable<Request> id="trq" name="requests" rows={data.requests} cols={rqCols} search={['id', 'client', 'workshop', 'garment']}
            filters={[{ k: 'status', l: 'Status' }, { k: 'garment', l: 'Garment' }, { k: 'workshop', l: 'Workshop' }]}
            actions={[{ l: 'Next step', if: (r) => r.status !== 'Done', fn: (r) => {
              void send<{ status: string }>(`/api/admin/cms/tailor-requests/${r.id}/next`, 'POST', {}).then((x) => {
                toast(x.error ?? `${r.garment} is now ${x.value?.status === 'in_progress' ? 'In progress' : x.value?.status === 'quoted' ? 'Quoted' : 'Done'}`);
                if (x.error === null) reload();
              });
            } }]} />
        )}
      </div>
    </>
  );
}
