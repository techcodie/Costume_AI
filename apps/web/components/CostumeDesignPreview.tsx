'use client';

/**
 * ══ THE DESIGN, ON THE GARMENT, FROM WHAT THE COSTUME STORES ══
 *
 * The costume sheet's picture of the embroidery: the saved garment, the saved
 * side, the saved artwork worked in the saved threads and settings, at the
 * saved placement, scale and rotation. Composed HEADLESSLY by the functions
 * the Embroidery Studio composes with — `planArtwork` for the stitches and
 * `composeOnGarment` for the garment — so this sheet cannot show a design the
 * studio would not. There is no second renderer here; there is a caller.
 *
 * ── THE BYTES TAKE THE STUDIO'S ROUTE ──
 *
 * The artwork comes back as a presigned URL on another origin. Drawing it
 * straight into a canvas would taint the canvas and `getImageData` would
 * throw, so the bytes are fetched into a Blob and opened as an object URL —
 * exactly what the studio's restore path does. The result is published as a
 * data URL in an <img>: a picture that prints, and that a test can read.
 *
 * ── WHAT IS SAID INSTEAD OF DRAWN ──
 *
 * No artwork file → said. A file that will not download → said, and nothing
 * else's artwork shown in its place. A stored garment the library does not
 * have → drawn on the T-shirt, which is the surface every design is drawn
 * against, and said so — the studio's own documented fallback.
 */
import { useEffect, useRef, useState } from 'react';

import { planArtwork } from './EmbroideryCanvas';
import { composeOnGarment } from './EmbroideryPlacement';
import type { CostumeEmbroidery } from '../lib/api';
import { nearestThreadKey, type EmbroiderySettings } from '../lib/embroidery';
import {
  DEFAULT_GARMENT, garmentAsset, garmentSrc, isGarmentAssetKey, sideForPlacement, type GarmentAssetKey,
} from '../lib/garment-assets';

/** Wide enough to print crisply at the sheet's column width, and fixed —
 * the picture must not depend on the window it was composed in. */
const COMPOSED_WIDTH = 1200;

type Status = 'loading' | 'ready' | 'no-artwork' | 'artwork-failed';

export interface CostumeDesignPreviewProps {
  /** The presigned read of the stored artwork, or null when the costume has
   * a design but no readable file. Never stored, never written back. */
  artworkUrl: string | null;
  design: CostumeEmbroidery;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { resolve(img); };
    img.onerror = () => { reject(new Error('image did not load')); };
    img.src = src;
  });
}

export function CostumeDesignPreview({ artworkUrl, design }: CostumeDesignPreviewProps): React.ReactElement {
  /* A design saved before the library existed has no garment at all; one
     saved against a garment since removed has a key the library has not got.
     Both are drawn on the T-shirt — the surface every design is drawn
     against, the studio's own fallback — and both are said. */
  const rawGarment: unknown = design.garment;
  const storedGarment: string | null = typeof rawGarment === 'string' && rawGarment !== '' ? rawGarment : null;
  const garmentKnown = storedGarment !== null && isGarmentAssetKey(storedGarment);
  const garment: GarmentAssetKey = garmentKnown && isGarmentAssetKey(storedGarment) ? storedGarment : DEFAULT_GARMENT;
  const side = sideForPlacement(design.placement.preset);
  const [status, setStatus] = useState<Status>(artworkUrl === null ? 'no-artwork' : 'loading');
  const [picture, setPicture] = useState<string | null>(null);
  const objectUrl = useRef<string | null>(null);

  useEffect(() => {
    if (artworkUrl === null) return undefined;
    let live = true;
    setStatus('loading');
    setPicture(null);
    (async () => {
      const response = await fetch(artworkUrl);
      if (!response.ok) throw new Error(`storage answered ${String(response.status)}`);
      const blob = await response.blob();
      if (!live) return;
      const url = URL.createObjectURL(blob);
      if (objectUrl.current !== null) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = url;
      const [artwork, cloth] = await Promise.all([loadImage(url), loadImage(garmentSrc(garment, side))]);
      if (!live) return;
      /* The studio's own thread rule: the saved spools are used when they
         describe this artwork's palette, one for one; otherwise the nearest
         spool to each colour, as a fresh upload gets. */
      const base: EmbroiderySettings = {
        style: design.style,
        density: design.density,
        stitchLength: design.stitchLength,
        thickness: design.thickness,
        simplify: design.simplify,
        removeBackground: design.removeBackground,
        threadKeys: design.threadKeys,
      };
      let result = planArtwork(artwork, base);
      if (result.palette.length !== design.threadKeys.length) {
        result = planArtwork(artwork, {
          ...base, threadKeys: result.palette.map((p) => nearestThreadKey(p.rgb)),
        });
      }
      const canvas = document.createElement('canvas');
      canvas.width = COMPOSED_WIDTH;
      canvas.height = Math.max(1, Math.round((cloth.height / cloth.width) * COMPOSED_WIDTH));
      const ctx = canvas.getContext('2d');
      if (ctx === null) throw new Error('no 2d context');
      composeOnGarment(ctx, cloth, result.plan, design.placement, canvas.width, canvas.height);
      if (!live) return;
      setPicture(canvas.toDataURL('image/png'));
      setStatus('ready');
    })().catch(() => { if (live) setStatus('artwork-failed'); });
    return () => { live = false; };
  }, [artworkUrl, design, garment, side]);

  useEffect(() => () => {
    if (objectUrl.current !== null) URL.revokeObjectURL(objectUrl.current);
  }, []);

  const label = garmentAsset(garment).label;
  return (
    <figure
      className="print-sheet__composition"
      data-testid="sheet-composition"
      data-status={status}
      data-garment={garment}
      data-garment-known={garmentKnown}
      data-side={side}
      data-placement={design.placement.preset}
      data-rotation={String(design.placement.rotation)}
      data-scale={String(design.placement.scale)}
    >
      {status === 'ready' && picture !== null ? (
        <img
          className="print-sheet__composition-image"
          data-testid="sheet-composition-image"
          src={picture}
          alt={`${design.sourceName ?? 'The design'} worked on the ${side} of the ${label}, at ${design.placement.preset === 'custom' ? 'a custom placement' : `the ${design.placement.preset.replace('-', ' ')}`}`}
        />
      ) : null}
      {status === 'loading' ? (
        <p className="print-sheet__note" data-testid="sheet-composition-note">Composing the design on the {label}…</p>
      ) : null}
      {status === 'no-artwork' ? (
        <p className="print-sheet__note" data-testid="sheet-composition-note">
          The artwork file is no longer readable, so the design cannot be shown on the {label}. Its settings are still the design’s.
        </p>
      ) : null}
      {status === 'artwork-failed' ? (
        <p className="print-sheet__note" data-testid="sheet-composition-note">
          The artwork could not be opened, so the design cannot be shown on the {label}. Its settings are still the design’s — reload, or open the studio to check the file.
        </p>
      ) : null}
      <figcaption className="print-sheet__note">
        {`${label} · ${side} · ${design.placement.preset === 'custom' ? 'custom placement' : design.placement.preset.replace('-', ' ')}`}
        {garmentKnown ? '' : storedGarment === null
          ? ' — no garment was saved with this design; shown on the T-shirt, the surface designs are drawn against.'
          : ` — the stored garment “${storedGarment}” is not in the library; shown on the T-shirt, the surface designs are drawn against.`}
      </figcaption>
    </figure>
  );
}
