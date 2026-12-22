'use client';

/**
 * SIR'S WHATSAPP CAMPAIGNS (Costume CMS, 14 December: VIEWS.mkwa and
 * mkxWAComposer). His campaign table and his composer: the message, his
 * starting templates, the fill-ins, a picture, who gets it, and the preview
 * bubble.
 *
 * No WhatsApp provider is connected to this platform, so a campaign is
 * written and kept as a draft (0215 refuses any other state for one), and the
 * screen says so where his "Send or schedule" would be.
 *
 * Where it departs from his file: his {uid} fill-in is not offered (people
 * have no public ID number here), so his Welcome and Reminder templates are
 * without it; his Offer template is left out because it names a Pro plan and
 * a discount code nobody has set up. A picture is JPG, PNG or WebP; GIFs are
 * not stored by the CMS image store.
 */
import { useState } from 'react';

import { send, uploadImage, useRead } from '../api';
import { Btn, Empty, Note } from '../bits';
import { CmsTable } from '../CmsTable';
import { cx, dS, fmt } from '../format';
import { ConfirmBox, Modal, useLayer } from '../layer';
import { Audience, useAudienceCount } from '../marketing/Audience';
import { asSpec, sample, specOf, type Audiences, type Campaign, type Spec } from '../marketing/model';

const NO_PROVIDER = 'Sending waits for a WhatsApp provider; nothing is sent from here yet.';

/** His MKXWT, without {uid} and without the Offer (see above). */
const STARTS: [string, string][] = [
  ['Welcome', 'Welcome to Costume AI Studio, {name}! Reply here any time.'],
  ['Reminder', 'Hi {name}, a quick reminder to complete your profile so production houses can find you.'],
  ['New gig', 'Hi {name}, a new gig in {city} matches your profile. Open Costume AI Studio to apply.'],
];

interface Wa { id: string | null; name: string; msg: string; picture: string | null; audience: Spec }
const SHA = /\/api\/cms-image\/([0-9a-f]{64})$/;

export function MarketingWhatsApp(): React.ReactElement {
  const { open, toast } = useLayer();
  const [load, reload] = useRead<{ campaigns: Campaign[] }>('/api/admin/cms/marketing/campaigns');
  const [ed, setEd] = useState<Wa | null>(null);

  const read = async (id: string): Promise<Campaign | null> => {
    const r = await fetch(`/api/admin/cms/marketing/campaigns/${id}`, { cache: 'no-store' }).catch(() => null);
    const body = r !== null && r.ok ? (await r.json() as { campaign: Campaign }) : null;
    if (body === null) toast('This campaign could not be read.');
    return body?.campaign ?? null;
  };

  if (ed !== null) return <WaComposer ed={ed} setEd={setEd} onDone={() => { setEd(null); reload(); }} />;
  if (load.state === 'loading') return <Empty>Reading campaigns…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const rows = load.value.campaigns.filter((c) => c.ch === 'whatsapp');

  return (
    <div className={cx('card')} data-card data-testid="mk-wa">
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>Send an offer, a welcome or a reminder to people on WhatsApp. Everyone is reached on the WhatsApp number they gave when they registered.</p>
      <p className={cx('sub')} style={{ margin: '0 0 10px' }} data-testid="mk-wa-provider"><b>{NO_PROVIDER}</b> Campaigns written here are kept as drafts until one is connected.</p>
      <CmsTable id="mkw" name="campaigns" rows={rows} search={['name', 'msg']} filters={[{ k: 'status', l: 'Status' }]}
        add="New campaign" onAdd={() => setEd({ id: null, name: '', msg: 'Hi {name}, ', picture: null, audience: specOf({ sub: 'any' }) })}
        cols={[
          { k: 'name', l: 'Campaign', f: (r) => <><b>{r.name}</b><small style={{ display: 'block', color: 'var(--cms-faint)' }}>{r.msg ?? ''}</small></> },
          { k: 'count', l: 'Sent to', a: 'right', f: () => '–' },
          { k: 'status', l: 'Status', f: (r) => <span className={cx('cmp h')}>{r.status}</span> },
          { k: 'at', l: 'Date', v: (r) => Date.parse(r.at), f: (r) => dS(r.at) },
        ]}
        actions={[
          { l: 'View', i: 'eye', fn: (r) => void read(r.id).then((c) => {
            if (c === null) return;
            open(<Modal title={c.name} sub={`WhatsApp · ${c.status}`} testId="mk-wa-view"><Bubble msg={c.msg ?? ''} picture={c.picture} /><p className={cx('sub')}>{NO_PROVIDER}</p></Modal>);
          }) },
          { l: 'Edit', i: 'edit', fn: (r) => void read(r.id).then((c) => {
            if (c !== null) setEd({ id: c.id, name: c.name, msg: c.msg ?? '', picture: c.picture, audience: asSpec(c.audience) });
          }) },
          { l: 'Copy', i: 'copy', fn: (r) => { void send(`/api/admin/cms/marketing/campaigns/${r.id}/copy`, 'POST').then((x) => { toast(x.error ?? 'Copied as a draft'); reload(); }); } },
          { l: 'Delete', fn: (r) => open(<ConfirmBox msg={`Delete "${r.name}"?`} label="Delete" onYes={async () => {
            const x = await send(`/api/admin/cms/marketing/campaigns/${r.id}`, 'DELETE');
            if (x.error !== null) return x.error;
            toast('Deleted');
            reload();
            return null;
          }} />) },
        ]} />
    </div>
  );
}

function Bubble({ msg, picture }: { msg: string; picture: string | null }): React.ReactElement {
  return (
    <div className={cx('wab')}>
      <div className={cx('wam')} data-testid="mk-wa-bubble">{picture !== null ? <img src={picture} alt="" /> : null}{sample(msg)}</div>
    </div>
  );
}

function WaComposer({ ed, setEd, onDone }: { ed: Wa; setEd: (e: Wa) => void; onDone: () => void }): React.ReactElement {
  const { toast } = useLayer();
  const [opts, reloadOpts] = useRead<Audiences>('/api/admin/cms/marketing/audiences');
  const audiences = opts.state === 'ok' ? opts.value : null;
  const count = useAudienceCount(ed.audience);
  const [busy, setBusy] = useState(false);
  const set = (o: Partial<Wa>): void => setEd({ ...ed, ...o });
  const insert = (v: string): void => {
    const ta = document.getElementById('mkwmsg') as HTMLTextAreaElement | null;
    const a = ta?.selectionStart ?? ed.msg.length;
    const b = ta?.selectionEnd ?? a;
    set({ msg: ed.msg.slice(0, a) + v + ed.msg.slice(b) });
    requestAnimationFrame(() => { if (ta !== null) { ta.focus(); ta.selectionStart = ta.selectionEnd = a + v.length; } });
  };
  const save = async (): Promise<void> => {
    if (ed.msg.trim() === '') { toast('Write the message first'); return; }
    setBusy(true);
    const payload = { ch: 'whatsapp', type: 'whatsapp', name: ed.name, msg: ed.msg, pictureSha: ed.picture?.match(SHA)?.[1] ?? null, audience: ed.audience };
    const r = ed.id === null
      ? await send<{ id: string }>('/api/admin/cms/marketing/campaigns', 'POST', payload)
      : await send<{ id: string }>(`/api/admin/cms/marketing/campaigns/${ed.id}`, 'PUT', payload);
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    toast('Draft saved');
    onDone();
  };
  const pickSeg = (id: string): void => {
    const s = audiences?.segs.find((x) => x.id === id);
    if (s === undefined) return;
    set({ audience: asSpec(s.spec) });
    toast('Audience loaded');
  };

  return (
    <div className={cx('card')} data-card data-testid="mk-wa-composer">
      <div className={cx('mkh')}>
        <Btn c="g sm" onClick={onDone}>← Back to campaigns</Btn>
        <b style={{ font: '700 16px var(--cms-fb)' }}>{ed.id === null ? 'New WhatsApp campaign' : 'Edit WhatsApp campaign'}</b>
        <span className={cx('sp')} />
        <Btn c="g sm" onClick={() => void save()} disabled={busy} testId="mk-wa-draft">Save draft</Btn>
        <Btn c="vi" i="send" disabled title={NO_PROVIDER}>Send or schedule</Btn>
      </div>
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>{NO_PROVIDER}</p>
      <div className={cx('mkgrid')}>
        <div className={cx('mkmain')}>
          <div className={cx('mksec')}><h4>1 · Message</h4>
            <label className={cx('fl')} htmlFor="mkw_name">Campaign name (only you see this)</label>
            <input id="mkw_name" value={ed.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Profile reminder, December" data-testid="mk-wa-name" />
            <label className={cx('fl')} style={{ marginTop: 10 }}>Start from a template</label>
            <div className={cx('mkcs')}>{STARTS.map(([l, m]) => <button key={l} type="button" className={cx('mkc')} onClick={() => set({ msg: m })}>{l}</button>)}</div>
            <label className={cx('fl')} style={{ marginTop: 10 }} htmlFor="mkwmsg">Message</label>
            <textarea id="mkwmsg" rows={5} value={ed.msg} onChange={(e) => set({ msg: e.target.value })} data-testid="mk-wa-msg" />
            <div className={cx('mkbar')} style={{ marginTop: 6 }}><span>Fill in</span>{['{name}', '{city}'].map((v) => <Btn key={v} c="g sm mono" onClick={() => insert(v)}>{v}</Btn>)}</div>
            <label className={cx('fl')} style={{ marginTop: 10 }} htmlFor="mkw_pic">Picture (optional)</label>
            <div className={cx('row')} style={{ gap: 8 }}>
              <input id="mkw_pic" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => {
                const f = e.target.files?.[0];
                if (f === undefined) return;
                void uploadImage(f, 'whatsapp').then((r) => { if (r.url === null) { toast(r.error ?? 'The picture was not stored.'); return; } set({ picture: r.url }); toast('Picture added'); });
              }} />
              {ed.picture !== null ? <Btn c="g sm" onClick={() => set({ picture: null })}>Remove picture</Btn> : null}
            </div>
            <small className={cx('sub')}>JPG, PNG or WebP. GIFs are not stored yet.</small>
          </div>
          <div className={cx('mksec')}><h4>2 · Who gets it</h4>
            <div className={cx('row')} style={{ marginBottom: 8, gap: 8 }}>
              <label className={cx('fl')} style={{ margin: 0 }} htmlFor="mkw_seg">Start from a saved audience</label>
              <select id="mkw_seg" value="" onChange={(e) => pickSeg(e.target.value)}>
                <option value="">Choose…</option>{(audiences?.segs ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <Audience spec={ed.audience} onChange={(s) => set({ audience: s })} opts={audiences} reloadOpts={reloadOpts} />
          </div>
        </div>
        <aside className={cx('mksum')}>
          <h4>Summary</h4>
          <div className={cx('mks')}><span>People who match</span><b data-testid="mk-wa-people">{count === null ? '…' : fmt(count.n)}</b></div>
          <div className={cx('mks')}><span>Picture</span><b>{ed.picture !== null ? 'Added' : 'None'}</b></div>
          <h4 style={{ marginTop: 14 }}>Preview</h4>
          <Bubble msg={ed.msg} picture={ed.picture} />
        </aside>
      </div>
    </div>
  );
}
