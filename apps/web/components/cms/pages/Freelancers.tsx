'use client';

/**
 * SIR'S FREELANCERS AND GIGS (VIEWS.freelancers, flDrawer): Profiles (the
 * Community's portfolios), Requirements (posted leads) and Applications, read
 * now. Rate, experience and availability are the freelancer's own words, as
 * the Community shows them; the rating is the average of real reviews and
 * says so when there are none. "Verified" here is an admin's verification,
 * apart from the email check the Community already shows. The Edit card
 * button waits for the card editor (docs/cms.md).
 */
import { useMemo, useState } from 'react';

import { send, useRead } from '../api';
import { Btn, Chip, Empty, Kv, Mini, Nm, Tabs } from '../bits';
import { CmsTable, type Col } from '../CmsTable';
import { ago, cx, dS, fmt } from '../format';
import { Drawer, useLayer } from '../layer';
import { useEditCard } from '../EditCard';

interface Profile {
  id: string; name: string; role: string; category: string; city: string; rate: string; ratePer: string | null; exp: number | null; avail: string;
  rating: number | null; reviews: number; done: number; verified: string; emailVerified: boolean; status: string; publicId: string | null; sample: boolean; joined: string;
}
interface Gig { id: string; leadId: string; title: string; org: string; role: string; city: string; pay: string; apps: number; posted: string; status: string }
interface App { id: string; who: string; role: string; gig: string; org: string; via: string; at: string; status: string }

const rating = (p: Profile): string => (p.rating === null ? 'No reviews' : `${p.rating} ★`);

function ProfileDrawer({ p, apps, changed }: { p: Profile; apps: App[]; changed: () => void }): React.ReactElement {
  const { close, toast } = useLayer();
  const set = async (body: Record<string, unknown>, msg: string): Promise<void> => {
    const r = await send(`/api/admin/cms/freelancers/${p.id}`, 'PATCH', body);
    toast(r.error ?? msg);
    if (r.error === null) { changed(); close(); }
  };
  const mine = apps.filter((a) => a.who === p.name).slice(0, 5);
  return (
    <Drawer title={p.name} sub={`${p.role} · ${p.city || 'City not given'}`}
      foot={<>
        {p.publicId !== null ? <Btn c={p.status === 'Hidden' ? 'ok' : 'g'} onClick={() => void set({ hidden: p.status !== 'Hidden' }, 'Updated')}>{p.status === 'Hidden' ? 'Show profile' : 'Hide profile'}</Btn> : null}
        <Btn c={p.verified === 'Verified' ? 'g' : 'ok'} onClick={() => void set({ verified: p.verified !== 'Verified' }, p.verified === 'Verified' ? 'Verification removed' : 'Verified')}>{p.verified === 'Verified' ? 'Remove verification' : 'Verify'}</Btn>
      </>}>
      <Mini a={[['Rating', rating(p)], ['Jobs done', p.done], ['Reviews', p.reviews]]} />
      <Kv a={[['Rate', p.rate ? `${p.rate}${p.ratePer ? ` / ${p.ratePer}` : ''}` : '-'], ['Experience', p.exp === null ? '-' : `${p.exp} years`], ['Availability', p.avail],
        ['Verification', <Chip key="v" t={p.verified} />], ['Status', <Chip key="s" t={p.status} />], ['Email', p.emailVerified ? 'Confirmed' : 'Not confirmed'],
        ['Joined', dS(p.joined)], ['City', p.city || '-']]} />
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Recent applications</h4>
      {mine.length === 0 ? <Empty>No applications yet.</Empty> : (
        <div className={cx('lst')}>{mine.map((a) => <div key={a.id} className={cx('li')}><div><b>{a.gig}</b><small>{a.org}</small></div><span className={cx('sp')} /><Chip t={a.status} /></div>)}</div>
      )}
    </Drawer>
  );
}

export function FreelancersPage(): React.ReactElement {
  const editCard = useEditCard('fl');
  const { open, toast } = useLayer();
  const [tab, setTab] = useState('p');
  const [load, reload] = useRead<{ profiles: Profile[]; gigs: Gig[]; apps: App[] }>('/api/admin/cms/freelancers');
  const data = useMemo(() => (load.state === 'ok' ? load.value : { profiles: [], gigs: [], apps: [] }), [load]);
  const now = Date.now();
  const act = async (path: string, body: Record<string, unknown>, msg: string): Promise<void> => {
    const r = await send(path, 'POST', body);
    toast(r.error ?? msg);
    if (r.error === null) reload();
  };
  const show = (p: Profile): void => open(<ProfileDrawer p={p} apps={data.apps} changed={reload} />);

  const profileCols: Col<Profile>[] = [
    { k: 'name', l: 'Freelancer', f: (r) => <Nm n={r.name} s={r.sample ? 'Sample profile' : r.category} /> },
    { k: 'role', l: 'Role', f: (r) => <Chip t={r.role} tone="v" /> }, { k: 'city', l: 'City' },
    { k: 'rate', l: 'Rate', a: 'right', f: (r) => (r.rate ? `${r.rate}${r.ratePer ? ` / ${r.ratePer}` : ''}` : '-') },
    { k: 'exp', l: 'Exp', a: 'right', f: (r) => (r.exp === null ? '-' : `${r.exp} y`) },
    { k: 'rating', l: 'Rating', a: 'right', f: rating, v: (r) => r.rating ?? -1 },
    { k: 'done', l: 'Jobs', a: 'right' }, { k: 'avail', l: 'Available' },
    { k: 'verified', l: 'Verified', f: (r) => <Chip t={r.verified} /> }, { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  const gigCols: Col<Gig>[] = [
    { k: 'title', l: 'Requirement', f: (r) => <Nm n={r.title} s={r.org} /> }, { k: 'role', l: 'Role' }, { k: 'city', l: 'City' },
    { k: 'pay', l: 'Pay', f: (r) => r.pay || '-' }, { k: 'apps', l: 'Applicants', a: 'right' },
    { k: 'posted', l: 'Posted', f: (r) => ago(r.posted, now), v: (r) => Date.parse(r.posted) },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  const appCols: Col<App>[] = [
    { k: 'who', l: 'Applicant', f: (r) => <Nm n={r.who} s={r.role} /> }, { k: 'gig', l: 'Requirement', f: (r) => <Nm n={r.gig} s={r.org} /> },
    { k: 'via', l: 'Via' }, { k: 'at', l: 'When', f: (r) => ago(r.at, now), v: (r) => Date.parse(r.at) },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];

  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  return (
    <div className={cx('card')} data-card>
      <Tabs tabs={[{ k: 'p', l: 'Profiles', n: fmt(data.profiles.length) }, { k: 'g', l: 'Requirements', n: fmt(data.gigs.length) }, { k: 'a', l: 'Applications', n: fmt(data.apps.length) }]} cur={tab} onPick={setTab} />
      {tab === 'p' ? (
        <CmsTable<Profile> id="fl" name="freelancers" rows={data.profiles} cols={profileCols} search={['name', 'role', 'city', 'id']}
          filters={[{ k: 'role', l: 'Role' }, { k: 'status', l: 'Status' }, { k: 'verified', l: 'Verified' }, { k: 'city', l: 'City' }, { k: 'avail', l: 'Availability' }]}
          onRow={show} actions={[{ l: 'View', i: 'eye', ico: true, fn: show },
            { l: 'Edit card', i: 'pen', ico: true, fn: (r) => editCard({ id: r.id, name: r.name, role: r.role, city: r.city, rate: Number(r.rate.replace(/[^0-9]/g, '')) || 0, exp: r.exp ?? 0, avail: r.avail, status: r.status, verified: r.verified, rating: r.rating ?? 'New', done: r.done }) }]} />
      ) : null}
      {tab === 'g' ? (
        <CmsTable<Gig> id="gg" name="requirements" rows={data.gigs} cols={gigCols} search={['title', 'org', 'role', 'id']}
          filters={[{ k: 'status', l: 'Status' }, { k: 'role', l: 'Role' }, { k: 'city', l: 'City' }, { k: 'org', l: 'House' }]}
          actions={[
            { l: 'Flag', i: 'flag', if: (r) => r.status === 'Open', fn: (r) => void act(`/api/admin/cms/gigs/${r.id}`, { state: 'Flagged' }, 'Flagged') },
            { l: 'Close', c: 'no', if: (r) => r.status === 'Open' || r.status === 'Flagged', fn: (r) => void act(`/api/admin/cms/gigs/${r.id}`, { state: 'Closed' }, 'Closed') },
            { l: 'Reopen', c: 'ok', if: (r) => r.status === 'Closed' || r.status === 'Flagged', fn: (r) => void act(`/api/admin/cms/gigs/${r.id}`, { state: 'Open' }, 'Reopened') },
          ]} />
      ) : null}
      {tab === 'a' ? (
        <CmsTable<App> id="ap2" name="applications" rows={data.apps} cols={appCols} search={['who', 'gig', 'org', 'id']}
          filters={[{ k: 'status', l: 'Status' }, { k: 'via', l: 'Sent via' }, { k: 'role', l: 'Role' }]}
          actions={[
            { l: 'Shortlist', if: (r) => r.status === 'New', fn: (r) => void act(`/api/admin/cms/applications/${r.id}`, { state: 'Shortlisted' }, 'Shortlisted') },
            { l: 'Hire', c: 'ok', if: (r) => r.status !== 'Hired' && r.status !== 'Rejected', fn: (r) => void act(`/api/admin/cms/applications/${r.id}`, { state: 'Hired' }, 'Marked hired') },
          ]} />
      ) : null}
    </div>
  );
}
