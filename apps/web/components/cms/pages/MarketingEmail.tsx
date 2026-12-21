'use client';

/**
 * SIR'S EMAIL MARKETING (Costume CMS, 14 December: VIEWS.mkemail, mkxTable,
 * mkxComposer, mkxSendModal). Newsletters, promotional offers and welcome
 * emails: the campaign table, his welcome cards, and the composer with its
 * three sections and summary.
 *
 * What is real behind it (0215, routes/cms-marketing.ts): a campaign goes out
 * through the platform's mail outbox, one mail per person with that person's
 * own unsubscribe link, each with its line in Messaging → History; a
 * scheduled one waits in the outbox until its time.
 *
 * Where it departs from his file, each said on screen:
 *   - His sidebar opens Newsletters, Promotional offers and Welcome emails
 *     under Email marketing; here they are the tabs at the top of the page.
 *   - The welcome emails for people joining, subscribing and becoming paid
 *     members go out BY THEMSELVES at that moment, while switched On; they
 *     are never sent to a list by hand. His "not subscribing" welcome is
 *     sent by hand, like a newsletter.
 *   - Opened and Clicked are not tracked (no pixel, no rewritten links), so
 *     the table shows what is known: how many mails the mail server took,
 *     and how many failed.
 *   - From is the mail server's address; the outbox has no other.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { send, useRead } from '../api';
import { Btn, Empty, Note, Sw, Tabs } from '../bits';
import { CmsTable } from '../CmsTable';
import { cx, dS, fmt } from '../format';
import { ConfirmBox, FormModal, Modal, useLayer } from '../layer';
import { Audience, useAudienceCount } from '../marketing/Audience';
import {
  asSpec, AUTO, handOver, isAuto, keepComposer, MOMENT, presetOf, previewHtml, takeHandoff, TY, WC,
  type Audiences, type Campaign, type CampaignType, type ComposeSeed, type Spec, type Template, type Wcat,
} from '../marketing/model';

type Kind = 'all' | CampaignType | `welcome:${Wcat}`;
/**
 * The kind shown is in the address (`?type=`), so his sidebar's sub-list under Email marketing (nav.ts MK_DROP) opens
 * it and a tab here lights the same line there, as his MKXE.type drives both.
 */
const KINDS: readonly Kind[] = ['all', 'newsletter', 'promo', 'welcome', 'welcome:joining', 'welcome:subscribing', 'welcome:paid', 'welcome:non'];
const asKind = (v: string | null | undefined): Kind => KINDS.find((k) => k === v) ?? 'all';

const TITLE = (k: Kind): string => (k === 'all' ? 'All email campaigns' : k === 'newsletter' ? 'Newsletters' : k === 'promo' ? 'Promotional offers'
  : k === 'welcome' ? 'Welcome emails' : `Welcome emails · ${WC[k.split(':')[1] as Wcat]}`);
const CARD_LINE: Record<Wcat, string> = { joining: 'Joined in the last 7 days', subscribing: 'Subscribed in the last 30 days', paid: 'Paid members now', non: 'Joined, but not subscribed' };
const CARD_SPEC: Record<Wcat, Partial<Spec>> = { joining: { joined: 'w1', sub: 'any' }, subscribing: { joined: 'w2', sub: 'sub' }, paid: { plan: 'paid', sub: 'any' }, non: { joined: 'w3', sub: 'non' } };

export function Pill({ s }: { s: string }): React.ReactElement {
  return <span className={cx(`cmp ${s === 'Sent' || s === 'On' ? 'g' : s === 'Scheduled' ? 'w' : 'h'}`)}>{s}</span>;
}

/** His `mkxSnip`, the Insert bar. A new button links to this site. */
const snippets = (site: string): [string, string, string][] => [
  ['h', 'Heading', '<h2 style="margin:24px 0 8px;font-size:22px;color:#111111">Your heading</h2>'],
  ['p', 'Paragraph', '<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#333333">Write your paragraph here.</p>'],
  ['b', 'Button', `<p style="margin:22px 0"><a href="${site}" style="background:#111111;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:99px;font-weight:bold;display:inline-block">Button text</a></p>`],
  ['i', 'Image', '<img src="https://" alt="" width="536" style="display:block;width:100%;max-width:536px;border-radius:12px;margin:14px 0">'],
  ['d', 'Divider', '<hr style="border:0;border-top:1px solid #eeeeee;margin:22px 0">'],
  ['c', 'Two columns', '<table width="100%" cellpadding="0" cellspacing="0"><tr><td width="50%" valign="top" style="padding-right:10px;font-size:14px;color:#333333"><b>Left</b><br>Text here</td><td width="50%" valign="top" style="padding-left:10px;font-size:14px;color:#333333"><b>Right</b><br>Text here</td></tr></table>'],
  ['s', 'Social links', `<p style="text-align:center;font-size:13px;margin:20px 0"><a href="${site}" style="color:#6a4fd0;margin:0 8px">Website</a></p>`],
];

export function Preview({ html, mobile, testId }: { html: string; mobile?: boolean; testId?: string }): React.ReactElement {
  return <iframe title="Email preview" sandbox="" className={mobile === true ? cx('m') : undefined} srcDoc={previewHtml(html)} data-testid={testId} />;
}

interface Editing extends ComposeSeed { status: Campaign['status'] | null; view: 'd' | 'm' }

const fresh = (type: CampaignType, wcat: Wcat | null, tpl: Template | null): Editing => ({
  id: null, type, wcat: type === 'welcome' ? wcat ?? 'joining' : null, name: '', subject: '', pre: '', html: tpl?.html ?? '', design: tpl?.design ?? null,
  tpl: tpl?.id ?? null, audience: presetOf(type, type === 'welcome' ? wcat ?? 'joining' : null), status: null, view: 'd',
});

export function MarketingEmail(): React.ReactElement {
  const { open, toast } = useLayer();
  const router = useRouter();
  const kind = asKind(useSearchParams()?.get('type'));
  const [load, reload] = useRead<{ campaigns: Campaign[] }>('/api/admin/cms/marketing/campaigns');
  const [tpls] = useRead<{ templates: Template[] }>('/api/admin/cms/marketing/templates');
  const [ed, setEd] = useState<Editing | null>(null);
  const templates = tpls.state === 'ok' ? tpls.value.templates : [];
  const pick = (k: Kind): void => { router.replace(k === 'all' ? '/admin/mkemail' : `/admin/mkemail?type=${encodeURIComponent(k)}`); setEd(null); };
  // A pick in his sidebar closes an open composer, as his data-mkt does (MKXE.on=false).
  const shownKind = useRef(kind);
  useEffect(() => {
    if (shownKind.current !== kind) { shownKind.current = kind; setEd(null); }
  }, [kind]);

  useEffect(() => {
    const seed = takeHandoff('compose');
    if (seed !== null) setEd({ ...seed, status: null, view: 'd' });
  }, []);

  const edit = async (id: string): Promise<void> => {
    const r = await fetch(`/api/admin/cms/marketing/campaigns/${id}`, { cache: 'no-store' }).catch(() => null);
    const body = r !== null && r.ok ? (await r.json() as { campaign: Campaign }) : null;
    if (body === null) { toast('This campaign could not be read.'); return; }
    const c = body.campaign;
    setEd({
      id: c.id, type: (c.type === 'promo' || c.type === 'welcome' ? c.type : 'newsletter'), wcat: c.wcat, name: c.name, subject: c.subject ?? '', pre: c.pre ?? '',
      html: c.html ?? '', design: c.design ?? null, tpl: c.tpl, audience: asSpec(c.audience), status: c.status, view: 'd',
    });
  };

  if (ed !== null) {
    return <Composer ed={ed} setEd={setEd} templates={templates} onDone={() => { setEd(null); reload(); }} />;
  }
  if (load.state === 'loading') return <Empty>Reading campaigns…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const all = load.value.campaigns.filter((c) => c.ch === 'email');
  const rows = all.filter((c) => kind === 'all' || (kind.startsWith('welcome:') ? c.type === 'welcome' && c.wcat === kind.split(':')[1] : c.type === kind));
  const isW = kind === 'welcome' || kind.startsWith('welcome:');
  const newOf = (type: CampaignType, wcat: Wcat | null): void => {
    const t = templates.find((x) => x.kind === type) ?? templates[0] ?? null;
    setEd(fresh(type, wcat, t));
  };
  const n = (t: string): number => all.filter((c) => c.type === t).length;

  return (
    <div className={cx('card')} data-card data-testid="mk-email">
      <Tabs cur={kind.startsWith('welcome:') ? 'welcome' : kind} onPick={(k) => pick(k as Kind)}
        tabs={[{ k: 'all', l: 'All email campaigns', n: all.length }, { k: 'newsletter', l: 'Newsletters', n: n('newsletter') }, { k: 'promo', l: 'Promotional offers', n: n('promo') }, { k: 'welcome', l: 'Welcome emails', n: n('welcome') }]} />
      <div className={cx('row')} style={{ margin: '12px 0 10px' }}><h3 style={{ margin: 0, font: '700 17px var(--cms-fb)' }}>{TITLE(kind)}</h3></div>
      {isW ? (
        <div className={cx('mkwc')} data-testid="mk-welcome-cards">
          {(['joining', 'subscribing', 'paid', 'non'] as Wcat[]).map((w) => (
            <WelcomeCard key={w} w={w} on={kind === `welcome:${w}`} live={all.find((c) => c.wcat === w && c.status === 'On') ?? null}
              onPick={() => pick(`welcome:${w}`)} onNew={() => { pick(`welcome:${w}`); newOf('welcome', w); }} />
          ))}
        </div>
      ) : null}
      <CmsTable id="mkc" name="campaigns" rows={rows} search={['name', 'subject']}
        filters={[{ k: 'status', l: 'Status' }, { k: 'type', l: 'Type', o: ['Newsletter', 'Promotional offer', 'Welcome email'] }]}
        add="New campaign" onAdd={() => {
          const k = kind === 'all' ? 'newsletter' : kind.startsWith('welcome:') ? 'welcome' : kind as CampaignType;
          newOf(k, kind.startsWith('welcome:') ? kind.split(':')[1] as Wcat : null);
        }}
        cols={[
          { k: 'name', l: 'Campaign', f: (r) => <><b>{r.name}</b><small style={{ display: 'block', color: 'var(--cms-faint)' }}>{r.subject ?? ''}</small></> },
          { k: 'type', l: 'Type', v: (r) => TY[r.type] ?? r.type, f: (r) => <span className={cx('rolep')}>{TY[r.type] ?? r.type}{r.wcat !== null ? ` · ${WC[r.wcat].replace('People ', '')}` : ''}</span> },
          { k: 'count', l: 'Sent to', a: 'right', f: (r) => (isAuto(r.wcat) ? `${fmt(r.messages)} so far` : fmt(r.count)) },
          { k: 'status', l: 'Status', f: (r) => <Pill s={r.status} /> },
          { k: 'at', l: 'Date', v: (r) => Date.parse(r.at), f: (r) => `${r.status === 'Scheduled' ? 'Goes out ' : ''}${dS(r.at)}` },
          { k: 'delivered', l: 'Taken by the mail server', a: 'right', f: (r) => (r.messages > 0 ? fmt(r.delivered) : '–') },
          { k: 'failed', l: 'Failed', a: 'right', f: (r) => (r.messages > 0 ? fmt(r.failed) : '–') },
        ]}
        actions={[
          { l: 'View', i: 'eye', fn: (r) => void view(r.id) },
          { l: 'Edit', i: 'edit', if: (r) => r.status === 'Draft' || r.status === 'On' || r.status === 'Off', fn: (r) => void edit(r.id) },
          { l: 'Copy', i: 'copy', fn: (r) => {
            void send(`/api/admin/cms/marketing/campaigns/${r.id}/copy`, 'POST').then((x) => { toast(x.error ?? 'Copied as a draft'); reload(); });
          } },
          { l: 'Delete', if: (r) => r.status !== 'Sent' && r.status !== 'On', fn: (r) => open(
            <ConfirmBox msg={r.status === 'Scheduled' ? `Cancel "${r.name}"? Nothing has gone out yet, and nothing will.` : `Delete "${r.name}"?`} label={r.status === 'Scheduled' ? 'Cancel it' : 'Delete'}
              onYes={async () => {
                const x = await send(`/api/admin/cms/marketing/campaigns/${r.id}`, 'DELETE');
                if (x.error !== null) return x.error;
                toast(r.status === 'Scheduled' ? 'Cancelled' : 'Deleted');
                reload();
                return null;
              }} />,
          ) },
        ]} />
      <p className={cx('sub')} style={{ marginTop: 10 }}>
        Opens and clicks are not tracked: that needs a tracking picture and rewritten links in every email, which this does not add. Every mail sent is in Messaging → History.
      </p>
    </div>
  );

  async function view(id: string): Promise<void> {
    const r = await fetch(`/api/admin/cms/marketing/campaigns/${id}`, { cache: 'no-store' }).catch(() => null);
    const body = r !== null && r.ok ? (await r.json() as { campaign: Campaign }) : null;
    if (body === null) { toast('This campaign could not be read.'); return; }
    const c = body.campaign;
    open(<Modal title={c.name} sub={`${TY[c.type] ?? c.type} · ${fmt(isAuto(c.wcat) ? c.messages : c.count)} recipients · ${c.status}`} testId="mk-view">
      {c.html ? <iframe title="Email" sandbox="" className={cx('mkfr')} srcDoc={previewHtml(c.html)} /> : <Empty>No email written yet.</Empty>}
    </Modal>);
  }
}

function WelcomeCard({ w, on, live, onPick, onNew }: { w: Wcat; on: boolean; live: Campaign | null; onPick: () => void; onNew: () => void }): React.ReactElement {
  const spec = useMemo(() => ({ ...presetOf('welcome', w), ...CARD_SPEC[w] }), [w]);
  const c = useAudienceCount(spec);
  return (
    <div className={cx(on ? 'mkwcc on' : 'mkwcc')} data-testid={`mk-wcard-${w}`}>
      <button type="button" onClick={onPick} style={{ all: 'unset', cursor: 'pointer', display: 'block' }}>
        <b>{WC[w]}</b><div className={cx('mkn')}>{c === null ? '…' : fmt(c.n)}</div><small>{CARD_LINE[w]}</small>
      </button>
      <small data-testid={`mk-wcard-${w}-state`}>{AUTO.includes(w) ? (live === null ? 'None switched on: nobody gets one.' : `On: ${live.name}`) : 'Sent by hand, like a newsletter.'}</small>
      <Btn c="g sm" onClick={onNew} testId={`mk-wnew-${w}`}>+ Welcome email</Btn>
    </div>
  );
}

function Composer({ ed, setEd, templates, onDone }: { ed: Editing; setEd: (e: Editing) => void; templates: Template[]; onDone: () => void }): React.ReactElement {
  const { open, close, toast } = useLayer();
  const router = useRouter();
  const [opts, reloadOpts] = useRead<Audiences>('/api/admin/cms/marketing/audiences');
  const audiences = opts.state === 'ok' ? opts.value : null;
  const count = useAudienceCount(isAuto(ed.wcat) ? null : ed.audience);
  const [busy, setBusy] = useState(false);
  const site = typeof window === 'undefined' ? '' : window.location.origin;
  const set = (o: Partial<Editing>): void => setEd({ ...ed, ...o });
  const auto = ed.type === 'welcome' && isAuto(ed.wcat);
  const insert = (txt: string): void => {
    const ta = document.getElementById('mkhtml') as HTMLTextAreaElement | null;
    const a = ta?.selectionStart ?? ed.html.length;
    const b = ta?.selectionEnd ?? a;
    set({ html: ed.html.slice(0, a) + txt + ed.html.slice(b), tpl: null });
    requestAnimationFrame(() => { if (ta !== null) { ta.focus(); ta.selectionStart = ta.selectionEnd = a + txt.length; } });
  };
  const body = (): Record<string, unknown> => ({
    type: ed.type, wcat: ed.wcat, name: ed.name, subject: ed.subject, pre: ed.pre, html: ed.html, design: ed.design, tpl: ed.tpl, audience: ed.audience,
  });

  /** Save as a draft (or a welcome's words); answers the id, or null with the reason shown. */
  const save = async (): Promise<string | null> => {
    const r = ed.id === null
      ? await send<{ id: string }>('/api/admin/cms/marketing/campaigns', 'POST', body())
      : await send<{ id: string }>(`/api/admin/cms/marketing/campaigns/${ed.id}`, 'PUT', body());
    if (r.error !== null || r.value === null) { toast(r.error ?? 'Nothing was saved.'); return null; }
    set({ id: r.value.id });
    return r.value.id;
  };

  const draft = async (): Promise<void> => {
    setBusy(true);
    const id = await save();
    setBusy(false);
    if (id === null) return;
    toast('Draft saved');
    onDone();
  };

  const test = (): void => {
    open(<FormModal title="Send a test" sub="See it in a real inbox before it goes out" label="Send test" fields={[{ k: 'to', l: 'Send to', t: 'email' }]}
      save={async (o) => {
        const to = String(o['to'] ?? '').trim();
        if (!/^\S+@\S+\.\S+$/.test(to)) return 'Check the email address';
        const r = await send('/api/admin/cms/marketing/test', 'POST', { to, subject: ed.subject || ed.name || 'Untitled', html: ed.html });
        if (r.error !== null) return r.error;
        toast(`Test queued for ${to}. It is in Messaging → History.`);
        return null;
      }} />);
  };

  const switchOn = async (on: boolean): Promise<void> => {
    setBusy(true);
    const id = await save();
    if (id === null) { setBusy(false); return; }
    const r = await send(`/api/admin/cms/marketing/campaigns/${id}/welcome`, 'POST', { on });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    set({ id, status: on ? 'On' : 'Off' });
    toast(on ? 'Switched on' : 'Switched off');
  };

  const sendModal = (): void => {
    const n = count?.n ?? 0;
    if (n === 0) { toast('Pick who to send to first'); return; }
    if (ed.subject.trim() === '' || ed.html.trim() === '') { toast('Add a subject and the email content'); return; }
    const t = new Date(Date.now() + 86_400_000);
    t.setMinutes(0, 0, 0);
    const local = new Date(t.getTime() - t.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    open(<SendModal n={n} subject={ed.subject} defaultAt={local} onGo={async (at) => {
      const id = await save();
      if (id === null) return 'Nothing was sent.';
      const r = await send<{ people: number; scheduled: boolean }>(`/api/admin/cms/marketing/campaigns/${id}/send`, 'POST', at === null ? {} : { at });
      if (r.error !== null || r.value === null) return r.error ?? 'Nothing was sent.';
      toast(r.value.scheduled ? `Scheduled for ${fmt(r.value.people)} people` : `Sent to ${fmt(r.value.people)} people`);
      close();
      onDone();
      return null;
    }} />);
  };

  const saveTpl = (): void => {
    open(<FormModal title="Save as a template" sub="It will appear in Email templates" fields={[{ k: 'name', l: 'Template name' }]}
      save={async (o) => {
        const name = String(o['name'] ?? '').trim();
        if (name === '') return 'Give it a name';
        const r = await send('/api/admin/cms/marketing/templates', 'POST', { name, kind: ed.type, html: ed.html, design: ed.design });
        if (r.error !== null) return r.error;
        toast('Template saved');
        return null;
      }} />);
  };

  const designer = (): void => {
    keepComposer({ id: ed.id, type: ed.type, wcat: ed.wcat, name: ed.name, subject: ed.subject, pre: ed.pre, html: ed.html, design: ed.design, tpl: ed.tpl, audience: ed.audience });
    handOver({ kind: 'design', seed: { design: ed.design, name: ed.name || 'Email design', tid: null, ret: 'composer', starter: ed.type === 'promo' ? 'promo' : ed.type === 'welcome' ? 'welcome' : 'news' } });
    router.push('/admin/mkdesign');
  };

  const tplName = ed.tpl === null ? (ed.design !== null ? 'Designed' : 'Custom') : (templates.find((t) => t.id === ed.tpl)?.name ?? 'Custom');
  const pickSeg = (id: string): void => {
    const s = audiences?.segs.find((x) => x.id === id);
    if (s === undefined) return;
    set({ audience: asSpec(s.spec) });
    toast('Audience loaded');
  };

  return (
    <div className={cx('card')} data-card data-testid="mk-composer">
      <div className={cx('mkh')}>
        <Btn c="g sm" onClick={onDone} testId="mk-back">← Back to campaigns</Btn>
        <b style={{ font: '700 16px var(--cms-fb)' }}>{ed.id === null ? `New ${(TY[ed.type] ?? ed.type).toLowerCase()}` : `Edit ${(TY[ed.type] ?? ed.type).toLowerCase()}`}</b>
        <span className={cx('sp')} />
        <Btn c="g sm" onClick={() => void draft()} disabled={busy} testId="mk-draft">Save draft</Btn>
        <Btn c="g sm" onClick={test} testId="mk-test">Send a test</Btn>
        {auto ? (
          <div className={cx('row')} style={{ gap: 8, fontWeight: 600, fontSize: 13 }} data-testid="mk-switch">
            <Sw on={ed.status === 'On'} disabled={busy} label="Switched on" onChange={(v) => void switchOn(v)} />{ed.status === 'On' ? 'Switched on' : 'Switched off'}
          </div>
        ) : <Btn c="vi" i="send" onClick={sendModal} disabled={busy} testId="mk-send">Send or schedule</Btn>}
      </div>
      <div className={cx('mkgrid')}>
        <div className={cx('mkmain')}>
          <div className={cx('mksec')}><h4>1 · Details</h4>
            <div className={cx('g2')}>
              <div><label className={cx('fl')} htmlFor="mk_name">Campaign name (only you see this)</label>
                <input id="mk_name" value={ed.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. December newsletter" data-testid="mk-name" /></div>
              <div><label className={cx('fl')} htmlFor="mk_type">Type</label>
                <select id="mk_type" value={ed.type} disabled={ed.status === 'On' || ed.status === 'Off'} data-testid="mk-type" onChange={(e) => {
                  const type = e.target.value as CampaignType;
                  const wcat = type === 'welcome' ? ed.wcat ?? 'joining' : null;
                  set({ type, wcat, audience: presetOf(type, wcat) });
                }}>
                  <option value="newsletter">Newsletter</option><option value="promo">Promotional offer</option><option value="welcome">Welcome email</option>
                </select></div>
              {ed.type === 'welcome' ? (
                <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="mk_wcat">Welcome email for</label>
                  <select id="mk_wcat" value={ed.wcat ?? 'joining'} disabled={ed.status === 'On' || ed.status === 'Off'} data-testid="mk-wcat"
                    onChange={(e) => { const w = e.target.value as Wcat; set({ wcat: w, audience: presetOf('welcome', w) }); }}>
                    {(Object.keys(WC) as Wcat[]).map((k) => <option key={k} value={k}>{WC[k]}</option>)}
                  </select></div>
              ) : null}
              <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="mk_subject">Subject line</label>
                <input id="mk_subject" value={ed.subject} onChange={(e) => set({ subject: e.target.value })} placeholder="You can use {name}" data-testid="mk-subject" /></div>
              <div><label className={cx('fl')} htmlFor="mk_pre">Preview text</label>
                <input id="mk_pre" value={ed.pre} onChange={(e) => set({ pre: e.target.value })} placeholder="Shown next to the subject" /></div>
              <div><label className={cx('fl')} htmlFor="mk_from">From</label>
                <select id="mk_from" disabled><option>Costume AI Studio, from the mail server&apos;s address</option></select>
                <small className={cx('sub')}>Every mail goes from the address set for the mail server.</small></div>
            </div>
          </div>
          <div className={cx('mksec')}><h4>2 · Who gets it</h4>
            {auto ? (
              <p className={cx('sub')} data-testid="mk-moment">{MOMENT[ed.wcat ?? 'joining']} Switch it on when it is ready; only one welcome for each moment is on at a time.</p>
            ) : (
              <>
                <div className={cx('row')} style={{ marginBottom: 8, gap: 8 }}>
                  <label className={cx('fl')} style={{ margin: 0 }} htmlFor="mk_seg">Start from a saved audience</label>
                  <select id="mk_seg" value="" onChange={(e) => pickSeg(e.target.value)}>
                    <option value="">Choose…</option>{(audiences?.segs ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <Audience spec={ed.audience} onChange={(s) => set({ audience: s })} opts={audiences} reloadOpts={reloadOpts} />
              </>
            )}
          </div>
          <div className={cx('mksec')}><h4>3 · The email</h4>
            <div className={cx('row')} style={{ marginBottom: 10, gap: 8 }}>
              <Btn c="vi sm" onClick={designer} testId="mk-open-designer">Open the email designer</Btn><span className={cx('sub')}>Build it with blocks instead of HTML.</span>
            </div>
            <label className={cx('fl')}>Start from a template</label>
            <div className={cx('mktpl')}>
              {templates.map((t) => (
                <button key={t.id} type="button" className={ed.tpl === t.id ? cx('on') : undefined} style={{ ['--tc' as string]: '#6a4fd0' }}
                  onClick={() => set({ html: t.html, design: t.design ?? null, tpl: t.id })} data-testid="mk-tpl-pick">
                  <i /><b>{t.name}</b><small>{t.kind}</small>
                </button>
              ))}
            </div>
            <div className={cx('mkbar')}>
              <span>Insert</span>{snippets(site).map(([k, l, h]) => <Btn key={k} c="g sm" onClick={() => insert(h)}>{l}</Btn>)}
              <span style={{ marginLeft: 8 }}>Fill in</span>{['{name}', '{city}', '{unsubscribe}'].map((v) => <Btn key={v} c="g sm mono" onClick={() => insert(v)}>{v}</Btn>)}
              <span className={cx('sp')} />
              <div className={cx('seg')}>
                <button type="button" className={ed.view === 'd' ? cx('on') : undefined} onClick={() => set({ view: 'd' })}>Desktop</button>
                <button type="button" className={ed.view === 'm' ? cx('on') : undefined} onClick={() => set({ view: 'm' })}>Mobile</button>
              </div>
            </div>
            <div className={cx('mked')}>
              <div><label className={cx('fl')} htmlFor="mkhtml">HTML (write or paste your own)</label>
                <textarea id="mkhtml" className={cx('mkhtml')} spellCheck={false} value={ed.html} data-testid="mk-html"
                  onChange={(e) => set({ html: e.target.value, tpl: null, design: null })} /></div>
              <div><label className={cx('fl')}>Preview</label><div className={cx('mkpv')}><Preview html={ed.html} mobile={ed.view === 'm'} testId="mk-preview" /></div></div>
            </div>
            <div className={cx('row')} style={{ marginTop: 8 }}>
              <Btn c="g sm" onClick={saveTpl} testId="mk-save-tpl">Save as a template</Btn>
              <span className={cx('sub')} style={{ marginLeft: 8 }}>Preview shows sample values for {'{name}'} and {'{city}'}. Every email gets an unsubscribe link: where it has no {'{unsubscribe}'}, a line with the link is added at the foot.</span>
            </div>
          </div>
        </div>
        <aside className={cx('mksum')} data-testid="mk-summary">
          <h4>Summary</h4>
          <div className={cx('mks')}><span>People</span><b data-testid="mk-summary-people">{auto ? 'Each, at the moment' : count === null ? '…' : fmt(count.n)}</b></div>
          <div className={cx('mks')}><span>Type</span><b>{TY[ed.type]}{ed.wcat !== null ? ` · ${WC[ed.wcat].replace('People ', '')}` : ''}</b></div>
          <div className={cx('mks')}><span>Subject</span><b>{ed.subject || 'Not written yet'}</b></div>
          <div className={cx('mks')}><span>Template</span><b>{tplName}</b></div>
        </aside>
      </div>
    </div>
  );
}

function SendModal({ n, subject, defaultAt, onGo }: { n: number; subject: string; defaultAt: string; onGo: (at: string | null) => Promise<string | null> }): React.ReactElement {
  const { close, toast } = useLayer();
  const [later, setLater] = useState(false);
  const [when, setWhen] = useState(defaultAt);
  const [busy, setBusy] = useState(false);
  const go = async (): Promise<void> => {
    let at: string | null = null;
    if (later) {
      const t = new Date(when).getTime();
      if (!Number.isFinite(t) || t < Date.now()) { toast('Pick a time in the future'); return; }
      at = new Date(t).toISOString();
    }
    setBusy(true);
    const err = await onGo(at);
    setBusy(false);
    if (err !== null) toast(err);
  };
  return (
    <Modal title={`Send to ${fmt(n)} ${n === 1 ? 'person' : 'people'}`} sub={subject || 'No subject yet'} testId="mk-send-modal"
      foot={<><Btn onClick={close}>Cancel</Btn><Btn c="vi" i="send" onClick={() => void go()} disabled={busy} testId="mk-send-confirm">Confirm</Btn></>}>
      <div className={cx('mkrow')}><label className={cx('row')} style={{ gap: 8, fontWeight: 600 }}><input type="radio" name="mksw" checked={!later} onChange={() => setLater(false)} /> Send now</label></div>
      <div className={cx('mkrow')}><label className={cx('row')} style={{ gap: 8, fontWeight: 600 }}><input type="radio" name="mksw" checked={later} onChange={() => setLater(true)} data-testid="mk-later" /> Schedule for</label>
        <input type="datetime-local" value={when} onChange={(e) => { setWhen(e.target.value); setLater(true); }} style={{ marginTop: 6 }} aria-label="Schedule for" /></div>
      <p className={cx('sub')}>People who are not subscribed are left out unless you chose them in the audience. An address that unsubscribed never gets it.</p>
    </Modal>
  );
}
