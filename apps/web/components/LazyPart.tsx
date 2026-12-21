'use client';

/**
 * A PART OF A SCREEN THAT NO FIRST SCREEN DRAWS — a workspace's other modes, say — with its code fetched after the
 * page has loaded rather than with the page.
 *
 * `lazyPart(load)` gives the part (`Part`, drawn exactly as the component it loads, with the same props) and `load`,
 * which fetches its code once and is safe to call again. `usePartsWhenIdle(...)` fetches parts' code once the page
 * has loaded and the browser is idle (lib/when-idle.ts), so by the time somebody opens one it is already here and
 * draws at once. Opened before that, it asks for its code at once and draws the moment the code arrives.
 *
 * The code is kept for the page's lifetime, so a part drawn again after a navigation draws at once.
 */
import { createElement, useEffect, useState, type ComponentType } from 'react';

import { afterLoadWhenIdle } from '../lib/when-idle';

export interface LazyPart<P extends object> {
  Part: ComponentType<P>;
  load: () => Promise<ComponentType<P>>;
}

export function lazyPart<P extends object>(fetchCode: () => Promise<ComponentType<P>>): LazyPart<P> {
  let got: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const load = (): Promise<ComponentType<P>> => {
    pending ??= fetchCode().then(
      (c) => { got = c; return c; },
      (e: unknown) => { pending = null; throw e; },
    );
    return pending;
  };
  function Part(props: P): React.ReactElement | null {
    const [Code, setCode] = useState<ComponentType<P> | null>(() => got);
    useEffect(() => {
      if (Code !== null) return undefined;
      let live = true;
      load().then((c) => { if (live) setCode(() => c); }, () => { /* not fetched: drawn again, it asks again */ });
      return () => { live = false; };
    }, [Code]);
    return Code === null ? null : createElement(Code, props);
  }
  return { Part, load };
}

/** Fetches these parts' code once the page has loaded and the browser is idle. Call with parts made at module level. */
export function usePartsWhenIdle(...parts: readonly { load: () => Promise<unknown> }[]): void {
  const [first] = useState(parts);
  useEffect(() => afterLoadWhenIdle(() => {
    for (const p of first) p.load().catch(() => { /* fetched again when the part is drawn */ });
  }), [first]);
}
