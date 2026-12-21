'use client';

/**
 * SIR'S 14 DECEMBER INFLUENCERS (his Influencers group: `VIEWS.infl`, `inscr`, `incp`, `incv`; 0212,
 * routes/cms-influencers.ts). His file defines each page twice: Coming soon cards first, then the full pages, which
 * replace them in what a browser renders. These are the full pages.
 *
 * Where this departs from his file, and why (docs/cms.md, question 21):
 *   - Creators do not register themselves yet: the team adds each one, with the campaign they applied to. Followers
 *     and engagement are what the team typed from the creator's own page; nothing here is counted by us.
 *   - Email really goes (the mail outbox, and Messaging). WhatsApp has no provider: each WhatsApp message is recorded
 *     in Messaging as not connected, and the send says so. His "Open WhatsApp" link to a person's own chat is kept on
 *     their profile.
 *   - Checkout does not take a coupon yet, so no order carries one. Conversions and commission are computed only from
 *     orders that carried one of these codes; until checkout takes one, the page is empty and says why.
 *   - A conversion's status is its order's: it is confirmed or refunded on Orders and payments, not here.
 *   - A script is plain text: paragraphs are blank lines. His rich-text toolbar is not here.
 */
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { getJson, send, useRead } from '../api';
import { Btn, Empty, Note } from '../bits';
import { useCms } from '../CmsShell';
import { CmsTable } from '../CmsTable';
import { uploadCmsImage } from '../content';
import { cx, dS, fmt, inr, sum } from '../format';
import { ConfirmBox, Modal, useLayer } from '../layer';
import { hrefOf } from '../nav';

/* ── what the API answers ── */

interface Channel { platform: string; handle: string; followers: number; er: number }
export interface Influencer {
  id: string; ref: string; name: string; email: string; phone: string | null; city: string | null; country: string | null;
  niche: string | null; payout: string | null; verified: boolean; joined: string; channels: Channel[]; followers: number; er: number | null;
  applied: { campaign: string; rate: number | null; status: 'pending' | 'approved' | 'declined'; at: string } | null;
  briefs: { subject: string; scripts: string; pay: string; at: string }[];
}
interface Brief { id: string; at: string; subject: string; scripts: string; count: number; pay: string; sample: string }
interface Script { id: string; title: string; campaign: string | null; format: string; postBy: string | null; body: string;
  images: { sha: string; caption: string; url: string | null }[]; updated: string; status: 'Ready' | 'Placeholder'; sent: number }
interface Coupon { id: string; code: string; name: string; kind: 'pct' | 'flat'; value: number; min: number; limit: number; scope: string;
  comm: number; personal: boolean; paused: boolean; start: string; end: string; status: 'Active' | 'Scheduled' | 'Expired' | 'Paused';
  people: { id: string; name: string; code: string }[]; used: number }
interface Conversion { id: string; ref: string; at: string; couponId: string; coupon: string; influencerId: string | null; influencer: string | null;
  item: string | null; gross: number; disc: number; net: number; comm: number; status: 'Confirmed' | 'Pending' | 'Refunded' }
interface Payout { id: string; name: string; email: string; payout: string | null; earned: number; pending: number; paid: number; due: number }

/* ── his vocabulary ── */

const PLATFORMS = ['Instagram', 'YouTube', 'Facebook', 'X', 'Pinterest'] as const;
const PLATFORM_COLOUR: Record<string, string> = { Instagram: '#d0457a', YouTube: '#d6322b', Facebook: '#2f6fdc', X: '#222222', Pinterest: '#c8232c' };
const NICHES = ['Fashion', 'Costume history', 'Styling', 'Bridal and ethnic', 'Streetwear', 'Behind the scenes', 'Thrift and upcycling', 'Film and OTT'];
const PAYOUTS = ['UPI', 'Bank transfer', 'PayPal', 'Wise'];
const FORMATS = ['Instagram reel', 'YouTube video', 'Story set', 'Static post', 'Blog or article'];
const SCOPES = ['All purchases', 'Pro plan', 'Studio plan', 'Shop', 'Design Studio', 'Made to measure'];
const TERMS = ['50% in advance, 50% after posting', 'Full payment after posting', 'Net 15 after posting', 'Net 30 after posting'];
const CURRENCIES = ['INR', 'USD', 'AED', 'GBP'];
const STATUS_WORD = { pending: 'Waiting', approved: 'Approved', declined: 'Declined' } as const;
const DEFAULT_SUBJECT = 'Creator brief from Costume AI Studio';
const DEFAULT_MESSAGE = 'We liked your work and would love to have you create content for Costume AI Studio. Our script and reference pictures are below, with the payout options we can offer.';
const WHATSAPP_NOTE = 'WhatsApp is not connected yet: each WhatsApp message is recorded in Messaging as waiting for a provider, and only the email goes.';

/** His follower figures: 8.4K, 1.2M. */
const kOf = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K` : String(n));
const tierOf = (er: number): string => (er >= 6 ? '#1f9a52' : er >= 3.5 ? '#2f7de1' : '#c98a1d');
const when = (iso: string): string => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const couponWords = (c: { kind: 'pct' | 'flat'; value: number; min: number }): string =>
  `${c.kind === 'pct' ? `${c.value}% off` : `${inr(c.value)} off`}${c.min > 0 ? ` on orders above ${inr(c.min)}` : ''}`;
const plural = (n: number, one: string, many = `${one}s`): string => `${fmt(n)} ${n === 1 ? one : many}`;

function Seg<T extends string>({ tabs, cur, onPick, id }: { tabs: [T, string][]; cur: T; onPick: (t: T) => void; id: string }): React.ReactElement {
  return (
    <div className={cx('seg')} style={{ marginBottom: 12 }} role="tablist">
      {tabs.map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={cur === k} className={cur === k ? cx('on') : ''} onClick={() => onPick(k)} data-testid={`${id}-tab-${k}`}>{l}</button>
      ))}
    </div>
  );
}

function Channels({ list }: { list: Channel[] }): React.ReactElement {
  return (
    <div className={cx('ifch')}>
      {list.map((c) => (
        <div key={c.platform}><i style={{ background: PLATFORM_COLOUR[c.platform] ?? '#555' }}>{c.platform[0]}</i>
          <span>{c.platform} <em>{c.handle}</em></span><b>{kOf(c.followers)}</b><small>{c.er}%</small></div>
      ))}
    </div>
  );
}

/* ════════════════════════ the influencer form ════════════════════════ */

function InfluencerForm({ x, done }: { x: Influencer | null; done: (name: string) => void }): React.ReactElement {
  const { close, settle, toast } = useLayer();
  const [v, setV] = useState({
    name: x?.name ?? '', email: x?.email ?? '', phone: x?.phone ?? '', city: x?.city ?? '', country: x?.country ?? '',
    niche: x?.niche ?? '', payout: x?.payout ?? '', verified: x?.verified ?? false,
    campaign: x?.applied?.campaign ?? '', rate: x?.applied?.rate === null || x?.applied?.rate === undefined ? '' : String(x.applied.rate),
  });
  // A row id minted here, never stored: the key of a channel row must not be anything the person is typing.
  const [chs, setChs] = useState(() => (x?.channels ?? []).map((c, i) => ({ rid: i, platform: c.platform, handle: c.handle, followers: String(c.followers), er: String(c.er) })));
  const [next, setNext] = useState(chs.length);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, val: string | boolean): void => setV((o) => ({ ...o, [k]: val }));
  const setCh = (rid: number, k: 'platform' | 'handle' | 'followers' | 'er', val: string): void => setChs((a) => a.map((c) => (c.rid === rid ? { ...c, [k]: val } : c)));
  const free = PLATFORMS.filter((p) => !chs.some((c) => c.platform === p));
  const save = async (): Promise<void> => {
    setBusy(true);
    const finish = settle();
    const body = {
      name: v.name, email: v.email, phone: v.phone, city: v.city, country: v.country, niche: v.niche, payout: v.payout, verified: v.verified,
      channels: chs.map((c) => ({ platform: c.platform, handle: c.handle, followers: Number(c.followers), er: Number(c.er) })),
      application: v.campaign.trim() === '' ? null : { campaign: v.campaign, rate: v.rate.trim() === '' ? null : Number(v.rate) },
    };
    const r = await send(x === null ? '/api/admin/cms/influencers' : `/api/admin/cms/influencers/${x.id}`, x === null ? 'POST' : 'PUT', body);
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    finish();
    done(v.name.trim());
  };
  const field = (k: 'name' | 'email' | 'phone' | 'city' | 'country' | 'campaign' | 'rate', l: string, type = 'text', ph = ''): React.ReactElement => (
    <div><label className={cx('fl')} htmlFor={`infl-f-${k}`}>{l}</label>
      <input id={`infl-f-${k}`} type={type} value={v[k]} placeholder={ph} onChange={(e) => set(k, e.target.value)} /></div>
  );
  return (
    <Modal title={x === null ? 'Add influencer' : `Edit ${x.name}`} sub="Followers and engagement as they show on the creator's own page." testId="infl-form"
      foot={<><Btn onClick={close}>Cancel</Btn><Btn c="vi" onClick={() => void save()} disabled={busy} testId="infl-form-save">Save</Btn></>}>
      <div className={cx('g2')}>
        {field('name', 'Name')}{field('email', 'Email', 'email')}{field('phone', 'Phone (optional)', 'tel', '+91 98200 00000')}
        <div><label className={cx('fl')} htmlFor="infl-f-niche">Niche</label>
          <select id="infl-f-niche" value={v.niche} onChange={(e) => set('niche', e.target.value)}><option value="">Not given</option>{NICHES.map((n) => <option key={n}>{n}</option>)}</select></div>
        {field('city', 'City (optional)')}{field('country', 'Country (optional)')}
        <div><label className={cx('fl')} htmlFor="infl-f-payout">How they are paid</label>
          <select id="infl-f-payout" value={v.payout} onChange={(e) => set('payout', e.target.value)}><option value="">Not given</option>{PAYOUTS.map((n) => <option key={n}>{n}</option>)}</select></div>
        <div><label className={cx('row')} style={{ gap: 6, marginTop: 22, fontSize: 12.5, fontWeight: 600 }}>
          <input type="checkbox" checked={v.verified} onChange={(e) => set('verified', e.target.checked)} data-testid="infl-f-verified" /> Verified</label></div>
      </div>
      <h4 className={cx('ch')} style={{ marginTop: 12 }}>Channels</h4>
      {chs.map((c) => (
        <div key={c.rid} className={cx('row')} style={{ gap: 6, marginBottom: 6 }} data-channel={c.platform}>
          <select aria-label="Platform" value={c.platform} onChange={(e) => setCh(c.rid, 'platform', e.target.value)} style={{ flex: '0 0 120px' }}>
            {[c.platform, ...free].map((p) => <option key={p}>{p}</option>)}</select>
          <input aria-label={`${c.platform} handle`} value={c.handle} placeholder="@handle" onChange={(e) => setCh(c.rid, 'handle', e.target.value)} />
          <input aria-label={`${c.platform} followers`} type="number" min={0} value={c.followers} placeholder="Followers" onChange={(e) => setCh(c.rid, 'followers', e.target.value)} style={{ flex: '0 0 110px' }} />
          <input aria-label={`${c.platform} engagement`} type="number" min={0} max={100} step={0.1} value={c.er} placeholder="Eng. %" onChange={(e) => setCh(c.rid, 'er', e.target.value)} style={{ flex: '0 0 80px' }} />
          <Btn c="g sm" onClick={() => setChs((a) => a.filter((y) => y.rid !== c.rid))} title={`Remove ${c.platform}`}>Remove</Btn>
        </div>
      ))}
      {free.length > 0 ? <Btn c="g sm" testId="infl-f-add-channel" onClick={() => { const p = free[0]; if (p !== undefined) { setChs((a) => [...a, { rid: next, platform: p, handle: '', followers: '', er: '' }]); setNext(next + 1); } }}>+ Add a channel</Btn> : null}
      <h4 className={cx('ch')} style={{ marginTop: 12 }}>Applied to a campaign (optional)</h4>
      <div className={cx('g2')}>{field('campaign', 'Campaign', 'text', 'e.g. Festive lookbook reel')}{field('rate', 'Asking per post (₹)', 'number')}</div>
    </Modal>
  );
}

/* ════════════════════════ his Send ════════════════════════ */

interface PayState { fix: boolean; fixv: string; bon: boolean; bonv: string; bonT: string; bar: boolean; barv: string; aff: boolean; affv: string; code: string;
  cur: string; terms: string; dl: string; methods: string[] }

function SendBrief({ people: given, scripts: preset, all, done }: { people: Influencer[] | null; scripts: string[]; all: Influencer[]; done: () => void }): React.ReactElement {
  const { close, settle, toast } = useLayer();
  const [shownMail, setShownMail] = useState<{ to: string; subject: string; text: string } | null>(null);
  const [scriptsRead] = useRead<{ scripts: Script[] }>('/api/admin/cms/influencers/scripts');
  const [couponsRead] = useRead<{ coupons: Coupon[] }>('/api/admin/cms/coupons');
  const [picked, setPicked] = useState<Set<string>>(() => new Set(preset));
  const [who, setWho] = useState<Set<string>>(() => new Set((given ?? []).map((p) => p.id)));
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [email, setEmail] = useState(true);
  const [wa, setWa] = useState(false);
  const [coupon, setCoupon] = useState('');
  const intl = (given ?? []).some((p) => p.country !== null && p.country !== 'India');
  const [pay, setPay] = useState<PayState>({ fix: true, fixv: '8000', bon: false, bonv: '3000', bonT: '50K', bar: false, barv: '', aff: false, affv: '10', code: '',
    cur: intl ? 'USD' : 'INR', terms: TERMS[0] ?? '', dl: '', methods: ['UPI', 'Bank transfer'] });
  const [busy, setBusy] = useState(false);
  const setP = <K extends keyof PayState>(k: K, val: PayState[K]): void => setPay((o) => ({ ...o, [k]: val }));
  const toggle = (s: Set<string>, id: string): Set<string> => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; };
  const scripts = scriptsRead.state === 'ok' ? scriptsRead.value.scripts : [];
  const coupons = couponsRead.state === 'ok' ? couponsRead.value.coupons.filter((c) => c.status !== 'Expired') : [];
  const shown = given === null ? all.filter((x) => q.trim() === '' || `${x.name} ${x.ref} ${x.city ?? ''} ${x.channels.map((c) => c.handle).join(' ')}`.toLowerCase().includes(q.toLowerCase())) : [];
  const people = given ?? all.filter((x) => who.has(x.id));
  const body = (): Record<string, unknown> => ({
    scripts: [...picked], people: people.map((p) => p.id), subject, message, email, whatsapp: wa, coupon: coupon === '' ? null : coupon,
    pay: { fix: pay.fix, fixv: Number(pay.fixv), bon: pay.bon, bonv: Number(pay.bonv), bonT: pay.bonT, bar: pay.bar, barv: pay.barv, aff: pay.aff, affv: Number(pay.affv),
      code: pay.code, cur: pay.cur, terms: pay.terms, dl: pay.dl, methods: pay.methods },
  });
  const preview = async (): Promise<void> => {
    const r = await send<{ to: string; subject: string; text: string }>('/api/admin/cms/influencers/briefs/preview', 'POST', body());
    if (r.error !== null || r.value === null) { toast(r.error ?? 'The preview could not be made.'); return; }
    setShownMail(r.value);
  };
  const go = async (): Promise<void> => {
    setBusy(true);
    const finish = settle();
    const r = await send<{ sent: { queued: number; failed: number } }>('/api/admin/cms/influencers/briefs', 'POST', body());
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'Nothing was sent.'); return; }
    finish();
    const s = r.value.sent;
    toast(`Sent to ${plural(people.length, 'influencer')}: ${plural(s.queued, 'email')} queued${wa ? `; WhatsApp waits for a provider` : ''}`);
    done();
  };
  const head = given === null ? 'Send this script' : `Send scripts to ${plural(given.length, 'influencer')}`;
  const sub = given === null ? 'Pick who should get it' : `${given.slice(0, 4).map((p) => p.name).join(', ')}${given.length > 4 ? ` and ${given.length - 4} more` : ''}`;
  if (shownMail !== null) {
    // His Preview mail, in the same dialog, so Back returns to everything chosen.
    return (
      <Modal title="Preview of the mail" sub={`Sent to ${shownMail.to} · ${shownMail.subject}`} testId="infl-preview"
        foot={<><Btn onClick={() => setShownMail(null)} testId="infl-preview-back">Back</Btn>
          <Btn c="vi" i="send" onClick={() => void go()} disabled={busy || people.length === 0}>Send to {fmt(people.length)}</Btn></>}>
        <pre style={{ whiteSpace: 'pre-wrap', font: '13px/1.6 var(--cms-fb)', maxHeight: 420, overflow: 'auto', background: '#f3f1ec', borderRadius: 10, padding: 14 }} data-testid="infl-preview-text">{shownMail.text}</pre>
      </Modal>
    );
  }
  return (
    <Modal title={head} sub={sub} testId="infl-send"
      foot={<><Btn onClick={close}>Cancel</Btn><Btn onClick={() => void preview()} testId="infl-send-preview">Preview mail</Btn>
        <Btn c="vi" i="send" onClick={() => void go()} disabled={busy || people.length === 0} testId="infl-send-go">Send to {fmt(people.length)}</Btn></>}>
      {given === null ? (
        <div style={{ marginBottom: 10 }}>
          <label className={cx('fl')} htmlFor="infl-pick-q">Who gets it</label>
          <input id="infl-pick-q" placeholder="Search influencers" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className={cx('ifpick')} style={{ marginTop: 6 }}>
            {shown.map((x) => (
              <label key={x.id} data-pick={x.id}><input type="checkbox" checked={who.has(x.id)} onChange={() => setWho((s) => toggle(s, x.id))} aria-label={`Send to ${x.name}`} />
                <span><b>{x.name}</b> <small>{x.ref}{x.city === null ? '' : ` · ${x.city}`}</small></span></label>
            ))}
            {shown.length === 0 ? <small>Nobody matches.</small> : null}
          </div>
          <div className={cx('sub')} style={{ marginTop: 4 }}>{fmt(who.size)} selected</div>
        </div>
      ) : null}
      <div style={{ marginBottom: 10 }}><label className={cx('fl')}>Scripts to send</label>
        <div className={cx('ifpick')}>
          {scripts.map((s) => (
            <label key={s.id} data-pick-script={s.id}><input type="checkbox" checked={picked.has(s.id)} onChange={() => setPicked((p) => toggle(p, s.id))} aria-label={`Send ${s.title}`} />
              <span><b>{s.title}</b> <small>{[s.campaign, s.status, s.images.length > 0 ? `${s.images.length} pictures` : null].filter((y) => y !== null).join(' · ')}</small></span></label>
          ))}
          {scriptsRead.state === 'ok' && scripts.length === 0 ? <small>No scripts yet: write one on Influencer scripts.</small> : null}
          {scriptsRead.state === 'refused' ? <small>{scriptsRead.error}</small> : null}
        </div></div>
      <div className={cx('g2')}>
        <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="infl-send-subject">Subject</label>
          <input id="infl-send-subject" value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="infl-send-message">Message ({'{name}'} becomes their first name)</label>
          <textarea id="infl-send-message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} /></div>
        <div><label className={cx('fl')}>Send by</label>
          <div className={cx('mkcs')}>
            <label className={cx('row')} style={{ gap: 4, fontSize: 12.5 }}><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} data-testid="infl-send-email" /> Email</label>
            <label className={cx('row')} style={{ gap: 4, fontSize: 12.5 }}><input type="checkbox" checked={wa} onChange={(e) => setWa(e.target.checked)} data-testid="infl-send-wa" /> WhatsApp notification</label>
          </div></div>
        <div><label className={cx('fl')} htmlFor="infl-send-coupon">Attach a coupon</label>
          {couponsRead.state === 'refused' ? <small>Coupons are on Influencer coupons, which your access does not open.</small> : (
            <select id="infl-send-coupon" value={coupon} onChange={(e) => setCoupon(e.target.value)}>
              <option value="">No coupon</option>{coupons.map((c) => <option key={c.id} value={c.id}>{c.code} · {couponWords(c)}</option>)}</select>)}</div>
      </div>
      {wa ? <Note>{WHATSAPP_NOTE}</Note> : null}
      <div className={cx('mksec')} style={{ marginTop: 10 }}><h4>Payout options</h4>
        <div className={cx('ifpo')}>
          <label><input type="checkbox" checked={pay.fix} onChange={(e) => setP('fix', e.target.checked)} data-testid="infl-po-fix" /> Fixed fee per post</label>
          <input type="number" aria-label="Fixed fee" value={pay.fixv} onChange={(e) => setP('fixv', e.target.value)} /><span />
          <label><input type="checkbox" checked={pay.bon} onChange={(e) => setP('bon', e.target.checked)} /> Performance bonus</label>
          <input type="number" aria-label="Bonus" value={pay.bonv} onChange={(e) => setP('bonv', e.target.value)} />
          <span className={cx('sub')}>if a post crosses <select aria-label="Views" value={pay.bonT} onChange={(e) => setP('bonT', e.target.value)}>{['50K', '100K', '500K'].map((t) => <option key={t}>{t}</option>)}</select> views</span>
          <label><input type="checkbox" checked={pay.bar} onChange={(e) => setP('bar', e.target.checked)} /> Product barter</label>
          <input aria-label="Barter" value={pay.barv} placeholder="e.g. Garments worth ₹10,000" onChange={(e) => setP('barv', e.target.value)} /><span />
          <label><input type="checkbox" checked={pay.aff} onChange={(e) => setP('aff', e.target.checked)} data-testid="infl-po-aff" /> Affiliate commission</label>
          <input type="number" aria-label="Commission percent" value={pay.affv} onChange={(e) => setP('affv', e.target.value)} />
          <span className={cx('sub')}>% with code <input aria-label="Code" value={pay.code} placeholder={coupon === '' ? 'STYLE-NAME' : 'their coupon code'} onChange={(e) => setP('code', e.target.value)} style={{ width: 110 }} /></span>
        </div>
        <div className={cx('g2')} style={{ marginTop: 8 }}>
          <div><label className={cx('fl')} htmlFor="infl-po-cur">Currency</label>
            <select id="infl-po-cur" value={pay.cur} onChange={(e) => setP('cur', e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div><label className={cx('fl')} htmlFor="infl-po-terms">Payment terms</label>
            <select id="infl-po-terms" value={pay.terms} onChange={(e) => setP('terms', e.target.value)}>{TERMS.map((t) => <option key={t}>{t}</option>)}</select></div>
          <div><label className={cx('fl')} htmlFor="infl-po-dl">Post by</label>
            <input id="infl-po-dl" type="date" value={pay.dl} onChange={(e) => setP('dl', e.target.value)} /></div>
          <div><label className={cx('fl')}>Payout methods</label>
            <div className={cx('mkcs')}>{PAYOUTS.map((m) => (
              <label key={m} className={cx('row')} style={{ gap: 4, fontSize: 12 }}>
                <input type="checkbox" checked={pay.methods.includes(m)} onChange={(e) => setP('methods', e.target.checked ? [...pay.methods, m] : pay.methods.filter((y) => y !== m))} /> {m}</label>))}</div></div>
        </div>
      </div>
    </Modal>
  );
}

/* ════════════════════════ Registered influencers ════════════════════════ */

type InflTab = 'applied' | 'all' | 'briefs';

export function InfluencersPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [read, reload] = useRead<{ influencers: Influencer[]; briefs: Brief[] }>('/api/admin/cms/influencers');
  const [tab, setTab] = useState<InflTab>('applied');
  const [f, setF] = useState({ q: '', country: '', city: '', plat: '', niche: '', fol: '', er: '', sort: 'followers' });
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [preset, setPreset] = useState<string[]>([]);
  // His "Send to influencers" on a script lands here with that script ticked.
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get('script');
    if (s !== null && /^[0-9a-f-]{36}$/i.test(s)) { setPreset([s]); setTab('all'); toast('Pick who should get this script, then press Send'); }
    // Once, on arrival: the script in the address is the one his Send to influencers chose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (read.state !== 'ok') return <div className={cx('card')}>{read.state === 'loading' ? <Empty>Loading…</Empty> : <Note>{read.error}</Note>}</div>;
  const all = read.value.influencers;
  const briefs = read.value.briefs;
  const after = (): void => { reload(); refreshCounts(); };
  const FOL: Record<string, number> = { '10K': 1e4, '50K': 5e4, '100K': 1e5, '500K': 5e5 };
  const countries = [...new Set(all.map((x) => x.country).filter((c): c is string => c !== null))].sort();
  const cities = [...new Set(all.filter((x) => f.country === '' || x.country === f.country).map((x) => x.city).filter((c): c is string => c !== null))].sort();
  const q = f.q.toLowerCase();
  const rows = all.filter((x) => (tab === 'all' || x.applied !== null)
    && (q === '' || `${x.name} ${x.ref} ${x.city ?? ''} ${x.niche ?? ''} ${x.channels.map((c) => c.handle).join(' ')}`.toLowerCase().includes(q))
    && (f.country === '' || x.country === f.country) && (f.city === '' || x.city === f.city)
    && (f.plat === '' || x.channels.some((c) => c.platform === f.plat)) && (f.niche === '' || x.niche === f.niche)
    && (f.fol === '' || x.followers >= (FOL[f.fol] ?? 0)) && (f.er === '' || (x.er ?? -1) >= Number(f.er)))
    .sort((a, b) => (f.sort === 'er' ? (b.er ?? -1) - (a.er ?? -1)
      : f.sort === 'recent' ? Date.parse(b.applied?.at ?? b.joined) - Date.parse(a.applied?.at ?? a.joined) : b.followers - a.followers));
  const waiting = all.filter((x) => x.applied?.status === 'pending').length;
  const setFilter = (k: keyof typeof f, v: string): void => setF((o) => ({ ...o, [k]: v, ...(k === 'country' ? { city: '' } : {}) }));
  const decide = async (x: Influencer, status: 'approved' | 'declined'): Promise<void> => {
    const r = await send(`/api/admin/cms/influencers/${x.id}/decide`, 'POST', { status });
    if (r.error !== null) { toast(r.error); return; }
    toast(`${x.name} ${status}`);
    after();
  };
  const sendTo = (people: Influencer[]): void => {
    if (people.length === 0) { toast('Pick at least one influencer'); return; }
    open(<SendBrief people={people} scripts={preset} all={all} done={() => { setSel(new Set()); setPreset([]); after(); }} />);
  };
  const editor = (x: Influencer | null): void => open(<InfluencerForm x={x} done={(name) => { toast(x === null ? `${name} added` : 'Saved'); after(); }} />);
  const profile = (x: Influencer): void => open(
    <Modal title={x.name} sub={[x.ref, [x.city, x.country].filter((y) => y !== null).join(', ')].filter((y) => y !== '').join(' · ')} testId="infl-profile"
      foot={<>{x.phone !== null ? <a className={cx('btn g')} href={`https://wa.me/${x.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">WhatsApp</a> : null}
        <Btn c="vi" onClick={() => sendTo([x])}>Mail script</Btn></>}>
      <div className={cx('row')} style={{ gap: 10, marginBottom: 10 }}>
        <div><b>{x.niche ?? 'No niche given'}</b><div className={cx('sub')}>{x.email}{x.phone === null ? '' : ` · ${x.phone}`}</div>
          <div className={cx('sub')}>Payout: {x.payout ?? 'not given'} · Added {dS(x.joined)}</div></div>
        <span className={cx('sp')} />
        {x.er !== null ? <div className={cx('ifer')} style={{ '--cms-c': tierOf(x.er) } as React.CSSProperties}><b>{x.er}%</b><small>engagement</small></div> : null}
      </div>
      <Channels list={x.channels} />
      <h4 className={cx('ch')} style={{ marginTop: 12 }}>Briefs sent to them</h4>
      {x.briefs.length === 0 ? <p className={cx('sub')}>None yet.</p> : (
        <div className={cx('lst')}>{x.briefs.map((b) => (
          <div key={`${b.at}-${b.subject}`} className={cx('li')} style={{ padding: '6px 10px' }}><b>{b.subject}</b>
            <small style={{ marginLeft: 8, color: 'var(--cms-faint)' }}>{b.scripts} · {b.pay}</small><span className={cx('sp')} /><small>{dS(b.at)}</small></div>))}</div>)}
    </Modal>);
  const tabs: [InflTab, string][] = [['applied', `Applied to campaigns (${fmt(all.filter((x) => x.applied !== null).length)})`],
    ['all', `All registered (${fmt(all.length)})`], ['briefs', `Briefs sent (${fmt(briefs.length)})`]];

  if (tab === 'briefs') {
    return (
      <div className={cx('card')} data-card>
        <Seg id="infl" tabs={tabs} cur={tab} onPick={setTab} />
        <CmsTable<Brief> id="ifb" name="briefs" rows={briefs} search={['subject', 'scripts']} size={10}
          cols={[{ k: 'at', l: 'Sent', f: (r) => dS(r.at), v: (r) => r.at }, { k: 'subject', l: 'Subject', f: (r) => <b>{r.subject}</b> },
            { k: 'scripts', l: 'Scripts' }, { k: 'count', l: 'Influencers', a: 'right' }, { k: 'pay', l: 'Payout options', f: (r) => <small>{r.pay}</small> }]}
          actions={[{ l: 'View mail', i: 'eye', fn: (r) => open(<Modal title={r.subject} sub="What the first influencer received" testId="infl-mail">
            <pre style={{ whiteSpace: 'pre-wrap', font: '13px/1.6 var(--cms-fb)', maxHeight: 420, overflow: 'auto', background: '#f3f1ec', borderRadius: 10, padding: 14 }}>{r.sample}</pre></Modal>) }]} />
      </div>
    );
  }
  const picked = all.filter((x) => sel.has(x.id));
  return (
    <div className={cx('card')} data-card>
      <div className={cx('row')} style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <Seg id="infl" tabs={tabs} cur={tab} onPick={setTab} /><span className={cx('sp')} />
        <Btn c="vi" i="plus" onClick={() => editor(null)} testId="infl-add">Add influencer</Btn>
      </div>
      <Note>Creators do not register themselves yet: the team adds each one here, with the campaign they applied to. Followers and engagement are as the creator&apos;s own page shows them.</Note>
      <div className={cx('ifx-f')}>
        <input aria-label="Search influencers" placeholder="Search name, ID, handle, niche" value={f.q} onChange={(e) => setFilter('q', e.target.value)} data-testid="infl-q" />
        <select aria-label="Country" value={f.country} onChange={(e) => setFilter('country', e.target.value)}><option value="">Every country</option>{countries.map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="City" value={f.city} onChange={(e) => setFilter('city', e.target.value)}><option value="">Every city</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="Channel" value={f.plat} onChange={(e) => setFilter('plat', e.target.value)}><option value="">Every channel</option>{PLATFORMS.map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="Niche" value={f.niche} onChange={(e) => setFilter('niche', e.target.value)}><option value="">Every niche</option>{NICHES.map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="Followers" value={f.fol} onChange={(e) => setFilter('fol', e.target.value)}>{[['', 'Any followers'], ['10K', '10K or more'], ['50K', '50K or more'], ['100K', '100K or more'], ['500K', '500K or more']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="Engagement" value={f.er} onChange={(e) => setFilter('er', e.target.value)}>{[['', 'Any engagement'], ['2', '2% or more'], ['4', '4% or more'], ['6', '6% or more']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="Sort" value={f.sort} onChange={(e) => setFilter('sort', e.target.value)}>{[['followers', 'Most followers'], ['er', 'Best engagement'], ['recent', 'Most recent']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      {tab === 'applied' && waiting > 0 ? <div className={cx('sub')} style={{ margin: '6px 0' }} data-testid="infl-waiting">{plural(waiting, 'application')} waiting for a decision.</div> : null}
      {sel.size > 0 ? (
        <div className={cx('ifbar')} data-testid="infl-bar"><b>{fmt(sel.size)} selected</b><span className={cx('sp')} />
          <Btn c="g sm" onClick={() => setSel(new Set(rows.map((x) => x.id)))}>Select all shown</Btn>
          <Btn c="g sm" onClick={() => setSel(new Set())}>Clear</Btn>
          <Btn c="vi sm" i="mail" onClick={() => sendTo(picked)} testId="infl-send-selected">Send scripts and payout options</Btn></div>) : null}
      <div className={cx('sub')} style={{ marginBottom: 8 }} data-testid="infl-shown">{plural(rows.length, 'influencer')} shown</div>
      <div className={cx('ifg')}>
        {rows.map((x) => {
          const a = x.applied;
          return (
            <div key={x.id} className={cx(`ifc${sel.has(x.id) ? ' on' : ''}`)} data-influencer={x.id}>
              <div className={cx('ifh')}>
                <label className={cx('ifck')}><input type="checkbox" checked={sel.has(x.id)} aria-label={`Select ${x.name}`}
                  onChange={() => setSel((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })} /></label>
                <div style={{ minWidth: 0 }}><b>{x.name}{x.verified ? <> <span className={cx('ifv')} title="Verified">✓</span></> : null}</b>
                  <small>{[x.ref, x.niche, [x.city, x.country].filter((y) => y !== null).join(', ')].filter((y) => y !== null && y !== '').join(' · ')}</small></div>
                <span className={cx('sp')} />
                {x.er !== null ? <div className={cx('ifer')} style={{ '--cms-c': tierOf(x.er) } as React.CSSProperties}><b>{x.er}%</b><small>engagement</small></div> : <small>No channels yet</small>}
              </div>
              <Channels list={x.channels} />
              {a !== null ? (
                <div className={cx('ifap')}><b>Applied: {a.campaign}</b>
                  <small>{a.rate === null ? 'No fee asked' : `Asking ${inr(a.rate)} per post`} · {dS(a.at)}</small>
                  <span className={cx(`ifst ${a.status}`)} data-testid="infl-status">{STATUS_WORD[a.status]}</span></div>) : null}
              <div className={cx('ifa')}>
                {a?.status === 'pending' ? <><Btn c="g sm" onClick={() => void decide(x, 'approved')}>Approve</Btn><Btn c="g sm" onClick={() => void decide(x, 'declined')}>Decline</Btn></> : null}
                <Btn c="vi sm" i="mail" onClick={() => sendTo([x])}>Mail script</Btn>
                <Btn c="g sm" onClick={() => profile(x)}>Profile</Btn>
                <Btn c="g sm" onClick={() => editor(x)}>Edit</Btn>
              </div>
            </div>
          );
        })}
        {rows.length === 0 ? <div className={cx('empty')}>{all.length === 0 ? 'No influencers yet. Add the first with Add influencer.' : 'No influencers match these filters.'}</div> : null}
      </div>
    </div>
  );
}

/* ════════════════════════ Influencer scripts ════════════════════════ */

interface Draft { id: string | null; title: string; campaign: string; format: string; postBy: string; body: string; images: { rid: number; sha: string; caption: string; url: string | null }[] }

export function InfluencerScriptsPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [read, reload] = useRead<{ scripts: Script[] }>('/api/admin/cms/influencers/scripts');
  const [w, setW] = useState<Draft | null>(null);
  const [rid, setRid] = useState(0);
  const [busy, setBusy] = useState(false);
  if (read.state !== 'ok') return <div className={cx('card')}>{read.state === 'loading' ? <Empty>Loading…</Empty> : <Note>{read.error}</Note>}</div>;
  const scripts = read.value.scripts;
  const after = (): void => { reload(); refreshCounts(); };
  const openDraft = (s: Script | null): void => {
    const base = rid;
    setRid(base + (s?.images.length ?? 0));
    setW(s === null ? { id: null, title: '', campaign: '', format: FORMATS[0] ?? '', postBy: '', body: '', images: [] }
      : { id: s.id, title: s.title, campaign: s.campaign ?? '', format: s.format, postBy: s.postBy ?? '', body: s.body, images: s.images.map((m, i) => ({ rid: base + i, ...m })) });
  };
  const save = async (): Promise<string | null> => {
    if (w === null) return null;
    setBusy(true);
    const body = { title: w.title, campaign: w.campaign, format: w.format, postBy: w.postBy === '' ? null : w.postBy, body: w.body, images: w.images.map((m) => ({ sha: m.sha, caption: m.caption })) };
    const r = await send<{ id: string }>(w.id === null ? '/api/admin/cms/influencers/scripts' : `/api/admin/cms/influencers/scripts/${w.id}`, w.id === null ? 'POST' : 'PUT', body);
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'The script was not saved.'); return null; }
    setW({ ...w, id: r.value.id });
    after();
    return r.value.id;
  };
  const upload = async (files: FileList | null): Promise<void> => {
    if (files === null || w === null) return;
    let n = rid;
    const added: Draft['images'] = [];
    for (const file of [...files]) {
      const r = await uploadCmsImage(file, 'influencer_script');
      if (r.error !== null || r.sha === null) { toast(r.error ?? 'The picture was not stored.'); continue; }
      added.push({ rid: n, sha: r.sha, caption: '', url: r.url });
      n += 1;
    }
    setRid(n);
    setW((d) => (d === null ? d : { ...d, images: [...d.images, ...added] }));
  };

  if (w !== null) {
    const setD = <K extends keyof Draft>(k: K, v: Draft[K]): void => setW((d) => (d === null ? d : { ...d, [k]: v }));
    return (
      <div className={cx('card')} data-card data-testid="ifs-editor">
        <div className={cx('mkh')}>
          <Btn c="g sm" onClick={() => setW(null)} testId="ifs-back">← All scripts</Btn>
          <b style={{ font: '700 16px var(--cms-fb)' }} data-testid="ifs-heading">{w.title.trim() === '' ? 'New script' : w.title}</b><span className={cx('sp')} />
          <Btn c="g sm" disabled={busy} onClick={() => void save().then((id) => { if (id !== null) toast('Script saved'); })} testId="ifs-save">Save script</Btn>
          <Btn c="vi sm" i="send" disabled={busy} testId="ifs-send" onClick={() => void save().then((id) => { if (id !== null) window.location.assign(`${hrefOf('infl')}?script=${id}`); })}>Send to influencers</Btn>
        </div>
        <div className={cx('mksec')}><h4>Script</h4>
          <div className={cx('g2')}>
            <div><label className={cx('fl')} htmlFor="ifs-title">Script name</label><input id="ifs-title" value={w.title} placeholder="e.g. Festive lookbook reel" onChange={(e) => setD('title', e.target.value)} /></div>
            <div><label className={cx('fl')} htmlFor="ifs-campaign">Campaign</label><input id="ifs-campaign" value={w.campaign} placeholder="e.g. Festive lookbook reel" onChange={(e) => setD('campaign', e.target.value)} /></div>
            <div><label className={cx('fl')} htmlFor="ifs-format">What they make</label>
              <select id="ifs-format" value={w.format} onChange={(e) => setD('format', e.target.value)}>{FORMATS.map((x) => <option key={x}>{x}</option>)}</select></div>
            <div><label className={cx('fl')} htmlFor="ifs-postby">Post by</label><input id="ifs-postby" type="date" value={w.postBy} onChange={(e) => setD('postBy', e.target.value)} /></div>
          </div>
          <label className={cx('fl')} style={{ marginTop: 12 }} htmlFor="ifs-body">Script (a blank line starts a new paragraph)</label>
          <textarea id="ifs-body" rows={12} value={w.body} placeholder="Write the script: hook, key lines, do and don't, call to action…" onChange={(e) => setD('body', e.target.value)} />
        </div>
        <div className={cx('mksec')}><h4>Reference pictures</h4>
          <div className={cx('ifsimg')}>
            {w.images.map((m) => (
              <div key={m.rid} className={cx('ifsim')} data-picture={m.sha}>
                {m.url !== null ? <img src={m.url} alt={m.caption} /> : null}
                <input aria-label="Caption" value={m.caption} placeholder="Caption" onChange={(e) => setD('images', w.images.map((y) => (y.rid === m.rid ? { ...y, caption: e.target.value } : y)))} />
                <button type="button" aria-label="Remove picture" onClick={() => setD('images', w.images.filter((y) => y.rid !== m.rid))}>✕</button>
              </div>))}
            {w.images.length === 0 ? <small style={{ color: 'var(--cms-faint)' }}>None yet. Add looks, colours or moods you want them to follow.</small> : null}
          </div>
          <label className={cx('btn g sm')} style={{ cursor: 'pointer', marginTop: 8 }}>+ Add pictures
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void upload(e.target.files)} data-testid="ifs-upload" /></label>
        </div>
      </div>
    );
  }
  return (
    <div className={cx('card')} data-card>
      <div className={cx('row')} style={{ marginBottom: 12, gap: 8 }}>
        <span className={cx('sp')} />
        <Btn c="vi" onClick={() => openDraft(null)} testId="ifs-new">+ Write a script</Btn>
      </div>
      <p className={cx('sub')} style={{ margin: '0 0 12px' }}>Open one to write the script, add reference pictures and send it to as many influencers as you like.</p>
      <div className={cx('mkcards t')}>
        {scripts.map((s) => (
          <div key={s.id} className={cx('mkcard')} data-script={s.id}>
            <div className={cx('row')} style={{ gap: 6 }}><b>{s.title}</b><span className={cx('sp')} />
              <span className={cx(`cmp ${s.status === 'Ready' ? 'g' : 'h'}`)} data-testid="ifs-status">{s.status}</span></div>
            <small style={{ display: 'block', margin: '4px 0' }} data-testid="ifs-meta">{[s.campaign, s.format, s.sent > 0 ? `sent to ${fmt(s.sent)}` : null].filter((y) => y !== null).join(' · ')}</small>
            <div className={cx('ifsb')}>{s.status === 'Ready' ? `${s.body.replace(/\s+/g, ' ').trim().slice(0, 110)}…` : 'Nothing written yet.'}</div>
            <div className={cx('ifsi')}>
              {s.images.slice(0, 4).map((m) => (m.url !== null ? <img key={m.sha} src={m.url} alt="" /> : null))}
              {s.images.length > 4 ? <span>+{s.images.length - 4}</span> : null}
              {s.images.length === 0 ? <small>No reference pictures</small> : null}
            </div>
            <div className={cx('row')} style={{ marginTop: 8, gap: 6, flexWrap: 'wrap' }}>
              <Btn c="vi sm" onClick={() => openDraft(s)}>Open</Btn>
              <Btn c="g sm" onClick={() => window.location.assign(`${hrefOf('infl')}?script=${s.id}`)}>Send to influencers</Btn>
              <Btn c="g sm" onClick={() => void send(`/api/admin/cms/influencers/scripts/${s.id}/copy`, 'POST').then((r) => { if (r.error !== null) toast(r.error); else { toast('Copied'); after(); } })}>Copy</Btn>
              <Btn c="g sm" onClick={() => open(<ConfirmBox msg={`Delete "${s.title}"?`} label="Delete" onYes={async () => {
                const r = await send(`/api/admin/cms/influencers/scripts/${s.id}`, 'DELETE');
                if (r.error !== null) return r.error;
                toast('Deleted'); after(); return null;
              }} />)}>Delete</Btn>
            </div>
          </div>
        ))}
      </div>
      {scripts.length === 0 ? <Empty>No scripts yet. Write the first with + Write a script.</Empty> : null}
    </div>
  );
}

/* ════════════════════════ Influencer coupons ════════════════════════ */

const isoLocal = (ms: number): string => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const dur = (ms: number): string => {
  const t = Math.max(0, ms), d = Math.floor(t / 864e5), h = Math.floor((t % 864e5) / 36e5), m = Math.floor((t % 36e5) / 6e4), s = Math.floor((t % 6e4) / 1e3);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d > 0 ? `${d}d ` : ''}${p(h)}h ${p(m)}m ${p(s)}s`;
};
/** His live timer: Ends in, Starts in, Ended N days ago. */
const timer = (c: Coupon, now: number): string => {
  if (c.status === 'Paused') return 'Paused';
  const s = Date.parse(c.start), e = Date.parse(c.end);
  if (now < s) return `Starts in ${dur(s - now)}`;
  if (now > e) { const d = Math.max(1, Math.floor((now - e) / 864e5)); return `Ended ${plural(d, 'day')} ago`; }
  return `Ends in ${dur(e - now)}`;
};

interface CouponDraft { id: string | null; code: string; name: string; kind: 'pct' | 'flat'; value: string; min: string; limit: string; scope: string; comm: string; personal: boolean;
  start: number; end: number; people: Set<string> }

function CouponEmail({ c, done }: { c: Coupon; done: () => void }): React.ReactElement {
  const { close, settle, toast } = useLayer();
  const [subject, setSubject] = useState(`Your Costume AI Studio coupon: ${c.code}`);
  const [message, setMessage] = useState('Thank you for being part of Costume AI Studio. Here is your coupon to share with your followers. It is valid for a limited time, so please post about it soon.');
  const [email, setEmail] = useState(true);
  const [wa, setWa] = useState(false);
  const [busy, setBusy] = useState(false);
  const first = c.people[0];
  const go = async (): Promise<void> => {
    setBusy(true);
    const finish = settle();
    const r = await send<{ sent: { queued: number; failed: number; people: number } }>(`/api/admin/cms/coupons/${c.id}/email`, 'POST', { subject, message, email, whatsapp: wa });
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'Nothing was sent.'); return; }
    finish();
    toast(`Coupon sent to ${plural(r.value.sent.people, 'influencer')}: ${plural(r.value.sent.queued, 'email')} queued${wa ? '; WhatsApp waits for a provider' : ''}`);
    done();
  };
  return (
    <Modal title={`Email coupon ${c.code}`} sub={`${plural(c.people.length, 'influencer')}: ${c.people.slice(0, 3).map((p) => p.name).join(', ')}${c.people.length > 3 ? '…' : ''}`} testId="icp-email"
      foot={<><Btn onClick={close}>Cancel</Btn><Btn c="vi" i="send" disabled={busy} onClick={() => void go()} testId="icp-email-go">Send to {fmt(c.people.length)}</Btn></>}>
      <label className={cx('fl')} htmlFor="icp-email-subject">Subject</label><input id="icp-email-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
      <label className={cx('fl')} style={{ marginTop: 8 }} htmlFor="icp-email-message">Message ({'{name}'} becomes their first name)</label>
      <textarea id="icp-email-message" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} />
      <div className={cx('mkcs')} style={{ marginTop: 8 }}>
        <label className={cx('row')} style={{ gap: 5, fontSize: 12.5, fontWeight: 600 }}><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} /> Email</label>
        <label className={cx('row')} style={{ gap: 5, fontSize: 12.5, fontWeight: 600 }}><input type="checkbox" checked={wa} onChange={(e) => setWa(e.target.checked)} /> WhatsApp notification</label>
      </div>
      {wa ? <Note>{WHATSAPP_NOTE}</Note> : null}
      {first !== undefined ? (
        <div style={{ margin: '12px 0 0', border: '2px dashed #6a4fd0', borderRadius: 14, padding: 16, textAlign: 'center', background: '#faf8ff' }}>
          <div style={{ font: '600 11px Arial', letterSpacing: '.14em', textTransform: 'uppercase', color: '#6a4fd0' }}>Your coupon</div>
          <div style={{ font: "800 26px 'Courier New',monospace", letterSpacing: '.08em', color: '#111', margin: '6px 0' }}>{first.code}</div>
          <div style={{ font: '14px Arial', color: '#333' }}>{couponWords(c)} · {c.scope}</div>
          <div style={{ font: '12px Arial', color: '#777', marginTop: 4 }}>Valid {when(c.start)} to {when(c.end)}</div>
        </div>) : null}
    </Modal>
  );
}

export function InfluencerCouponsPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [read, reload] = useRead<{ coupons: Coupon[] }>('/api/admin/cms/coupons');
  const [conv, reloadConv] = useRead<{ conversions: Conversion[] }>('/api/admin/cms/coupons/conversions');
  const [infl] = useRead<{ influencers: Influencer[] }>('/api/admin/cms/influencers');
  const [now, setNow] = useState(() => Date.now());
  const [w, setW] = useState<CouponDraft | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  // His live countdown on the list.
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (read.state !== 'ok') return <div className={cx('card')}>{read.state === 'loading' ? <Empty>Loading…</Empty> : <Note>{read.error}</Note>}</div>;
  const coupons = read.value.coupons;
  const people = infl.state === 'ok' ? infl.value.influencers : [];
  const conversions = conv.state === 'ok' ? conv.value.conversions : [];
  const after = (): void => { reload(); reloadConv(); refreshCounts(); };
  const openDraft = (c: Coupon | null): void => {
    const h = Math.ceil(Date.now() / 36e5) * 36e5;
    setW(c === null ? { id: null, code: '', name: '', kind: 'pct', value: '15', min: '0', limit: '200', scope: 'All purchases', comm: '10', personal: false, start: h, end: h + 7 * 864e5, people: new Set() }
      : { id: c.id, code: c.code, name: c.name, kind: c.kind, value: String(c.value), min: String(c.min), limit: String(c.limit), scope: c.scope, comm: String(c.comm), personal: c.personal,
        start: Date.parse(c.start), end: Date.parse(c.end), people: new Set(c.people.map((p) => p.id)) });
  };
  const save = async (): Promise<string | null> => {
    if (w === null) return null;
    setBusy(true);
    const r = await send<{ id: string }>(w.id === null ? '/api/admin/cms/coupons' : `/api/admin/cms/coupons/${w.id}`, w.id === null ? 'POST' : 'PUT', {
      code: w.code, name: w.name, kind: w.kind, value: Number(w.value), min: Number(w.min), limit: Number(w.limit), scope: w.scope, comm: Number(w.comm), personal: w.personal,
      start: new Date(w.start).toISOString(), end: new Date(w.end).toISOString(), people: [...w.people] });
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'The coupon was not saved.'); return null; }
    return r.value.id;
  };
  const emailOf = async (id: string): Promise<void> => {
    const r = await getJson<{ coupons: Coupon[] }>('/api/admin/cms/coupons');
    const c = r.state === 'ok' ? r.value.coupons.find((x) => x.id === id) : undefined;
    if (c === undefined) return;
    if (c.people.length === 0) { toast('Give this coupon to at least one influencer first'); return; }
    open(<CouponEmail c={c} done={after} />);
  };

  if (w !== null) {
    const setD = <K extends keyof CouponDraft>(k: K, v: CouponDraft[K]): void => setW((d) => (d === null ? d : { ...d, [k]: v }));
    const ql = q.toLowerCase();
    const shown = people.filter((x) => ql === '' || `${x.name} ${x.ref} ${x.city ?? ''}`.toLowerCase().includes(ql));
    return (
      <div className={cx('card')} data-card data-testid="icp-editor">
        <div className={cx('mkh')}>
          <Btn c="g sm" onClick={() => setW(null)}>← All coupons</Btn>
          <b style={{ font: '700 16px var(--cms-fb)' }}>{w.id === null ? 'New coupon' : `Edit ${w.code}`}</b><span className={cx('sp')} />
          <Btn c="g sm" disabled={busy} testId="icp-save" onClick={() => void save().then((id) => { if (id !== null) { toast('Coupon saved'); setW(null); after(); } })}>Save coupon</Btn>
          <Btn c="vi" i="mail" disabled={busy} testId="icp-save-mail" onClick={() => void save().then((id) => { if (id !== null) { setW(null); after(); void emailOf(id); } })}>Save and email</Btn>
        </div>
        <div className={cx('ifs-g')}>
          <div>
            <div className={cx('mksec')}><h4>Coupon</h4>
              <div className={cx('g2')}>
                <div><label className={cx('fl')} htmlFor="icp-name">Name (only you see this)</label><input id="icp-name" value={w.name} placeholder="e.g. Festive Pro offer" onChange={(e) => setD('name', e.target.value)} /></div>
                <div><label className={cx('fl')} htmlFor="icp-code">Code</label>
                  <div className={cx('row')} style={{ gap: 6 }}><input id="icp-code" value={w.code} placeholder="STYLE20" style={{ textTransform: 'uppercase' }} onChange={(e) => setD('code', e.target.value.toUpperCase())} />
                    <Btn c="g sm" onClick={() => { const words = ['STYLE', 'LOOK', 'DRAPE', 'ZARI', 'FASHION', 'COSTUME']; setD('code', `${words[Math.floor(Math.random() * words.length)] ?? 'STYLE'}${10 + Math.floor(Math.random() * 80)}`); }}>Make one</Btn></div></div>
                <div><label className={cx('fl')} htmlFor="icp-kind">Discount type</label>
                  <select id="icp-kind" value={w.kind} onChange={(e) => setD('kind', e.target.value === 'flat' ? 'flat' : 'pct')}><option value="pct">Percentage off</option><option value="flat">Flat amount off</option></select></div>
                <div><label className={cx('fl')} htmlFor="icp-value">{w.kind === 'pct' ? 'Percent off' : 'Rupees off'}</label><input id="icp-value" type="number" value={w.value} onChange={(e) => setD('value', e.target.value)} /></div>
                <div><label className={cx('fl')} htmlFor="icp-min">Minimum order (₹, 0 for none)</label><input id="icp-min" type="number" value={w.min} onChange={(e) => setD('min', e.target.value)} /></div>
                <div><label className={cx('fl')} htmlFor="icp-limit">Total uses allowed (0 for no limit)</label><input id="icp-limit" type="number" value={w.limit} onChange={(e) => setD('limit', e.target.value)} /></div>
                <div><label className={cx('fl')} htmlFor="icp-scope">Applies to</label>
                  <select id="icp-scope" value={w.scope} onChange={(e) => setD('scope', e.target.value)}>{SCOPES.map((s) => <option key={s}>{s}</option>)}</select></div>
                <div><label className={cx('fl')} htmlFor="icp-comm">Influencer commission (%)</label><input id="icp-comm" type="number" value={w.comm} onChange={(e) => setD('comm', e.target.value)} /></div>
              </div>
              <label className={cx('row')} style={{ gap: 6, marginTop: 10, fontSize: 12.5, fontWeight: 600 }}>
                <input type="checkbox" checked={w.personal} onChange={(e) => setD('personal', e.target.checked)} data-testid="icp-personal" /> Give each influencer their own code (for example {(w.code === '' ? 'CODE' : w.code)}-ROHAN)</label>
            </div>
            <div className={cx('mksec')}><h4>Validity and timer</h4>
              <div className={cx('g2')}>
                <div><label className={cx('fl')} htmlFor="icp-start">Starts</label><input id="icp-start" type="datetime-local" value={isoLocal(w.start)} onChange={(e) => { const v = Date.parse(e.target.value); if (!Number.isNaN(v)) setD('start', v); }} /></div>
                <div><label className={cx('fl')} htmlFor="icp-end">Ends</label><input id="icp-end" type="datetime-local" value={isoLocal(w.end)} onChange={(e) => { const v = Date.parse(e.target.value); if (!Number.isNaN(v)) setD('end', v); }} /></div>
              </div>
              <div className={cx('mkcs')} style={{ marginTop: 8 }}><small>Quick end time</small>
                {([['24 hours', 864e5], ['3 days', 3 * 864e5], ['7 days', 7 * 864e5], ['30 days', 30 * 864e5]] as const).map(([l, ms]) => (
                  <button key={l} type="button" className={cx('mkc')} onClick={() => setD('end', w.start + ms)}>{l}</button>))}</div>
              <div className={cx('cpbig')}>{w.end > w.start ? <>Runs for <b>{dur(w.end - w.start).replace(/ \d\ds$/, '')}</b><small>Live timer on the coupon list counts down to {when(new Date(w.end).toISOString())}</small></>
                : <span style={{ color: '#c0392b' }}>The end time must be after the start time.</span>}</div>
            </div>
          </div>
          <aside><div className={cx('mksec')}><h4>Give it to influencers</h4>
            <input aria-label="Search influencers" placeholder="Search influencers" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className={cx('ipkl')} style={{ marginTop: 6 }}>
              {shown.map((x) => (
                <label key={x.id} className={cx('ipkr')} data-give={x.id}>
                  <input type="checkbox" checked={w.people.has(x.id)} aria-label={`Give to ${x.name}`} onChange={() => { const n = new Set(w.people); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); setD('people', n); }} />
                  <span><b>{x.name}</b><small>{[x.channels[0]?.handle, x.city].filter((y) => y !== undefined && y !== null).join(' · ')}</small></span><em>{kOf(x.followers)}</em></label>))}
              {shown.length === 0 ? <div className={cx('empty')} style={{ padding: 14 }}>{infl.state === 'refused' ? infl.error : 'Nobody matches.'}</div> : null}
            </div>
            <div className={cx('sub')} style={{ marginTop: 6 }}>{fmt(w.people.size)} selected</div>
            <div className={cx('sub')} style={{ marginTop: 8 }}>They are emailed the coupon with the validity when you press Save and email.</div>
          </div></aside>
        </div>
      </div>
    );
  }
  const active = coupons.filter((c) => c.status === 'Active');
  const redeemed = conversions.filter((v) => v.status !== 'Refunded');
  const given = new Set(coupons.flatMap((c) => c.people.map((p) => p.id)));
  return (
    <div className={cx('card')} data-card>
      <div className={cx('rg-k')} style={{ marginBottom: 14 }} data-testid="icp-tiles">
        <div><small>Active coupons</small><b data-testid="icp-active">{fmt(active.length)}</b><em>{fmt(coupons.length)} in total</em></div>
        <div><small>Ending in 48 hours</small><b>{fmt(active.filter((c) => Date.parse(c.end) - now < 172800000).length)}</b><em>running out soon</em></div>
        <div><small>Redemptions</small><b data-testid="icp-redeemed">{conv.state === 'ok' ? fmt(redeemed.length) : '–'}</b>
          <em>{conv.state === 'ok' ? `${inr(sum(conversions.filter((v) => v.status === 'Confirmed'), (v) => v.net))} sales` : conv.state === 'refused' ? conv.error : ''}</em></div>
        <div><small>Influencers with a coupon</small><b data-testid="icp-given">{fmt(given.size)}</b><em>{infl.state === 'ok' ? `of ${fmt(people.length)} registered` : ''}</em></div>
      </div>
      <Note>Checkout does not take a coupon yet, so no order carries one: Used and Redemptions stay at 0 until it does.</Note>
      <CmsTable<Coupon> id="icp" name="coupons" rows={coupons} search={['code', 'name']} size={10}
        filters={[{ k: 'status', l: 'Status' }, { k: 'scope', l: 'Applies to' }]} add="New coupon" onAdd={() => openDraft(null)}
        cols={[
          { k: 'code', l: 'Code', f: (r) => <><b className={cx('mono')}>{r.code}</b><small style={{ display: 'block', color: 'var(--cms-faint)' }}>{r.name}{r.personal ? ' · personal codes' : ''}</small></> },
          { k: 'value', l: 'Discount', f: (r) => <>{couponWords(r)}<small style={{ display: 'block', color: 'var(--cms-faint)' }}>{r.scope}</small></> },
          { k: 'end', l: 'Validity', v: (r) => r.end, f: (r) => <><span className={cx(`cptm ${r.status}`)} data-testid="icp-timer">{timer(r, now)}</span><small style={{ display: 'block', color: 'var(--cms-faint)' }}>{when(r.start)} to {when(r.end)}</small></> },
          { k: 'given', l: 'Given to', v: (r) => r.people.length, f: (r) => (r.people.length > 0 ? <>{plural(r.people.length, 'influencer')}<small style={{ display: 'block', color: 'var(--cms-faint)' }}>{r.people.slice(0, 2).map((p) => p.name.split(' ')[0]).join(', ')}{r.people.length > 2 ? '…' : ''}</small></> : <small style={{ color: 'var(--cms-faint)' }}>Nobody yet</small>) },
          { k: 'used', l: 'Used', a: 'right', f: (r) => `${fmt(r.used)}${r.limit > 0 ? ` / ${fmt(r.limit)}` : ''}` },
          { k: 'status', l: 'Status', f: (r) => <span className={cx(`cmp ${r.status === 'Active' ? 'g' : r.status === 'Scheduled' ? 'w' : 'h'}`)} data-testid="icp-status">{r.status}</span> },
        ]}
        actions={[
          { l: 'Edit', i: 'pen', fn: (r) => openDraft(r) },
          { l: 'Email', i: 'mail', fn: (r) => void emailOf(r.id) },
          { l: 'Pause', if: (r) => !r.paused && r.status !== 'Expired', fn: (r) => void send(`/api/admin/cms/coupons/${r.id}/pause`, 'POST').then((x) => { if (x.error !== null) toast(x.error); else { toast(`${r.code} paused`); after(); } }) },
          { l: 'Resume', if: (r) => r.paused, fn: (r) => void send(`/api/admin/cms/coupons/${r.id}/resume`, 'POST').then((x) => { if (x.error !== null) toast(x.error); else { toast(`${r.code} resumed`); after(); } }) },
          { l: 'Delete', fn: (r) => open(<ConfirmBox msg={`Delete coupon ${r.code}?`} label="Delete" onYes={async () => {
            const x = await send(`/api/admin/cms/coupons/${r.id}`, 'DELETE');
            if (x.error !== null) return x.error;
            toast('Deleted'); after(); return null;
          }} />) },
        ]} />
    </div>
  );
}

/* ════════════════════════ Influencer conversions ════════════════════════ */

type CvTab = 'ov' | 'list' | 'pay';

export function InfluencerConversionsPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const [read, reload] = useRead<{ conversions: Conversion[]; payouts: Payout[] }>('/api/admin/cms/coupons/conversions');
  const [tab, setTab] = useState<CvTab>('ov');
  const [f, setF] = useState({ range: '30', inf: '', cp: '', status: '' });
  const rows = useMemo(() => {
    if (read.state !== 'ok') return [];
    const from = f.range === 'all' ? 0 : Date.now() - Number(f.range) * 864e5;
    return read.value.conversions.filter((v) => Date.parse(v.at) >= from && (f.inf === '' || v.influencerId === f.inf) && (f.cp === '' || v.couponId === f.cp) && (f.status === '' || v.status === f.status));
  }, [read, f]);
  if (read.state !== 'ok') return <div className={cx('card')}>{read.state === 'loading' ? <Empty>Loading…</Empty> : <Note>{read.error}</Note>}</div>;
  const { conversions, payouts } = read.value;
  const ok = rows.filter((v) => v.status !== 'Refunded');
  const s = { n: ok.length, net: sum(ok, (v) => v.net), disc: sum(ok, (v) => v.disc), comm: sum(rows.filter((v) => v.status === 'Confirmed'), (v) => v.comm), ref: rows.filter((v) => v.status === 'Refunded').length };
  const influencers = [...new Map(conversions.filter((v) => v.influencerId !== null && v.influencer !== null).map((v) => [v.influencerId ?? '', v.influencer ?? ''])).entries()];
  const coupons = [...new Map(conversions.map((v) => [v.couponId, v.coupon])).entries()];
  const csv = (): void => {
    const q = (x: unknown): string => `"${String(x ?? '').replace(/"/g, '""')}"`;
    const lines = [['Order', 'When', 'Influencer', 'Coupon', 'Bought', 'List price', 'Discount', 'Paid', 'Commission', 'Status'].map(q).join(',')]
      .concat(rows.map((v) => [v.ref, v.at, v.influencer ?? 'Shared code', v.coupon, v.item, v.gross, v.disc, v.net, v.comm, v.status].map(q).join(',')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv' }));
    a.download = `conversions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const filters = (
    <div className={cx('ifx-f')}>
      <select aria-label="Period" value={f.range} onChange={(e) => setF({ ...f, range: e.target.value })}>{[['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['all', 'All time']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <select aria-label="Influencer" value={f.inf} onChange={(e) => setF({ ...f, inf: e.target.value })}><option value="">Every influencer</option>{influencers.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <select aria-label="Coupon" value={f.cp} onChange={(e) => setF({ ...f, cp: e.target.value })}><option value="">Every coupon</option>{coupons.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <select aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Any status</option>{['Confirmed', 'Pending', 'Refunded'].map((x) => <option key={x}>{x}</option>)}</select>
      <span className={cx('sp')} /><Btn c="g sm" onClick={csv} disabled={rows.length === 0} testId="icv-csv">Export CSV</Btn>
    </div>
  );
  const days = f.range === 'all' ? 60 : Math.min(60, Number(f.range));
  const bars = Array.from({ length: days }, () => ({ net: 0, n: 0 }));
  const now = Date.now();
  for (const v of ok) { const i = days - 1 - Math.floor((now - Date.parse(v.at)) / 864e5); const b = bars[i]; if (b !== undefined) { b.net += v.net; b.n += 1; } }
  const mx = Math.max(1, ...bars.map((b) => b.net)), bw = 640 / days;
  const board = [...ok.reduce((m, v) => { if (v.influencerId === null) return m; const o = m.get(v.influencerId) ?? { name: v.influencer ?? '', n: 0, net: 0 }; o.n += 1; o.net += v.net; m.set(v.influencerId, o); return m; },
    new Map<string, { name: string; n: number; net: number }>()).entries()].sort((a, b) => b[1].net - a[1].net).slice(0, 8);
  const bmx = Math.max(1, ...board.map(([, x]) => x.net));
  const tabs: [CvTab, string][] = [['ov', 'Overview'], ['list', 'All conversions'], ['pay', 'Commission payouts']];
  const due = sum(payouts, (x) => x.due);
  return (
    <div className={cx('card')} data-card>
      <Seg id="icv" tabs={tabs} cur={tab} onPick={setTab} />
      <Note>Every figure here is from an order that carried one of these coupon codes; nothing is estimated. Checkout does not take a coupon yet, so until it does there are none. A conversion&apos;s status is its order&apos;s: confirm or refund it on <Link href={hrefOf('orders')}>Orders and payments</Link>.</Note>
      {tab === 'ov' ? (<>
        {filters}
        <div className={cx('rg-k')} style={{ marginBottom: 14 }} data-testid="icv-tiles">
          <div><small>Conversions</small><b data-testid="icv-n">{fmt(s.n)}</b><em>{fmt(s.ref)} refunded</em></div>
          <div><small>Sales after discount</small><b data-testid="icv-net">{inr(s.net)}</b><em>{inr(s.n > 0 ? Math.round(s.net / s.n) : 0)} per order</em></div>
          <div><small>Discount given</small><b>{inr(s.disc)}</b><em>{s.net + s.disc > 0 ? Math.round((s.disc / (s.net + s.disc)) * 100) : 0}% of list price</em></div>
          <div><small>Commission earned</small><b data-testid="icv-comm">{inr(s.comm)}</b><em>confirmed orders only</em></div>
        </div>
        <div className={cx('g2')} style={{ gap: 14 }}>
          <div className={cx('mksec')}><h4>Sales per day</h4>
            <svg viewBox="0 0 640 150" style={{ width: '100%', height: 150 }} role="img" aria-label={`Sales per day over the last ${days} days`}>
              <line x1="0" y1="130" x2="640" y2="130" stroke="#e8e4da" />
              {bars.map((b, i) => (
                <rect key={`d${String(i)}`} x={i * bw + 1} y={130 - (b.net / mx) * 120} width={Math.max(2, bw - 2)} height={(b.net / mx) * 120} rx="2" fill="#6a4fd0" opacity=".85">
                  <title>{new Date(now - (days - 1 - i) * 864e5).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}: {plural(b.n, 'order')}, {inr(b.net)}</title></rect>))}
              <text x="0" y="146" fontSize="10" style={{ fill: 'var(--cms-faint)' }}>{days} days ago</text><text x="640" y="146" fontSize="10" style={{ fill: 'var(--cms-faint)' }} textAnchor="end">Today</text>
            </svg></div>
          <div className={cx('mksec')}><h4>Top influencers</h4>
            {board.length === 0 ? <p className={cx('sub')}>No conversions in this period.</p> : board.map(([id, x]) => (
              <div key={id} className={cx('cvb')} data-board={id}><span><b>{x.name}</b><small>{plural(x.n, 'order')}</small></span>
                <div><i style={{ width: `${(x.net / bmx) * 100}%` }} /></div><b className={cx('mono')}>{inr(x.net)}</b></div>))}</div>
        </div>
        <div className={cx('mksec')}><h4>By coupon</h4>
          <div className={cx('lst')}>
            {coupons.map(([id, code]) => { const z = ok.filter((v) => v.couponId === id); return z.length === 0 ? null : (
              <div key={id} className={cx('li')} style={{ padding: '8px 12px', gap: 10 }} data-by-coupon={id}><b className={cx('mono')}>{code}</b><span className={cx('sp')} />
                <span>{plural(z.length, 'order')}</span><b className={cx('mono')} style={{ minWidth: 90, textAlign: 'right' }}>{inr(sum(z, (v) => v.net))}</b></div>); })}
            {ok.length === 0 ? <div className={cx('empty')}>Nothing yet.</div> : null}
          </div></div>
      </>) : null}
      {tab === 'list' ? (<>
        {filters}
        <CmsTable<Conversion> id="icv" name="conversions" rows={rows} search={['ref', 'coupon', 'influencer', 'item']} size={12}
          cols={[{ k: 'at', l: 'When', f: (r) => when(r.at), v: (r) => r.at }, { k: 'ref', l: 'Order', f: (r) => <span className={cx('mono')}>{r.ref}</span> },
            { k: 'influencer', l: 'Influencer', f: (r) => r.influencer ?? <small style={{ color: 'var(--cms-faint)' }}>Shared code: no one person</small> },
            { k: 'coupon', l: 'Coupon', f: (r) => <b className={cx('mono')}>{r.coupon}</b> }, { k: 'item', l: 'Bought' },
            { k: 'gross', l: 'List price', a: 'right', f: (r) => inr(r.gross) }, { k: 'disc', l: 'Discount', a: 'right', f: (r) => `−${inr(r.disc)}` },
            { k: 'net', l: 'Paid', a: 'right', f: (r) => inr(r.net) }, { k: 'comm', l: 'Commission', a: 'right', f: (r) => inr(r.comm) },
            { k: 'status', l: 'Status', f: (r) => <span className={cx(`cmp ${r.status === 'Confirmed' ? 'g' : r.status === 'Pending' ? 'w' : 'h'}`)}>{r.status}</span> }]} />
      </>) : null}
      {tab === 'pay' ? (<>
        <div className={cx('rg-k')} style={{ marginBottom: 14 }}>
          <div><small>Commission due</small><b data-testid="icv-due">{inr(due)}</b><em>{plural(payouts.filter((x) => x.due > 0).length, 'influencer')}</em></div>
          <div><small>Paid so far</small><b>{inr(sum(payouts, (x) => x.paid))}</b><em>all time</em></div>
          <div><small>Waiting on confirmation</small><b>{inr(sum(payouts, (x) => x.pending))}</b><em>pending orders</em></div>
        </div>
        <div className={cx('lst')}>
          {payouts.map((x) => (
            <div key={x.id} className={cx('li')} style={{ padding: '9px 12px', gap: 12 }} data-payout={x.id}>
              <span style={{ minWidth: 0 }}><b>{x.name}</b><small style={{ display: 'block', color: 'var(--cms-faint)' }}>{x.payout ?? 'No payout method given'} · {x.email}</small></span><span className={cx('sp')} />
              <span style={{ textAlign: 'right' }}><small style={{ color: 'var(--cms-faint)', display: 'block' }}>Earned</small>{inr(x.earned)}</span>
              <span style={{ textAlign: 'right' }}><small style={{ color: 'var(--cms-faint)', display: 'block' }}>Paid</small>{inr(x.paid)}</span>
              <span style={{ textAlign: 'right', minWidth: 90 }}><small style={{ color: 'var(--cms-faint)', display: 'block' }}>Due</small><b data-testid="icv-row-due">{inr(x.due)}</b></span>
              <Btn c={x.due > 0 ? 'vi sm' : 'g sm'} disabled={x.due <= 0} testId="icv-mark-paid"
                onClick={() => open(<ConfirmBox msg={`Mark ${inr(x.due)} as paid to ${x.name}${x.payout === null ? '' : ` by ${x.payout}`}?`} label="Mark paid" onYes={async () => {
                  const r = await send(`/api/admin/cms/coupons/payouts/${x.id}`, 'POST');
                  if (r.error !== null) return r.error;
                  toast('Marked as paid'); reload(); return null;
                }} />)}>Mark paid</Btn>
            </div>))}
          {payouts.length === 0 ? <div className={cx('empty')}>No commission yet: none is earned until an order carries a coupon.</div> : null}
        </div>
      </>) : null}
    </div>
  );
}

