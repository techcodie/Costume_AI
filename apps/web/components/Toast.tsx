/**
 * A TOAST AFTER EVERY SAVE — one host, mounted once by PageShell.
 *
 * ── HOW IT KNOWS A SAVE HAPPENED ──
 *
 * Every write in this app goes through `fetch` to a same-origin `/api/…`
 * route with PUT, PATCH, POST or DELETE — thirty-odd components, each with its
 * own success branch. Rather than thirty edits that would each be one more
 * place to forget, the host observes those requests: a write that came back OK
 * shows "Saved" (or "Deleted"). Components keep their own inline messages and
 * errors; a failure is never toasted as a success because only `response.ok`
 * triggers it.
 *
 * Requests that are not saves are excluded by path: signing in, switching
 * production, upload links and the script-create/parse call, previews, and
 * the model runs (analyse, looks, images, generate), whose own panels report
 * their outcome and cost.
 *
 * ponytail: the message is generic ("Saved"), and the exclusion list is the
 * ceiling — a new non-save POST must be added to NOT_A_SAVE. A component that
 * wants a specific message can dispatch `toast:show` with its own words.
 *
 * Polite live region, bottom-left, ignores the pointer: it never covers a
 * control, and it goes on its own after a few seconds.
 */
'use client';

import { useEffect, useRef, useState } from 'react';

export const TOAST_EVENT = 'toast:show';

/**
 * A toast in a component's own words, for a save the host cannot see as a
 * request, or one whose generic "Saved" would say too little. It lived in
 * `Preview.tsx` until the browser store was retired (Update 5, Prompt 19.1).
 */
export function toast(detail: string): void {
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail }));
}

const NOT_A_SAVE = [
  /^\/api\/(login|dev-login|demo-org|uploads)$/,
  /^\/api\/projects\/switch$/,
  /^\/api\/scripts$/,
  /\/preview$/,
  /\/analyse(\/job)?$/,
  /\/looks$/,
  /\/images(\/prompt)?$/,
  /\/generate$/,
  // The moodboard studio: an AI edit is a model run whose panel reports its
  // own cost; marking comments read fires on its own whenever a panel opens;
  // connecting or disconnecting Pinterest links an account, like signing in.
  /\/edits$/,
  /^\/api\/pinterest\//,
  // Sir's Pinterest mood board: importing a Pinterest board or pin (its dialog counts what arrived, page by page)
  // and a generated picture (a model run; its card reports the outcome and the model).
  /^\/api\/reference-boards\/[^/]+\/pinterest\/(import|pin)$/,
  /^\/api\/reference-boards\/[^/]+\/generations$/,
  // Marking something read is not a save, wherever it is: a mood board's comment thread, a Discussion room (it
  // marks the room read as it opens, and again each time somebody else posts, so "Saved" came up while the
  // person only sat in the room, 9 December 2026), a student's chat thread, the bell's mark-all-read.
  /\/read$/,
  // Writes a page makes by itself, which nobody asked to save (the look, more
  // cinematic and calmer — 23 Nov 2026): opening a record puts it in your
  // recent items (RecordVisit), and the helper notes the sections it has
  // greeted you on (CostumeAiHelper's `ask.seen`). Each put "Saved" on screen
  // as a page loaded.
  /^\/api\/me\/recent$/,
  /^\/api\/me\/preferences\/ask\.seen$/,
  // Sir's CMS usage analytics: every page reports itself once it is open (PageViewBeacon). It put "Saved" on
  // every page as it loaded.
  /^\/api\/events\/page$/,
  // Sir's Fashion Law Library: asking a question saves nothing (it put "Saved" up as every answer arrived), and
  // keeping or un-keeping an answer already says "Saved" / "Removed from saved" in the page's own toast.
  /^\/api\/fashion-law\/ask$/,
  /^\/api\/fashion-law\/answers(\/[^/]+)?$/,
];

function isSave(url: URL, method: string): boolean {
  if (url.origin !== window.location.origin) return false;
  if (!url.pathname.startsWith('/api/')) return false;
  if (!['PUT', 'PATCH', 'POST', 'DELETE'].includes(method)) return false;
  return !NOT_A_SAVE.some((re) => re.test(url.pathname));
}

let installed = false;

export function ToastHost(): React.ReactElement {
  const [message, setMessage] = useState<string | null>(null);
  const [seq, setSeq] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const show = (e: Event): void => {
      const text = (e as CustomEvent<string>).detail;
      setMessage(typeof text === 'string' && text !== '' ? text : 'Saved');
      setSeq((n) => n + 1);
    };
    window.addEventListener(TOAST_EVENT, show);

    if (!installed) {
      installed = true;
      const original = window.fetch.bind(window);
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const response = await original(input, init);
        try {
          const raw = input instanceof Request ? input.url : String(input);
          const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
          if (response.ok && isSave(new URL(raw, window.location.href), method)) {
            window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: method === 'DELETE' ? 'Deleted' : 'Saved' }));
          }
        } catch { /* never let the observer break a request */ }
        return response;
      };
    }
    return () => window.removeEventListener(TOAST_EVENT, show);
  }, []);

  useEffect(() => {
    if (message === null) return undefined;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 2800);
    return () => { if (timer.current !== null) clearTimeout(timer.current); };
  }, [message, seq]);

  return (
    <div className="toast" role="status" aria-live="polite" data-testid="toast">
      {message === null ? null : <span key={seq} className="toast__message">{message}</span>}
    </div>
  );
}
