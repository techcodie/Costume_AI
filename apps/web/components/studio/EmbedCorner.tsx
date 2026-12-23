'use client';

/**
 * THE CHAT CORNER IN A WEBSITE'S FRAME (0242, app/embed/[siteId]): the app's own corner (StudioChat), told which
 * website it answers for (lib/assistant-site.tsx), and the two-way line to public/embed.js in the website's page.
 *
 *   to the page    `costumeai:ready` once drawn; `costumeai:close` from the close button; `costumeai:navigate` with
 *                  the address of a link the visitor clicked, which embed.js follows only on the website's address
 *   from the page  `costumeai:open` with the page's path each time the visitor opens the chat, so a website whose
 *                  pages change without loading (a single-page site) still gets the right page opening
 *
 *   0244, saved chats and the look:
 *   to the page    `costumeai:read` for the words of the page, each time a question is sent; `costumeai:layout`
 *                  with the chat's size (corner, side panel, full view), its side and its colour
 *   from the page  `costumeai:open` also carries the visitor's random id, which the page keeps, and the page's
 *                  look; `costumeai:page` answers `costumeai:read`
 *
 * Messages go to the page's origin alone (`host`), and are read only from the window that framed this one and from
 * that origin. Opened outside a frame, a clicked link opens in a new tab instead.
 *
 * The website's settings are read once here first: a website that is unknown, paused or unpublished is said in one
 * plain line, where the corner itself, which draws nothing for a visitor when it cannot read its settings, would
 * leave an empty frame.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { isAssistantConfig } from '../../lib/assistant-chat';
import { appVisitor, type HostLook } from '../../lib/assistant-chats';
import { AssistantSiteProvider, fromHost, hostOrigin, type AssistantSite, type ToHost } from '../../lib/assistant-site';
import { newId } from '../../lib/new-id';
import { ChatShell } from './ChatShell';

type Check = { state: 'reading' } | { state: 'ok'; name: string } | { state: 'refused'; text: string };

const UNREAD = 'The chat could not be opened just now. Try again in a moment.';

export function EmbedCorner({ siteId, path, host }: { siteId: string; path: string; host: string | null }): React.ReactElement {
  const [hostPath, setHostPath] = useState(path);
  const [visitor, setVisitor] = useState<string | null>(null);
  const [hostLook, setHostLook] = useState<HostLook | null>(null);
  /* Questions waiting for the page's words, by the id each asked with. */
  const waiting = useRef(new Map<string, (page: { text: string; title: string } | null) => void>());
  const [check, setCheck] = useState<Check>({ state: 'reading' });
  const origin = hostOrigin(host);

  useEffect(() => {
    let live = true;
    void (async () => {
      let next: Check;
      try {
        const r = await fetch(`/api/sites/${encodeURIComponent(siteId)}/settings?path=${encodeURIComponent(path)}`, { cache: 'no-store' });
        const body: unknown = await r.json().catch(() => null);
        if (r.ok && isAssistantConfig(body)) {
          const site = (body as { site?: { name?: unknown } }).site;
          next = body.on ? { state: 'ok', name: typeof site?.name === 'string' ? site.name : body.bot } : { state: 'refused', text: 'The chat is switched off on this website.' };
        } else {
          const said = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string' ? body.error : null;
          next = { state: 'refused', text: r.status < 500 && said !== null ? said : UNREAD };
        }
      } catch {
        next = { state: 'refused', text: UNREAD };
      }
      if (live) setCheck(next);
    })();
    return () => { live = false; };
  }, [siteId, path]);

  const framed = typeof window !== 'undefined' && window.parent !== window;
  const tell = useCallback((m: ToHost): boolean => {
    if (!framed || origin === null) return false;
    window.parent.postMessage(m, origin);
    return true;
  }, [framed, origin]);

  useEffect(() => {
    if (check.state !== 'ok') return undefined;
    const onMessage = (e: MessageEvent): void => {
      if (e.source !== window.parent || origin === null || e.origin !== origin) return;
      const m = fromHost(e.data);
      if (m === null) return;
      if (m.type === 'costumeai:page') {
        const done = waiting.current.get(m.id);
        waiting.current.delete(m.id);
        done?.(m.text.trim() === '' ? null : { text: m.text, title: m.title });
        return;
      }
      setHostPath(m.path);
      /* A page whose embed.js keeps no id (an older copy): this window's own storage keeps one instead. */
      setVisitor((v) => v ?? m.visitor ?? appVisitor());
      if (m.look !== undefined) setHostLook(m.look);
    };
    window.addEventListener('message', onMessage);
    if (!tell({ type: 'costumeai:ready' })) setVisitor(appVisitor());
    return () => window.removeEventListener('message', onMessage);
  }, [check.state, origin, tell]);

  const site = useMemo<AssistantSite>(() => ({
    publicId: siteId,
    hostPath,
    follow: (href) => { if (!tell({ type: 'costumeai:navigate', href })) window.open(href, '_blank', 'noopener,noreferrer'); },
    close: () => { tell({ type: 'costumeai:close' }); },
    visitor,
    hostLook,
    readPage: () => new Promise((resolve) => {
      const id = newId();
      if (!tell({ type: 'costumeai:read', id })) { resolve(null); return; }
      waiting.current.set(id, resolve);
      /* A page that does not answer in a second is asked about no more: the question goes without its words. */
      setTimeout(() => { if (waiting.current.delete(id)) resolve(null); }, 1000);
    }),
    layout: (size, side, accent) => { tell({ type: 'costumeai:layout', size, side, accent }); },
    // 0248: the website's page, for a shared answer's {link}.
    hostPage: origin === null ? null : `${origin}${hostPath}`,
  }), [siteId, hostPath, tell, visitor, hostLook, origin]);

  if (check.state !== 'ok') {
    return (
      <div className="sv-root sv-embed">
        <p className="sv-embed-say" data-testid={check.state === 'reading' ? 'embed-reading' : 'embed-refused'}>
          {check.state === 'reading' ? 'Opening the chat…' : check.text}
        </p>
      </div>
    );
  }
  return (
    <AssistantSiteProvider value={site}>
      <div className="sv-root sv-embed" data-testid="embed-corner" data-site={siteId}>
        <div className="sv-var sv-v3">
          <ChatShell page="embed" pageName={check.name} me={null} care={null} />
        </div>
      </div>
    </AssistantSiteProvider>
  );
}
