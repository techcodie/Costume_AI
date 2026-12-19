/**
 * THE LAW LIBRARY'S DRAFTS, SAVED PER KIND (lib/fashion-law/draft-saver.ts).
 *
 * Asserted by structure, never by timing: the clock is ours (nothing fires until a test fires it) and every request
 * waits until a test answers it. So each test says what is IMPOSSIBLE now — a dossier edit cancelled by a letter
 * edit, an older body landing after a newer one, a save not based on the copy it was typed on, a kind refused as
 * stale being sent again before the person chose — rather than how soon something happens.
 */
import { describe, expect, it } from 'vitest';

import { blankDossier, blankLetter, type Dossier, type Letter } from '../lib/fashion-law/contract';
import { createDraftSaver, type DraftKind, type DraftSaveState, type DraftSendResult, type DraftTimers } from '../lib/fashion-law/draft-saver';
import { LAW_TAB_HASH, LAW_TAB_LIST, tabOfHash } from '../lib/fashion-law/tabs';
import { LAW_TABS } from '../lib/fashion-law/design-data';

interface Sent { kind: DraftKind; body: unknown; keepalive: boolean; basedOn: string | null; answer: (r: DraftSendResult) => void }

function harness() {
  const pending = new Map<number, () => void>();
  let next = 1;
  const timers: DraftTimers = {
    set: (run) => { const id = next; next += 1; pending.set(id, run); return id; },
    clear: (handle) => { pending.delete(handle as number); },
  };
  const sent: Sent[] = [];
  const states: [DraftKind, DraftSaveState][] = [];
  const saver = createDraftSaver({
    delayMs: 800,
    timers,
    send: (kind, body, { keepalive, basedOn }) => new Promise<DraftSendResult>((resolve) => { sent.push({ kind, body, keepalive, basedOn, answer: resolve }); }),
    onState: (kind, state) => { states.push([kind, state]); },
  });
  /** Every pause that is still running ends now. */
  const firePauses = (): void => {
    const runs = [...pending.values()];
    pending.clear();
    for (const run of runs) run();
  };
  /** A kind's last said state. */
  const last = (kind: DraftKind): DraftSaveState | undefined => states.filter(([k]) => k === kind).at(-1)?.[1];
  return { saver, sent, states, last, firePauses, pauses: () => pending.size };
}

/** Let every promise that can settle, settle. */
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

const dossier = (title: string): Dossier => ({ ...blankDossier('11111111-1111-4111-8111-111111111111'), title });
const letter = (me: string): Letter => ({ ...blankLetter(), me });
const V1 = '2026-12-16T10:00:00.000001Z';
const V2 = '2026-12-16T10:00:05.123456Z';
const V3 = '2026-12-16T10:01:00.654321Z';
const ok: DraftSendResult = { outcome: 'saved', version: V1 };
const saved = (version: string): DraftSendResult => ({ outcome: 'saved', version });
const CHANGED = 'This was changed in another tab or on another device after this page read it, so this change was not saved.';
const stale = (version: string | null): DraftSendResult => ({ outcome: 'conflict', version, error: CHANGED });

describe('a draft is saved after a pause in its own typing', () => {
  it('a letter edited straight after the dossier leaves the dossier’s save in place: both are sent', async () => {
    const h = harness();
    h.saver.edit('dossier', dossier('Marigold kurta'));
    h.saver.edit('letter', letter('Studio Neel'));
    expect(h.pauses(), 'each kind waits on its own pause').toBe(2);
    h.firePauses();
    await settle();
    expect(h.sent.map((s) => s.kind).sort()).toEqual(['dossier', 'letter']);
    expect(h.sent.find((s) => s.kind === 'dossier')?.body).toEqual(dossier('Marigold kurta'));
    expect(h.sent.find((s) => s.kind === 'letter')?.body).toEqual(letter('Studio Neel'));
  });

  it('two edits of one kind inside its pause send only the newer', async () => {
    const h = harness();
    h.saver.edit('dossier', dossier('Mari'));
    h.saver.edit('dossier', dossier('Marigold kurta'));
    expect(h.pauses()).toBe(1);
    h.firePauses();
    await settle();
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]?.body).toEqual(dossier('Marigold kurta'));
  });

  it('an edit made while the last save of its kind is on its way is sent after that one answers, never beside it', async () => {
    const h = harness();
    h.saver.edit('dossier', dossier('first'));
    h.firePauses();
    await settle();
    expect(h.sent).toHaveLength(1);
    h.saver.edit('dossier', dossier('second'));
    h.firePauses();
    await settle();
    // The first has not answered: the second waits rather than racing it.
    expect(h.sent).toHaveLength(1);
    h.sent[0]?.answer(ok);
    await settle();
    expect(h.sent.map((s) => s.body)).toEqual([dossier('first'), dossier('second')]);
    h.sent[1]?.answer(ok);
    await settle();
    expect(h.saver.busy()).toBe(false);
    expect(h.last('dossier')).toEqual({ status: 'saved', version: V1 });
  });

  it('flush sends what is waiting now, and resolves once it has been answered', async () => {
    const h = harness();
    h.saver.edit('checks', { 'EN-1': true });
    let flushed = false;
    const flushing = h.saver.flush().then(() => { flushed = true; });
    await settle();
    expect(h.pauses(), 'flush ends the pause').toBe(0);
    expect(h.sent.map((s) => [s.kind, s.body])).toEqual([['checks', { 'EN-1': true }]]);
    expect(flushed, 'not before the save has answered').toBe(false);
    h.sent[0]?.answer(ok);
    await flushing;
    expect(flushed).toBe(true);
  });

  it('a refused save is said, kept, and sent again by the next flush', async () => {
    const h = harness();
    h.saver.edit('letter', letter('Studio Neel'));
    h.firePauses();
    await settle();
    h.sent[0]?.answer({ outcome: 'refused', status: 400, error: 'Days to respond is a number of days.' });
    await settle();
    expect(h.last('letter')).toEqual({ status: 'failed', error: 'Days to respond is a number of days.' });
    expect(h.saver.standing('letter')).toBe('unsaved');
    void h.saver.flush();
    await settle();
    expect(h.sent.map((s) => s.body)).toEqual([letter('Studio Neel'), letter('Studio Neel')]);
  });

  it('a page going away sends what is waiting at once, with keepalive', async () => {
    const h = harness();
    h.saver.edit('dossier', dossier('Marigold kurta'));
    h.saver.edit('checks', { 'EN-2': true });
    h.saver.flushOnExit();
    await settle();
    expect(h.pauses()).toBe(0);
    expect(h.sent.map((s) => [s.kind, s.keepalive]).sort()).toEqual([['checks', true], ['dossier', true]]);
  });

  it('a kind replaced by the stored copy sends nothing of what was waiting', async () => {
    const h = harness();
    h.saver.edit('dossier', dossier('put aside'));
    h.saver.replaced('dossier', V2);
    h.firePauses();
    await h.saver.flush();
    expect(h.sent).toEqual([]);
    expect(h.saver.standing('dossier')).toBe('stored');
  });

  it('a page being hidden sends what is waiting with keepalive, so leaving straight after cannot cancel it', async () => {
    const h = harness();
    h.saver.edit('dossier', dossier('typed just before leaving'));
    // visibilitychange (hidden) comes first and takes what is waiting; pagehide then finds nothing left to send.
    void h.saver.flush({ keepalive: true });
    await settle();
    h.saver.flushOnExit();
    await settle();
    expect(h.sent.map((s) => [s.kind, s.body, s.keepalive])).toEqual([['dossier', dossier('typed just before leaving'), true]]);
  });
});

describe('two copies of one draft: every save names the version it was typed on', () => {
  it('the first save is based on the version the page read; each next one on the version the last save answered', async () => {
    const h = harness();
    h.saver.replaced('dossier', V1);
    h.saver.replaced('letter', null);
    h.saver.edit('dossier', dossier('one'));
    h.saver.edit('letter', letter('Studio Neel'));
    h.firePauses();
    await settle();
    expect(h.sent.map((s) => [s.kind, s.basedOn])).toEqual([['dossier', V1], ['letter', null]]);
    h.sent[0]?.answer(saved(V2));
    h.sent[1]?.answer(saved(V3));
    await settle();
    h.saver.edit('dossier', dossier('two'));
    h.saver.edit('letter', letter('Studio Neel Ltd'));
    h.firePauses();
    await settle();
    expect(h.sent.slice(2).map((s) => [s.kind, s.basedOn])).toEqual([['dossier', V2], ['letter', V3]]);
  });

  it('a stale save stops its kind: said as a conflict, kept, and never sent again by a pause, an edit or a flush', async () => {
    const h = harness();
    h.saver.replaced('dossier', V1);
    h.saver.edit('dossier', dossier('typed here'));
    h.firePauses();
    await settle();
    h.sent[0]?.answer(stale(V2));
    await settle();
    expect(h.last('dossier')).toEqual({ status: 'conflict', error: CHANGED });
    expect(h.saver.standing('dossier')).toBe('conflict');
    // Typing on is kept and still said as a conflict; no pause starts, and a flush sends nothing of it.
    h.saver.edit('dossier', dossier('typed here, and more'));
    expect(h.pauses()).toBe(0);
    expect(h.last('dossier')).toEqual({ status: 'conflict', error: CHANGED });
    await h.saver.flush();
    h.saver.flushOnExit();
    await settle();
    expect(h.sent).toHaveLength(1);
    // Another kind goes on as before.
    h.saver.edit('letter', letter('Studio Neel'));
    h.firePauses();
    await settle();
    expect(h.sent.map((s) => s.kind)).toEqual(['dossier', 'letter']);
  });

  it('“Keep what I typed here” sends the newest body typed here, based on the stored version the conflict named', async () => {
    const h = harness();
    h.saver.replaced('dossier', V1);
    h.saver.edit('dossier', dossier('typed here'));
    h.firePauses();
    await settle();
    h.sent[0]?.answer(stale(V2));
    await settle();
    h.saver.edit('dossier', dossier('typed here, and more'));
    const keeping = h.saver.keepMine('dossier');
    await settle();
    expect(h.sent.map((s) => [s.body, s.basedOn])).toEqual([[dossier('typed here'), V1], [dossier('typed here, and more'), V2]]);
    h.sent[1]?.answer(saved(V3));
    await keeping;
    expect(h.last('dossier')).toEqual({ status: 'saved', version: V3 });
    expect(h.saver.standing('dossier')).toBe('stored');
  });

  it('“Load the newer version” drops what was typed here; the next edit is based on the version read', async () => {
    const h = harness();
    h.saver.replaced('dossier', V1);
    h.saver.edit('dossier', dossier('typed here'));
    h.firePauses();
    await settle();
    h.sent[0]?.answer(stale(V2));
    await settle();
    h.saver.replaced('dossier', V2);
    expect(h.last('dossier')).toEqual({ status: 'saved', version: V2 });
    await h.saver.flush();
    expect(h.sent).toHaveLength(1);
    h.saver.edit('dossier', dossier('on the newer copy'));
    h.firePauses();
    await settle();
    expect(h.sent.map((s) => [s.body, s.basedOn]).at(-1)).toEqual([dossier('on the newer copy'), V2]);
  });

  it('an answer to a save sent before the copy was replaced moves nothing: neither the version nor what is said', async () => {
    const h = harness();
    h.saver.replaced('dossier', V1);
    h.saver.edit('dossier', dossier('old copy'));
    h.firePauses();
    await settle();
    h.saver.replaced('dossier', V2);
    h.sent[0]?.answer(stale(V3));
    await settle();
    expect(h.last('dossier')).toEqual({ status: 'saved', version: V2 });
    h.saver.edit('dossier', dossier('new copy'));
    h.firePauses();
    await settle();
    expect(h.sent.at(-1)?.basedOn).toBe(V2);
  });

  it('a page going away names the version too', async () => {
    const h = harness();
    h.saver.replaced('checks', V3);
    h.saver.edit('checks', { 'EN-1': true });
    h.saver.flushOnExit();
    await settle();
    expect(h.sent.map((s) => [s.kind, s.basedOn, s.keepalive])).toEqual([['checks', V3, true]]);
  });
});

describe('the tabs’ addresses', () => {
  it('are sir’s, one per tab, in his order, and each names its tab back', () => {
    expect(LAW_TAB_LIST.map((t) => [t.key, t.name])).toEqual(LAW_TABS.map(([k, n]) => [k, n]));
    expect(LAW_TAB_LIST.map((t) => t.hash)).toEqual(['library', 'file-a-design', 'protect', 'glossary', 'saved']);
    for (const t of LAW_TAB_LIST) {
      expect(tabOfHash(`#${t.hash}`)).toBe(t.key);
      expect(tabOfHash(t.hash)).toBe(t.key);
    }
    expect(new Set(Object.values(LAW_TAB_HASH)).size).toBe(LAW_TAB_LIST.length);
  });

  it('name nothing for an address that is not his', () => {
    expect(tabOfHash('')).toBeNull();
    expect(tabOfHash('#lib')).toBeNull();
    expect(tabOfHash('#Glossary')).toBeNull();
  });
});
