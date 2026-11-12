'use client';

/**
 * The header's two design actions (design 5306–5310): Search and Share.
 *
 * Search opens the command palette — the same one ⌘K and the sidebar's search
 * open. Share copies this page's address and says so with a toast; it does not
 * pretend to send anything to anybody.
 *
 * The design's other two header buttons, "Upload Scene" and "Run AI Analysis",
 * are page actions: Scene Studio has its own upload, and nothing here runs a
 * model from a header. They are not copied.
 */
import { useEffect, useState } from 'react';

import { OPEN_PALETTE_EVENT } from './CommandPalette';
import { NavIcon } from './NavIcon';
import { TOAST_EVENT } from './Toast';

function toast(text: string): void {
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: text }));
}

export function SearchAction(): React.ReactElement {
  return (
    <button
      type="button"
      className="button button--ghost button--sm pageshell__action"
      data-testid="topbar-search"
      onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
    >
      <NavIcon name="search" />
      <span>Search</span>
    </button>
  );
}

export function ShareAction(): React.ReactElement {
  // README rule 7: a click before React attaches goes nowhere, so the button
  // waits for hydration rather than being pressable and dead.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const share = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast('Link copied');
    } catch {
      toast('Could not copy the link — copy it from the address bar');
    }
  };
  return (
    <button
      type="button"
      className="button button--ghost button--sm pageshell__action"
      data-testid="topbar-share"
      disabled={!hydrated}
      onClick={() => { void share(); }}
    >
      <NavIcon name="share" />
      <span>Share</span>
    </button>
  );
}
