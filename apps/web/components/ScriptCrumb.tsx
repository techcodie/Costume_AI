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
 *
 * THE SAME MOMENT, BY IDENTITY (preview36 completion: Scene Studio's tab row and
 * right column). A caller that has the script's id passes it too, and it goes
 * out as a second event, so this crumb's listener and its event are untouched.
 * The row and the column carry the script into links and read its budget, so
 * they need the id, never the filename: two uploads of one file share a name.
 */
'use client';

import { useEffect, useState } from 'react';

const SHOWN = 'costume:script-shown';
const SHOWN_BY_ID = 'costume:script-shown-by-id';

/** The script on screen, by identity. */
export interface ShownScript {
  id: string;
  filename: string | null;
}

/**
 * Say which script is on screen now — its filename, or null when there is none
 * — and, when the caller has it, its id (null when there is no script).
 */
export function announceScript(filename: string | null, id?: string | null): void {
  window.dispatchEvent(new CustomEvent<string | null>(SHOWN, { detail: filename }));
  if (id === undefined) return;
  window.dispatchEvent(new CustomEvent<ShownScript | null>(SHOWN_BY_ID, {
    detail: id === null ? null : { id, filename },
  }));
}

/**
 * The script on screen: the one the server rendered with, then each one the
 * studio announces by id — an upload and a draft switch both happen after the
 * page loaded.
 */
export function useShownScript(initial: ShownScript | null): ShownScript | null {
  const [shown, setShown] = useState(initial);
  useEffect(() => {
    const onShown = (event: Event) => setShown((event as CustomEvent<ShownScript | null>).detail);
    window.addEventListener(SHOWN_BY_ID, onShown);
    return () => window.removeEventListener(SHOWN_BY_ID, onShown);
  }, []);
  return shown;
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
