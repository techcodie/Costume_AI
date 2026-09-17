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

import {
  hexForWord, nearestWord, RESOLUTION_IS_LOOSE, type Resolution,
} from '../lib/colour-names';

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
  /** Every colour term this production may use. The picker's whole grid. */
  /**
   * Every choosable word, by kind. The picker below uses `.colour`; the
   * garment editors use the other kinds. One fetch, one controlled list.
   */
  vocabulary: Record<string, string[]>;
}

/**
 * PICK A WORD, NOT A COLOUR.
 *
 * ── THE GRID FIRST, THE PICKER SECOND ──
 *
 * Picking from what exists is faster than typing and it cannot produce an
 * invalid value — the grid IS the vocabulary, so every swatch is a word the
 * proposer and the prompt already accept.
 *
 * The picker is the escape hatch, and it resolves to the nearest term rather
 * than storing a hex, because the prompt takes words. **The resolution is
 * shown.** If somebody picks a precise colour and it lands on `chocolate`,
 * they see that happen and can reject it — silently renaming a designer's
 * choice is the thing this whole feature exists to avoid.
 */
function WordPicker({
  vocabulary, value, onPick,
}: {
  vocabulary: string[];
  value: string;
  onPick: (word: string) => void;
}): React.ReactElement {
  const [resolved, setResolved] = useState<Resolution | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  /*
   * SEARCH, NOT A WALL.
   *
   * Forty-six chips is a wall, and a wall is not a control — it is a thing to
   * scan. The picker is the primary way in and the names stay reachable
   * through a filter, which is faster than reading a grid the moment you know
   * roughly what you want.
   *
   * Nothing is shown until something is typed or a colour is picked. An empty
   * query showing everything would be the wall again with a box above it.
   */
  const q = query.trim().toLowerCase();
  const matches = q === '' ? [] : vocabulary.filter((w) => w.includes(q)).slice(0, 12);

  const chip = (word: string): React.ReactElement => {
    const hex = hexForWord(word);
    return (
      <button
        key={word}
        type="button"
        className={`picker__swatch${value === word ? ' picker__swatch--on' : ''}`}
        data-testid="picker-swatch"
        title={word}
        onClick={() => { setResolved(null); setQuery(''); onPick(word); }}
      >
        <span
          className="picker__chip"
          // A word with no representative hex renders as ITSELF rather than as
          // a fallback grey. A swatch showing grey for a colour it does not
          // know is a swatch that lies.
          style={hex === null ? undefined : { background: hex }}
          aria-hidden="true"
        >{hex === null ? '?' : ''}</span>
        <span className="picker__label">{word}</span>
      </button>
    );
  };

  return (
    <div className="picker" data-testid="word-picker">
      {/*
        ── THE PICKER IS PRIMARY ──

        Picking a colour by eye is how a costume designer works. It resolves to
        a WORD, because the prompt takes words — and the resolution is shown, so
        nobody's choice is renamed behind their back.
      */}
      <div className="picker__row">
        <label className="picker__escape">
          <input
            type="color" data-testid="picker-input"
            onChange={(e) => {
              setPicked(e.target.value);
              setResolved(nearestWord(e.target.value, vocabulary));
            }}
          />
          <span className="generator__hint">pick a colour</span>
        </label>
        <span className="generator__hint">or</span>
        <input
          className="palette__input picker__search"
          data-testid="picker-search"
          placeholder="find a colour by name"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {q !== '' ? (
        <div className="picker__grid" data-testid="picker-matches">
          {matches.length === 0 ? (
            <span className="summary__unset">
              no term matches “{query}”. Add it below if the production needs it.
            </span>
          ) : matches.map(chip)}
        </div>
      ) : null}

      {/*
        ── THE RESOLUTION, VISIBLE ──

        Both swatches side by side, the word named, and the distance said in
        words when it is not close. A designer can accept it, pick again, or
        add a new term — but never have their choice renamed behind their back.
      */}
      {resolved !== null && picked !== null ? (
        <div className="picker__resolved" data-testid="picker-resolved">
          <span className="picker__chip" style={{ background: picked }} aria-hidden="true" />
          <span aria-hidden="true">→</span>
          <span
            className="picker__chip"
            style={resolved.wordHex === null ? undefined : { background: resolved.wordHex }}
            aria-hidden="true"
          />
          <span className="picker__resolution-text">
            resolves to <b data-testid="picker-resolved-word">{resolved.word}</b>
            {resolved.distance > RESOLUTION_IS_LOOSE ? (
              <span className="summary__review" data-testid="picker-loose">
                {' '}— not a close match. The prompt will say <b>{resolved.word}</b>, not the
                colour you picked. Add the term you want instead if this is wrong.
              </span>
            ) : null}
          </span>
          <button
            type="button" className="scene-card__action" data-testid="picker-accept"
            onClick={() => { onPick(resolved.word); setResolved(null); }}
          >
            use “{resolved.word}”
          </button>
        </div>
      ) : null}
    </div>
  );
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

export function PalettePanel({ scriptId, onSaved }: {
  scriptId: string;
  /** Called after a save the server accepted. The stage bar counts colours. */
  onSaved?: () => void;
}): React.ReactElement {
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
  /*
   * THE SAVE REFUSAL IS ITS OWN STATE, BECAUSE IT IS READ IN A DIFFERENT PLACE.
   *
   * `notice` belongs to the reference-image reader at the top of the panel.
   * A save refusal belongs beside the save button — and this panel is tall
   * enough that the difference is the whole bug: the server's message was
   * already rendered verbatim, 815px above the button that provoked it, so a
   * designer pressing Save saw an unchanged row and no explanation, and lost
   * the colour on the next reload.
   *
   * Two states rather than one is not two spellings of one fact. An image that
   * could not be read and a word the vocabulary refuses are different events,
   * raised by different controls, and each is shown where its control is.
   */
  const [refusal, setRefusal] = useState<{ message: string; word: string | null } | null>(null);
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
    setRefusal(null);
    try {
      const response = await fetch(`/api/scripts/${scriptId}/palette`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, colours: draft }),
      });
      const body = await response.json() as { error?: string; word?: string };
      if (!response.ok) {
        // The reason, verbatim from the server. A palette word the vocabulary
        // does not hold is refused there, and the message names which word —
        // so the row it names is marked too, because a message that says
        // "oxblood" beside four identical-looking rows still leaves the
        // designer hunting for which one it meant.
        setRefusal({
          message: body.error ?? 'the palette was refused',
          word: typeof body.word === 'string' ? body.word : null,
        });
        return;
      }
      await load();
      // Only on the path the server accepted. A refused save changed nothing,
      // so re-reading the stages would show the same numbers and imply it did.
      onSaved?.();
    } finally {
      setBusy(false);
    }
  }, [scriptId, name, draft, load, onSaved]);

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
    /*
     * NAMED BY THE SAME MATCHER THE PICKER USES.
     *
     * One implementation, two callers. Two would drift in the direction that
     * matters most: a designer landing on the same colour by two routes and
     * being given two different words.
     *
     * A loose match is left UNNAMED rather than named badly. An extracted
     * swatch that resolves 20 ΔE away is not that colour, and writing the word
     * in anyway would be the renaming this feature exists to avoid — done
     * silently, at upload time, before anybody looked.
     */
    // Colours only: this resolves an extracted hex to a colour WORD.
    const vocab = data?.vocabulary.colour ?? [];
    let loose = 0;
    setDraft(swatches.map((hex) => {
      const match = nearestWord(hex, vocab);
      const close = match !== null && match.distance <= RESOLUTION_IS_LOOSE;
      if (!close) loose += 1;
      return withId({
        word: close ? match.word : '',
        hex,
        role: 'key' as const,
        reason: close
          ? `from the reference image, nearest term to ${hex}`
          : 'from the reference image — no close term, name it yourself',
      });
    }));
    setNotice(
      `${swatches.length} colours extracted in the browser. The image was not `
      + 'uploaded anywhere. '
      + (loose === 0
        ? 'Each was matched to its nearest term — check them and say why each is here.'
        : `${loose} had no close term and are left unnamed rather than named badly.`),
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
            {colours.map((c, i) => {
              // Which row the server named, decided once. The comparison is on
              // the word because that is what the server refused; the row id is
              // ours and the server has never seen it.
              const refused = refusal?.word !== null
                && refusal?.word !== undefined
                && refusal.word.toLowerCase() === c.word.trim().toLowerCase();
              return (
              // KEYED ON THE ROW'S OWN IDENTITY, never on its content. See
              // DraftColour: keying on the word remounted the input on every
              // keystroke and focus died with it.
              <li
                key={c.rid}
                className={refused ? 'palette__row palette__row--refused' : 'palette__row'}
                data-testid="palette-row"
                data-refused={refused ? 'true' : undefined}
              >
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
                    PICK, RATHER THAN TYPE. The field stays — a designer who
                    knows the word should not have to hunt for its swatch — but
                    the grid is faster and cannot produce an invalid value.
                  */}
                  <WordPicker
                    vocabulary={data.vocabulary.colour ?? []}
                    value={c.word}
                    onPick={(word) => set(i, { word, hex: hexForWord(word) })}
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
              );
            })}
          </ol>
        )}

        {/*
          BESIDE THE BUTTON THAT PROVOKED IT. `role="alert"` so it is announced
          rather than only drawn — the visible row does not change on a refusal,
          so there is nothing else for a screen reader to notice.
        */}
        {refusal !== null ? (
          <p
            className="sheet-bar__merge-error" role="alert" data-testid="palette-save-refusal"
          >
            {refusal.message}
          </p>
        ) : null}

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
