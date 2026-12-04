'use client';

/**
 * PLAN A COLLECTION FOR A MOVIE — the teacher's 4 December 2026 page (his
 * `html()` under "My Space: Plan a collection for a movie"), on the API's
 * rows (apps/api/src/routes/collection-plans.ts).
 *
 * His layout, top to bottom: the production, the collection's budget and when
 * the shoot starts, "Download plan"; six figures (looks, characters, garments,
 * planned cost, budget left or over, ready) and the bar; the looks, one row
 * each (character, scene, look, garments, cost, status, delete); the notes.
 *
 * What changed from his file, and why:
 *   - every figure is the API's total, worked out from the rows on each save;
 *     the page adds nothing up;
 *   - no budget set reads "—" and "no budget set", never his "₹0 budget left";
 *   - a field saves when you leave it (a select when you choose), and says so
 *     when it could not; nothing is kept in the browser.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { StudioIcon } from '../studio/StudioIcon';
import {
  ENSEMBLE, LOOK_STATUS, budgetFill, inr, lookWho, minorToRupees, planCsv, rupeesToMinor,
  type LookStatus, type PlanAnswer, type PlanLook, type PlanTotals,
} from '../../lib/collection-plan';

/* His own two icons for this page (his `IC` map): the download arrow and the bin. */
const DL = ['M12 3v12', 'M7 11l5 5 5-5', 'M5 21h14'];
const BIN = ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6'];
function Glyph({ paths, size = 14 }: { paths: string[]; size?: number }): React.ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

type Saved = { ok: true; body: unknown } | { ok: false; error: string };

async function call(url: string, method: 'PUT' | 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<Saved> {
  const r = await fetch(url, {
    method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }).catch(() => null);
  if (r === null) return { ok: false, error: 'the studio could not be reached' };
  const json = await r.json().catch(() => null) as { error?: string } | null;
  if (!r.ok) return { ok: false, error: json?.error ?? `the studio answered ${r.status}` };
  return { ok: true, body: json };
}

export function CollectionPlan({ projects, projectId, projectTitle, initial, canWrite }: {
  projects: { id: string; title: string }[]; projectId: string; projectTitle: string; initial: PlanAnswer; canWrite: boolean;
}): React.ReactElement {
  const router = useRouter();
  const [plan, setPlan] = useState(initial.plan);
  const [looks, setLooks] = useState<PlanLook[]>(initial.looks);
  const [totals, setTotals] = useState<PlanTotals>(initial.totals);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const base = `/api/collection-plan/${encodeURIComponent(projectId)}`;

  const failed = (what: string, error: string): void => setNote({ bad: true, text: `${what} was not saved: ${error}.` });

  async function savePlan(patch: Partial<{ budgetMinor: number | null; shootStarts: string | null; notes: string | null }>, what: string): Promise<boolean> {
    const r = await call(base, 'PUT', patch);
    if (!r.ok) { failed(what, r.error); return false; }
    const body = r.body as PlanAnswer;
    setPlan(body.plan);
    setTotals(body.totals);
    setNote({ bad: false, text: `${what} saved.` });
    return true;
  }

  async function addLook(): Promise<void> {
    setAdding(true);
    // His new row starts with the production's first character; with none, the ensemble.
    const r = await call(`${base}/looks`, 'POST', { characterId: initial.characters[0]?.id ?? null });
    setAdding(false);
    if (!r.ok) { failed('The new look', r.error); return; }
    const body = r.body as { look: PlanLook; totals: PlanTotals };
    setLooks((ls) => [...ls, body.look]);
    setTotals(body.totals);
    setNote({ bad: false, text: 'A look was added.' });
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-look="${body.look.id}"] [data-k="description"]`)?.focus());
  }

  async function saveLook(id: string, patch: Partial<{ characterId: string | null; scene: string | null; description: string | null; garments: number; costMinor: number; status: LookStatus }>, what: string): Promise<PlanLook | null> {
    const r = await call(`/api/collection-looks/${encodeURIComponent(id)}`, 'PATCH', patch);
    if (!r.ok) { failed(what, r.error); return null; }
    const body = r.body as { look: PlanLook; totals: PlanTotals };
    setLooks((ls) => ls.map((l) => (l.id === id ? body.look : l)));
    setTotals(body.totals);
    setNote({ bad: false, text: `${what} saved.` });
    return body.look;
  }

  async function removeLook(l: PlanLook): Promise<void> {
    const r = await call(`/api/collection-looks/${encodeURIComponent(l.id)}`, 'DELETE');
    if (!r.ok) { failed('Removing the look', r.error); return; }
    setLooks((ls) => ls.filter((x) => x.id !== l.id));
    setTotals((r.body as { totals: PlanTotals }).totals);
    setNote({ bad: false, text: 'The look was removed.' });
  }

  function download(): void {
    const blob = new Blob([planCsv(projectTitle, plan.budgetMinor, looks)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Collection_${projectTitle.replace(/\W+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /** A text field of a look, saved when left; the server's tidy version is written back into it. */
  const lookText = (l: PlanLook, k: 'scene' | 'description', placeholder: string, label: string) => (
    <input data-k={k} defaultValue={l[k] ?? ''} placeholder={placeholder} aria-label={`${label} of ${lookWho(l)}’s look`} disabled={!canWrite}
      maxLength={k === 'scene' ? 60 : 300}
      onBlur={(e) => {
        const el = e.currentTarget;
        const typed = el.value.trim() === '' ? null : el.value;
        if ((typed ?? '') === (l[k] ?? '')) return;
        void saveLook(l.id, { [k]: typed }, label).then((saved) => { if (saved !== null) el.value = saved[k] ?? ''; });
      }} />
  );

  const fill = budgetFill(totals.plannedMinor, totals.budgetMinor);
  const over = totals.leftMinor !== null && totals.leftMinor < 0;
  return (
    <div className="sv-pcw" data-testid="pcol">
      <div className="sv-pc-top">
        <label>Movie / project
          <select value={projectId} onChange={(e) => router.push(`/collection-plan?project=${encodeURIComponent(e.target.value)}`)} data-testid="pcol-project">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        <label>Collection budget (₹)
          <input type="number" min={0} step={10000} inputMode="decimal" defaultValue={minorToRupees(plan.budgetMinor)} disabled={!canWrite} data-testid="pcol-budget"
            onBlur={(e) => {
              const minor = rupeesToMinor(e.currentTarget.value);
              if (minor === undefined) { failed('The budget', 'write it in rupees, like 1800000'); return; }
              if (minor === plan.budgetMinor) return;
              void savePlan({ budgetMinor: minor }, 'The budget');
            }} />
        </label>
        <label>Shoot starts
          <input type="date" defaultValue={plan.shootStarts ?? ''} disabled={!canWrite} data-testid="pcol-shoot"
            onChange={(e) => { void savePlan({ shootStarts: e.currentTarget.value === '' ? null : e.currentTarget.value }, 'The shoot date'); }} />
        </label>
        <span style={{ flex: 1 }} />
        <button type="button" className="sv-mmb" onClick={download} disabled={looks.length === 0} data-testid="pcol-download">
          <Glyph paths={DL} size={13} /> Download plan
        </button>
      </div>

      <div className="sv-pc-st" data-testid="pcol-totals">
        <div><b data-testid="pcol-looks">{totals.looks}</b><span>looks</span></div>
        <div><b data-testid="pcol-characters">{totals.characters}</b><span>characters</span></div>
        <div><b data-testid="pcol-garments">{totals.garments}</b><span>garments</span></div>
        <div><b data-testid="pcol-planned">{inr(totals.plannedMinor)}</b><span>planned cost</span></div>
        {totals.leftMinor === null
          ? <div><b data-testid="pcol-left">—</b><span>no budget set</span></div>
          : <div className={over ? 'sv-bad' : 'sv-ok'}><b data-testid="pcol-left">{inr(Math.abs(totals.leftMinor))}</b><span>{over ? 'over budget' : 'budget left'}</span></div>}
        <div><b data-testid="pcol-ready">{totals.ready}/{totals.looks}</b><span>ready</span></div>
      </div>
      <div className="sv-pc-bar" role="img" aria-label={totals.budgetMinor === null ? 'No budget set' : `${fill}% of the budget planned`}>
        <i style={{ width: `${fill}%` }} className={over ? 'sv-bad' : undefined} />
      </div>

      <div className="sv-pc-tb">
        <h3>Looks in this collection</h3>
        {canWrite ? (
          <button type="button" className="sv-mmb sv-dk" onClick={() => { void addLook(); }} disabled={adding} data-testid="pcol-add">
            <StudioIcon n="plus" s={13} sw={2.4} /> Add a look
          </button>
        ) : null}
      </div>
      {looks.length > 0 ? (
        <div className="sv-pc-l" data-testid="pcol-list">
          <div className="sv-pc-r sv-hd" aria-hidden="true"><span>Character</span><span>Scene</span><span>Look</span><span>Garments</span><span>Cost (₹)</span><span>Status</span><span /></div>
          {looks.map((l) => {
            const step = LOOK_STATUS.findIndex((s) => s.key === l.status);
            return (
              <div className="sv-pc-r" key={l.id} data-look={l.id} data-testid="pcol-look">
                <select value={l.characterId ?? ''} disabled={!canWrite} aria-label="Character" data-k="character"
                  onChange={(e) => { void saveLook(l.id, { characterId: e.currentTarget.value === '' ? null : e.currentTarget.value }, 'The character'); }}>
                  {initial.characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  <option value="">{ENSEMBLE}</option>
                </select>
                {lookText(l, 'scene', 'Sc 1', 'The scene')}
                {lookText(l, 'description', 'Describe the look', 'The look')}
                <input type="number" min={0} max={500} step={1} defaultValue={l.garments} disabled={!canWrite} aria-label={`Garments in ${lookWho(l)}’s look`} data-k="garments"
                  onBlur={(e) => {
                    const el = e.currentTarget;
                    const n = Number(el.value);
                    if (el.value === '' || !Number.isInteger(n) || n < 0) { failed('The garments', 'write a whole number'); el.value = String(l.garments); return; }
                    if (n !== l.garments) void saveLook(l.id, { garments: n }, 'The garments');
                  }} />
                <input type="number" min={0} step={1000} inputMode="decimal" defaultValue={minorToRupees(l.costMinor)} disabled={!canWrite} aria-label={`Cost of ${lookWho(l)}’s look, in rupees`} data-k="cost"
                  onBlur={(e) => {
                    const el = e.currentTarget;
                    const minor = rupeesToMinor(el.value);
                    if (minor === undefined || minor === null) { failed('The cost', 'write it in rupees, like 86000'); el.value = minorToRupees(l.costMinor); return; }
                    if (minor !== l.costMinor) void saveLook(l.id, { costMinor: minor }, 'The cost');
                  }} />
                <select value={l.status} disabled={!canWrite} className={`sv-st sv-s${step}`} aria-label="Status" data-k="status"
                  onChange={(e) => { void saveLook(l.id, { status: e.currentTarget.value as LookStatus }, 'The status'); }}>
                  {LOOK_STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
                {canWrite ? (
                  <button type="button" onClick={() => { void removeLook(l); }} aria-label={`Delete ${lookWho(l)}’s look`} data-testid="pcol-delete">
                    <Glyph paths={BIN} />
                  </button>
                ) : <span />}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="sv-mm-e" data-testid="pcol-empty">
          <b>No looks yet.</b>
          <span>Add the looks this film needs, character by character and scene by scene. Costs and progress add up here.</span>
          {canWrite ? <button type="button" className="sv-mmb sv-dk" onClick={() => { void addLook(); }} disabled={adding}>Add the first look</button> : null}
        </div>
      )}

      <div className="sv-pc-n">
        <label>Collection notes
          <textarea rows={3} defaultValue={plan.notes ?? ''} disabled={!canWrite} placeholder="Palette, era, fabrics, what ties the collection together…" data-testid="pcol-notes"
            maxLength={4000}
            onBlur={(e) => {
              const typed = e.currentTarget.value.trim() === '' ? null : e.currentTarget.value;
              if ((typed ?? '') === (plan.notes ?? '')) return;
              void savePlan({ notes: typed }, 'The notes');
            }} />
        </label>
      </div>
      {canWrite ? null : <p className="sv-pcol-ro" data-testid="pcol-read-only">You can read this plan; only the studio’s team changes it.</p>}
      <p role="status" aria-live="polite" className={note?.bad ? 'sv-pcol-msg sv-bad' : 'sv-pcol-msg'} data-testid="pcol-status">{note?.text ?? ''}</p>
    </div>
  );
}
