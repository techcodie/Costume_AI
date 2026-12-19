'use client';

/** Pieces every tab of sir's assistant page uses: his section heading, the write the page hands each tab, and the tri-state box of his places tree. */
import { useEffect, useRef } from 'react';

import type { AssistantAdminState } from '../../../lib/assistant-contract';
import { Chip } from '../bits';
import { cx } from '../format';
import { base64Of } from './model';

export type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** A write under /api/admin/cms/assistant: a null error when it worked (the page has been read again by then), else the server's sentence. */
export type Write = <T>(path: string, method: Method, body?: unknown) => Promise<{ error: string | null; value: T | null }>;

export interface TabProps { s: AssistantAdminState; write: Write }

/** His section heading: "01 · Chatbot", and the line beside it. */
export function Hb({ n, t, line }: { n: string; t: string; line: string }): React.ReactElement {
  return <div className={cx('as-hb')}><h2>{n} · {t}</h2><span>{line}</span></div>;
}

/** Said beside a Save that has something to save. */
export function Unsaved({ on }: { on: boolean }): React.ReactElement | null {
  return on ? <span data-testid="cms-as-unsaved"><Chip t="Unsaved changes" tone="a" /></span> : null;
}

/** A checkbox that can also be half-ticked, as his group boxes are when some of their menus are. */
export function TriBox({ state, disabled, onChange, group }: {
  state: 'all' | 'some' | 'none'; disabled?: boolean; onChange: (on: boolean) => void; group: string;
}): React.ReactElement {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (ref.current !== null) ref.current.indeterminate = state === 'some'; }, [state]);
  return (
    <input ref={ref} type="checkbox" className={cx('ck')} checked={state === 'all'} disabled={disabled}
      onChange={(e) => onChange(e.target.checked)} data-group={group} />
  );
}

/** A file's bytes as the contract's base64; null when the browser could not read it. */
export async function readBase64(f: File): Promise<string | null> {
  const url = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(f);
  });
  return url === null ? null : base64Of(url);
}
