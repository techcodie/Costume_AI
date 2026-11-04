/**
 * THE PAGE HEADER'S SCRIPT NAME, KEPT TRUE AFTER THE PAGE LOADS.
 *
 * Scene Studio's header is server-rendered, so it names the script the SERVER
 * loaded. Uploading a script and switching drafts both happen in the browser
 * afterwards — and the header went on reading NO SCRIPT LOADED above a contact
 * sheet full of scenes, or naming the draft the page had switched away from.
 * Two statements about which script is on screen, one of them stale.
 *
 * So the studio ANNOUNCES the script it is showing whenever that changes, and
 * this listens. An event rather than shared module state: a module variable
 * outlives the page that set it, and a client-side visit to another script
 * would open on the last one's name.
 */
'use client';

import { useEffect, useState } from 'react';

const SHOWN = 'costume:script-shown';

/** Say which script is on screen now — its filename, or null when there is none. */
export function announceScript(filename: string | null): void {
  window.dispatchEvent(new CustomEvent<string | null>(SHOWN, { detail: filename }));
}

export function ScriptCrumb({ initial, none }: {
  /** The filename the server rendered with, or null. */
  initial: string | null;
  /** What to say when no script is on screen. */
  none: string;
}): React.ReactElement {
  const [filename, setFilename] = useState(initial);
  useEffect(() => {
    const onShown = (event: Event) => setFilename((event as CustomEvent<string | null>).detail);
    window.addEventListener(SHOWN, onShown);
    return () => window.removeEventListener(SHOWN, onShown);
  }, []);
  return <span data-testid="script-crumb">{filename ?? none}</span>;
}
