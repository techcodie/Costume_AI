'use client';

/**
 * LIVE UPDATES FOR A PAGE — Update 5, Prompt 2c.
 *
 * `useEvents(types, onChange)` calls `onChange(type, payload)` when an event of
 * one of `types` arrives on `/api/events`. When the stream cannot be had it
 * calls `onChange('poll', null)` every 30 s instead, so the page re-reads. An
 * event says "go and read" — the page always re-reads from the API; nothing is
 * rendered from the event's payload alone.
 *
 * ── A STREAM THAT NEVER OPENED IS NOT RETRIED (20 Dec 2026) ──
 *
 * A server with no live updates (no Redis) used to answer 503, and this hook
 * reconnected forever with backoff: a failed request in the console of every
 * page that listens, again and again. The API now answers 204 there, which a
 * browser closes without an error, and a stream that has never opened is not
 * asked for again on this page: it polls. A stream that DID open and then
 * dropped (a deploy, a proxy timeout, a phone waking) is reconnected with
 * backoff as before, polling meanwhile, because live updates exist there.
 */
import { useEffect, useRef } from 'react';

export const POLL_MS = 30_000;
/** The first reconnect after a drop; it doubles up to RETRY_MAX_MS. */
export const RETRY_FIRST_MS = 1000;
export const RETRY_MAX_MS = 60_000;

/** The part of an EventSource the controller uses. */
export interface StreamLike {
  onopen: ((e: Event) => void) | null;
  onerror: ((e: Event) => void) | null;
  addEventListener(type: string, listener: (e: Event) => void): void;
  close(): void;
}

/** Timers, injectable so the controller can be tested without waiting. */
export interface LiveClock {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

/**
 * Connects, listens and falls back, and returns the function that stops all of
 * it. `open` is null where there is no EventSource at all: the page polls.
 */
export function connectLive(
  open: (() => StreamLike) | null,
  wanted: readonly string[],
  deliver: (type: string, payload: unknown) => void,
  clock: LiveClock,
): () => void {
  let source: StreamLike | null = null;
  let poll: unknown = null;
  let retry: unknown = null;
  let delay = RETRY_FIRST_MS;
  let everOpened = false;
  let stopped = false;

  const startPolling = (): void => {
    if (poll === null) poll = clock.setInterval(() => deliver('poll', null), POLL_MS);
  };
  const stopPolling = (): void => {
    if (poll !== null) { clock.clearInterval(poll); poll = null; }
  };
  const connect = (): void => {
    retry = null;
    if (stopped) return;
    if (open === null) { startPolling(); return; }
    const s = open();
    source = s;
    s.onopen = () => { everOpened = true; delay = RETRY_FIRST_MS; stopPolling(); };
    for (const type of wanted) {
      s.addEventListener(type, (e) => {
        let payload: unknown = null;
        try { payload = JSON.parse((e as MessageEvent<string>).data); } catch { /* keep null */ }
        deliver(type, payload);
      });
    }
    s.onerror = () => {
      s.close();
      if (source === s) source = null;
      startPolling();
      // Never opened: this server has no stream for this page (no Redis, a 204, a refusal). Polling is the answer.
      if (stopped || !everOpened) return;
      retry = clock.setTimeout(connect, delay);
      delay = Math.min(delay * 2, RETRY_MAX_MS);
    };
  };
  connect();
  return () => {
    stopped = true;
    source?.close();
    source = null;
    stopPolling();
    if (retry !== null) { clock.clearTimeout(retry); retry = null; }
  };
}

const BROWSER_CLOCK: LiveClock = {
  setInterval: (fn, ms) => window.setInterval(fn, ms),
  clearInterval: (id) => window.clearInterval(id as number),
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (id) => window.clearTimeout(id as number),
};

export function useEvents(types: readonly string[], onChange: (type: string, payload: unknown) => void): void {
  const handler = useRef(onChange);
  handler.current = onChange;
  const key = types.join('|');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const wanted = key.split('|').filter((t) => t !== '');
    // Nothing asked for, nothing opened: no stream, no reconnects, no polling (a signed-out page asks for nothing).
    if (wanted.length === 0) return;
    const open = typeof EventSource === 'undefined' ? null : () => new EventSource('/api/events');
    return connectLive(open, wanted, (type, payload) => handler.current(type, payload), BROWSER_CLOCK);
  }, [key]);
}
