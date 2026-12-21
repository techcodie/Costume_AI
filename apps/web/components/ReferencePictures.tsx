'use client';

/**
 * REFERENCE PICTURES (sir, 14 December 2026; 0227). Wraps every page where a person works with mood board or Image
 * workspace pictures, and does three things there:
 *
 *   1. THE CONSENT FORM. Asked once per person and studio, before they work with pictures, and recorded with its
 *      version and time (POST /api/reference-consent). Its words are below; CONSENT_VERSION names them and must match
 *      the API's REFERENCE_CONSENT_VERSION — new words, a new version, and the API refuses the old one.
 *   2. THE WATERMARK. A faint tiled mark with the person's name and the date over the pictures, so a photo of the
 *      screen says whose screen it was.
 *   3. SAVING IS TURNED OFF, as far as a web page can: right-click, dragging a picture out, the long-press menu on a
 *      phone, Ctrl/⌘+S and Ctrl/⌘+P; printing leaves the pictures out; and the pictures blur while the window is not in
 *      front, while the screenshot keys are held (⌘⇧ on a Mac, Win+Shift on Windows) and for a moment after Print
 *      Screen, which also empties the clipboard.
 *
 * WHAT IT CANNOT DO, SAID PLAINLY: no web page can stop a screenshot. The operating system takes it, not the page,
 * and a phone camera needs no page at all. So nothing here claims screenshots are blocked; the watermark is what makes
 * a copy traceable, and the rule that matters — such a picture can never be published on the portal — is enforced by
 * the database (0227), not by this component.
 *
 * Pinterest's embeds are never covered: Pinterest's rules forbid marking a pin. A page that shows embeds beside
 * pictures uses `mark="pictures"` and puts <ReferenceMark/> over each picture instead of one mark over the page.
 */
/* 0227 · reference pictures: the consent form, the watermark, saving turned off, Pinterest shown by Pinterest. Loaded with these. */
import '../app/reference-pictures.css';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

/** The date the consent form's words were written. Keep in step with apps/api/src/routes/reference-pictures.ts. */
export const CONSENT_VERSION = '2026-12-14';

type Consent = { kind: 'loading' } | { kind: 'read'; accepted: boolean; name: string | null } | { kind: 'unread' };

/** The watermark's tile: the person's name, the date and "Reference only", twice in two inks so it shows on light and dark pictures. */
export function watermarkUrl(name: string | null, date: string): string {
  const words = [name, date, 'Reference only'].filter((w): w is string => w !== null && w !== '').join(' · ').replace(/[<>&"']/g, '').slice(0, 90);
  const text = (fill: string, dy: number) =>
    `<text x='18' y='${110 + dy}' transform='rotate(-22 190 110)' fill='${fill}' fill-opacity='0.16' font-family='system-ui,sans-serif' font-size='14' font-weight='600'>${words}</text>`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='380' height='220'>${text('black', 0)}${text('white', 1)}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const MarkContext = createContext<string | null>(null);

/** The watermark over ONE picture, for a page whose mark is per picture. Its parent must be positioned (`.ref-pic`). */
export function ReferenceMark(): React.ReactElement | null {
  const url = useContext(MarkContext);
  return url === null ? null : <span className="ref-mark" aria-hidden="true" style={{ backgroundImage: url }} data-testid="ref-mark" />;
}

const EDITABLE = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const MEDIA = new Set(['IMG', 'CANVAS', 'VIDEO', 'PICTURE']);

export function ReferencePictures({ children, mark = 'page', print = 'hide' }: {
  children: ReactNode;
  /** `page`: one mark over everything; `pictures`: each picture carries <ReferenceMark/> (a page that also shows Pinterest embeds); `none`: nothing to mark here (a Pinterest-only view). */
  mark?: 'page' | 'pictures' | 'none';
  /** `hide`: printing leaves the pictures out. `marked`: a sheet meant to be handed in prints its pictures, watermark and all. */
  print?: 'hide' | 'marked';
}): React.ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const [consent, setConsent] = useState<Consent>({ kind: 'loading' });
  // The date is the reader's own, read after the page is on screen, so the server and the browser draw the same first frame.
  const [date, setDate] = useState('');
  const [blurred, setBlurred] = useState(false);
  const [keysHeld, setKeysHeld] = useState(false);
  const [flash, setFlash] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/reference-consent', { cache: 'no-store' });
      if (!r.ok) { setConsent({ kind: 'unread' }); return; }
      const body = await r.json() as { accepted: boolean; name: string | null };
      setConsent({ kind: 'read', accepted: body.accepted, name: body.name });
    } catch {
      setConsent({ kind: 'unread' });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setDate(new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })); }, []);

  useEffect(() => {
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;
    let flashTimer: ReturnType<typeof setTimeout> | undefined;
    const say = (m: string): void => {
      setNotice(m);
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => setNotice(null), 2800);
    };
    const inside = (t: EventTarget | null): boolean => t instanceof Node && root.current?.contains(t) === true;
    const onContext = (e: MouseEvent): void => {
      const t = e.target;
      if (!inside(t) || (t instanceof HTMLElement && (EDITABLE.has(t.tagName) || t.isContentEditable))) return;
      e.preventDefault();
      say('Right-click is turned off here: these pictures are for reference only.');
    };
    const onDrag = (e: DragEvent): void => {
      const t = e.target;
      if (inside(t) && t instanceof Element && MEDIA.has(t.tagName)) e.preventDefault();
    };
    const onKey = (e: KeyboardEvent): void => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 's') { e.preventDefault(); say('Saving is turned off on this page.'); return; }
      if (mod && key === 'p' && print === 'hide') { e.preventDefault(); say('Printing is turned off on this page.'); return; }
      if (e.key === 'PrintScreen') {
        setFlash(true);
        clearTimeout(flashTimer);
        flashTimer = setTimeout(() => setFlash(false), 1500);
        void navigator.clipboard?.writeText('').catch(() => undefined);
        say('Screenshots of reference pictures are not allowed.');
        return;
      }
      // ⌘⇧ (a Mac's screenshot keys begin so) and Win+Shift (Windows' snipping tool): blurred while held.
      if (e.metaKey && e.shiftKey) setKeysHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent): void => { if (!e.metaKey || !e.shiftKey) setKeysHeld(false); };
    const onBlur = (): void => {
      // Focus moving INTO an embed on this page is not the window leaving the screen.
      setTimeout(() => { if (document.activeElement?.tagName !== 'IFRAME') setBlurred(true); }, 0);
    };
    const onFocus = (): void => setBlurred(false);
    const onVisibility = (): void => setBlurred(document.visibilityState === 'hidden');
    document.addEventListener('contextmenu', onContext);
    document.addEventListener('dragstart', onDrag);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(noticeTimer);
      clearTimeout(flashTimer);
      document.removeEventListener('contextmenu', onContext);
      document.removeEventListener('dragstart', onDrag);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [print]);

  const url = watermarkUrl(consent.kind === 'read' ? consent.name : null, date);
  const veiled = blurred || keysHeld || flash;
  return (
    <MarkContext.Provider value={mark === 'none' ? null : url}>
      <div ref={root} className="ref-guard" data-ref-guard={print} data-veiled={veiled ? 'true' : 'false'} data-testid="ref-guard">
        {children}
        {mark === 'page' ? <span className="ref-mark ref-mark--page" aria-hidden="true" style={{ backgroundImage: url }} data-testid="ref-mark-page" /> : null}
        {notice === null ? null : <p className="ref-guard__notice" role="status" data-testid="ref-guard-notice">{notice}</p>}
        {consent.kind === 'read' && !consent.accepted ? (
          <ConsentForm onAccepted={() => setConsent({ ...consent, accepted: true })} />
        ) : null}
      </div>
    </MarkContext.Provider>
  );
}

/** Sir's consent form, in plain words. Agreeing is recorded; there is no way past it but agreeing or leaving. */
function ConsentForm({ onAccepted }: { onAccepted: () => void }): React.ReactElement {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  const accept = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/reference-consent', {
        method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version: CONSENT_VERSION }),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: string };
        setError(body.error ?? 'Your agreement was not saved. Try again.');
        return;
      }
      onAccepted();
    } catch {
      setError('Your agreement was not saved: the studio could not be reached. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ref-consent" role="presentation" data-testid="ref-consent">
      <div className="ref-consent__card" role="dialog" aria-modal="true" aria-labelledby="ref-consent-title">
        <h2 id="ref-consent-title">Before you work with pictures here</h2>
        <ul>
          <li>Pictures you add to a mood board or open in the Image workspace, and anything you make from them with Costume AI, are <b>for reference only</b>.</li>
          <li>They <b>cannot be published</b> on the Costume AI portal: not on the Community, gigs, the Marketplace, the Shop or any public page. The portal refuses the same picture if it is uploaded again.</li>
          <li>Add only pictures you may use as a reference. A Pinterest pin belongs to the person who made it.</li>
          <li>Do not screenshot or photograph them. On these pages saving, copying and printing pictures are turned off, and the pictures carry your name and today’s date.</li>
        </ul>
        <label className="ref-consent__agree">
          <input ref={box} type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.currentTarget.checked)} data-testid="ref-consent-check" />
          I understand, and I agree to use these pictures for reference only.
        </label>
        {error === null ? null : <p className="ref-consent__error" role="alert">{error}</p>}
        <div className="ref-consent__actions">
          <a className="button button--ghost" href="/">Leave this page</a>
          <button type="button" className="button" disabled={!agreed || busy} onClick={() => { void accept(); }} data-testid="ref-consent-accept">
            {busy ? 'Saving…' : 'Agree and continue'}
          </button>
        </div>
      </div>
    </div>
  );
}
