/**
 * Product customisation — the most important part of the Movie Merchandise
 * workflow (the brief's own words). One canvas is the whole preview: garment
 * colour and shape come from `lib/merch-garments.ts` (a pure SVG template,
 * no AI spend), embroidery is composited onto it with `composeOnGarment` —
 * IMPORTED FROM EmbroideryPlacement.tsx, not reimplemented, same algorithm
 * Embroidery Studio uses on a costume. Print is an existing moodboard
 * reference, positioned over the same frame.
 *
 * ── WHAT IS REAL HERE, AND WHAT IS STRUCTURE ONLY ──
 *
 * Colour, front/back, print placement and embroidery are WIRED: they change
 * the rendered preview and are saved. Sleeve is UI ONLY — the brief says not
 * to fake what the rendering layer does not yet support, so its control is
 * present and visibly says it does not affect the preview yet, rather than
 * pretending a sleeve-length toggle redraws a flat vector tee's sleeves.
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { composeOnGarment } from './EmbroideryPlacement';
import { sampleArtwork } from './EmbroideryCanvas';
import {
  buildPlan, buildRegions, dominantColours, DEFAULT_SETTINGS, DEFAULT_PLACEMENT,
  PLACEMENT_PRESETS, presetPlacement, type Placement, type StitchPlan,
} from '../lib/embroidery';
import { COLOR_SWATCHES } from '../lib/costume-options';
import {
  merchGarmentDataUrl, PRODUCT_TYPE_LABEL, MERCH_FRAME, type MerchProductType, type MerchView,
} from '../lib/merch-garments';
import type {
  MerchandiseCollection, MerchandiseDesign, MerchandiseProduct, Moodboard,
} from '../lib/api';

const SLEEVE_OPTIONS = ['Short', 'Long', 'Sleeveless', 'Raglan'] as const;

interface FlatImage { id: string; url: string; boardName: string; category: string }

function flattenReferenceImages(moodboards: Moodboard[]): FlatImage[] {
  const out: FlatImage[] = [];
  for (const board of moodboards) {
    for (const image of board.images) {
      if (!image.available || image.url === null) continue;
      out.push({ id: image.id, url: image.url, boardName: board.name, category: image.category });
    }
  }
  return out;
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json(); } catch { return {}; }
}

/** Either print source, as the customiser actually uses it — a moodboard
 * reference resolved against the project's already-loaded `moodboards`
 * (unchanged), or a generated concept carrying its OWN resolved url/
 * availability, since there is no project-wide concept list to resolve it
 * against. */
type PrintSource =
  | { kind: 'moodboard'; id: string }
  | { kind: 'concept'; id: string; url: string | null; available: boolean }
  | null;

export function MerchandiseCustomizer({
  product, collection, project, initialDesigns, moodboards, initialPrintImageId, initialPrintConcept,
}: {
  product: MerchandiseProduct;
  collection: MerchandiseCollection;
  project: { id: string; title: string } | null;
  initialDesigns: MerchandiseDesign[];
  moodboards: Moodboard[];
  initialPrintImageId: string | null;
  /** A concept carried forward from its Design Request via `?printConcept=`
   * — resolved server-side, so `available`/`url` are already honest. */
  initialPrintConcept: { id: string; url: string | null; available: boolean } | null;
}): React.ReactElement {
  const productType = product.productType as MerchProductType;
  const referenceImages = useMemo(() => flattenReferenceImages(moodboards), [moodboards]);

  const [view, setView] = useState<MerchView>('front');
  const [colorHex, setColorHex] = useState<string>(COLOR_SWATCHES[11]?.hex ?? '#faf7f0');
  const [printSource, setPrintSource] = useState<PrintSource>(() => {
    if (initialPrintConcept !== null) {
      return { kind: 'concept', id: initialPrintConcept.id, url: initialPrintConcept.url, available: initialPrintConcept.available };
    }
    if (initialPrintImageId !== null) return { kind: 'moodboard', id: initialPrintImageId };
    return null;
  });
  // Every generated concept the customiser has resolved a display for this
  // session — seeded from `initialPrintConcept`, grown by `loadDesign` when
  // a saved design names a different one. Not a project-wide listing (no
  // such endpoint exists, and browsing one is not what this phase asks
  // for): only concepts actually carried forward or already saved.
  const [knownConcepts, setKnownConcepts] = useState<Record<string, { url: string | null; available: boolean }>>(
    () => (initialPrintConcept === null ? {} : {
      [initialPrintConcept.id]: { url: initialPrintConcept.url, available: initialPrintConcept.available },
    }),
  );
  const [printPlacement, setPrintPlacement] = useState({ x: 0.5, y: 0.42, scale: 0.4 });
  const [sleeve, setSleeve] = useState<(typeof SLEEVE_OPTIONS)[number]>('Short');

  const [embroideryPlan, setEmbroideryPlan] = useState<StitchPlan | null>(null);
  const [embroideryPlacement, setEmbroideryPlacement] = useState<Placement>(DEFAULT_PLACEMENT);
  const [embroideryError, setEmbroideryError] = useState<string | null>(null);
  const [embroideryHydrated, setEmbroideryHydrated] = useState(false);
  useEffect(() => { setEmbroideryHydrated(true); }, []);
  const embroideryFileInput = useRef<HTMLInputElement | null>(null);

  const [garmentImage, setGarmentImage] = useState<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [designs, setDesigns] = useState(initialDesigns);
  const [designName, setDesignName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // THE GARMENT, REBUILT WHENEVER COLOUR OR VIEW CHANGES — a pure function of
  // both, so "change colour and see it immediately" costs one image decode,
  // never a network round trip.
  useEffect(() => {
    let live = true;
    void loadImage(merchGarmentDataUrl(productType, colorHex, view)).then((img) => {
      if (live) setGarmentImage(img);
    });
    return () => { live = false; };
  }, [productType, colorHex, view]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (canvas === null || garmentImage === null) return;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    composeOnGarment(ctx, garmentImage, embroideryPlan, embroideryPlacement, canvas.width, canvas.height);
  }, [garmentImage, embroideryPlan, embroideryPlacement]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const dpr = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
    const width = Math.round(MERCH_FRAME.w * dpr * 0.6);
    const height = Math.round(MERCH_FRAME.h * dpr * 0.6);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    draw();
  }, [draw]);

  const onEmbroideryFile = useCallback(async (file: File) => {
    setEmbroideryError(null);
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      if (img === null) { setEmbroideryError('Could not read that image.'); return; }
      const sample = sampleArtwork(img);
      if (sample === null) { setEmbroideryError('Could not sample that image for stitching.'); return; }
      const palette = dominantColours(sample, 6);
      if (palette.length === 0) { setEmbroideryError('No colour could be read from that image.'); return; }
      const regions = buildRegions(sample, palette, DEFAULT_SETTINGS);
      const plan = buildPlan(regions, palette, DEFAULT_SETTINGS);
      setEmbroideryPlan(plan);
    } finally {
      URL.revokeObjectURL(url);
    }
  }, []);

  // Moodboard case resolved against the page's own list, unchanged. Concept
  // case carries its own url/availability — honest when unavailable: no
  // image, not a broken one.
  const moodboardPrint = printSource?.kind === 'moodboard'
    ? referenceImages.find((i) => i.id === printSource.id) ?? null : null;
  const selectedPrintUrl = printSource === null ? null
    : printSource.kind === 'moodboard' ? (moodboardPrint?.url ?? null)
    : printSource.available ? printSource.url : null;
  const conceptUnavailable = printSource?.kind === 'concept' && !printSource.available;

  const saveDesign = useCallback(async () => {
    setSaveError(null);
    setSaveSuccess(false);
    const name = designName.trim();
    if (name === '') { setSaveError('Name this design before saving it.'); return; }
    setSaving(true);
    try {
      const response = await fetch(`/api/merchandise/products/${product.id}/designs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          garmentColorHex: colorHex,
          printSourceMoodboardImageId: printSource?.kind === 'moodboard' ? printSource.id : null,
          printSourceDesignRequestConceptId: printSource?.kind === 'concept' ? printSource.id : null,
          config: {
            view, printPlacement, sleeve,
            embroideryPlacement,
            embroideryApplied: embroideryPlan !== null,
          },
        }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setSaveError(typeof body['error'] === 'string' ? body['error'] : 'Could not save this design.');
        return;
      }
      setDesignName('');
      setSaveSuccess(true);
      const listed = await fetch(`/api/merchandise/products/${product.id}/designs`);
      if (listed.ok) {
        const listedBody = await listed.json() as { designs: MerchandiseDesign[] };
        setDesigns(listedBody.designs);
      }
    } finally {
      setSaving(false);
    }
  }, [product.id, designName, colorHex, printSource, view, printPlacement, sleeve, embroideryPlacement, embroideryPlan]);

  const loadDesign = useCallback((design: MerchandiseDesign) => {
    setColorHex(design.garmentColorHex);
    if (design.printSourceDesignRequestConceptId !== null) {
      const id = design.printSourceDesignRequestConceptId;
      const available = design.printSource?.available ?? false;
      const url = design.printSource?.url ?? null;
      setKnownConcepts((prev) => ({ ...prev, [id]: { url, available } }));
      setPrintSource({ kind: 'concept', id, url, available });
    } else if (design.printSourceMoodboardImageId !== null) {
      setPrintSource({ kind: 'moodboard', id: design.printSourceMoodboardImageId });
    } else {
      setPrintSource(null);
    }
    const config = design.config;
    if (typeof config['view'] === 'string' && (config['view'] === 'front' || config['view'] === 'back')) {
      setView(config['view']);
    }
    const print = config['printPlacement'];
    if (print !== null && typeof print === 'object') {
      const p = print as { x?: unknown; y?: unknown; scale?: unknown };
      if (typeof p.x === 'number' && typeof p.y === 'number' && typeof p.scale === 'number') {
        setPrintPlacement({ x: p.x, y: p.y, scale: p.scale });
      }
    }
    setEmbroideryPlan(null);
    setSaveSuccess(false);
    setSaveError(null);
  }, []);

  return (
    <div className="merch-customizer" data-testid="merchandise-customizer">
      <div className="merch-customizer__layout">
        <section className="merch-customizer__preview" data-testid="merchandise-preview">
          <div className="merch-customizer__view-toggle" role="tablist" aria-label="Front or back">
            {(['front', 'back'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                className={`merch-customizer__view-tab${view === v ? ' is-active' : ''}`}
                data-testid={`merchandise-view-${v}`}
                onClick={() => setView(v)}
              >
                {v === 'front' ? 'Front' : 'Back'}
              </button>
            ))}
          </div>

          <div className="merch-customizer__frame" data-testid="merchandise-canvas-frame">
            {garmentImage === null ? (
              <p className="merch-customizer__loading">Loading the garment…</p>
            ) : (
              <>
                <canvas
                  ref={canvasRef}
                  className="merch-customizer__canvas"
                  data-testid="merchandise-canvas"
                  style={{ width: '100%', height: '100%' }}
                />
                {selectedPrintUrl !== null ? (
                  <img
                    src={selectedPrintUrl}
                    alt={moodboardPrint !== null ? `Print from ${moodboardPrint.boardName}` : 'Print from a generated concept'}
                    data-testid="merchandise-print-overlay"
                    className="merch-customizer__print-overlay"
                    style={{
                      left: `${printPlacement.x * 100}%`,
                      top: `${printPlacement.y * 100}%`,
                      width: `${printPlacement.scale * 100}%`,
                    }}
                  />
                ) : null}
                {conceptUnavailable ? (
                  <p className="merch-customizer__print-unavailable" data-testid="merchandise-print-unavailable">
                    The generated concept chosen as print is no longer available.
                  </p>
                ) : null}
              </>
            )}
          </div>
          <p className="merch-customizer__caption">
            {PRODUCT_TYPE_LABEL[productType]} · {collection.name}
            {project !== null ? ` · ${project.title}` : null}
          </p>
        </section>

        <aside className="merch-customizer__controls">
          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Garment colour</h4>
            <div className="merch-customizer__swatch-row">
              {COLOR_SWATCHES.map((s) => (
                <button
                  key={s.hex}
                  type="button"
                  className={`merch-customizer__swatch${colorHex === s.hex ? ' is-active' : ''}`}
                  style={{ background: s.hex }}
                  title={s.name}
                  aria-label={`Garment colour ${s.name}`}
                  aria-pressed={colorHex === s.hex}
                  data-testid="merchandise-color-swatch"
                  onClick={() => setColorHex(s.hex)}
                />
              ))}
              <input
                type="color"
                aria-label="Custom garment colour"
                value={colorHex}
                data-testid="merchandise-color-custom"
                onChange={(e) => setColorHex(e.target.value)}
              />
            </div>
          </div>

          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Print</h4>
            <p className="merch-customizer__hint">
              Pulled from an existing Moodboard reference, or a generated Design Request concept —
              nothing uploaded here a second time.
            </p>
            <select
              className="field__input"
              data-testid="merchandise-print-select"
              value={printSource === null ? '' : printSource.kind === 'moodboard' ? printSource.id : `concept:${printSource.id}`}
              onChange={(e) => {
                const v = e.target.value;
                if (v === '') { setPrintSource(null); return; }
                if (v.startsWith('concept:')) {
                  const id = v.slice('concept:'.length);
                  const known = knownConcepts[id];
                  setPrintSource({ kind: 'concept', id, url: known?.url ?? null, available: known?.available ?? false });
                  return;
                }
                setPrintSource({ kind: 'moodboard', id: v });
              }}
            >
              <option value="">No print</option>
              {referenceImages.length > 0 ? (
                <optgroup label="Moodboard references">
                  {referenceImages.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.boardName} — {img.category}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {Object.keys(knownConcepts).length > 0 ? (
                <optgroup label="Generated concepts">
                  {Object.entries(knownConcepts).map(([id]) => (
                    <option key={id} value={`concept:${id}`}>Generated concept</option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            {referenceImages.length === 0 && Object.keys(knownConcepts).length === 0 ? (
              <p className="merch-customizer__hint">
                No reference images yet. Add one on the Moodboards page, then come back.
              </p>
            ) : null}
            {printSource !== null ? (
              <label className="field">
                <span className="field__label">Print size</span>
                <input
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.01}
                  data-testid="merchandise-print-scale"
                  value={printPlacement.scale}
                  onChange={(e) => setPrintPlacement((p) => ({ ...p, scale: Number(e.target.value) }))}
                />
              </label>
            ) : null}
          </div>

          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Embroidery</h4>
            <p className="merch-customizer__hint">
              Reuses Embroidery Studio&apos;s own stitch-plan pipeline — the same compositor, a
              different garment.
            </p>
            <input
              ref={embroideryFileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              hidden
              data-testid="merchandise-embroidery-file-input"
              disabled={!embroideryHydrated}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file !== undefined) void onEmbroideryFile(file);
              }}
            />
            <button
              type="button"
              className="button button--ghost"
              data-testid="merchandise-embroidery-upload"
              disabled={!embroideryHydrated}
              onClick={() => embroideryFileInput.current?.click()}
            >
              Upload artwork to embroider
            </button>
            {embroideryError !== null ? (
              <p className="field__problem" data-testid="merchandise-embroidery-error">{embroideryError}</p>
            ) : null}
            {embroideryPlan !== null ? (
              <div className="merch-customizer__placement-presets" data-testid="merchandise-embroidery-placements">
                {PLACEMENT_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    className={`button button--ghost${embroideryPlacement.preset === preset.key ? ' is-active' : ''}`}
                    onClick={() => setEmbroideryPlacement(presetPlacement(preset.key))}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Sleeve</h4>
            <p className="merch-customizer__hint">
              Structure only — not yet reflected in the preview above.
            </p>
            <select
              className="field__input"
              data-testid="merchandise-sleeve-select"
              value={sleeve}
              onChange={(e) => setSleeve(e.target.value as (typeof SLEEVE_OPTIONS)[number])}
            >
              {SLEEVE_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div className="merch-customizer__group">
            <h4 className="merch-customizer__group-title">Save this design</h4>
            <label className="field">
              <span className="field__label">Name</span>
              <input
                className="field__input"
                data-testid="merchandise-design-name"
                value={designName}
                onChange={(e) => setDesignName(e.target.value)}
                placeholder="First pass"
                maxLength={120}
              />
            </label>
            <button
              type="button"
              className="button"
              data-testid="merchandise-design-save"
              disabled={saving}
              onClick={() => void saveDesign()}
            >
              {saving ? 'Saving…' : 'Save design'}
            </button>
            {saveError !== null ? (
              <p className="field__problem" data-testid="merchandise-design-save-error">{saveError}</p>
            ) : null}
            {saveSuccess ? (
              <p className="merch-customizer__success" data-testid="merchandise-design-save-success">Saved.</p>
            ) : null}
          </div>

          {designs.length > 0 ? (
            <div className="merch-customizer__group">
              <h4 className="merch-customizer__group-title">Saved designs</h4>
              <ul className="merch-customizer__design-list" data-testid="merchandise-design-list">
                {designs.map((design) => (
                  <li key={design.id}>
                    <button
                      type="button"
                      className="button button--ghost"
                      data-testid="merchandise-design-load"
                      onClick={() => loadDesign(design)}
                    >
                      <span
                        className="merch-customizer__design-swatch"
                        style={{ background: design.garmentColorHex }}
                        aria-hidden="true"
                      />
                      {design.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
