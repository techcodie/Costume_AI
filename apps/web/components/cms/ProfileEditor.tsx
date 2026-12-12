'use client';

/**
 * A FREELANCER'S PROFILE, CORRECTED IN ONE PLACE (sir, 13 December 2026: "while we edit any product we click on edit,
 * if we have side bar open as profile card, as when we do changes, it should be seen on live preview").
 *
 * The profile is the freelancer's own, published to the Community. At the drawer's top, the Community's own card
 * (components/CommunityStudio.tsx `CommunityCard`), drawn from what is typed here, so the preview is the card studios
 * see and not a likeness of it. Then what the card says that a freelancer would want corrected, saved by one Save
 * to the freelancer's profile and its published copy together (PUT /api/admin/cms/freelancers/:id, 0203), so their
 * next publish keeps the change. Verification and visibility stay what they were: each acts at once, on its own
 * button (PATCH, 0170). Last, their latest applications, found by who sent them and not by a name.
 *
 * Works and applications are keyed by their ids; every field is one input whose identity never depends on what is typed.
 */
import { useState } from 'react';

import { CATEGORIES, CommunityCard, type Shown } from '../CommunityStudio';
import { send, useRead } from './api';
import { Btn, Chip, Empty, Kv } from './bits';
import { cx, dS } from './format';
import { Drawer, useLayer } from './layer';

type Category = Shown['category'];

export interface EditedProfile {
  id: string; publicId: string | null; name: string; role: string; category: Category; city: string | null; caption: string | null;
  years: number | null; rateText: string | null; ratePer: string | null; available: boolean; instagram: string | null; tags: string[];
  isSample: boolean; emailVerified: boolean; contactPhone: string | null; verified: 'Pending' | 'Verified'; status: 'Not published' | 'Hidden' | 'Live';
  rating: { average: number; count: number } | null;
  /** The works the Community shows, by short-lived links. */
  works: { id: string; title: string; tag: string | null; url: string | null }[];
  /** Their latest applications to studios' requirements, newest first. */
  applications: { id: string; gig: string; org: string; status: string }[];
  joined: string;
}

const text = (typed: string): string | null => (typed.trim() === '' ? null : typed.trim());

export function ProfileEditor({ id, onDone, changed }: {
  /** The freelancer's profile id, as the Profiles table lists it. */
  id: string;
  /** Told what to say once the profile is saved; the page reloads its rows. */
  onDone: (message: string) => void;
  /** Verification or visibility changed: the page reloads its rows and the drawer stays open. */
  changed: () => void;
}): React.ReactElement {
  const [load] = useRead<EditedProfile>(`/api/admin/cms/freelancers/${encodeURIComponent(id)}`);
  if (load.state !== 'ok') {
    return (
      <Drawer title="Edit profile" testId="profile-editor" sub="The Community card as studios see it">
        {load.state === 'loading' ? <p className={cx('sub')} aria-busy="true">Reading the profile…</p> : <Empty>{load.error}</Empty>}
      </Drawer>
    );
  }
  return <ProfileForm key={load.value.id} p={load.value} onDone={onDone} changed={changed} />;
}

function ProfileForm({ p, onDone, changed }: { p: EditedProfile; onDone: (message: string) => void; changed: () => void }): React.ReactElement {
  const { close, toast } = useLayer();
  const [name, setName] = useState(p.name);
  const [role, setRole] = useState(p.role);
  const [category, setCategory] = useState<Category>(p.category);
  const [caption, setCaption] = useState(p.caption ?? '');
  const [city, setCity] = useState(p.city ?? '');
  const [years, setYears] = useState(p.years === null ? '' : String(p.years));
  const [rateText, setRateText] = useState(p.rateText ?? '');
  const [ratePer, setRatePer] = useState(p.ratePer ?? '');
  const [available, setAvailable] = useState(p.available);
  // Verification and visibility act at once, so the drawer keeps what they now are.
  const [verified, setVerified] = useState(p.verified);
  const [status, setStatus] = useState(p.status);
  const [busy, setBusy] = useState(false);

  const yearsTyped = years.trim() === '' ? null : Number(years);
  const preview: Shown = {
    id: p.publicId ?? p.id, name: name.trim() === '' ? 'Their name' : name.trim(), role: role.trim() === '' ? 'What they do' : role.trim(), category,
    city: text(city), caption: text(caption), bio: null,
    years: yearsTyped !== null && Number.isInteger(yearsTyped) && yearsTyped >= 0 ? yearsTyped : null,
    rateText: text(rateText), ratePer: text(ratePer), instagram: p.instagram, tags: p.tags, tools: [], skills: [], jobs: [], education: [], awards: [],
    testimonials: [], services: [], available, replyTime: null, nextFree: null, languages: null, showreelId: null, behindId: null,
    isSample: p.isSample, mine: false, emailVerified: p.emailVerified, contact: p.contactPhone === null ? null : { phone: p.contactPhone, email: null },
    portraitUrl: null, works: p.works, rating: p.rating, reviews: [], canReview: false,
  };

  const save = async (): Promise<void> => {
    if (name.trim() === '') { toast('Add their name'); return; }
    setBusy(true);
    const body = {
      name: name.trim(), role: role.trim(), category, caption, city, years: yearsTyped, rateText, ratePer, available,
    };
    const r = await send(`/api/admin/cms/freelancers/${encodeURIComponent(p.id)}`, 'PUT', body);
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    close();
    onDone(`Saved. ${p.name} sees the change in their own portfolio too.`);
  };
  const flip = async (patch: { verified: boolean } | { hidden: boolean }, said: string): Promise<void> => {
    const r = await send(`/api/admin/cms/freelancers/${encodeURIComponent(p.id)}`, 'PATCH', patch);
    toast(r.error ?? said);
    if (r.error !== null) return;
    if ('verified' in patch) setVerified(patch.verified ? 'Verified' : 'Pending');
    else setStatus(patch.hidden ? 'Hidden' : 'Live');
    changed();
  };

  return (
    <Drawer title="Edit profile" testId="profile-editor" sub={`${p.isSample ? 'Sample profile · ' : ''}${status} · the card is the Community card as studios see it`}
      foot={<>
        <Btn c="vi" onClick={() => void save()} disabled={busy} testId="profile-editor-save">Save</Btn>
        <Btn onClick={close}>Cancel</Btn>
      </>}>
      <div style={{ position: 'sticky', top: -16, zIndex: 2, background: '#fff', padding: '4px 0 12px' }}>
        {/* Drawn, not used: the preview takes no clicks and no focus. */}
        <div className="mtm cm" style={{ fontFamily: 'var(--font-sans)', maxWidth: 280, margin: '0 auto' }} inert data-testid="profile-editor-preview">
          <CommunityCard f={preview} saved={false} onOpen={() => undefined} onSave={() => undefined} onMessage={() => undefined} />
        </div>
      </div>

      <p className={cx('note')} data-testid="profile-editor-whose">
        {p.status === 'Not published'
          ? `You are editing ${p.name}'s own profile. They will see your change in their portfolio. It is not on the Community until they publish it.`
          : `You are editing ${p.name}'s own profile. They will see your change in their portfolio, and it stays when they publish it again.`}
      </p>

      <h4 className={cx('ch')} style={{ marginTop: 6 }}>On the card</h4>
      <div className={cx('g2')}>
        <div><label className={cx('fl')} htmlFor="pe-name">Name</label>
          <input id="pe-name" type="text" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className={cx('fl')} htmlFor="pe-role">What they do</label>
          <input id="pe-role" type="text" value={role} maxLength={80} placeholder="Costume Illustrator" onChange={(e) => setRole(e.target.value)} /></div>
        <div><label className={cx('fl')} htmlFor="pe-category">Craft</label>
          <select id="pe-category" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select></div>
        <div><label className={cx('fl')} htmlFor="pe-city">City</label>
          <input id="pe-city" type="text" value={city} maxLength={80} onChange={(e) => setCity(e.target.value)} /></div>
        <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="pe-caption">Caption</label>
          <input id="pe-caption" type="text" value={caption} maxLength={160} placeholder="The line under their name; their role shows when it is empty"
            onChange={(e) => setCaption(e.target.value)} /></div>
        <div><label className={cx('fl')} htmlFor="pe-years">Years of experience</label>
          <input id="pe-years" type="number" min={0} max={70} step={1} inputMode="numeric" value={years} placeholder="Not said" onChange={(e) => setYears(e.target.value)} /></div>
        <div><label className={cx('fl')} htmlFor="pe-available">Availability</label>
          <select id="pe-available" value={available ? 'yes' : 'no'} onChange={(e) => setAvailable(e.target.value === 'yes')}>
            <option value="yes">Available now</option>
            <option value="no">Busy</option>
          </select></div>
        <div><label className={cx('fl')} htmlFor="pe-rate">Rate, as they write it</label>
          <input id="pe-rate" type="text" value={rateText} maxLength={40} placeholder="₹8,000" onChange={(e) => setRateText(e.target.value)} /></div>
        <div><label className={cx('fl')} htmlFor="pe-per">Per</label>
          <input id="pe-per" type="text" value={ratePer} maxLength={40} placeholder="/ sketch" onChange={(e) => setRatePer(e.target.value)} /></div>
      </div>

      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Verification and visibility</h4>
      <p className={cx('sub')} style={{ marginBottom: 8 }}>These act at once, apart from Save.</p>
      <Kv a={[['Verification', <Chip key="v" t={verified} />], ['On the Community', <Chip key="s" t={status} />], ['Email', p.emailVerified ? 'Confirmed' : 'Not confirmed'],
        ['Rating', p.rating === null ? 'No reviews yet' : `${p.rating.average} ★ from ${p.rating.count} ${p.rating.count === 1 ? 'review' : 'reviews'}`], ['Joined', dS(p.joined)]]} />
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <Btn c={verified === 'Verified' ? 'g' : 'ok'} testId="profile-editor-verify"
          onClick={() => void flip({ verified: verified !== 'Verified' }, verified === 'Verified' ? 'Verification removed' : 'Verified')}>
          {verified === 'Verified' ? 'Remove verification' : 'Verify'}
        </Btn>
        {status === 'Not published' ? null : (
          <Btn c={status === 'Hidden' ? 'ok' : 'g'} testId="profile-editor-visibility"
            onClick={() => void flip({ hidden: status !== 'Hidden' }, status === 'Hidden' ? 'Shown on the Community' : 'Hidden from the Community')}>
            {status === 'Hidden' ? 'Show profile' : 'Hide profile'}
          </Btn>
        )}
      </div>

      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Recent applications</h4>
      {p.applications.length === 0 ? <Empty>No applications yet.</Empty> : (
        <div className={cx('lst')} data-testid="profile-editor-applications">
          {p.applications.map((a) => <div key={a.id} className={cx('li')} data-application={a.id}><div><b>{a.gig}</b><small>{a.org}</small></div><span className={cx('sp')} /><Chip t={a.status} /></div>)}
        </div>
      )}
    </Drawer>
  );
}
