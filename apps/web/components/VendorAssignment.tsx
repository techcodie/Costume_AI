/**
 * WHO IS MAKING THIS COSTUME — on the costume detail, where a designer stands
 * when they know the answer.
 *
 * PROPOSAL. Table in migration 0072, routes in `apps/api/src/routes/vendors.ts`
 * — both Ritik's area. Mounted by `CostumeDetail` in one line so that file
 * barely changes.
 *
 * ── WHY NOT ON /vendors ──
 *
 * A designer assigns a tailor while looking at a costume. Doing it from the
 * directory would mean picking a costume out of a list by name — and a
 * character name is not an identity in this product, because two costumes for
 * one character are two changes. `docs/condition-state.md` §10 is the worked
 * example of the other half of this: a table, its constraints, its price model
 * and its routes all shipped with NOTHING ON ANY SCREEN able to create a row.
 *
 * ── NO "VERIFIED", HERE EITHER ──
 *
 * The picker lists workshops somebody on this production typed in. It shows no
 * badge, no rating and no ranking, and a retired workshop is not offered at all
 * rather than being offered and refused on click.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { ConfirmAction } from './ConfirmAction';

interface VendorOption {
  id: string;
  name: string;
  kind: string;
  retiredAt: string | null;
}

interface Assignment {
  id: string;
  changeKey: string;
  vendorId: string;
  vendorName: string;
  vendorRetired: boolean;
  role: string;
  note: string | null;
  assignedBy: string | null;
  assignedAt: string;
}

type Phase = 'loading' | 'ready' | 'failed';

const ROLES = ['making', 'supplying', 'altering', 'embroidery'] as const;

/** One remedy per code, the ParseErrorPanel shape. */
const REMEDY: Record<string, string> = {
  'that vendor is retired':
    'Un-retire them on the Tailor Network page if they are working again.',
  'already assigned': 'That workshop already has this costume in that role.',
  'changeKey must be a derived costume key':
    'This costume has no stable identity on screen. Reload the page — if it '
    + 'persists, the breakdown may be part-way through a re-parse.',
  'vendor not found': 'That workshop is gone. Reload the page.',
};

export function VendorAssignment({ scriptId, changeKey, character }: {
  scriptId: string;
  /** The derived anchor. Absent means this costume has no stable identity. */
  changeKey: string | undefined;
  character: string;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [failure, setFailure] = useState<string | null>(null);

  const [vendorId, setVendorId] = useState('');
  const [role, setRole] = useState<string>('making');
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<{ error: string; detail?: string } | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setPhase('loading');
    try {
      const [aRes, vRes] = await Promise.all([
        fetch(`/api/scripts/${scriptId}/vendor-assignments`),
        fetch('/api/vendors'),
      ]);
      if (!aRes.ok || !vRes.ok) {
        const which = !aRes.ok ? aRes : vRes;
        const body = await which.json().catch(() => ({})) as { error?: string };
        setFailure(body.error ?? `The request returned ${which.status}.`);
        setPhase('failed');
        return;
      }
      const a = await aRes.json() as { assignments: Assignment[] };
      const v = await vRes.json() as { vendors: VendorOption[] };
      setAssignments(a.assignments ?? []);
      setVendors(v.vendors ?? []);
      setFailure(null);
      setPhase('ready');
    } catch {
      /* A FAILED READ IS NOT "NOBODY IS MAKING THIS". */
      setFailure('The tailor network could not be reached.');
      setPhase('failed');
    }
  }, [scriptId]);

  useEffect(() => { void load(); }, [load]);

  /*
   * NO STABLE IDENTITY, NO CONTROL. A costume with no `changeKey` cannot be
   * written against — the API refuses it — so offering the picker would draw a
   * control that 400s on click.
   */
  if (changeKey === undefined || changeKey === '') {
    return (
      <section className="vasg" data-testid="vendor-assignment" data-state="unanchored">
        <h3 className="vasg__title">Who is making this</h3>
        <p className="vasg__note" data-testid="vasg-unanchored">
          This costume has no stable identity yet, so a workshop cannot be attached to it.
          Reload the page; if it persists, the breakdown may be part-way through a re-parse.
        </p>
      </section>
    );
  }

  const mine = assignments.filter((a) => a.changeKey === changeKey);
  /* A retired workshop is not offered. It keeps what it already has. */
  const assignable = vendors.filter((v) => v.retiredAt === null);

  const assign = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setSaveError(null);
    if (vendorId === '') {
      setSaveError({ error: 'choose a workshop', detail: 'Pick one from the list first.' });
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(`/api/scripts/${scriptId}/vendor-assignments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ changeKey, vendorId, role }),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: string; detail?: string };
        setSaveError({
          error: body.error ?? `The assignment was refused (${r.status}).`,
          ...(body.detail === undefined ? {} : { detail: body.detail }),
        });
        return;
      }
      setVendorId('');
      await load();
    } catch {
      setSaveError({
        error: 'The assignment could not be sent.',
        detail: 'Nothing was saved. Check the connection and try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  const unassign = async (id: string): Promise<void> => {
    setBusy(true);
    try {
      const r = await fetch(`/api/scripts/${scriptId}/vendor-assignments/${id}`, {
        method: 'DELETE',
      });
      if (!r.ok && r.status !== 204) {
        const body = await r.json().catch(() => ({})) as { error?: string };
        setSaveError({ error: body.error ?? `Could not remove it (${r.status}).` });
        return;
      }
      await load();
    } catch {
      setSaveError({ error: 'The change could not be sent.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="vasg" data-testid="vendor-assignment" data-state={phase}>
      <h3 className="vasg__title">Who is making this</h3>

      {phase === 'loading' ? (
        <p className="vasg__note" data-testid="vasg-loading">Reading the tailor network…</p>
      ) : null}

      {phase === 'failed' ? (
        <div className="vasg__error" data-testid="vasg-failed">
          <b className="vasg__error-head">The tailor network could not be read</b>
          <p className="vasg__error-why">
            {failure} <b>This is a failed request, not a statement about this costume.</b>
          </p>
          <button
            type="button" className="button button--sm"
            data-testid="vasg-retry" onClick={() => { void load(); }}
          >
            Try again
          </button>
        </div>
      ) : null}

      {phase === 'ready' ? (
        <>
          {mine.length === 0 ? (
            <p className="vasg__note" data-testid="vasg-empty">
              <b>Nobody is assigned</b> to {character}&rsquo;s costume yet.
              {assignable.length === 0 ? (
                <> There are no workshops on this production&rsquo;s list — add one on the
                  Tailor Network page first.</>
              ) : (
                <> Pick a workshop below to record who is making it.</>
              )}
            </p>
          ) : (
            <ul className="vasg__list" data-testid="vasg-list">
              {/* Keyed on the assignment's row id, never an index. */}
              {mine.map((a) => (
                <li key={a.id} className="vasg__row" data-testid="vasg-row">
                  <span className="vasg__name">
                    {a.vendorName}
                    {a.vendorRetired ? (
                      <span className="vasg__role" data-testid="vasg-retired">
                        retired — still on the record
                      </span>
                    ) : null}
                  </span>
                  <span className="vasg__role">{a.role}</span>
                  <ConfirmAction
                    label="remove"
                    confirmLabel="Remove assignment"
                    consequence="This unassigns the maker from this costume. The maker stays in your directory."
                    className="button button--sm button--ghost"
                    testid="vasg-remove" disabled={busy}
                    onConfirm={() => { void unassign(a.id); }}
                  />
                </li>
              ))}
            </ul>
          )}

          {assignable.length > 0 ? (
            <form className="vasg__fields" onSubmit={(e) => { void assign(e); }}>
              <select
                className="vasg__select" data-testid="vasg-vendor"
                value={vendorId} onChange={(e) => setVendorId(e.target.value)}
                aria-label="Workshop"
              >
                <option value="">Choose a workshop…</option>
                {assignable.map((v) => (
                  <option key={v.id} value={v.id}>{v.name} · {v.kind}</option>
                ))}
              </select>
              <select
                className="vasg__select" data-testid="vasg-role"
                value={role} onChange={(e) => setRole(e.target.value)}
                aria-label="Role"
              >
                {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <button
                type="submit" className="button button--sm"
                data-testid="vasg-assign" disabled={busy}
              >
                {busy ? 'Saving…' : 'Assign'}
              </button>
            </form>
          ) : null}

          {saveError !== null ? (
            <div className="vasg__error" data-testid="vasg-error">
              <b className="vasg__error-head">{saveError.error}</b>
              <p className="vasg__error-why" data-testid="vasg-remedy">
                {REMEDY[saveError.error] ?? saveError.detail
                  ?? 'The change was refused and nothing was saved.'}
              </p>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
