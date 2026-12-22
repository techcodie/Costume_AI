/**
 * After the page's first screen: code that no first screen needs (the chat corner, the bar's click-open panels, a
 * workspace's other modes) is fetched once the page has loaded and the browser is next idle, so it never queues
 * ahead of what the page is drawing, and is already here by the time somebody asks for it.
 */

/** Runs `go` after the page's load event, when the browser is next idle; returns a cancel. */
export function afterLoadWhenIdle(go: () => void): () => void {
  let idle: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = (): void => {
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(go, { timeout: 4000 });
    else timer = setTimeout(go, 1500);
  };
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
  return () => {
    window.removeEventListener('load', schedule);
    if (idle !== null) window.cancelIdleCallback(idle);
    if (timer !== null) clearTimeout(timer);
  };
}
