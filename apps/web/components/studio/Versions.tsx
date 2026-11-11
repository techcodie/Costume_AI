/**
 * AI VERSIONS OF A REFERENCE: a strip under each view, and a compare panel.
 *
 * Every AI version is labelled with who made it — "AI edit - <model> - <date>"
 * or "FAKE PROVIDER - not made by a model" — visibly AND in its accessible
 * name. The original is v1; an edit with seq n is v(n+1).
 *
 * Compare has three modes (Filestage, Ziflow): side by side with zoom and pan
 * locked across both panes by default; a split slider; and an overlay with an
 * opacity slider. All CSS and pointer events, no library. Every picture here
 * refreshes its short-lived URL once when it fails to load.
 */
'use client';

import { useId, useRef, useState } from 'react';

import type { MoodboardEdit, MoodboardImage } from '../../lib/api';
import { RefreshingImage } from './RefreshingImage';

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function versionLabel(edit: MoodboardEdit): string {
  return edit.provider === 'fake'
    ? 'FAKE PROVIDER - not made by a model'
    : `AI edit - ${edit.model} - ${DATE.format(new Date(edit.createdAt))}`;
}

export const versionName = (edit: MoodboardEdit): string => `v${edit.seq + 1}`;

/** A keyboard- and pointer-driven slider, 0..100. */
export function PercentSlider({ label, value, onChange, testId }: {
  label: string; value: number; onChange: (v: number) => void; testId: string;
}): React.ReactElement {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const set = (v: number): void => onChange(Math.max(0, Math.min(100, Math.round(v))));
  const fromPointer = (clientX: number): void => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (rect === undefined || rect.width === 0) return;
    set(((clientX - rect.left) / rect.width) * 100);
  };
  return (
    <div
      ref={trackRef}
      className="studio__slider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-valuetext={`${value}%`}
      data-testid={testId}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 10 : 1;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); set(value - step); }
        else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); set(value + step); }
        else if (e.key === 'Home') { e.preventDefault(); set(0); }
        else if (e.key === 'End') { e.preventDefault(); set(100); }
      }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fromPointer(e.clientX); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e.clientX); }}
    >
      <span className="studio__slider-fill" style={{ width: `${value}%` }} />
      <span className="studio__slider-thumb" style={{ left: `${value}%` }} />
    </div>
  );
}

export function VersionStrip({ image, edits, comparing, onCompare, onExpired, onOriginalExpired, label }: {
  image: MoodboardImage;
  /** This image's versions, any order. */
  edits: readonly MoodboardEdit[];
  comparing: string | null;
  onCompare: (editId: string) => void;
  onExpired: () => Promise<void>;
  /** The original's URL comes from the board list, not the versions list. */
  onOriginalExpired: () => Promise<void>;
  label: string;
}): React.ReactElement {
  const ordered = [...edits].sort((a, b) => a.seq - b.seq);
  return (
    <div className="studio__strip" data-testid="studio-versions" data-image-id={image.id} aria-label={`Versions of the ${label}`} role="group">
      <span className="studio__strip-item is-original" data-testid="studio-version-original">
        <RefreshingImage src={image.available ? image.url : null} alt={`v1: the original ${label}`} className="studio__strip-thumb" onExpired={onOriginalExpired} />
        <span className="studio__strip-name">v1</span>
        <span className="studio__strip-label">Original</span>
      </span>
      {ordered.map((edit) => (
        <button
          key={edit.id}
          type="button"
          className={`studio__strip-item${comparing === edit.id ? ' is-active' : ''}`}
          data-testid="studio-version"
          data-edit-id={edit.id}
          data-provider={edit.provider}
          aria-pressed={comparing === edit.id}
          aria-label={`${versionName(edit)}: ${versionLabel(edit)}. Compare`}
          onClick={() => onCompare(edit.id)}
        >
          <RefreshingImage src={edit.available ? edit.url : null} alt={`${versionName(edit)}: ${versionLabel(edit)}`} className="studio__strip-thumb" onExpired={onExpired} />
          <span className="studio__strip-name">{versionName(edit)}</span>
          <span className="studio__strip-label">{versionLabel(edit)}</span>
        </button>
      ))}
    </div>
  );
}

type Mode = 'side' | 'slider' | 'overlay';

export function ComparePanel({
  image, edits, editId, onSelect, onClose, onEditAgain, onExpired, internalReference, extra,
}: {
  /** The original picture of the side being compared. */
  image: MoodboardImage;
  /** Every version of that picture. */
  edits: readonly MoodboardEdit[];
  editId: string;
  onSelect: (editId: string) => void;
  onClose: () => void;
  onEditAgain: (edit: MoodboardEdit) => void;
  onExpired: () => Promise<void>;
  internalReference: boolean;
  extra?: React.ReactNode;
}): React.ReactElement {
  const [mode, setMode] = useState<Mode>('side');
  const [split, setSplit] = useState(50);
  const [opacity, setOpacity] = useState(50);
  const [locked, setLocked] = useState(true);
  const [zoom, setZoom] = useState<[number, number]>([1, 1]);
  const headingId = useId();
  const edit = edits.find((e) => e.id === editId);
  if (edit === undefined) return <p className="studio__empty">That version is no longer listed.</p>;
  const base = edit.baseEditId === null ? null : edits.find((e) => e.id === edit.baseEditId) ?? null;
  const before = base === null
    ? { url: image.available ? image.url : null, name: 'v1', label: 'Original' }
    : { url: base.available ? base.url : null, name: versionName(base), label: versionLabel(base) };
  const after = { url: edit.available ? edit.url : null, name: versionName(edit), label: versionLabel(edit) };
  const ordered = [...edits].sort((a, b) => a.seq - b.seq);

  const zoomPane = (pane: 0 | 1, factor: number): void => {
    setZoom((z) => {
      const next = Math.min(4, Math.max(1, Number((z[pane] * factor).toFixed(3))));
      if (locked) return [next, next];
      return pane === 0 ? [next, z[1]] : [z[0], next];
    });
  };

  const pane = (which: 0 | 1, picture: typeof before) => (
    <figure className="studio__compare-pane" data-testid={which === 0 ? 'studio-compare-before' : 'studio-compare-after'}>
      <figcaption className="studio__compare-caption">{picture.name} · {picture.label}</figcaption>
      <div className="studio__compare-viewport">
        <div className="studio__compare-frame" style={{ transform: `scale(${zoom[which]})` }}>
          <RefreshingImage src={picture.url} alt={`${picture.name}: ${picture.label}`} className="studio__compare-image" testId="studio-compare-image" onExpired={onExpired} />
        </div>
      </div>
      <div className="studio__zoom" role="group" aria-label={`Zoom ${picture.name}`}>
        <button type="button" className="button button--ghost" aria-label={`Zoom out ${picture.name}`} data-testid={`studio-compare-zoom-out-${which}`} onClick={() => zoomPane(which, 1 / 1.25)}>−</button>
        <span className="studio__zoom-label" data-testid={`studio-compare-zoom-${which}`}>{Math.round(zoom[which] * 100)}%</span>
        <button type="button" className="button button--ghost" aria-label={`Zoom in ${picture.name}`} data-testid={`studio-compare-zoom-in-${which}`} onClick={() => zoomPane(which, 1.25)}>+</button>
      </div>
    </figure>
  );

  return (
    <section className="studio__compare" data-testid="studio-compare" data-edit-id={edit.id} aria-labelledby={headingId}>
      <header className="studio__compare-head">
        <h3 className="studio__editor-title" id={headingId}>Compare {after.name} with {before.name}</h3>
        <label className="field">
          <span className="field__label">Version</span>
          <select className="field__input" data-testid="studio-compare-version" value={edit.id} onChange={(e) => onSelect(e.target.value)}>
            {ordered.map((v) => <option key={v.id} value={v.id}>{versionName(v)} · {versionLabel(v)}</option>)}
          </select>
        </label>
        <div className="studio__segmented" role="radiogroup" aria-label="Compare mode">
          {([['side', 'Side by side'], ['slider', 'Slider'], ['overlay', 'Overlay']] as const).map(([key, text]) => (
            <button key={key} type="button" role="radio" aria-checked={mode === key} className={`button button--ghost${mode === key ? ' is-active' : ''}`} data-testid={`studio-compare-mode-${key}`} onClick={() => setMode(key)}>
              {text}
            </button>
          ))}
        </div>
        <button type="button" className="button button--ghost" data-testid="studio-compare-close" onClick={onClose}>Back to pins</button>
      </header>

      {mode === 'side' ? (
        <>
          <button
            type="button"
            className={`button button--ghost studio__compare-lock${locked ? ' is-active' : ''}`}
            aria-pressed={locked}
            data-testid="studio-compare-lock"
            onClick={() => { setLocked((l) => !l); setZoom((z) => (locked ? z : [z[0], z[0]])); }}
          >
            Lock zoom
          </button>
          <div className="studio__compare-side">{pane(0, before)}{pane(1, after)}</div>
        </>
      ) : null}

      {mode === 'slider' ? (
        <div className="studio__compare-stack" data-testid="studio-compare-slider-stack">
          <div className="studio__compare-box">
            <RefreshingImage src={before.url} alt={`${before.name}: ${before.label}`} className="studio__compare-layer" testId="studio-compare-image" onExpired={onExpired} />
            <div className="studio__compare-layer" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} data-testid="studio-compare-split-top">
              <RefreshingImage src={after.url} alt={`${after.name}: ${after.label}`} className="studio__compare-layer" testId="studio-compare-image" onExpired={onExpired} />
            </div>
            <span className="studio__compare-split" style={{ left: `${split}%` }} aria-hidden="true" />
          </div>
          <PercentSlider label={`Split between ${before.name} and ${after.name}`} value={split} onChange={setSplit} testId="studio-compare-split" />
        </div>
      ) : null}

      {mode === 'overlay' ? (
        <div className="studio__compare-stack" data-testid="studio-compare-overlay-stack">
          <div className="studio__compare-box">
            <RefreshingImage src={before.url} alt={`${before.name}: ${before.label}`} className="studio__compare-layer" testId="studio-compare-image" onExpired={onExpired} />
            <div className="studio__compare-layer" style={{ opacity: opacity / 100 }} data-testid="studio-compare-overlay-top">
              <RefreshingImage src={after.url} alt={`${after.name}: ${after.label}`} className="studio__compare-layer" testId="studio-compare-image" onExpired={onExpired} />
            </div>
          </div>
          <PercentSlider label={`Opacity of ${after.name}`} value={opacity} onChange={setOpacity} testId="studio-compare-opacity" />
        </div>
      ) : null}

      <div className="studio__editor-actions">
        <button type="button" className="button" data-testid="studio-edit-again" onClick={() => onEditAgain(edit)}>
          Edit again from this version
        </button>
        {after.url !== null ? (
          <a className="button button--ghost" data-testid="studio-download" href={after.url} download={`${after.name}.png`}>
            Download{internalReference ? ' (Internal reference)' : ''}
          </a>
        ) : null}
        {extra}
      </div>

      <details data-testid="studio-instructions">
        <summary>Show instructions</summary>
        <pre className="studio__ai-prompt" data-testid="studio-instructions-prompt">{edit.prompt}</pre>
        <ul className="studio__ai-lines">
          {edit.pinsSnapshot.map((p) => <li key={p.id}><b>{p.label}</b>: {p.comment}</li>)}
        </ul>
      </details>
    </section>
  );
}
