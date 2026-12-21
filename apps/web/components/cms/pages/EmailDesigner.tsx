'use client';

/**
 * SIR'S EMAIL DESIGNER (Costume CMS, 14 December: VIEWS.mkdesign and the edz*
 * handlers): blocks on the left, the email in the middle, the chosen block's
 * words, colours and spacing on the right. Undo and Redo, Desktop and Mobile,
 * Preview, the HTML, Send a test, Save as a template, and "Use in this email"
 * (from a campaign) or "Create a campaign".
 *
 * What it builds is saved into Email templates: the blocks (`design`) and the
 * HTML they make, both kept by 0215. The model and the HTML are
 * marketing/email-blocks.ts, which says where it departs from his file.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { getJson, send, uploadImage } from '../api';
import { Btn } from '../bits';
import { cx } from '../format';
import { ConfirmBox, FormModal, Modal, useLayer } from '../layer';
import {
  asDesign, blankDesign, blockId, designHtml, FIELDS, FONTS, GLYPH, LABEL, makeBlock, renderBlock, STARTERS, starter, TYPES,
  type Block, type BlockType, type Design, type FieldDef,
} from '../marketing/email-blocks';
import { handOver, presetOf, previewHtml, takeComposer, takeHandoff, type Template } from '../marketing/model';

type Ret = 'composer' | 'tpl';

export function EmailDesigner(): React.ReactElement {
  const { open, close, toast } = useLayer();
  const router = useRouter();
  const params = useSearchParams();
  const site = typeof window === 'undefined' ? '' : window.location.origin;
  const [d, setD] = useState<Design>(() => ({ ...blankDesign(), blocks: [] }));
  const [name, setName] = useState('Untitled email');
  const [tid, setTid] = useState<string | null>(null);
  const [ret, setRet] = useState<Ret>('tpl');
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<'d' | 'm'>('d');
  const [tab, setTab] = useState<'b' | 's'>('b');
  const undo = useRef<string[]>([]);
  const redo = useRef<string[]>([]);
  const lastPush = useRef(0);
  const [, tick] = useState(0);
  const [ready, setReady] = useState(false);

  /* Opened from a template ("Edit design"), a starter, or the composer. The
     hand-over is read ONCE: a second run (React's strict mode runs effects
     twice in development) would find it gone and lay a starter over it. */
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const seed = takeHandoff('design');
    const tpl = params.get('template');
    if (seed !== null) {
      const got = asDesign(seed.design);
      setD(got ?? { ...blankDesign(), blocks: starter(seed.starter ?? 'blank', site) });
      setName(seed.name);
      setTid(seed.tid);
      setRet(seed.ret);
      setReady(true);
      return;
    }
    if (tpl !== null) {
      void getJson<{ templates: Template[] }>('/api/admin/cms/marketing/templates').then((r) => {
        const t = r.state === 'ok' ? r.value.templates.find((x) => x.id === tpl) ?? null : null;
        const got = t === null ? null : asDesign(t.design);
        if (t !== null && got !== null) { setD(got); setName(t.name); setTid(t.id); }
        else toast('That template has no design to open; this is a fresh one.');
        setReady(true);
      });
      return;
    }
    const k = params.get('start');
    setD({ ...blankDesign(), blocks: starter(k !== null && k in STARTERS ? k : 'news', site) });
    setReady(true);
  }, [params, site, toast]);

  const push = useCallback((force: boolean): void => {
    const now = Date.now();
    if (!force && now - lastPush.current < 900) return;
    lastPush.current = now;
    undo.current.push(JSON.stringify(d));
    if (undo.current.length > 60) undo.current.shift();
    redo.current = [];
  }, [d]);
  const change = (next: Design, force = true): void => { push(force); setD(next); };
  const selected = d.blocks.find((b) => b.id === sel) ?? null;

  const add = (t: BlockType, at?: number): void => {
    const nb = makeBlock(t, site);
    const i = at ?? (sel !== null ? d.blocks.findIndex((b) => b.id === sel) + 1 : d.blocks.length);
    const blocks = [...d.blocks];
    blocks.splice(i, 0, nb);
    change({ ...d, blocks });
    setSel(nb.id);
    setTab('b');
  };
  const act = (a: 'up' | 'dn' | 'dup' | 'del', id: string): void => {
    const blocks = [...d.blocks];
    const i = blocks.findIndex((b) => b.id === id);
    const b = blocks[i];
    if (i < 0 || b === undefined) return;
    if (a === 'up' && i > 0) { blocks.splice(i, 1); blocks.splice(i - 1, 0, b); }
    else if (a === 'dn' && i < blocks.length - 1) { blocks.splice(i, 1); blocks.splice(i + 1, 0, b); }
    else if (a === 'dup') { const c = { ...b, id: blockId() } as Block; blocks.splice(i + 1, 0, c); setSel(c.id); }
    else if (a === 'del') { blocks.splice(i, 1); if (sel === id) setSel(null); }
    else return;
    change({ ...d, blocks });
  };
  const move = (id: string, to: number): void => {
    const blocks = [...d.blocks];
    const i = blocks.findIndex((b) => b.id === id);
    const b = blocks[i];
    if (i < 0 || b === undefined) return;
    blocks.splice(i, 1);
    blocks.splice(to > i ? to - 1 : to, 0, b);
    change({ ...d, blocks });
  };
  const setField = (k: string, v: string | number, force = false): void => {
    if (selected === null) return;
    change({ ...d, blocks: d.blocks.map((b) => (b.id === selected.id ? { ...b, [k]: v } as Block : b)) }, force);
  };
  const doUndo = (): void => {
    const prev = undo.current.pop();
    if (prev === undefined) return;
    redo.current.push(JSON.stringify(d));
    setD(JSON.parse(prev) as Design);
    tick((x) => x + 1);
  };
  const doRedo = (): void => {
    const next = redo.current.pop();
    if (next === undefined) return;
    undo.current.push(JSON.stringify(d));
    setD(JSON.parse(next) as Design);
    tick((x) => x + 1);
  };

  /* Drag and drop: a palette block onto the canvas, or a block to a new place. */
  const drag = useRef<{ add?: BlockType; move?: string } | null>(null);
  const [line, setLine] = useState<number | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const indexAt = (y: number): number => {
    const els = Array.from(canvasRef.current?.querySelectorAll<HTMLElement>('[data-edzb]') ?? []);
    for (let k = 0; k < els.length; k += 1) {
      const r = els[k]?.getBoundingClientRect();
      if (r !== undefined && y < r.top + r.height / 2) return k;
    }
    return els.length;
  };

  const html = (): string => designHtml(d);
  const leave = (): void => {
    const go = (): void => router.push(ret === 'composer' ? '/admin/mkemail' : '/admin/mktpl');
    const back = (): void => {
      if (ret === 'composer') { const c = takeComposer(); if (c !== null) handOver({ kind: 'compose', seed: c }); }
      go();
    };
    if (undo.current.length > 0) open(<ConfirmBox msg="Leave the designer? Changes you have not saved or used will be lost." label="Leave" onYes={async () => { back(); return null; }} />);
    else back();
  };
  const preview = (): void => {
    open(<Modal title="Preview" sub={view === 'm' ? 'Mobile' : 'Desktop'} testId="edz-preview">
      <div style={{ background: '#f3f1ec', borderRadius: 10, padding: 10, display: 'flex', justifyContent: 'center' }}>
        <iframe title="Email preview" sandbox="" style={{ border: 0, width: view === 'm' ? 375 : Math.min(d.w + 40, 700), height: 480, background: '#fff' }} srcDoc={previewHtml(html())} />
      </div>
    </Modal>);
  };
  const code = (): void => {
    const h = html();
    open(<Modal title="HTML of this email" sub="Copy it into any email tool, or download it." testId="edz-code"
      foot={<><Btn onClick={() => { void navigator.clipboard.writeText(h).then(() => toast('Copied'), () => toast('Select the text and copy it')); }}>Copy</Btn>
        <Btn c="vi" onClick={() => { const url = URL.createObjectURL(new Blob([h], { type: 'text/html' })); const a = document.createElement('a'); a.href = url; a.download = `${(name || 'email').replace(/\W+/g, '-').toLowerCase()}.html`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }}>Download .html</Btn>
        <Btn onClick={close}>Close</Btn></>}>
      <textarea readOnly rows={14} value={h} style={{ width: '100%', font: '11.5px/1.5 var(--cms-fm)', background: '#1c1a24', color: '#d9d4f0', border: 0, borderRadius: 10, padding: 10, boxSizing: 'border-box' }} />
      <p className={cx('sub')}>Pictures you upload are kept on this site and linked from the email.</p>
    </Modal>);
  };
  const test = (): void => {
    open(<FormModal title="Send a test" sub="See it in a real inbox" label="Send test" fields={[{ k: 'to', l: 'Send to', t: 'email' }]}
      save={async (o) => {
        const to = String(o['to'] ?? '').trim();
        if (!/^\S+@\S+\.\S+$/.test(to)) return 'Check the email address';
        const r = await send('/api/admin/cms/marketing/test', 'POST', { to, subject: name || 'Untitled email', html: html() });
        if (r.error !== null) return r.error;
        toast(`Test queued for ${to}. It is in Messaging → History.`);
        return null;
      }} />);
  };
  const save = (): void => {
    open(<FormModal title={tid !== null ? 'Update this template' : 'Save as a template'} sub="Appears in Email templates" vals={{ name, kind: 'newsletter' }}
      fields={[{ k: 'name', l: 'Name' }, { k: 'kind', l: 'For', t: 'select', o: ['newsletter', 'promo', 'welcome'] }]}
      save={async (o) => {
        const n = String(o['name'] ?? '').trim();
        if (n === '') return 'Give it a name';
        const payload = { name: n, kind: String(o['kind'] ?? 'newsletter'), html: html(), design: d };
        const r = tid !== null
          ? await send<{ id: string }>(`/api/admin/cms/marketing/templates/${tid}`, 'PUT', payload)
          : await send<{ id: string }>('/api/admin/cms/marketing/templates', 'POST', payload);
        if (r.error !== null || r.value === null) return r.error ?? 'Nothing was saved.';
        setTid(r.value.id);
        setName(n);
        undo.current = [];
        tick((x) => x + 1);
        toast('Template saved');
        return null;
      }} />);
  };
  const use = (): void => {
    const c = takeComposer();
    if (c === null) { toast('The email this design was for is no longer open. Use Create a campaign instead.'); return; }
    handOver({ kind: 'compose', seed: { ...c, html: html(), design: d, tpl: null } });
    toast('Design added to your email');
    router.push('/admin/mkemail');
  };
  const campaign = (): void => {
    handOver({ kind: 'compose', seed: { id: null, type: 'newsletter', wcat: null, name, subject: '', pre: '', html: html(), design: d, tpl: tid, audience: presetOf('newsletter', null) } });
    router.push('/admin/mkemail');
  };
  const startFrom = (k: string): void => {
    const go = (): void => { change({ ...d, blocks: starter(k, site) }); setSel(null); };
    if (d.blocks.length > 0) open(<ConfirmBox msg="Replace what is on the canvas with this layout?" label="Replace" onYes={async () => { go(); return null; }} />);
    else go();
  };

  const palette = (
    <>
      <h4>Blocks</h4>
      <div className={cx('edzpal')}>
        {TYPES.map((t) => (
          <button key={t} type="button" draggable onClick={() => add(t)} data-testid={`edz-add-${t}`}
            onDragStart={(e) => { drag.current = { add: t }; e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('text/plain', 'edz'); }}>
            <i>{GLYPH[t]}</i>{LABEL[t]}
          </button>
        ))}
      </div>
      <h4 style={{ marginTop: 14 }}>Start from</h4>
      <div className={cx('mkcs')}>{Object.entries(STARTERS).map(([k, l]) => <button key={k} type="button" className={cx('mkc')} onClick={() => startFrom(k)}>{l}</button>)}</div>
    </>
  );
  const whole = (
    <>
      <h4>Whole email</h4>
      <ColourField label="Page background" v={d.bg} onChange={(v) => change({ ...d, bg: v }, false)} />
      <ColourField label="Email background" v={d.cbg} onChange={(v) => change({ ...d, cbg: v }, false)} />
      <div className={cx('edzf c')}><label htmlFor="edz_w">Width</label><input id="edz_w" type="number" value={d.w} style={{ width: 80 }} onChange={(e) => change({ ...d, w: Number(e.target.value) || 0 }, false)} /></div>
      <div className={cx('edzf c')}><label htmlFor="edz_r">Corner roundness</label><input id="edz_r" type="number" value={d.radius} style={{ width: 80 }} onChange={(e) => change({ ...d, radius: Number(e.target.value) || 0 }, false)} /></div>
      <ColourField label="Link colour" v={d.link} onChange={(v) => change({ ...d, link: v }, false)} />
      <div className={cx('edzf')}><label htmlFor="edz_f">Font</label>
        <select id="edz_f" value={d.font} onChange={(e) => change({ ...d, font: e.target.value })}>{FONTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      <p className={cx('sub')}>Click a block on the canvas to change its words, colours and spacing.</p>
    </>
  );

  return (
    <div className={cx('card edz')} data-card data-testid="edz">
      <div className={cx('mkh')}>
        <Btn c="g sm" onClick={leave} testId="edz-back">← {ret === 'composer' ? 'Back to the email' : 'Back'}</Btn>
        <input className={cx('edzname')} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this design" aria-label="Name this design" data-testid="edz-name" />
        <span className={cx('sp')} />
        <Btn c="g sm" onClick={doUndo} disabled={undo.current.length === 0} testId="edz-undo">Undo</Btn>
        <Btn c="g sm" onClick={doRedo} disabled={redo.current.length === 0} testId="edz-redo">Redo</Btn>
        <div className={cx('seg')}>
          <button type="button" className={view === 'd' ? cx('on') : undefined} onClick={() => setView('d')}>Desktop</button>
          <button type="button" className={view === 'm' ? cx('on') : undefined} onClick={() => setView('m')} data-testid="edz-mobile">Mobile</button>
        </div>
        <Btn c="g sm" onClick={preview} testId="edz-preview-btn">Preview</Btn>
        <Btn c="g sm" onClick={code} testId="edz-html">HTML</Btn>
        <Btn c="g sm" onClick={test}>Send a test</Btn>
        <Btn c="g sm" onClick={save} testId="edz-save">Save as template</Btn>
        {ret === 'composer' ? <Btn c="vi" onClick={use} testId="edz-use">Use in this email</Btn> : <Btn c="vi" onClick={campaign} testId="edz-campaign">Create a campaign</Btn>}
      </div>
      <div className={cx('edz-g')}>
        <aside className={cx('edz-l')}>
          <div className={cx('seg')} style={{ marginBottom: 10 }}>
            <button type="button" className={tab === 'b' ? cx('on') : undefined} onClick={() => setTab('b')}>Blocks</button>
            <button type="button" className={tab === 's' ? cx('on') : undefined} onClick={() => setTab('s')} data-testid="edz-whole">Whole email</button>
          </div>
          {tab === 's' ? whole : palette}
        </aside>
        <div className={cx('edz-c')} data-testid="edz-canvas"
          onDragOver={(e) => { if (drag.current === null) return; e.preventDefault(); setLine(indexAt(e.clientY)); }}
          onDrop={(e) => {
            if (drag.current === null) return;
            e.preventDefault();
            const i = indexAt(e.clientY);
            if (drag.current.add !== undefined) add(drag.current.add, i); else if (drag.current.move !== undefined) move(drag.current.move, i);
            drag.current = null;
            setLine(null);
          }}>
          <div className={cx('edz-page')} style={{ background: d.bg }}>
            <div ref={canvasRef} className={cx(view === 'm' ? 'edz-w m' : 'edz-w')}
              onClickCapture={(e) => { if (e.target instanceof Element && e.target.closest('a') !== null) e.preventDefault(); }} style={{ maxWidth: view === 'm' ? 375 : d.w, background: d.cbg, borderRadius: d.radius }}>
              {!ready ? null : d.blocks.length === 0 ? <div className={cx('edz-empty')}>Drag a block here, or click one on the left.</div> : d.blocks.map((b, i) => (
                <div key={b.id} className={cx(b.id === sel ? 'edzb on' : 'edzb')} data-edzb={b.id} data-testid="edz-block" data-type={b.t} draggable
                  onDragStart={(e) => { drag.current = { move: b.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'edz'); }}
                  onDragEnd={() => { drag.current = null; setLine(null); }}
                  onClick={() => { setSel(b.id); setTab('b'); }}>
                  {line === i ? <div style={{ position: 'absolute', left: 0, right: 0, top: -2, height: 3, background: '#6a4fd0', borderRadius: 3 }} /> : null}
                  <div className={cx('edzt')}>
                    <b>{LABEL[b.t]}</b>
                    <button type="button" title="Move up" aria-label={`Move ${LABEL[b.t]} up`} onClick={(e) => { e.stopPropagation(); act('up', b.id); }}>↑</button>
                    <button type="button" title="Move down" aria-label={`Move ${LABEL[b.t]} down`} onClick={(e) => { e.stopPropagation(); act('dn', b.id); }}>↓</button>
                    <button type="button" title="Duplicate" aria-label={`Duplicate ${LABEL[b.t]}`} onClick={(e) => { e.stopPropagation(); act('dup', b.id); }}>⧉</button>
                    <button type="button" title="Delete" aria-label={`Delete ${LABEL[b.t]}`} onClick={(e) => { e.stopPropagation(); act('del', b.id); }}>✕</button>
                  </div>
                  <table width="100%" cellPadding={0} cellSpacing={0} style={{ borderCollapse: 'collapse' }}>
                    <tbody><tr dangerouslySetInnerHTML={{ __html: renderBlock(b, d, true) }} /></tbody>
                  </table>
                </div>
              ))}
              {line !== null && line >= d.blocks.length && d.blocks.length > 0 ? <div style={{ height: 3, background: '#6a4fd0', borderRadius: 3 }} /> : null}
            </div>
          </div>
        </div>
        <aside className={cx('edz-r')} data-testid="edz-props">
          {tab === 's' ? <p className={cx('sub')}>Whole email settings are on the left.</p> : selected === null ? whole : (
            <>
              <h4>{LABEL[selected.t]}</h4>
              {FIELDS[selected.t].map((f) => <PropField key={f[0]} f={f} b={selected} onChange={setField} />)}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function ColourField({ label, v, onChange, clear }: { label: string; v: string; onChange: (v: string) => void; clear?: () => void }): React.ReactElement {
  return (
    <div className={cx('edzf c')}>
      <label>{label}</label>
      <span>
        <input type="color" aria-label={label} value={/^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff'} onChange={(e) => onChange(e.target.value)} />
        {clear !== undefined ? <button type="button" className={cx('btn g sm')} onClick={clear}>None</button> : null}
      </span>
    </div>
  );
}

function PropField({ f, b, onChange }: { f: FieldDef; b: Block; onChange: (k: string, v: string | number, force?: boolean) => void }): React.ReactElement {
  const { toast } = useLayer();
  const [k, l, t, o] = f;
  const v = b[k] ?? '';
  const id = `edzf-${b.id}-${k}`;
  if (t === 'area') return <div className={cx('edzf')}><label htmlFor={id}>{l}</label><textarea id={id} rows={4} value={String(v)} onChange={(e) => onChange(k, e.target.value)} data-testid={`edzf-${k}`} /></div>;
  if (t === 'col') return <ColourField label={l} v={String(v)} onChange={(x) => onChange(k, x)} {...(k === 'bg' ? { clear: () => onChange(k, '', true) } : {})} />;
  if (t === 'num') return <div className={cx('edzf c')}><label htmlFor={id}>{l}</label><input id={id} type="number" value={Number(v) || 0} style={{ width: 80 }} onChange={(e) => onChange(k, Number(e.target.value) || 0)} /></div>;
  if (t === 'sel') return <div className={cx('edzf c')}><label htmlFor={id}>{l}</label><select id={id} value={String(v)} onChange={(e) => onChange(k, e.target.value, true)}>{(o ?? []).map((x) => <option key={x}>{x}</option>)}</select></div>;
  if (t === 'img') {
    const src = String(v);
    return (
      <div className={cx('edzf')}>
        <label htmlFor={id}>{l}</label>
        <div className={cx('edzimg')}>{src !== '' ? <img src={src} alt="" /> : <small className={cx('sub')}>No picture yet.</small>}</div>
        <input id={id} type="text" value={src.startsWith('data:') ? '' : src} placeholder="Paste a picture link (https://…)" onChange={(e) => onChange(k, e.target.value)} />
        <div className={cx('row')} style={{ gap: 6, marginTop: 6 }}>
          <label className={cx('btn g sm')} style={{ cursor: 'pointer' }}>Upload
            <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => {
              const file = e.target.files?.[0];
              if (file === undefined) return;
              void uploadImage(file, 'email').then((r) => { if (r.url === null) { toast(r.error ?? 'The picture was not stored.'); return; } onChange(k, r.url, true); });
            }} />
          </label>
          <button type="button" className={cx('btn g sm')} onClick={() => onChange(k, '', true)}>Remove</button>
        </div>
      </div>
    );
  }
  return <div className={cx('edzf')}><label htmlFor={id}>{l}</label><input id={id} type="text" value={String(v)} onChange={(e) => onChange(k, e.target.value)} data-testid={`edzf-${k}`} /></div>;
}
