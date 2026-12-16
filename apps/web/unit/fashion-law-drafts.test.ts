/**
 * THE LAW LIBRARY'S DRAFTS, SAVED PER KIND (lib/fashion-law/draft-saver.ts).
 *
 * Asserted by structure, never by timing: the clock is ours (nothing fires until a test fires it) and every request
 * waits until a test answers it. So each test says what is IMPOSSIBLE now — a dossier edit cancelled by a letter
 * edit, an older body landing after a newer one — rather than how soon something happens.
 */
import { describe, expect, it } from 'vitest';

import { blankDossier, blankLetter, type Dossier, type Letter } from '../lib/fashion-law/contract';
import { createDraftSaver, type DraftKind, type DraftSaveState, type DraftSendResult, type DraftTimers } from '../lib/fashion-law/draft-saver';
import { LAW_TAB_HASH, LAW_TAB_LIST, tabOfHash } from '../lib/fashion-law/tabs';
import { LAW_TABS } from '../lib/fashion-law/design-data';

interface Sent { kind: DraftKind; body: unknown; keepalive: boolean; answer: (r: DraftSendResult) => void }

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
    send: (kind, body, { keepalive }) => new Promise<DraftSendResult>((resolve) => { sent.push({ kind, body, keepalive, answer: resolve }); }),
    onState: (kind, state) => { states.push([kind, state]); },
  });
  /** Every pause that is still running ends now. */
  const firePauses = (): void => {
    const runs = [...pending.values()];
    pending.clear();
    for (const run of runs) run();
  };
  return { saver, sent, states, firePauses, pauses: () => pending.size };
}

/** Let every promise that can settle, settle. */
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

const dossier = (title: string): Dossier => ({ ...blankDossier('11111111-1111-4111-8111-111111111111'), title });
const letter = (me: string): Letter => ({ ...blankLetter(), me });
const ok: DraftSendResult = { ok: true, updatedAt: '2026-12-16T10:00:00Z' };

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
    expect(h.states.filter(([k]) => k === 'dossier').at(-1)?.[1]).toEqual({ status: 'saved', updatedAt: ok.updatedAt });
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
    h.sent[0]?.answer({ ok: false, status: 400, error: 'Days to respond is a number of days.' });
    await settle();
    expect(h.states.filter(([k]) => k === 'letter').at(-1)?.[1]).toEqual({ status: 'failed', error: 'Days to respond is a number of days.' });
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

  it('a discarded kind sends nothing', async () => {
    const h = harness();
    h.saver.edit('dossier', dossier('put aside'));
    h.saver.discard('dossier');
    h.firePauses();
    await h.saver.flush();
    expect(h.sent).toEqual([]);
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
