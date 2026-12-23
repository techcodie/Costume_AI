'use client';

/**
 * "HOW THIS CHAT WORKS" (0247; the client's assistant v2, tab 10). A small link under the chat's input opens the
 * website's rules over the chat: the steps its admin wrote, then what this chat really does, which the API builds
 * from the website's own settings (apps/api/src/assistant/rules.ts `rulesPage`), so the list is never out of date.
 * In this app's corner the rules come from /api/assistant/rules, read as the person asking; on another website, from
 * that website's /api/sites/<id>/rules, where everyone is a visitor.
 */
import '../../app/studio-assistant-rules.css';

import { useCallback, useEffect, useId, useRef, useState } from 'react';

import type { AssistantRulesPage } from '../../lib/assistant-contract';
import type { AssistantSite } from '../../lib/assistant-site';

/** Where the rules for this page are read. */
export function rulesRoute(site: AssistantSite | null, path: string): string {
  const base = site === null ? '/api/assistant/rules' : `/api/sites/${encodeURIComponent(site.publicId)}/rules`;
  return `${base}?path=${encodeURIComponent(path)}`;
}

type Read = { status: 'loading' } | { status: 'read'; page: AssistantRulesPage } | { status: 'failed' };

function isPage(v: unknown): v is AssistantRulesPage {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as { steps?: unknown; facts?: unknown };
  return Array.isArray(p.steps) && p.steps.every((s) => typeof s === 'string')
    && Array.isArray(p.facts) && p.facts.every((f) => typeof f === 'object' && f !== null
      && typeof (f as { key?: unknown }).key === 'string' && typeof (f as { text?: unknown }).text === 'string');
}

export function AssistantRules({ site, path }: { site: AssistantSite | null; path: string }): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<Read>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const link = useRef<HTMLButtonElement>(null);
  const route = rulesRoute(site, path);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setRead({ status: 'loading' });
    fetch(route, { cache: 'no-store' })
      .then(async (r) => {
        const body: unknown = r.ok ? await r.json() : null;
        if (live) setRead(isPage(body) ? { status: 'read', page: body } : { status: 'failed' });
      })
      .catch(() => { if (live) setRead({ status: 'failed' }); });
    return () => { live = false; };
  }, [open, route, attempt]);

  useEffect(() => { if (open) title.current?.focus(); }, [open]);

  const close = useCallback((): void => {
    setOpen(false);
    link.current?.focus();
  }, []);

  return (
    <>
      <div className="sv-rules-row">
        <button ref={link} type="button" className="sv-rules-link" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
          data-testid="assistant-rules-link">How this chat works</button>
      </div>
      {open ? (
        <section className="sv-rules" role="dialog" aria-labelledby={titleId} data-testid="assistant-rules"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
          <div className="sv-rules-top">
            <h3 id={titleId} ref={title} tabIndex={-1}>How this chat works</h3>
            <button type="button" onClick={close} data-testid="assistant-rules-close">Back to chat</button>
          </div>
          {read.status === 'loading' ? <p className="sv-rules-note" role="status">Reading the rules…</p> : null}
          {read.status === 'failed' ? (
            <p className="sv-rules-note" role="alert">
              The rules could not be read just now. <button type="button" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
            </p>
          ) : null}
          {read.status !== 'read' ? null : (
            <>
              {read.page.steps.length === 0 ? null : (
                <>
                  <h4>The rules</h4>
                  <ol className="sv-rules-steps" data-testid="assistant-rules-steps">
                    {/* The admin's lines, read as one list and replaced whole; nothing here is edited in place. */}
                    {read.page.steps.map((s, i) => <li key={`step-${i}`}>{s}</li>)}
                  </ol>
                </>
              )}
              <h4>What this chat does</h4>
              <ul className="sv-rules-facts" data-testid="assistant-rules-facts">
                {read.page.facts.map((f) => <li key={f.key} data-fact={f.key}>{f.text}</li>)}
              </ul>
            </>
          )}
        </section>
      ) : null}
    </>
  );
}
