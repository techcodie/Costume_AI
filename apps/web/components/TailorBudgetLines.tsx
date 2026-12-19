'use client';

/**
 * THE BUDGETING TAB (preview25 `tpBudget`, design line 16252; Update 3, Prompt
 * 3b): a budget for this workshop, scene by scene and character by character —
 * the number of garments and a budget per garment. The workshop splits the cost
 * in its own panel.
 *
 * ── A ROW IS SAVED WHEN IT IS COMPLETE ──
 *
 * A scene, a character, garments and a budget: then it is saved, a moment
 * after the last keystroke. A row missing any of them stays on the page and
 * says it is not saved yet — nothing half-filled is stored, and nothing on the
 * page pretends to be.
 *
 * ── "LOOKS IN SCENE" COME FROM THE BREAKDOWN ──
 *
 * The costumes that cover that scene for that character, with their garments
 * where somebody has described the outfit. Garments prefill from those counts;
 * where there is no garment list, the cell stays empty and a person types it.
 *
 * Rows are keyed by an id minted here, never by their content (CLAUDE.md, the
 * third shape: a key built from a field the user edits remounts the row).
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { money } from '../lib/money';
import { dayText } from '../lib/tailor-requests';
import { breakdownNumbersScenes, sceneLabel, type TailorBreakdown } from '../lib/tailors';
import { useEditAutosave } from '../lib/use-edit-autosave';
import { hrefFor } from '../lib/entities';

interface SavedLine { sceneKey: string; characterId: string; changeKey: string | null; garments: number; perGarmentMinor: number; currency: string }
interface Sent { requestId: string; sentAt: string; totalMinor: number | null; currency: string | null; garments: number | null }
interface Row { rid: string; sceneKey: string; characterId: string; garments: string; per: string }
type Phase = 'loading' | 'ready' | 'failed';

let counter = 0;
const rid = (): string => { counter += 1; return `r${counter}-${Date.now().toString(36)}`; };
const blank = (): Row => ({ rid: rid(), sceneKey: '', characterId: '', garments: '', per: '' });

/** Whole garments from 1; a budget in major units, 0 or more. Null when the cell does not hold one. */
const garmentsOf = (r: Row): number | null => { const n = Number(r.garments); return r.garments.trim() !== '' && Number.isInteger(n) && n >= 1 ? n : null; };
const perOf = (r: Row): number | null => { const n = Number(r.per.replace(/,/g, '')); return r.per.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };
const complete = (r: Row): boolean => r.sceneKey !== '' && r.characterId !== '' && garmentsOf(r) !== null && perOf(r) !== null;

export function TailorBudgetLines({ vendorId, vendorName, projectTitle }: {
  vendorId: string; vendorName: string; projectTitle: string | null;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [breakdown, setBreakdown] = useState<TailorBreakdown | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [currency, setCurrency] = useState('INR');
  const [sent, setSent] = useState<Sent[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* Its own slot: an autosave coming back clears ITS sentence, never the send's. */
  const [saveError, setSaveError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const latest = useRef<Row[]>([]);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const loadSent = useCallback(async (): Promise<SavedLine[] | null> => {
    const r = await fetch(`/api/tailors/${vendorId}/budget-lines`).catch(() => null);
    if (r === null || !r.ok) return null;
    const body = await r.json() as { lines: SavedLine[]; planCurrency: string | null; sent: Sent[] };
    setSent(body.sent);
    setCurrency(body.lines[0]?.currency ?? body.planCurrency ?? 'INR');
    return body.lines;
  }, [vendorId]);

  useEffect(() => {
    void (async () => {
      const [b, lines] = await Promise.all([
        fetch('/api/tailor-breakdown').then((r) => (r.ok ? r.json() as Promise<TailorBreakdown> : null)).catch(() => null),
        loadSent(),
      ]);
      if (b === null || lines === null) { setPhase('failed'); return; }
      setBreakdown(b);
      const initial = lines.length === 0 ? [blank()] : lines.map((l): Row => ({
        rid: rid(), sceneKey: l.sceneKey, characterId: l.characterId, garments: String(l.garments), per: String(l.perGarmentMinor / 100),
      }));
      latest.current = initial;
      setRows(initial);
      setPhase('ready');
    })();
  }, [loadSent]);

  const looksFor = useCallback((r: Pick<Row, 'sceneKey' | 'characterId'>) => (breakdown?.costumes ?? [])
    .filter((c) => c.characterId === r.characterId && c.sceneKeys.includes(r.sceneKey)), [breakdown]);

  const save = useCallback(async (): Promise<void> => {
    const lines = latest.current.filter(complete).map((r) => {
      const looks = looksFor(r);
      return {
        sceneKey: r.sceneKey, characterId: r.characterId, garments: garmentsOf(r), perGarmentMinor: perOf(r),
        ...(looks.length === 1 && looks[0] !== undefined ? { changeKey: looks[0].changeKey } : {}),
      };
    });
    const res = await fetch(`/api/tailors/${vendorId}/budget-lines`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ currency, lines }),
    });
    if (!res.ok) {
      setSaveError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Not saved (${res.status}).`);
      throw new Error('refused');
    }
    setSaveError(null);
  }, [vendorId, currency, looksFor]);
  const { label, edited, flush, saveNow } = useEditAutosave(save);

  const change = (id: string, patch: Partial<Row>): void => {
    const next = latest.current.map((r) => {
      if (r.rid !== id) return r;
      const merged = { ...r, ...patch };
      /* Garments prefill from the looks' garment lists, only into an empty cell. */
      if ((patch.sceneKey !== undefined || patch.characterId !== undefined) && merged.garments.trim() === '') {
        const n = looksFor(merged).reduce((sum, c) => sum + c.garments.length, 0);
        if (n > 0) merged.garments = String(n);
      }
      return merged;
    });
    latest.current = next;
    setRows(next);
    edited();
  };

  const remove = (id: string): void => {
    const next = latest.current.filter((r) => r.rid !== id);
    latest.current = next;
    setRows(next);
    edited();
  };

  const add = (): void => {
    const next = [...latest.current, blank()];
    latest.current = next;
    setRows(next);
  };

  const send = async (): Promise<void> => {
    setError(null); setDone(null);
    if (!latest.current.some(complete)) { setError('Complete at least one row (scene, character, garments, budget)'); return; }
    setBusy(true);
    try {
      // Saved here, now, before sending — queued behind any autosave in flight, so the send carries the last edit.
      await saveNow();
      const r = await fetch(`/api/tailors/${vendorId}/budget-sends`, { method: 'POST' });
      const body = await r.json().catch(() => ({})) as { requestId?: string; error?: string };
      if (!r.ok || body.requestId === undefined) { setError(body.error ?? `Not sent (${r.status}).`); return; }
      setDone(body.requestId);
      await loadSent();
    } catch {
      /* save() has already put its sentence on the page. */
    } finally {
      setBusy(false);
    }
  };

  const totals = useMemo(() => rows.reduce((t, r) => {
    const g = garmentsOf(r) ?? 0;
    return { garments: t.garments + g, minor: t.minor + g * (perOf(r) ?? 0) };
  }, { garments: 0, minor: 0 }), [rows]);

  if (phase === 'failed') {
    return <section className="tsend" data-testid="budget-failed"><p className="tsend__error" role="alert">The budget or the breakdown could not be read. This is a failed request, not an empty budget.</p></section>;
  }
  return (
    <section className="tsend" data-testid="budget-lines" data-phase={phase}>
      <div className="tsend__head">
        <div>
          <h3 className="tsend__title">Budget for {vendorName}</h3>
          <p className="tsend__lede">Scene by scene, character by character — set the number of garments and a budget per garment. {vendorName} splits the cost in their own panel (Cost breakup).</p>
        </div>
        <span className="tsend__hint" aria-live="polite" data-testid="budget-save-state">{label}</span>
      </div>
      <div className="tsend__scroll">
        <table className="tsend__table tbud__table">
          <thead>
            <tr>
              <th>Project</th><th>Scene</th><th>Character</th><th>Looks in scene</th><th>Garments</th>
              <th>Budget / garment ({currency})</th><th>Total</th><th><span className="visually-hidden">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const scene = breakdown?.scenes.find((s) => s.key === r.sceneKey);
              const people = (breakdown?.characters ?? []).filter((c) => scene === undefined || scene.characterIds.includes(c.id));
              const looks = r.sceneKey === '' || r.characterId === '' ? [] : looksFor(r);
              const lookGarments = looks.reduce((n, c) => n + c.garments.length, 0);
              const g = garmentsOf(r);
              const p = perOf(r);
              return (
                <tr key={r.rid} data-testid="budget-row" data-complete={complete(r) ? 'true' : 'false'}>
                  <td className="tsend__hint">{projectTitle ?? 'This production'}</td>
                  <td>
                    <select className="phx__input" value={r.sceneKey} aria-label="Scene" data-testid="budget-scene"
                      onChange={(e) => change(r.rid, { sceneKey: e.target.value, characterId: '' })}>
                      <option value="">Scene…</option>
                      {(breakdown?.scenes ?? []).map((s) => <option key={s.key} value={s.key}>{sceneLabel(s, breakdownNumbersScenes(breakdown))}</option>)}
                    </select>
                  </td>
                  <td>
                    <select className="phx__input" value={r.characterId} aria-label="Character" data-testid="budget-character"
                      onChange={(e) => change(r.rid, { characterId: e.target.value })}>
                      <option value="">Character…</option>
                      {people.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </td>
                  <td className="tsend__hint" data-testid="budget-looks">
                    {looks.length === 0 ? '—' : `${looks.map((c) => c.label).join(', ')}${lookGarments > 0 ? ` · ${lookGarments} garments` : ''}`}
                  </td>
                  <td><input className="phx__input tbud__num" value={r.garments} inputMode="numeric" aria-label="Garments" data-testid="budget-garments"
                    onChange={(e) => change(r.rid, { garments: e.target.value })} onBlur={flush} /></td>
                  <td><input className="phx__input tbud__num" value={r.per} inputMode="decimal" placeholder="₹" aria-label={`Budget per garment, ${currency}`}
                    data-testid="budget-per" onChange={(e) => change(r.rid, { per: e.target.value })} onBlur={flush} /></td>
                  <td className="tsend__mono" data-testid="budget-total">
                    {g === null || p === null ? '—' : money(g * p, currency)}
                    {complete(r) || (r.sceneKey === '' && r.characterId === '' && r.garments === '' && r.per === '') ? null : <span className="tsend__hint tbud__unsaved"> not saved yet</span>}
                  </td>
                  <td>
                    <button type="button" className="tsend__rm" data-testid="budget-remove" onClick={() => remove(r.rid)}>
                      <span aria-hidden="true">×</span><span className="visually-hidden">Remove this row</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}><button type="button" className="button button--ghost button--sm" disabled={!hydrated} data-testid="budget-add" onClick={add}>+ Add scene / character</button></td>
              <td className="tsend__mono" data-testid="budget-garments-total">{totals.garments}</td>
              <td />
              <td className="tsend__mono" data-testid="budget-grand-total"><b>{money(totals.minor, currency)}</b></td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {saveError === null ? null : <p className="tsend__error" role="alert" data-testid="budget-save-error">{saveError}</p>}
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="budget-error">{error}</p>}
      <div className="tsend__foot">
        {/* Not before the saved lines are read: the check below reads them, and an early click was told the budget was empty. */}
        <button type="button" className="button" disabled={busy || !hydrated || phase !== 'ready'} data-testid="budget-send" onClick={() => { void send(); }}>
          {busy ? 'Sending…' : `Send budget to ${vendorName} →`}
        </button>
      </div>
      {done === null ? null : <p className="tsend__done" role="status" data-testid="budget-sent">Sent. <Link href={hrefFor('tailor-request', done)}>Open the request</Link></p>}
      {sent.length === 0 ? null : (
        <ul className="tsend__log" data-testid="budget-sent-list">
          {sent.map((s) => (
            <li key={s.requestId} data-testid="budget-sent-line">
              <Link href={hrefFor('tailor-request', s.requestId)}>{dayText(s.sentAt)}</Link>
              {' · sent '}{s.totalMinor === null || s.currency === null ? 'a budget' : money(s.totalMinor, s.currency)}
              {s.garments === null ? '' : ` for ${s.garments} garment${s.garments === 1 ? '' : 's'}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
