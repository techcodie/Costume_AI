'use client';

/**
 * LIVE UPDATES FOR A PAGE — Update 5, Prompt 2c.
 *
 * `useEvents(types, onChange)` calls `onChange(type, payload)` when an event of
 * one of `types` arrives on `/api/events`. When the stream cannot be had (no
 * Redis, a proxy that buffers, the connection dropped) it reconnects with
 * backoff, and meanwhile calls `onChange('poll', null)` every 30 s so the page
 * re-reads. An event says "go and read" — the page always re-reads from the
 * API; nothing is rendered from the event's payload alone.
 */
import { useEffect, useRef } from 'react';

export const POLL_MS = 30_000;

export function useEvents(types: readonly string[], onChange: (type: string, payload: unknown) => void): void {
  const handler = useRef(onChange);
  handler.current = onChange;
  const key = types.join('|');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const wanted = key.split('|').filter((t) => t !== '');
    // Nothing asked for, nothing opened: no stream, no reconnects, no polling (a signed-out page asks for nothing).
    if (wanted.length === 0) return;
    let source: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let delay = 1000;
    let stopped = false;

    const startPolling = () => {
      if (poll === null) poll = setInterval(() => handler.current('poll', null), POLL_MS);
    };
    const stopPolling = () => {
      if (poll !== null) { clearInterval(poll); poll = null; }
    };
    const connect = () => {
      if (stopped || typeof EventSource === 'undefined') { startPolling(); return; }
      source = new EventSource('/api/events');
      source.onopen = () => { delay = 1000; stopPolling(); };
      for (const type of wanted) {
        source.addEventListener(type, (e) => {
          let payload: unknown = null;
          try { payload = JSON.parse((e as MessageEvent<string>).data); } catch { /* keep null */ }
          handler.current(type, payload);
        });
      }
      source.onerror = () => {
        source?.close();
        source = null;
        startPolling();
        if (!stopped) {
          retry = setTimeout(connect, delay);
          delay = Math.min(delay * 2, 60_000);
        }
      };
    };
    connect();
    return () => {
      stopped = true;
      source?.close();
      stopPolling();
      if (retry !== null) clearTimeout(retry);
    };
  }, [key]);
}
