'use client';

/**
 * The teacher's layer (`#ly`): ONE overlay at a time, a side drawer or a
 * centred dialog, closed by the overlay, by Close, or by Escape; and the toast
 * at the foot of the screen. His markup and classes; the dialog roles and the
 * focus handling are ours, and change nothing anyone sees.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { Btn } from './bits';
import { cx } from './format';
import { Icon } from './icons';

interface LayerApi {
  open: (node: ReactNode) => void;
  close: () => void;
  /**
   * A dialog's own close, taken before it does its work: it closes only if
   * nothing else was opened meanwhile. The layer has one slot, so a Suspend
   * whose work reopens the person's drawer would otherwise close that drawer.
   */
  settle: () => () => void;
  toast: (m: string) => void;
}

const LayerCtx = createContext<LayerApi | null>(null);
interface LayerView { node: ReactNode; toasts: { id: number; m: string }[]; close: () => void }
const ViewCtx = createContext<LayerView | null>(null);

export function useLayer(): LayerApi {
  const v = useContext(LayerCtx);
  if (v === null) throw new Error('useLayer outside <LayerProvider>');
  return v;
}

type Toast = { id: number; m: string };

export function LayerProvider({ children }: { children: ReactNode }): React.ReactElement {
  const [node, setNode] = useState<ReactNode>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const back = useRef<HTMLElement | null>(null);
  const opened = useRef(0);

  const close = useCallback(() => {
    setNode(null);
    const b = back.current;
    back.current = null;
    if (b !== null && document.contains(b)) b.focus();
  }, []);
  const open = useCallback((n: ReactNode) => {
    opened.current += 1;
    if (back.current === null && document.activeElement instanceof HTMLElement) back.current = document.activeElement;
    setNode(n);
  }, []);
  const toast = useCallback((m: string) => {
    seq.current += 1;
    const id = seq.current;
    setToasts((t) => [...t, { id, m }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);

  useEffect(() => {
    if (node === null) return undefined;
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [node, close]);

  const settle = useCallback(() => {
    const at = opened.current;
    return () => { if (opened.current === at) close(); };
  }, [close]);
  const api = useMemo(() => ({ open, close, settle, toast }), [open, close, settle, toast]);
  const view = useMemo(() => ({ node, toasts, close }), [node, toasts, close]);
  return <LayerCtx.Provider value={api}><ViewCtx.Provider value={view}>{children}</ViewCtx.Provider></LayerCtx.Provider>;
}

/**
 * Where the layer is drawn: INSIDE his root, so his custom properties (fonts,
 * colours) reach the drawer and the dialog as they do in his file, where #ly
 * sits inside his page.
 */
export function LayerOutlet(): React.ReactElement | null {
  const v = useContext(ViewCtx);
  if (v === null) return null;
  return (
    <>
      <div id="cms-ly">{v.node === null ? null : <><div className={cx('ov')} onClick={v.close} aria-hidden="true" />{v.node}</>}</div>
      {v.toasts.map((t) => <div key={t.id} className={cx('toast')} role="status" aria-live="polite" data-testid="cms-toast">{t.m}</div>)}
    </>
  );
}

/** Focus the dialog when it opens, so the keyboard starts inside it. */
function useFocusOnOpen(): React.RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const first = el.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]),select,textarea,button:not([disabled])');
    (first ?? el).focus();
  }, []);
  return ref;
}

/** His `drawer(t, sub, body, foot)`. */
export function Drawer({ title, sub, children, foot, testId }: { title: ReactNode; sub?: ReactNode; children: ReactNode; foot?: ReactNode; testId?: string }): React.ReactElement {
  const { close } = useLayer();
  const ref = useFocusOnOpen();
  return (
    <aside className={cx('dr')} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} ref={ref} tabIndex={-1} data-testid={testId ?? 'cms-drawer'}>
      <div className={cx('dr-h')}>
        <div style={{ flex: 1 }}><h2>{title}</h2><small>{sub ?? ''}</small></div>
        <button type="button" className={cx('btn g sm')} onClick={close}><Icon n="x" s={13} /> Close</button>
      </div>
      <div className={cx('dr-b')}>{children}</div>
      {foot !== undefined && foot !== null ? <div className={cx('dr-f')}>{foot}</div> : null}
    </aside>
  );
}

/** His `modal(t, sub, body, foot)`; the default foot is one Close. */
export function Modal({ title, sub, children, foot, testId }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; foot?: ReactNode; testId?: string }): React.ReactElement {
  const { close } = useLayer();
  const ref = useFocusOnOpen();
  return (
    <div className={cx('md')} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} ref={ref} tabIndex={-1} data-testid={testId ?? 'cms-modal'}>
      <h2>{title}</h2><p className={cx('s')}>{sub ?? ''}</p>
      {children}
      <div className={cx('ft')}>{foot ?? <Btn onClick={close}>Close</Btn>}</div>
    </div>
  );
}

/**
 * His `confirmBox(msg, yes, label)`: "Are you sure?" and a red button. Where an
 * action is one the audit log must explain (suspending a person, ending their
 * sessions), `reason` adds one field for it; the button waits for it.
 */
export function ConfirmBox({ msg, label = 'Yes, do it', reason, onYes }: { msg: string; label?: string; reason?: boolean; onYes: (reason: string | null) => Promise<string | null | void> }): React.ReactElement {
  const { close, settle, toast } = useLayer();
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = reason !== true || why.trim().length >= 3;
  const go = async (): Promise<void> => {
    setBusy(true);
    const finish = settle();
    const err = await onYes(reason === true ? why.trim() : null);
    setBusy(false);
    if (typeof err === 'string') { toast(err); return; }
    finish();
  };
  return (
    <Modal title="Are you sure?" sub={msg} testId="cms-confirm"
      foot={<><Btn onClick={close}>Cancel</Btn><Btn c="no" onClick={() => void go()} disabled={busy || !ready} testId="cms-confirm-yes">{label}</Btn></>}>
      {reason === true ? (
        <div><label className={cx('fl')} htmlFor="cms-confirm-why">Reason (kept in the audit log)</label>
          <textarea id="cms-confirm-why" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Three characters or more" /></div>
      ) : null}
    </Modal>
  );
}

export type FieldType = 'text' | 'number' | 'select' | 'textarea' | 'toggle' | 'file' | 'email' | 'date';
export interface Field { k: string; l: string; t?: FieldType; o?: readonly string[]; half?: boolean; ph?: string; d?: string | number | boolean }
export type FormValue = string | number | boolean | File | null;
export type FormValues = Record<string, FormValue>;

/**
 * His `formModal(t, sub, fields, vals, save, label)`. `save` answers null when
 * it worked (the dialog closes) or a sentence to show (it stays open). A file
 * field hands the chosen File to `save`; nothing is read into the page.
 */
export function FormModal({ title, sub, fields, vals, save, label = 'Save', testId }: {
  title: string; sub?: string; fields: Field[]; vals?: Record<string, string | number | boolean | null | undefined>; label?: string; testId?: string;
  save: (o: FormValues) => Promise<string | null>;
}): React.ReactElement {
  const { close, settle, toast } = useLayer();
  const [v, setV] = useState<FormValues>(() => {
    const o: FormValues = {};
    for (const f of fields) {
      const given = vals?.[f.k];
      o[f.k] = f.t === 'file' ? null : given ?? f.d ?? (f.t === 'toggle' ? false : f.t === 'number' ? 0 : f.t === 'select' ? (f.o?.[0] ?? '') : '');
    }
    return o;
  });
  const [busy, setBusy] = useState(false);
  const set = (k: string, x: FormValue): void => setV((o) => ({ ...o, [k]: x }));
  /* A list that arrives after the form opens (the plans, read from the catalogue) gives a select the same first
     choice it would have had if it had been there at the start — until the person picks one, and never over a value
     the form was given. */
  const picked = useRef(new Set<string>());
  const lists = fields.filter((f) => f.t === 'select').map((f) => `${f.k}\u0001${(f.o ?? []).join('\u0001')}`).join('\u0002');
  useEffect(() => {
    setV((o) => {
      let n = o;
      for (const f of fields) {
        if (f.t !== 'select' || picked.current.has(f.k) || vals?.[f.k] !== undefined || f.d !== undefined) continue;
        const first = f.o?.[0] ?? '';
        if (o[f.k] !== first) n = { ...n, [f.k]: first };
      }
      return n;
    });
    // `lists` is the select options' content; `fields` and `vals` are new objects on every render of the opener.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists]);
  const submit = async (): Promise<void> => {
    setBusy(true);
    const finish = settle();
    const err = await save(v);
    setBusy(false);
    if (err === null) finish(); else toast(err);
  };
  const input = (f: Field): React.ReactElement => {
    const id = `cms-f-${f.k}`;
    const cur = v[f.k];
    if (f.t === 'select') return <select id={id} data-fk={f.k} value={String(cur ?? '')} onChange={(e) => { picked.current.add(f.k); set(f.k, e.target.value); }}>{(f.o ?? []).map((o) => <option key={o}>{o}</option>)}</select>;
    if (f.t === 'textarea') return <textarea id={id} rows={3} data-fk={f.k} placeholder={f.ph ?? ''} value={String(cur ?? '')} onChange={(e) => set(f.k, e.target.value)} />;
    if (f.t === 'toggle') return <label className={cx('sw')}><input id={id} type="checkbox" data-fk={f.k} checked={cur === true} onChange={(e) => set(f.k, e.target.checked)} /><i /></label>;
    if (f.t === 'file') {
      const file = cur instanceof File ? cur : null;
      return <><input id={id} type="file" accept="image/*" data-fk={f.k} onChange={(e) => set(f.k, e.target.files?.[0] ?? null)} />
        <div className={cx('sub')} style={{ marginTop: 4 }}>{file !== null ? `Attached: ${file.name}` : vals?.[f.k] ? 'Image attached' : 'JPG or PNG. Stored with the item.'}</div></>;
    }
    if (f.t === 'number') return <input id={id} type="number" data-fk={f.k} value={String(cur ?? 0)} placeholder={f.ph ?? ''} onChange={(e) => set(f.k, e.target.value === '' ? 0 : Number(e.target.value))} />;
    return <input id={id} type={f.t ?? 'text'} data-fk={f.k} value={String(cur ?? '')} placeholder={f.ph ?? ''} onChange={(e) => set(f.k, e.target.value)} />;
  };
  return (
    <Modal title={title} sub={sub} testId={testId ?? 'cms-form'}
      foot={<><Btn onClick={close}>Cancel</Btn><Btn c="vi" onClick={() => void submit()} disabled={busy} testId="cms-form-save">{label}</Btn></>}>
      <form className={cx('g2')} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {fields.map((f) => (
          <div key={f.k} style={f.half ? undefined : { gridColumn: '1/-1' }}>
            <label className={cx('fl')} htmlFor={`cms-f-${f.k}`}>{f.l}</label>{input(f)}
          </div>
        ))}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
