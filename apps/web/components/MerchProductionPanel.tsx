'use client';

/**
 * A SAVED MERCHANDISE DESIGN, MADE READY FOR PRODUCTION (preview36 layer 32,
 * `renderEditor`'s right-hand column and its actions).
 *
 * What the design's editor did not have: the print type, who and where it is
 * for (a character by id and a scene by breakdown key, of the collection's
 * production), pieces per size, the cost per piece and what that comes to, the
 * lead time the printer gave, mockup notes, a printable mockup sheet, and
 * "Add to planner" — which puts it on the production's merchandise plan
 * (Phase 2), with its mockup picture.
 *
 * Saved for the team, per saved design (Update 5, Prompt 5:
 * `merch_design_production`, `lib/use-kept-collection.ts`). The
 * design's lead times by quantity ("5–7 days") were the design file's
 * invention; here the lead time is the one the designer's printer gives.
 * Totals are this panel's own arithmetic on what was typed into it.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { uploadFile } from '../lib/files';
import { saveRecord } from '../lib/use-record';
import { MERCH_CATEGORIES, MERCH_SIZES, PROJECT_COLLECTIONS, type MerchPlanItem } from '../lib/project-preview';
import { hrefFor } from '../lib/entities';

/** The plan's own category for a product type: its label where the plan has one (`T-Shirt` is `T-shirt`), a bag is a tote bag, anything else is Other. */
function planCategory(label: string): MerchPlanItem['category'] {
  const l = label.toLowerCase();
  return MERCH_CATEGORIES.find((c) => c.toLowerCase() === l) ?? (l === 'bag' ? 'Tote bag' : 'Other');
}
import { newId } from '../lib/preview-store';
import { useKeptCollection } from '../lib/use-kept-collection';
import { KeptImports } from './KeptImports';
import { toast } from './Preview';
import { RecordNote } from './RecordNote';

const PRINT_TYPES = ['Screen print', 'DTG', 'Puff print'] as const;
type Size = (typeof MERCH_SIZES)[number];

interface ProductionDetails {
  printType: string;
  characterId: string;
  sceneKey: string;
  sizes: Record<Size, string>;
  unitCost: string;
  leadTime: string;
  notes: string;
}

const EMPTY: ProductionDetails = {
  printType: PRINT_TYPES[0], characterId: '', sceneKey: '', sizes: { S: '', M: '', L: '', XL: '', XXL: '' }, unitCost: '', leadTime: '', notes: '',
};
interface Refs { scenes: { key: string; label: string }[]; characters: { id: string; name: string }[] }

const pieces = (d: ProductionDetails): number => MERCH_SIZES.reduce((n, s) => n + (Number.parseInt(d.sizes[s], 10) || 0), 0);
const rupee = (n: number): string => `₹${n.toLocaleString('en-IN')}`;

export function MerchProductionPanel({ designId, productName, productTypeLabel, colourName, hasEmbroidery, project, previewUrl }: {
  designId: string | null;
  productName: string;
  productTypeLabel: string;
  colourName: string;
  hasEmbroidery: boolean;
  project: { id: string; title: string } | null;
  /** The saved design rendered as a PNG data URL, or null while it renders. */
  previewUrl: string | null;
}): React.ReactElement {
  const { state, value: d, save, error, reload } = useKeptCollection<ProductionDetails>('merch-design', designId, EMPTY, true);
  const [refs, setRefs] = useState<Refs | 'unread' | null>(null);
  const [sheet, setSheet] = useState(false);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const set = (patch: Partial<ProductionDetails>): void => { void save({ ...d, ...patch }); };

  useEffect(() => {
    if (project === null) return;
    let live = true;
    void fetch(`/api/project-refs/${project.id}`).then(async (r) => {
      const body = r.ok ? ((await r.json()) as Refs) : null;
      if (live) setRefs(body ?? 'unread');
    }, () => { if (live) setRefs('unread'); });
    return () => { live = false; };
  }, [project]);

  /* Print only the mockup sheet: the page around it is hidden while the dialog is open. */
  useEffect(() => {
    const done = (): void => document.body.classList.remove('mpp-printing');
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  }, []);

  if (designId === null) {
    return (
      <div className="merch-customizer__group" data-testid="merch-production">
        <h4 className="merch-customizer__group-title">For the production</h4>
        <p className="merch-customizer__caption merch-customizer__caption--muted" data-testid="merch-production-locked">
          Save this design first — print type, pieces, cost and the mockup belong to a saved design.
        </p>
      </div>
    );
  }

  const n = pieces(d);
  const unit = Number.parseFloat(d.unitCost);
  const total = Number.isFinite(unit) && unit >= 0 ? n * unit : null;
  const characterName = refs !== null && refs !== 'unread' && d.characterId !== '' ? refs.characters.find((c) => c.id === d.characterId)?.name ?? 'A character no longer in the script' : null;
  const sceneLabel = refs !== null && refs !== 'unread' && d.sceneKey !== '' ? refs.scenes.find((s) => s.key === d.sceneKey)?.label ?? 'A scene no longer in the script' : null;
  const specs: [string, string][] = [
    ['Product', `${productName} · ${productTypeLabel}`],
    ['Garment colour', colourName],
    ['Print type', d.printType],
    ['Embroidery', hasEmbroidery ? 'Yes' : 'None'],
    ['Pieces', n === 0 ? 'None entered' : `${n} (${MERCH_SIZES.filter((s) => d.sizes[s] !== '').map((s) => `${s} ${d.sizes[s]}`).join(', ')})`],
    ['Cost per piece', Number.isFinite(unit) ? rupee(unit) : 'Not entered'],
    ['Total', total === null ? 'Needs a cost per piece' : rupee(total)],
    ['Lead time', d.leadTime === '' ? 'Not entered' : d.leadTime],
    ['For', [characterName, sceneLabel].filter((x): x is string => x !== null).join(' · ') || 'Not tagged'],
    ['Notes', d.notes === '' ? '—' : d.notes],
  ];

  const addToPlanner = async (): Promise<void> => {
    if (project === null) return;
    setAdding(true);
    try {
      let imageFileId = '';
      if (previewUrl !== null) {
        const blob = await (await fetch(previewUrl)).blob();
        const ext = (blob.type.split('/')[1] ?? 'png').replace(/[^a-z0-9]/g, '');
        const up = await uploadFile(new File([blob], `design.${ext}`, { type: blob.type }), { kind: 'picture', projectId: project.id });
        if (!up.ok) { toast(`The picture was not uploaded, so nothing was added: ${up.error}`); return; }
        imageFileId = up.file.id;
      }
      const item: MerchPlanItem = {
        id: newId(), imageFileId, category: planCategory(productTypeLabel), forWhom: characterName ?? '', name: productName, colour: colourName,
        graphics: d.printType, embroidery: hasEmbroidery ? 'Embroidered' : '', sizes: { ...d.sizes }, unitBudget: d.unitCost, review: 'Pending',
      };
      // One new item and nothing removed: the rest of the plan is untouched (lib/use-record.ts).
      const saved = await saveRecord(project.id, PROJECT_COLLECTIONS.merch, [item], []);
      if (!saved.ok) { toast(`Nothing was added: ${saved.error}`); return; }
      setAdded(item.id);
      toast(`Added to ${project.title}’s merchandise plan.`);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="merch-customizer__group mpp" data-testid="merch-production">
      <h4 className="merch-customizer__group-title">For the production</h4>
      <RecordNote state={state} what="The print type, pieces, cost, lead time and notes" />
      {error === null ? null : <p className="prj__note" role="alert" data-testid="merch-production-save-error">Not saved: {error}</p>}
      <KeptImports orgId="" collection="merch-design" ownerId={designId} onMoved={reload} />
      <div className="mpp__chips" role="group" aria-label="Print type">
        {PRINT_TYPES.map((t) => (
          <button key={t} type="button" className={`mpp__chip${d.printType === t ? ' is-on' : ''}`} aria-pressed={d.printType === t} onClick={() => set({ printType: t })} data-testid={`merch-print-type-${t.replace(/\s/g, '-').toLowerCase()}`}>
            {t}
          </button>
        ))}
      </div>
      {project === null ? <p className="merch-customizer__caption merch-customizer__caption--muted">This collection is not tied to a production, so it cannot be tagged or planned.</p> : (
        <div className="mpp__row">
          <label className="field"><span className="field__label">Character</span>
            <select className="field__input" value={d.characterId} disabled={refs === null || refs === 'unread'} onChange={(e) => set({ characterId: e.target.value })} data-testid="merch-production-character">
              <option value="">{refs === null ? 'Reading…' : refs === 'unread' ? 'Could not be read' : 'None'}</option>
              {refs === null || refs === 'unread' ? null : refs.characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          <label className="field"><span className="field__label">Scene</span>
            <select className="field__input" value={d.sceneKey} disabled={refs === null || refs === 'unread'} onChange={(e) => set({ sceneKey: e.target.value })} data-testid="merch-production-scene">
              <option value="">{refs === null ? 'Reading…' : refs === 'unread' ? 'Could not be read' : 'None'}</option>
              {refs === null || refs === 'unread' ? null : refs.scenes.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select></label>
        </div>
      )}
      <fieldset className="mpp__sizes">
        <legend>Pieces per size</legend>
        {MERCH_SIZES.map((s) => (
          <label key={s}><span>{s}</span>
            <input className="field__input" inputMode="numeric" value={d.sizes[s]} onChange={(e) => set({ sizes: { ...d.sizes, [s]: e.target.value.replace(/\D/g, '') } })} data-testid={`merch-production-size-${s}`} /></label>
        ))}
      </fieldset>
      <div className="mpp__row">
        <label className="field"><span className="field__label">Cost per piece (₹)</span>
          <input className="field__input" inputMode="decimal" value={d.unitCost} onChange={(e) => set({ unitCost: e.target.value })} data-testid="merch-production-unit" /></label>
        <label className="field"><span className="field__label">Lead time your printer gave</span>
          <input className="field__input" placeholder="e.g. 10 days" value={d.leadTime} onChange={(e) => set({ leadTime: e.target.value })} data-testid="merch-production-lead" /></label>
      </div>
      <p className="mpp__total" data-testid="merch-production-total">
        {n} piece{n === 1 ? '' : 's'}{total === null ? '' : ` · ${rupee(total)}`}
      </p>
      <label className="field"><span className="field__label">Mockup notes</span>
        <textarea className="field__input" rows={3} placeholder="Tone, print details, supplier notes…" value={d.notes} onChange={(e) => set({ notes: e.target.value })} data-testid="merch-production-notes" /></label>
      <div className="mpp__acts">
        <button type="button" className="button button--ghost" aria-expanded={sheet} onClick={() => setSheet(!sheet)} data-testid="merch-production-preview">
          {sheet ? 'Hide the mockup sheet' : 'Preview the mockup sheet'}
        </button>
        {project === null ? null : (
          <button type="button" className="button" disabled={adding || state !== 'ready'} onClick={() => { void addToPlanner(); }} data-testid="merch-production-plan">
            {adding ? 'Adding…' : `Add to ${project.title}’s plan`}
          </button>
        )}
      </div>
      {added === null || project === null ? null : (
        <p className="merch-customizer__caption" data-testid="merch-production-added">
          On the production’s plan. <Link href={hrefFor('production', project.id, { view: 'merch' })}>Open the merchandise plan</Link>
        </p>
      )}
      {sheet ? (
        <section className="mpp__sheet" aria-label="Mockup sheet" data-testid="merch-production-sheet">
          <h5 className="mpp__sheet-title">Mockup — {productName}</h5>
          {/* eslint-disable-next-line @next/next/no-img-element -- this session's own render of the saved design, as a data: URL. */}
          {previewUrl === null ? <p className="merch-customizer__caption">The mockup is still being drawn.</p> : <img className="mpp__sheet-img" src={previewUrl} alt={`${productName} — mockup`} />}
          <table className="mpp__specs"><tbody>{specs.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table>
          <button type="button" className="button no-print" onClick={() => { document.body.classList.add('mpp-printing'); window.print(); }} data-testid="merch-production-print">
            Print or save as PDF
          </button>
        </section>
      ) : null}
    </div>
  );
}
