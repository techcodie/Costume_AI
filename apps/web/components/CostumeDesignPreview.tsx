/**
 * ══ THE DESIGN ON THE COSTUME, AS A PICTURE ══
 *
 * The costume file used to describe a saved design in four words —
 * `crest.png · Satin · 3 threads · Left chest` — and draw nothing. Every word
 * of that is true and none of it is the artefact. A supervisor reading a
 * costume could not see the one thing this product makes that they would
 * actually pin to a board.
 *
 * ── WHY IT WAS TEXT, AND WHY THAT REASON IS GONE ──
 *
 * `CostumeEditor` said so out loud: the artwork's bytes "live in storage under
 * a key with no download route", so drawing a motif there would have been a
 * placeholder pretending to be the work. That was true when it was written.
 * It stopped being true when `GET /v1/costumes/:id` started minting a
 * presigned `artworkUrl` at read time — the same read that lets the studio
 * reopen a saved design at all. The picture became possible and nothing
 * noticed, which is the shape of a stale comment rather than a wrong one.
 *
 * ── THE SAME RENDERER, NOT A SECOND ONE ──
 *
 * Every step here is the studio's own exported machinery in the studio's own
 * order: `sampleArtwork` → `dominantColours` → `buildRegions` → `buildPlan` →
 * `composeOnGarment`, against `garmentSrc` for the surface. Nothing about how
 * a stitch looks is decided in this file. A second implementation would drift
 * from the studio, and the whole value of this frame is that it shows what was
 * approved there.
 *
 * ── THE BYTES ARE ROUND-TRIPPED, AND THAT IS LOAD-BEARING ──
 *
 * The artwork is fetched and turned into an object URL rather than pointed at
 * directly. Storage is a different origin, and an image drawn from one taints
 * the canvas — after which reading a pixel throws, which would take the
 * export, the tests and any future colour check with it. The studio's restore
 * path round-trips for the same reason.
 *
 * ── IT IS A PREVIEW OF A DESIGN, NOT A PHOTOGRAPH OF A GARMENT ──
 *
 * Said on the frame, because a rendered jacket with a crest on it is exactly
 * the kind of confident-looking picture this product refuses to let stand
 * unlabelled. The surface is the one the design was composed against; it makes
 * no claim that the costume IS a jacket. The costume's own components are free
 * text and say nothing about cut.
 */
'use client';

import { useEffect, useRef, useState } from 'react';

import { composeOnGarment } from './EmbroideryPlacement';
import { MAX_THREADS, sampleArtwork } from './EmbroideryCanvas';
import {
  buildPlan, buildRegions, dominantColours, type EmbroiderySettings,
} from '../lib/embroidery';
import {
  DEFAULT_GARMENT, garmentAsset, garmentSrc, isGarmentAssetKey, sideForPlacement,
} from '../lib/garment-assets';
import type { CostumeEmbroidery } from '../lib/api';

/** The frame the studio composes in. Fixed so a placement — stored as
 * fractions — lands in the same place here as it does there. */
const W = 640;
const H = 720;

type State =
  | { kind: 'loading' }
  | { kind: 'drawn' }
  /** The design is real and its artwork could not be fetched. Distinct from
   * "no design": one is a costume nobody has designed, the other is work we
   * cannot currently show, and sending a person to the studio only helps in
   * the second case. */
  | { kind: 'unavailable' };

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { resolve(img); };
    img.onerror = () => { reject(new Error('image did not load')); };
    img.src = src;
  });
}

export function CostumeDesignPreview({
  costumeId, design, artworkUrl, testId = 'costume-design-preview',
}: {
  costumeId: string;
  design: CostumeEmbroidery;
  /**
   * The presigned artwork URL, when the CALLER already has one.
   *
   * A server-rendered page that read the costume holds it already, and asking
   * for it again would be a second read of the same row for the same bytes.
   * Omitted, the component fetches the costume itself — which is what the
   * costume editor needs, because it holds a draft rather than a server read.
   *
   * Either way the bytes are round-tripped through a Blob: see the header.
   */
  artworkUrl?: string | null;
  /** So two surfaces can carry the same frame without sharing one test id. */
  testId?: string;
}): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const objectUrl = useRef<string | null>(null);

  const garmentKnown = isGarmentAssetKey(design.garment);
  /* WHAT WAS SAVED, kept apart from what is DRAWN — the two differ exactly
     when the caption below must say so. The declared type says this is always
     a library key and the STORE says otherwise: a design saved before the
     library has null here, which is the case the caption exists for. So it is
     read as what it is, the same way the sheet page reads it. */
  const rawGarment: unknown = design.garment;
  const storedGarment = typeof rawGarment === 'string' && rawGarment !== '' ? rawGarment : null;
  const garment = garmentKnown ? design.garment : DEFAULT_GARMENT;
  /*
   * ══ ONE CANVAS SHOWS ONE SIDE OF A GARMENT, AND A DESIGN MAY SPAN BOTH ══
   *
   * The side comes from the FIRST placement — not as a positional shortcut but
   * as a decision: the list is in the order the designer built it, so the
   * opening placement is the one they started from, and that is the view they
   * expect the costume to open on.
   *
   * Everything on that side is drawn. Everything on the other side CANNOT be,
   * and that is the dangerous half: a back panel quietly missing from a front
   * view is an absence, and this repo records absence as the failure mode that
   * nothing reports and nobody notices. So the count that is not shown is
   * published on the element and said in the accessible name, rather than
   * being left for somebody to infer from a picture.
   */
  const primary = design.placements[0];
  const side = primary === undefined ? 'front' : sideForPlacement(primary.preset);
  const onThisSide = design.placements.filter((pl) => sideForPlacement(pl.preset) === side);
  const elsewhere = design.placements.length - onThisSide.length;

  useEffect(() => {
    let live = true;
    setState({ kind: 'loading' });

    void (async () => {
      try {
        /*
         * THE URL IS READ FRESH, never carried from a list. A presigned URL
         * expires, so one fetched when the roster loaded would be stale by the
         * time somebody clicked into a costume. This is the single-costume
         * read the studio already uses for exactly this.
         */
        let url = artworkUrl ?? null;
        if (artworkUrl === undefined) {
          const response = await fetch(`/api/costumes/${costumeId}`);
          if (!response.ok) throw new Error(`costume read answered ${String(response.status)}`);
          const body = await response.json() as { artworkUrl?: string | null };
          url = body.artworkUrl ?? null;
        }
        if (url === null) throw new Error('no artwork on this costume');

        const blob = await (await fetch(url)).blob();
        if (!live) return;
        if (objectUrl.current !== null) URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = URL.createObjectURL(blob);

        const [artwork, surface] = await Promise.all([
          load(objectUrl.current),
          load(garmentSrc(garment, side)),
        ]);
        if (!live) return;

        /*
         * THE GARMENT GOES DOWN FIRST, BEFORE THE STITCHES ARE COMPUTED.
         *
         * `buildPlan` is the expensive half — it is the same work the studio
         * does interactively — and until it returned this frame was a large
         * empty box with a caption under it. At 768, where the column is the
         * full width of the page, that box is most of a screen of nothing and
         * reads as broken rather than as busy.
         *
         * The surface is already decoded by this point and costs one drawImage,
         * so the frame shows the garment immediately and the stitching lands on
         * it a moment later. Nothing is claimed that is not yet true: a garment
         * with no design on it is exactly what has been drawn so far.
         */
        const early = canvasRef.current;
        if (early !== null) {
          early.width = W;
          early.height = H;
          const ectx = early.getContext('2d');
          if (ectx !== null) {
            ectx.clearRect(0, 0, W, H);
            ectx.drawImage(surface, 0, 0, W, H);
          }
        }

        const sampled = sampleArtwork(artwork);
        if (sampled === null) throw new Error('artwork could not be sampled');

        /* The SAVED settings, not this component's opinion of them. */
        const settings: EmbroiderySettings = {
          style: design.style,
          density: design.density,
          stitchLength: design.stitchLength,
          thickness: design.thickness,
          simplify: design.simplify,
          removeBackground: design.removeBackground,
          threadKeys: design.threadKeys,
        };
        const palette = dominantColours(sampled, MAX_THREADS);
        const plan = buildPlan(buildRegions(sampled, palette, settings), palette, settings);

        const canvas = canvasRef.current;
        if (canvas === null || !live) return;
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');
        if (ctx === null) throw new Error('no 2d context');
        /* Each placement composed in turn onto the one surface. `composeOnGarment`
           draws a single placement and is left alone — looping here keeps the
           "where" out of a function whose job is "how". */
        for (const place of onThisSide) composeOnGarment(ctx, surface, plan, place, W, H);
        setState({ kind: 'drawn' });
      } catch {
        if (live) setState({ kind: 'unavailable' });
      }
    })();

    return () => { live = false; };
    /* `design` is a fresh object every render of the parent, so depending on it
       would redraw forever. The fields that change the picture are listed. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    costumeId, artworkUrl, testId, garment, side, design.style, design.density, design.stitchLength,
    design.thickness, design.simplify, design.removeBackground,
    design.threadKeys.join(','),
    /* Every field of every placement that changes the picture, flattened to
       one string — the array is a fresh object each render, so depending on it
       would redraw forever, the same reason the comment above gives. */
    design.placements.map((pl) => `${pl.id}:${pl.preset}:${pl.x}:${pl.y}:${pl.scale}:${pl.rotation}`).join('|'),
  ]);

  useEffect(() => () => {
    if (objectUrl.current !== null) URL.revokeObjectURL(objectUrl.current);
  }, []);

  if (state.kind === 'unavailable') {
    return (
      <p
        className="design-frame__note"
        data-design-state="unavailable"
        /*
         * DERIVED FROM THE CALLER'S NAME, so a sheet that asks for
         * `sheet-composition` finds `sheet-composition-note` here. The old
         * fixed `costume-design-unavailable` was asserted by nothing — checked
         * before changing it — so no caller loses a hook.
         */
        data-testid={`${testId}-note`}
      >
        This costume has a design and its artwork could not be opened. Its settings are
        still here — open the Embroidery Studio to work on it.
      </p>
    );
  }

  return (
    /* `data-design-state` is read by the print toolbar: a canvas is not an
       image, so nothing else makes a browser wait for it before printing. */
    <figure className="design-frame" data-design-state={state.kind}>
      <canvas
        ref={canvasRef}
        className="design-frame__canvas"
        /* Intrinsic size up front. A canvas with no attributes is 300×150, and
           `height: auto` then reserves a box of the wrong shape that snaps when
           the real frame is set — visible as a jump on every load. */
        width={W}
        height={H}
        data-testid={testId}
        data-garment={garment}
        data-side={side}
        /*
         * `data-status` ALONGSIDE the figure's `data-design-state`.
         *
         * Two branches gave this component two test surfaces. The figure
         * carries `data-design-state`, which the print toolbar reads; the
         * tests written against the other shape wait on `data-status` on the
         * element they locate by testid, which is this canvas. Same value,
         * both names, so neither set of callers is broken.
         */
        data-status={state.kind}
        /*
         * WHAT THE PICTURE WAS COMPOSED FROM, readable without decoding pixels.
         *
         * The frame already draws at the saved placement and rotation, and
         * already falls back to the T-shirt for a garment the library has not
         * got. None of that was observable from outside, so tests written
         * against the other branch's shape — which did expose it — could only
         * assert it by reading colours out of the canvas. These three say the
         * same facts plainly, and a pixel test proves they are not decorative.
         */
        data-placement={primary?.preset ?? 'left-chest'}
        data-rotation={String(primary?.rotation ?? 0)}
        /* How many are drawn here, and how many are on the face this canvas
           cannot show. Both published so the omission is assertable. */
        data-placements={String(onThisSide.length)}
        data-placements-elsewhere={String(elsewhere)}
        data-garment-known={String(garmentKnown)}
        /* The accessible name carries the same three facts the picture does.
           A canvas is opaque to a screen reader, so this is the whole of it. */
        role="img"
        /*
         * The accessible name says the same facts, INCLUDING the ones not
         * visible. CLAUDE.md: an accessible name is a second rendering of the
         * same fact and can carry a different claim with nobody sighted ever
         * noticing — so the hidden placements are named here too, not only in
         * the data attributes a test reads.
         */
        aria-label={
          `${design.sourceName ?? 'The saved design'}, worked on the `
          + `${garmentAsset(garment).label.toLowerCase()}, ${side}`
          + (onThisSide.length > 1 ? `, in ${String(onThisSide.length)} places` : '')
          + (elsewhere > 0
            ? `, and ${String(elsewhere)} more on the other side, not shown here`
            : '')
        }
      />
      <figcaption className="design-frame__caption" data-testid="costume-design-caption">
        {state.kind === 'loading' ? 'Drawing the saved design…' : (
          <>
            A preview of the stitching on the <strong>{garmentAsset(garment).label}</strong>
            {garmentKnown ? ' it was composed against' : storedGarment === null
              ? ' — no garment was saved with this design, and the T-shirt is the surface'
                + ' designs are drawn against'
              : ` — the stored garment “${storedGarment}” is not in the library, and the`
                + ' T-shirt is the surface designs are drawn against'}
            {' '}— not a photograph, and not a claim about what this costume is.
          </>
        )}
      </figcaption>
    </figure>
  );
}
