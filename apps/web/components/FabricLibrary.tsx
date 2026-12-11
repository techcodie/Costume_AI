'use client';

/**
 * THE FABRIC LIBRARY — preview36's fabric supplier card (its Tailors page) opens "Fabric Library:
 * available materials", each with a price per metre or per piece, and "Add Fabric" puts one into the
 * costing ("Fabric added to costing"). Here the list is the supplier's own (0196, kept by the studio),
 * and adding one writes an ordinary Materials line on a costume of the production that is open, through
 * the budget's own route: the line keeps the price agreed today, and the budget's lock, archive and
 * currency rules apply as they do to any line.
 *
 * Nothing is invented: an empty list says so, and a production with no costume to cost says why the
 * button cannot add anything yet.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { money } from '../lib/money';

interface Material { id: string; name: string; unit: string; priceMinor: number; currency: string; note: string | null }
interface Costume { id: string; character: string; label: string | null }
interface Workspace { currency: string | null; lock: unknown; project: { archived: boolean }; costumes: Costume[] }

const UNITS: readonly [string, string][] = [['m', 'per metre'], ['pc', 'per piece'], ['set', 'per set'], ['pair', 'per pair'], ['lot', 'per lot']];
const unitWord = (u: string): string => UNITS.find(([k]) => k === u)?.[1] ?? `per ${u}`;
const costumeName = (c: Costume): string => (c.label === null || c.label === '' ? c.character : `${c.character} · ${c.label}`);

async function errorOf(r: Response, fallback: string): Promise<string> {
  const b = await r.json().catch(() => null) as { error?: unknown } | null;
  return typeof b?.error === 'string' ? b.error : fallback;
}

export function FabricLibrary({ vendorId, vendorName, projectId, fabric }: { vendorId: string; vendorName: string; projectId: string; fabric: boolean }): React.ReactElement {
  const [materials, setMaterials] = useState<Material[] | null | 'failed'>(null);
  const [ws, setWs] = useState<Workspace | null | 'failed'>(null);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('m');
  const [price, setPrice] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [costume, setCostume] = useState('');
  const [qty, setQty] = useState('1');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/vendors/${vendorId}/materials`, { cache: 'no-store' }).catch(() => null);
    setMaterials(r !== null && r.ok ? ((await r.json()) as { materials: Material[] }).materials : 'failed');
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void (async () => {
      const r = await fetch(`/api/projects/${projectId}/budget/workspace`, { cache: 'no-store' }).catch(() => null);
      setWs(r !== null && r.ok ? (await r.json()) as Workspace : 'failed');
    })();
  }, [projectId]);

  const add = async (): Promise<void> => {
    const major = Number(price.replace(/,/g, ''));
    if (name.trim() === '' || price.trim() === '' || !Number.isFinite(major) || major < 0) { setProblem('Give the material a name and a price of zero or more.'); return; }
    setBusy(true);
    const r = await fetch(`/api/vendors/${vendorId}/materials`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), unit, priceMinor: Math.round(major * 100), currency: newCurrency }),
    }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) { setProblem(r === null ? 'Not saved. Try again.' : await errorOf(r, 'Not saved. Try again.')); setDone(null); return; }
    setMaterials(((await r.json()) as { materials: Material[] }).materials);
    setProblem(null); setDone(`${name.trim()} added to ${vendorName}’s list.`); setName(''); setPrice('');
  };

  const remove = async (m: Material): Promise<void> => {
    const r = await fetch(`/api/vendors/${vendorId}/materials/${m.id}`, { method: 'DELETE' }).catch(() => null);
    if (r === null || !r.ok) { setProblem(r === null ? 'Not removed. Try again.' : await errorOf(r, 'Not removed. Try again.')); return; }
    setMaterials(((await r.json()) as { materials: Material[] }).materials);
    setProblem(null); setDone(`${m.name} removed.`);
  };

  const cost = async (m: Material): Promise<void> => {
    const q = Number(qty);
    if (costume === '' || !Number.isFinite(q) || q <= 0) { setProblem('Choose a costume and a quantity above zero.'); return; }
    setBusy(true);
    const r = await fetch(`/api/projects/${projectId}/budget/lines`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ costume, category: 'material', description: m.name, supplier: vendorName, quantity: q, unit: m.unit, unitRateMinor: m.priceMinor }),
    }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) { setProblem(r === null ? 'Not added. Try again.' : await errorOf(r, 'Not added. Try again.')); setDone(null); return; }
    const c = ws !== null && ws !== 'failed' ? ws.costumes.find((x) => x.id === costume) : undefined;
    setProblem(null); setDone(`Fabric added to costing: ${q} ${m.unit} of ${m.name} on ${c === undefined ? 'the costume' : costumeName(c)}.`);
    setAdding(null); setQty('1');
  };

  /* Why "Add to costing" cannot add anything, said once, or null when it can. */
  const blocked = ws === null ? 'Reading this production’s budget…'
    : ws === 'failed' ? 'This production’s budget could not be read, so nothing can be added to it from here.'
      : ws.project.archived ? 'This production is archived, so its budget is closed.'
        : ws.lock !== null ? 'This production’s budget is locked for the producer.'
          : ws.costumes.length === 0 ? 'This production has no costume in its budget yet. Costumes come from its script on the Budget page.'
            : null;
  const currency = ws !== null && ws !== 'failed' ? ws.currency : null;
  /* A new material is priced in the open production's budget currency, so it can be added to it. */
  const newCurrency = currency ?? 'INR';

  return (
    <section className="tprof__panel" id="fabric-library" data-testid="fabric-library">
      <div className="tprof__panel-head">
        <h2 className="tprof__panel-title">{fabric ? 'Fabric library' : 'Materials and prices'}</h2>
        <Link href="/budget" className="button button--ghost button--small">Open the budget</Link>
      </div>
      <p className="tprof__muted">Available materials from {vendorName}, at the prices your studio agreed. Add one to a costume’s costing in the open production.</p>
      {problem === null ? null : <p className="tprof__error" role="alert" data-testid="fabric-problem">{problem}</p>}
      {done === null ? null : <p className="tprof__muted" role="status" data-testid="fabric-done">{done}</p>}

      {materials === null ? <p className="tprof__muted">Reading the list…</p>
        : materials === 'failed' ? <p className="tprof__error" role="alert">The list could not be read.</p>
          : materials.length === 0 ? <p className="tprof__muted" data-testid="fabric-empty">No materials listed for {vendorName} yet. Add the first one below.</p>
            : (
              <ul className="fablib__list" data-testid="fabric-materials">
                {materials.map((m) => (
                  <li key={m.id} className="fablib__row" data-testid="fabric-material" data-material={m.id}>
                    <span className="fablib__name">{m.name}{m.note === null ? null : <small className="tprof__muted"> · {m.note}</small>}</span>
                    <b className="tprof__mono" data-testid="fabric-price">{money(m.priceMinor, m.currency)} {unitWord(m.unit)}</b>
                    {adding === m.id ? (
                      <span className="fablib__add">
                        <select className="phx__input" aria-label="Costume to cost" value={costume} onChange={(e) => setCostume(e.target.value)} data-testid="fabric-costume">
                          <option value="">Choose a costume</option>
                          {(ws !== null && ws !== 'failed' ? ws.costumes : []).map((c) => <option key={c.id} value={c.id}>{costumeName(c)}</option>)}
                        </select>
                        <input className="phx__input fablib__qty" inputMode="decimal" aria-label={`Quantity in ${m.unit}`} value={qty} onChange={(e) => setQty(e.target.value)} data-testid="fabric-qty" />
                        <button type="button" className="button button--sm" disabled={busy} onClick={() => { void cost(m); }} data-testid="fabric-cost-go">Add fabric</button>
                        <button type="button" className="button button--ghost button--small" onClick={() => setAdding(null)}>Cancel</button>
                      </span>
                    ) : (
                      <span className="fablib__add">
                        {(() => {
                          const why = blocked ?? (currency !== null && currency !== m.currency ? `Priced in ${m.currency}; this budget is in ${currency}.` : null);
                          return (
                            <button type="button" className="button button--sm" disabled={why !== null} title={why ?? undefined}
                              onClick={() => { setAdding(m.id); setCostume(''); setQty('1'); setDone(null); }} data-testid="fabric-cost">Add to costing</button>
                          );
                        })()}
                        <button type="button" className="button button--ghost button--small" onClick={() => { void remove(m); }} data-testid="fabric-remove">
                          Remove<span className="visually-hidden"> {m.name}</span>
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
      {blocked === null || materials === null || materials === 'failed' || materials.length === 0 ? null
        : <p className="tprof__muted" data-testid="fabric-blocked">{blocked}</p>}

      <div className="fablib__new" data-testid="fabric-new">
        <label className="tprof__field"><span className="phx__label">Material</span>
          <input className="phx__input" value={name} maxLength={120} placeholder="e.g. Charcoal wool" onChange={(e) => setName(e.target.value)} data-testid="fabric-new-name" /></label>
        <label className="tprof__field"><span className="phx__label">Price ({newCurrency === 'INR' ? '₹' : newCurrency})</span>
          <input className="phx__input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} data-testid="fabric-new-price" /></label>
        <label className="tprof__field"><span className="phx__label">Unit</span>
          <select className="phx__input" value={unit} onChange={(e) => setUnit(e.target.value)} data-testid="fabric-new-unit">
            {UNITS.map(([k, w]) => <option key={k} value={k}>{w}</option>)}
          </select></label>
        <button type="button" className="button button--sm" disabled={busy} onClick={() => { void add(); }} data-testid="fabric-new-add">Add material</button>
      </div>
    </section>
  );
}
