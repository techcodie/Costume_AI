'use client';

/**
 * SIR'S PRODUCTION HOUSES (VIEWS.houses, houseDrawer): every organisation
 * whose owner signed up as a production house, with its scale read now —
 * productions, characters, open requirements for freelancers, team, plan,
 * storage. Type, founding year and the verified mark are an admin's to set;
 * until then the year prints as a dash. Suspending a house makes its studio
 * read-only (0133), and asks for the reason.
 */
import { useMemo } from 'react';

import { send, useRead } from '../api';
import { Btn, Chip, Empty, Kv, Mini, Nm } from '../bits';
import { CmsTable, type Col } from '../CmsTable';
import { useCms } from '../CmsShell';
import { Kpi } from '../charts';
import { cx, dS, fmt, gb, mbOf, sum } from '../format';
import { ConfirmBox, Drawer, FormModal, useLayer } from '../layer';
import { MessageForm } from './Users';

const TYPES = ['Production house', 'Studio', 'Ad agency', 'OTT originals'] as const;
const STAGE: Record<string, string> = { development: 'Planning', pre_production: 'Pre-production', shooting: 'Shooting', post: 'Post', wrapped: 'Wrapped' };

export interface House {
  id: string; name: string; ownerId: string; contact: string; email: string; phone: string | null; type: string; city: string; since: number | null;
  verified: string; projects: number; chars: number; openGigs: number; team: number; plan: string; status: string; bytes: number; joined: string;
}
interface HouseDetail { projects: { id: string; title: string; type: string; chars: number; stage: string }[]; gigs: { id: string; title: string; pay: string; status: string; apps: number }[] }

export function HouseDrawer({ h, changed }: { h: House; changed: () => void }): React.ReactElement {
  const { open, close, toast } = useLayer();
  const [load] = useRead<HouseDetail>(`/api/admin/cms/houses/${h.id}`);
  const set = async (body: Record<string, unknown>, msg: string): Promise<void> => {
    const r = await send(`/api/admin/cms/houses/${h.id}`, 'PATCH', body);
    toast(r.error ?? msg);
    if (r.error === null) { changed(); close(); }
  };
  return (
    <Drawer title={h.name} sub={`${h.type} · ${h.city || 'City not given'}`} testId="cms-house-drawer"
      foot={<>
        <Btn c={h.verified === 'Verified' ? 'g' : 'ok'} onClick={() => void set({ verified: h.verified !== 'Verified' }, 'Updated')}>{h.verified === 'Verified' ? 'Remove verification' : 'Verify house'}</Btn>
        {h.status === 'Suspended'
          ? <Btn c="ok" onClick={() => { void send(`/api/admin/cms/houses/${h.id}/activate`, 'POST', {}).then((r) => { toast(r.error ?? 'Updated'); if (r.error === null) { changed(); close(); } }); }}>Reactivate</Btn>
          : <Btn c="no" onClick={() => open(<ConfirmBox msg={`Suspend ${h.name}? Its studio becomes read-only for every member.`} label="Suspend" reason
              onYes={async (reason) => { const r = await send(`/api/admin/cms/houses/${h.id}/suspend`, 'POST', { reason }); if (r.error !== null) return r.error; toast('Updated'); changed(); return null; }} />)}>Suspend</Btn>}
        <Btn i="pen" onClick={() => open(<FormModal title="Edit house" sub={h.name} fields={[{ k: 'type', l: 'Type', t: 'select', o: TYPES, half: true }, { k: 'founded', l: 'Since (year founded)', t: 'number', half: true }]}
          vals={{ type: h.type, founded: h.since ?? 0 }}
          save={async (o) => { const f = Number(o['founded']); const r = await send(`/api/admin/cms/houses/${h.id}`, 'PATCH', { type: o['type'], ...(f > 0 ? { founded: f } : {}) }); if (r.error !== null) return r.error; toast('Saved'); changed(); return null; }} />)}>Edit</Btn>
        <Btn i="mail" onClick={() => open(<MessageForm ids={[h.ownerId]} label={h.contact} />)}>Message</Btn>
      </>}>
      <Mini a={[['Projects', h.projects], ['Characters', fmt(h.chars)], ['Open gigs', h.openGigs]]} />
      <Kv a={[['Contact', h.contact], ['Since', h.since ?? '-'], ['Plan', <Chip key="p" t={h.plan} />], ['Status', <Chip key="s" t={h.status} />],
        ['Verification', <Chip key="v" t={h.verified} />], ['Team size', h.team], ['Storage', gb(mbOf(h.bytes))], ['Joined', dS(h.joined)]]} />
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Projects</h4>
      {load.state !== 'ok' ? <Empty>{load.state === 'refused' ? load.error : 'Reading…'}</Empty> : load.value.projects.length === 0 ? <Empty>No productions yet.</Empty> : (
        <div className={cx('lst')}>{load.value.projects.map((p) => <div key={p.id} className={cx('li')}><div><b>{p.title}</b><small>{p.type} · {p.chars} characters · {STAGE[p.stage] ?? p.stage}</small></div></div>)}</div>
      )}
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Requirements posted</h4>
      {load.state === 'ok' && load.value.gigs.length > 0 ? (
        <div className={cx('lst')}>{load.value.gigs.map((g) => <div key={g.id} className={cx('li')}><div><b>{g.title}</b><small>{g.pay || 'Pay not given'} · {g.apps} applicants</small></div><span className={cx('sp')} /><Chip t={g.status === 'open' ? 'Open' : g.status === 'filled' ? 'Filled' : 'Closed'} /></div>)}</div>
      ) : <Empty>No requirements posted.</Empty>}
    </Drawer>
  );
}

export function HousesPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [load, reload] = useRead<{ houses: House[] }>('/api/admin/cms/houses');
  const rows = useMemo(() => (load.state === 'ok' ? load.value.houses : []), [load]);
  const changed = (): void => { reload(); refreshCounts(); };
  const show = (h: House): void => open(<HouseDrawer h={h} changed={changed} />);
  const cols: Col<House>[] = [
    { k: 'name', l: 'Production house', f: (r) => <Nm n={r.name} s={r.contact} /> },
    { k: 'type', l: 'Type' }, { k: 'city', l: 'City' },
    { k: 'verified', l: 'Verified', f: (r) => <Chip t={r.verified} /> },
    { k: 'projects', l: 'Projects', a: 'right' }, { k: 'chars', l: 'Characters', a: 'right', f: (r) => fmt(r.chars) },
    { k: 'openGigs', l: 'Open gigs', a: 'right' }, { k: 'team', l: 'Team', a: 'right' },
    { k: 'plan', l: 'Plan', f: (r) => <Chip t={r.plan} /> }, { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
    { k: 'bytes', l: 'Storage', a: 'right', f: (r) => gb(mbOf(r.bytes)) },
  ];
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  return (
    <>
      <div className={cx('bento')}>
        <div className={cx('c3')}><Kpi l="Production houses" v={fmt(rows.length)} d={`${rows.filter((h) => h.verified === 'Verified').length} verified`} k="#e0527a" ico="building" testId="kpi-houses" /></div>
        <div className={cx('c3')}><Kpi l="Projects running" v={fmt(sum(rows, (h) => h.projects))} d="across all houses" k="#8b6cf0" ico="film" /></div>
        <div className={cx('c3')}><Kpi l="Characters" v={fmt(sum(rows, (h) => h.chars))} d="planned" k="#d98a1d" ico="users" /></div>
        <div className={cx('c3')}><Kpi l="Open requirements" v={fmt(sum(rows, (h) => h.openGigs))} d="for freelancers" k="#1f9a7b" ico="briefcase" /></div>
      </div>
      <div className={cx('card')} data-card style={{ marginTop: 14 }}>
        <CmsTable<House> id="houses" name="houses" rows={rows} cols={cols} search={['name', 'contact', 'city', 'id']}
          filters={[{ k: 'type', l: 'Type' }, { k: 'verified', l: 'Verification' }, { k: 'plan', l: 'Plan' }, { k: 'status', l: 'Status' }, { k: 'city', l: 'City' }]}
          add="Add production house"
          onAdd={() => open(<FormModal title="Add production house" sub="Create a house profile, and an account for its contact person"
            fields={[{ k: 'name', l: 'Name', half: true }, { k: 'contact', l: 'Contact person', half: true }, { k: 'email', l: 'Contact email', t: 'email', half: true },
              { k: 'type', l: 'Type', t: 'select', o: TYPES, half: true }, { k: 'city', l: 'City', half: true }]}
            save={async (o) => {
              if (String(o['name'] ?? '').trim() === '') return 'Name is needed';
              const r = await send('/api/admin/cms/houses', 'POST', { name: o['name'], contact: o['contact'], email: o['email'], type: o['type'], city: o['city'] });
              if (r.error !== null) return r.error;
              toast('House added. Its contact gets an email to choose a password'); changed();
              return null;
            }} />)}
          onRow={show} actions={[{ l: 'View', i: 'eye', ico: true, fn: show }]} />
      </div>
    </>
  );
}
