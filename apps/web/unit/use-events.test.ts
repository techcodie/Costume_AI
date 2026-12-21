/**
 * LIVE UPDATES WITHOUT A STREAM (lib/use-events.ts `connectLive`).
 *
 * A server with no live updates answers /api/events with 204, which a browser
 * closes as an error on the EventSource before it ever opens. The page must
 * then poll and never ask again; the old hook reconnected forever, a failed
 * request each time. A stream that did open and then dropped is reconnected,
 * with backoff, polling meanwhile.
 *
 * The clock is a list of pending timers run by hand, so "never asks again" is
 * asserted by running every timer there is, not by waiting a while.
 */
import { describe, expect, test } from 'vitest';

import { connectLive, POLL_MS, RETRY_FIRST_MS, type LiveClock, type StreamLike } from '../lib/use-events';

class FakeStream implements StreamLike {
  onopen: ((e: Event) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  closed = false;
  readonly listeners = new Map<string, (e: Event) => void>();
  addEventListener(type: string, listener: (e: Event) => void): void { this.listeners.set(type, listener); }
  close(): void { this.closed = true; }
  open(): void { this.onopen?.(new Event('open')); }
  fail(): void { this.onerror?.(new Event('error')); }
  send(type: string, data: string): void {
    const l = this.listeners.get(type);
    if (l === undefined) throw new Error(`nothing listens for ${type}`);
    l(Object.assign(new Event(type), { data }));
  }
}

interface Timer { id: number; fn: () => void; ms: number; every: boolean }

function fakeClock(): LiveClock & { timers: Timer[]; fire: (t: Timer) => void } {
  const timers: Timer[] = [];
  let next = 1;
  const add = (fn: () => void, ms: number, every: boolean): number => { const id = next++; timers.push({ id, fn, ms, every }); return id; };
  const drop = (id: unknown): void => { const at = timers.findIndex((t) => t.id === id); if (at >= 0) timers.splice(at, 1); };
  return {
    timers,
    setInterval: (fn, ms) => add(fn, ms, true),
    clearInterval: drop,
    setTimeout: (fn, ms) => add(fn, ms, false),
    clearTimeout: drop,
    fire: (t) => { if (!t.every) drop(t.id); t.fn(); },
  };
}

function setup(): { streams: FakeStream[]; got: [string, unknown][]; clock: ReturnType<typeof fakeClock>; stop: () => void } {
  const streams: FakeStream[] = [];
  const got: [string, unknown][] = [];
  const clock = fakeClock();
  const stop = connectLive(() => { const s = new FakeStream(); streams.push(s); return s; }, ['notification'], (t, p) => { got.push([t, p]); }, clock);
  return { streams, got, clock, stop };
}

describe('connectLive', () => {
  test('a stream that never opened is not asked for again: the page polls every 30 s', () => {
    const { streams, got, clock } = setup();
    expect(streams).toHaveLength(1);
    streams[0]?.fail();
    expect(streams[0]?.closed).toBe(true);
    // Only the poll is pending: no reconnect timer at all.
    expect(clock.timers.map((t) => ({ ms: t.ms, every: t.every }))).toEqual([{ ms: POLL_MS, every: true }]);
    // Run whatever is pending, many times over: still one stream, and the page was told to re-read each time.
    for (let i = 0; i < 5; i += 1) [...clock.timers].forEach((t) => clock.fire(t));
    expect(streams).toHaveLength(1);
    expect(got).toEqual(Array.from({ length: 5 }, () => ['poll', null]));
  });

  test('a stream that opened and dropped reconnects with backoff, polling meanwhile', () => {
    const { streams, got, clock } = setup();
    streams[0]?.open();
    streams[0]?.send('notification', '{"n":1}');
    expect(got).toEqual([['notification', { n: 1 }]]);
    expect(clock.timers).toHaveLength(0);

    streams[0]?.fail();
    const retry = clock.timers.find((t) => !t.every);
    expect(retry?.ms).toBe(RETRY_FIRST_MS);
    expect(clock.timers.filter((t) => t.every).map((t) => t.ms)).toEqual([POLL_MS]);
    if (retry === undefined) throw new Error('no reconnect was scheduled');
    clock.fire(retry);
    expect(streams).toHaveLength(2);

    // The reconnect fails before opening: still retried (this server has a stream), and the wait doubles.
    streams[1]?.fail();
    expect(clock.timers.find((t) => !t.every)?.ms).toBe(RETRY_FIRST_MS * 2);

    // Once a stream is open again, polling stops.
    const again = clock.timers.find((t) => !t.every);
    if (again === undefined) throw new Error('no second reconnect was scheduled');
    clock.fire(again);
    streams[2]?.open();
    expect(clock.timers).toHaveLength(0);
  });

  test('stopping closes the stream and clears every timer', () => {
    const { streams, clock, stop } = setup();
    streams[0]?.open();
    streams[0]?.fail();
    expect(clock.timers.length).toBeGreaterThan(0);
    stop();
    expect(clock.timers).toHaveLength(0);
    expect(streams.every((s) => s.closed)).toBe(true);
  });

  test('with no EventSource at all the page polls', () => {
    const clock = fakeClock();
    const got: string[] = [];
    connectLive(null, ['notification'], (t) => { got.push(t); }, clock);
    expect(clock.timers.map((t) => t.ms)).toEqual([POLL_MS]);
    const poll = clock.timers[0];
    if (poll === undefined) throw new Error('no poll was scheduled');
    clock.fire(poll);
    expect(got).toEqual(['poll']);
  });
});
