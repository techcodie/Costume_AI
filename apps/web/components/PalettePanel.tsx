/**
 * THE PRODUCTION'S COLOURS, AND WHY EACH ONE IS THERE.
 *
 * ── THE REASON IS THE OBJECT, NOT A TOOLTIP ──
 *
 * The craft writing on costume palettes is emphatic that WHY a colour was
 * chosen carries more than which colour it was. A palette without reasons is a
 * swatch book, and a swatch book does not survive a director asking "why is she
 * in green here".
 *
 * So the reason sits on the swatch, in the layout, at readable size — not
 * behind a hover, which is a promise about a screenshot nobody takes with them.
 * It is also NOT NULL in the database, so a palette cannot be saved without it.
 *
 * ── THE DEFAULT IS THE FILM'S OWN, AND IT SAYS SO ──
 *
 * Proposed from the script's most frequent SPECIFIED colours, with the count as
 * the reason. It makes no aesthetic claim — it reports what the writer already
 * wrote — which is why it is the only default that cannot be wrong. A designer
 * who replaces all of it has lost nothing.
 *
 * ── AND THE PALETTE NEVER TOUCHES `specified` ──
 *
 * The conflict list below names garments whose SCRIPT colour falls outside the
 * palette. It is a NOTE. Nothing recolours, nothing warns, nothing gates: the
 * script says what it says, the palette is ours, and the tension between them
 * is information for a person. Only we can compute it, because only we kept the
 * two apart.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface PaletteColour {
  word: string;
  hex: string | null;
  role: 'key' | 'neutral';
  reason: string;
}

/**
 * A palette colour PLUS a stable row identity.
 *
 * ── WHY THE ROWS NEED AN ID THE DATABASE DOES NOT ──
 *
 * The list was keyed `${i}-${hex ?? word}`. For a row with no hex — every row
 * of a palette proposed from the script, and every row added by hand — the key
 * WAS THE WORD. So typing one character changed the key, React unmounted the
 * row and mounted a new one, and the input lost focus after every keystroke.
 *
 * It bit only the hex-less rows: an image-extracted row keys on its hex, which
 * does not change while you type. That is why it looked intermittent.
 *
 * This is CLAUDE.md's identity rule in a fourth place — a list addressed by
 * mutable CONTENT rather than by identity. The fix is the same as everywhere
 * else: mint an identity that does not change when the content does.
 *
 * `rid` is client-side only. It is never sent and never stored; a palette
 * colour's identity in the database is (palette, word), and that is correct
 * there because a stored word is not being typed.
 */
interface DraftColour extends PaletteColour {
  rid: string;
}

let nextRowId = 0;
function withId(colour: PaletteColour): DraftColour {
  nextRowId += 1;
  return { ...colour, rid: `row-${nextRowId}` };
}

interface PaletteResponse {
  palette: { id: string; name: string; colours: PaletteColour[] } | null;
  suggested: { word: string; count: number; reason: string }[];
  conflicts: { item: string; word: string }[];
  garmentsConsidered: number;
}

/**
 * A swatch's fill when no hex is stored.
 *
 * A palette proposed from the script has words and no swatches — the writer
 * wrote "black", not `#000000`. Rather than invent a hex (which would be a
 * claim the script never made, and the hex is display-only anyway), the swatch
 * falls back to the CSS colour keyword where the browser knows one and to a
 * neutral tone where it does not.
 */
function swatchFill(colour: PaletteColour): string {
  if (colour.hex !== null) return colour.hex;
  return CSS.supports('color', colour.word) ? colour.word : 'var(--inset)';
}

/**
 * DOMINANT COLOURS FROM AN IMAGE — pixel arithmetic, no model call, no cost.
 *
 * Median-cut rather than k-means: it is deterministic without a seed, which
 * means the same image gives the same swatches every time. k-means with random
 * initialisation would give a designer different colours on a second upload of
 * the same board, and they would be right to distrust it.
 *
 * The image is decoded in the browser and never sent anywhere. That is not only
 * a cost decision: a reference board is other people's photographs, and the
 * fewer places it goes the better.
 */
function extractSwatches(data: Uint8ClampedArray, want: number): string[] {
  const pixels: [number, number, number][] = [];
  // Every 40th pixel. A 1024x1024 board is a million pixels and the histogram
  // does not need them; sampling keeps this inside a frame.
  for (let i = 0; i < data.length; i += 4 * 40) {
    const a = data[i + 3] ?? 0;
    if (a < 200) continue;
    pixels.push([data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0]);
  }
  if (pixels.length === 0) return [];

  let boxes: [number, number, number][][] = [pixels];
  while (boxes.length < want) {
    // Split the box with the widest channel — the standard median cut. Ties go
    // to the first, which is deterministic because the array order is.
    let widest = -1;
    let bestBox = -1;
    let bestChannel = 0;
    for (const [bi, box] of boxes.entries()) {
      if (box.length < 2) continue;
      for (const ch of [0, 1, 2]) {
        let lo = 255;
        let hi = 0;
        for (const p of box) {
          const v = p[ch] ?? 0;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        if (hi - lo > widest) { widest = hi - lo; bestBox = bi; bestChannel = ch; }
      }
    }
    if (bestBox < 0) break;
    const box = boxes[bestBox] ?? [];
    const sorted = [...box].sort((p, q) => (p[bestChannel] ?? 0) - (q[bestChannel] ?? 0));
    const mid = Math.floor(sorted.length / 2);
    boxes = [
      ...boxes.slice(0, bestBox),
      sorted.slice(0, mid),
      sorted.slice(mid),
      ...boxes.slice(bestBox + 1),
    ];
  }

  return boxes.filter((b) => b.length > 0).map((box) => {
    const n = box.length;
    const sum = box.reduce<[number, number, number]>(
      (acc, p) => [acc[0] + (p[0] ?? 0), acc[1] + (p[1] ?? 0), acc[2] + (p[2] ?? 0)],
      [0, 0, 0],
    );
    const hex = sum
      .map((c) => Math.round(c / n).toString(16).padStart(2, '0'))
      .join('');
    return `#${hex}`;
  });
}

export function PalettePanel({ scriptId }: { scriptId: string }): React.ReactElement {
  const [data, setData] = useState<PaletteResponse | null>(null);
  /*
   * `null` means UNTOUCHED — show what the server has. An array means the
   * designer has edited, and their edit wins until it is saved.
   *
   * A first version tried to keep one state and only fill it when it happened
   * to be null, which made the value depend on which closure ran last: after a
   * reload the panel could render empty over a palette that had saved
   * perfectly well. Deriving the displayed value instead removes the question.
   */
  const [draft, setDraft] = useState<DraftColour[] | null>(null);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const response = await fetch(`/api/scripts/${scriptId}/palette`);
    if (!response.ok) return;
    const body = await response.json() as PaletteResponse;
    setData(body);
    setName(body.palette?.name ?? 'The production');
    // The server is authoritative after a load. An in-flight edit is the
    // designer's and is only discarded here because a load follows a save.
    setDraft(null);
  }, [scriptId]);

  useEffect(() => { void load(); }, [load]);

  const save = useCallback(async () => {
    if (draft === null || draft.length === 0) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/scripts/${scriptId}/palette`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, colours: draft }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) {
        // The reason, verbatim from the server. A palette word the vocabulary
        // does not hold is refused there, and the message names which word.
        setNotice(body.error ?? 'the palette was refused');
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }, [scriptId, name, draft, load]);

  const upload = useCallback(async (file: File) => {
    setNotice(null);
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    // Downscaled before sampling. The colours of a board do not change with
    // resolution and a 200px read is instant.
    const scale = Math.min(1, 200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx === null) { setNotice('this browser cannot read the image'); return; }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const swatches = extractSwatches(
      ctx.getImageData(0, 0, canvas.width, canvas.height).data, 6,
    );
    /*
     * THE SWATCHES ARRIVE WITHOUT WORDS, AND THAT IS THE HONEST STATE.
     *
     * A prompt takes a word, not a hex, so an extracted colour is not usable
     * until somebody names it — and naming it is a decision, not a lookup.
     * The row is created empty so the designer types the word, which also
     * means the vocabulary check happens against a word a person chose.
     */
    setDraft(swatches.map((hex) => withId({
      word: '', hex, role: 'key' as const,
      reason: 'from the reference image — name it and say why it is here',
    })));
    setNotice(
      `${swatches.length} colours extracted in the browser. The image was not `
      + 'uploaded anywhere. Name each one — a prompt takes a word, not a hex.',
    );
  }, []);

  if (data === null) return <section className="panel"><p className="panel__detail">Loading…</p></section>;

  const colours: DraftColour[] = draft ?? (data.palette?.colours ?? []).map(withId);
  const set = (i: number, patch: Partial<PaletteColour>): void => {
    setDraft(colours.map((c, j) => (i === j ? { ...c, ...patch } : c)));
  };
  const move = (i: number, by: number): void => {
    const j = i + by;
    if (j < 0 || j >= colours.length) return;
    const next = [...colours];
    const a = next[i];
    const b = next[j];
    if (a === undefined || b === undefined) return;
    next[i] = b;
    next[j] = a;
    setDraft(next);
  };

  return (
    <section className="panel" data-testid="palette-panel">
      <div className="panel__eyebrow">THE PRODUCTION&apos;S COLOURS</div>
      <h2 className="panel__headline">A palette, and why each colour is in it</h2>
      <p className="panel__detail">
        This governs what we <b>choose</b> for a garment the script says nothing about.
        It never touches what the script <b>specified</b> — a red coat stays red against
        an all-blue palette, because the writer&apos;s word is not a suggestion.
      </p>

      {notice !== null ? (
        <p className="sheet-bar__merge-error" role="alert" data-testid="palette-notice">{notice}</p>
      ) : null}

      {/* THE DEFAULT, AND WHERE IT CAME FROM. */}
      {data.suggested.length > 0 ? (
        <div className="palette__suggested" data-testid="palette-suggested">
          <p className="panel__detail">
            <b>From the script itself.</b> These are the colours the writer actually
            specified, most frequent first, across {data.garmentsConsidered} garments.
            It is a count rather than a recommendation, which is why it cannot be wrong.
          </p>
          <div className="palette__grid">
            {data.suggested.map((s) => (
              <div key={s.word} className="palette__swatch" data-testid="palette-suggestion">
                <span
                  className="palette__chip"
                  style={{ background: CSS.supports('color', s.word) ? s.word : 'var(--inset)' }}
                  aria-hidden="true"
                />
                <span className="palette__word">{s.word}</span>
                <span className="palette__reason">{s.reason}</span>
              </div>
            ))}
          </div>
          <button
            type="button" className="scene-card__action" data-testid="palette-use-suggested"
            onClick={() => setDraft(data.suggested.map((s) => withId({
              word: s.word, hex: null, role: 'key' as const, reason: s.reason,
            })))}
          >
            Start from the script&apos;s colours
          </button>
        </div>
      ) : null}

      {/* UPLOAD → EXTRACT. Pixel arithmetic, in the browser, no cost. */}
      <div className="palette__upload">
        <button
          type="button" className="scene-card__action" data-testid="palette-upload"
          onClick={() => fileRef.current?.click()}
        >
          Build one from a reference image
        </button>
        <input
          ref={fileRef} type="file" accept="image/*" hidden data-testid="palette-file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file !== undefined) void upload(file);
          }}
        />
        <span className="generator__hint">
          {/* Said on the control, because it is the reassurance that matters. */}
          Read in your browser. The image is never uploaded, and nothing is
          generated from it — only its colours are measured.
        </span>
      </div>

      {/* THE PALETTE ITSELF. */}
      <div className="palette__editor">
        <label className="palette__name">
          <span className="panel__eyebrow">NAME</span>
          <input
            className="prompt-editor__field" data-testid="palette-name"
            value={name} onChange={(e) => setName(e.target.value)}
          />
        </label>

        {colours.length === 0 ? (
          <p className="summary__unset" data-testid="palette-empty">
            No palette yet. Start from the script&apos;s colours above, or from an image.
          </p>
        ) : (
          <ol className="palette__list" data-testid="palette-list">
            {colours.map((c, i) => (
              // KEYED ON THE ROW'S OWN IDENTITY, never on its content. See
              // DraftColour: keying on the word remounted the input on every
              // keystroke and focus died with it.
              <li key={c.rid} className="palette__row" data-testid="palette-row">
                <span
                  className="palette__chip palette__chip--lg"
                  style={{ background: swatchFill(c) }}
                  aria-hidden="true"
                />
                <div className="palette__fields">
                  <input
                    className="palette__input" data-testid="palette-word"
                    placeholder="colour word — e.g. mustard"
                    value={c.word} onChange={(e) => set(i, { word: e.target.value })}
                  />
                  {/*
                    THE REASON, AT FULL WIDTH AND FULL SIZE.
                    Not a tooltip: this is the field the whole object exists for,
                    and the database refuses a blank one.
                  */}
                  <textarea
                    className="palette__input palette__reason-field" rows={2}
                    data-testid="palette-reason"
                    placeholder="why is this colour in this palette?"
                    value={c.reason} onChange={(e) => set(i, { reason: e.target.value })}
                  />
                </div>
                <div className="palette__controls">
                  <select
                    className="palette__input" data-testid="palette-role"
                    value={c.role}
                    onChange={(e) => set(i, { role: e.target.value === 'neutral' ? 'neutral' : 'key' })}
                  >
                    <option value="key">key</option>
                    <option value="neutral">neutral</option>
                  </select>
                  <button type="button" className="scene-card__action" aria-label="move up"
                    onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="scene-card__action" aria-label="move down"
                    onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="scene-card__action" data-testid="palette-remove"
                    onClick={() => setDraft(colours.filter((_, j) => j !== i))}>remove</button>
                </div>
              </li>
            ))}
          </ol>
        )}

        <div className="palette__actions">
          <button
            type="button" className="scene-card__action" data-testid="palette-add"
            onClick={() => setDraft([...colours, withId({
              word: '', hex: null, role: 'key', reason: '',
            })])}
          >
            Add a colour
          </button>
          <button
            type="button" className="button button--sm" data-testid="palette-save"
            disabled={busy || colours.length === 0}
            onClick={() => { void save(); }}
          >
            {busy ? 'Saving…' : 'Save the palette'}
          </button>
        </div>
      </div>

      {/*
        THE CONFLICT LIST — a note, never an action.

        Only we can compute this, because only we kept script-stated and
        designer-chosen in separate columns. A product that had merged them
        into one `attributes` array could not produce the sentence at all.
      */}
      <div className="palette__conflicts" data-testid="palette-conflicts">
        <div className="panel__eyebrow">WHERE THE SCRIPT DISAGREES</div>
        {data.palette === null ? (
          <p className="summary__unset">Set a palette to see this.</p>
        ) : data.conflicts.length === 0 ? (
          <p className="summary__unset" data-testid="palette-no-conflicts">
            Nothing the script specifies falls outside this palette.
          </p>
        ) : (
          <>
            <p className="panel__detail">
              <b>{data.conflicts.length}</b> garment{data.conflicts.length === 1 ? '' : 's'} the
              script specifies fall outside your palette. Nothing has been changed — the
              script says what it says.
            </p>
            <ul className="palette__conflict-list">
              {data.conflicts.map((c, i) => (
                <li key={`${i}-${c.item}`} data-testid="palette-conflict">
                  <b>{c.word}</b> · {c.item}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
