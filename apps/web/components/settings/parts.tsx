'use client';

/**
 * SIR'S SETTINGS PIECES (7 December 2026), as his `card`, `row`, `tg` and
 * `inp` helpers draw them, with his class names behind the `sv-` prefix so
 * his stylesheet (app/studio.css, `.set …`) applies unchanged. Also the two
 * ways every section talks to the server: a read that says when it failed,
 * and a write that returns the server's own sentence.
 */
import { useCallback, useEffect, useState } from 'react';

export type Load<T> = { state: 'loading' } | { state: 'refused'; error: string } | { state: 'ok'; value: T };

/** A read through the app's /api proxies. A failure is a refusal with the server's words, never an empty answer. */
export async function getJson<T>(path: string): Promise<Load<T>> {
  const r = await fetch(path, { cache: 'no-store' }).catch(() => null);
  const body = await r?.json().catch(() => null) as (T & { error?: string; message?: string }) | null;
  if (r === null || r === undefined || !r.ok || body === null) {
    return { state: 'refused', error: body?.message ?? body?.error ?? 'This could not be read. Refresh to try again.' };
  }
  return { state: 'ok', value: body };
}

/** One read, reloadable. */
export function useLoad<T>(path: string | null): [Load<T>, () => Promise<void>] {
  const [load, setLoad] = useState<Load<T>>({ state: 'loading' });
  const reload = useCallback(async () => { if (path !== null) setLoad(await getJson<T>(path)); }, [path]);
  useEffect(() => { void reload(); }, [reload]);
  return [load, reload];
}

export interface Sent { ok: boolean; error: string | null; body: Record<string, unknown> | null }

/** A write; a refusal carries the server's sentence (`message`, else `error`). */
export async function send(path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown): Promise<Sent> {
  const r = await fetch(path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }).catch(() => null);
  const answer = r === null || r.status === 204 ? null : await r.json().catch(() => null) as Record<string, unknown> | null;
  if (r === null) return { ok: false, error: 'The studio could not be reached. Nothing was changed.', body: null };
  if (!r.ok) {
    const said = typeof answer?.['message'] === 'string' ? answer['message'] : typeof answer?.['error'] === 'string' ? answer['error'] : `Nothing was changed (${r.status}).`;
    return { ok: false, error: said, body: answer };
  }
  return { ok: true, error: null, body: answer };
}

/** His `card(t, rows, extra)`: a small heading, a white card of rows, and what follows it. */
export function Card({ title, danger = false, children, extra, testid }: {
  title?: string; danger?: boolean; children: React.ReactNode; extra?: React.ReactNode; testid?: string;
}): React.ReactElement {
  return (
    <>
      {title === undefined ? null : <h4 className={`sv-st-h${danger ? ' sv-dg' : ''}`}>{title}</h4>}
      <div className={`sv-st-card${danger ? ' sv-dg' : ''}`} data-testid={testid}>{children}</div>
      {extra}
    </>
  );
}

/** His `row(l, d, c)`: a label with its line under it, and the control on the right. */
export function Row({ label, desc, children, testid, data }: {
  label: React.ReactNode; desc?: React.ReactNode; children?: React.ReactNode; testid?: string; data?: Record<string, string>;
}): React.ReactElement {
  return (
    <div className="sv-st-row" data-testid={testid} {...data}>
      <div><b>{label}</b>{desc === undefined || desc === null ? null : <small>{desc}</small>}</div>
      <div className="sv-st-c">{children}</div>
    </div>
  );
}

/** His `tg(k)`: a switch, announced as one. */
export function Switch({ on, label, onChange, disabled = false, testid }: {
  on: boolean; label: string; onChange: (on: boolean) => void; disabled?: boolean; testid?: string;
}): React.ReactElement {
  return (
    <button type="button" className={`sv-st-sw${on ? ' sv-on' : ''}`} role="switch" aria-checked={on} aria-label={label}
      disabled={disabled} onClick={() => onChange(!on)} data-testid={testid}><i /></button>
  );
}

/** His `st-pill`: a word in a capsule; `ok` is his green one. */
export function Pill({ children, ok = false, testid }: { children: React.ReactNode; ok?: boolean; testid?: string }): React.ReactElement {
  return <span className={`sv-st-pill${ok ? ' sv-ok' : ''}`} data-testid={testid}>{children}</span>;
}

/** A read that is not ready yet, or was refused, said in his small mono note. */
export function Unread({ load, testid }: { load: Load<unknown>; testid?: string }): React.ReactElement | null {
  if (load.state === 'loading') return <p className="sv-st-note" aria-busy="true">Reading…</p>;
  if (load.state === 'refused') return <p className="sv-st-note s7set-bad" role="alert" data-testid={testid ?? 's7set-refused'}>{load.error}</p>;
  return null;
}

/** What a save said, under its button: quietly, or in red when it was refused. */
export function Said({ said, testid, inline = false }: { said: { ok: boolean; text: string } | null; testid: string; inline?: boolean }): React.ReactElement | null {
  if (said === null) return null;
  const className = `s7set-said${inline ? ' s7set-said-in' : ''}${said.ok ? '' : ' s7set-bad'}`;
  /* Inside a row's line (a <small>) it is a span, which may sit there; elsewhere a paragraph. */
  return inline
    ? <span className={className} role={said.ok ? 'status' : 'alert'} data-testid={testid}>{said.text}</span>
    : <p className={className} role={said.ok ? 'status' : 'alert'} data-testid={testid}>{said.text}</p>;
}

/** "4 Dec 2026", in India. */
export function day(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}
