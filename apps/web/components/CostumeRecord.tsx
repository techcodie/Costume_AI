/**
 * WHAT THE COSTUME RECORD SAYS — rendered from the record, never written about it.
 *
 * ── WHY IT CANNOT DRIFT ──
 *
 * Every line below is a field. Item, layer, the attributes the script
 * specified, the support across draws. There is no sentence stored anywhere
 * and no model involved, so there is nothing that can come to disagree with
 * the data it describes: change a garment and this changes, because it IS the
 * garment.
 *
 * A prose summary generated once and kept beside the record is the shape that
 * eventually contradicts it, and nothing would say which of the two was right.
 *
 * ── IT DESCRIBES THE RECORD, NOT THE PROMPT ──
 *
 * Labelled that way deliberately and from the start. The prompt is built FROM
 * this record today, so the two agree — but once a prompt can be edited they
 * can diverge, and a user must be able to SEE that rather than infer it from
 * an image that does not match what they read. Naming the subject now means
 * the label does not have to change later, which is when nobody would notice
 * that it should have.
 *
 * ── UNSPECIFIED IS A FACT, NOT A GAP ──
 *
 * Eleven of the twenty spike garments carry no specified attribute at all.
 * That is the common case and it is what the script says, so it is stated
 * plainly rather than left as an empty space that reads like missing data. It
 * is also exactly what the prompt must stay silent about.
 */
'use client';

import { useState } from 'react';

import type { CostumeView } from '../lib/api';
import { ConfirmAction } from './ConfirmAction';

/** The parser's own layer order, base outwards. Not a judgement. */
const LAYER_ORDER = ['base', 'mid', 'outer', 'accessory', 'footwear', 'headwear', 'unspecified'];

function layerRank(layer: string | undefined): number {
  const i = LAYER_ORDER.indexOf(layer ?? 'unspecified');
  return i === -1 ? LAYER_ORDER.length : i;
}

/** The words a designer may choose from. Empty until the palette loads. */
interface Choosable { word: string; reason: string }

/**
 * ONE GARMENT'S COLOUR, CHOSEN BY A PERSON.
 *
 * ── WHY IT SETS `user_edited` AND WHY THAT MATTERS ──
 *
 * A proposal will never overwrite an edited choice — the refusal is enforced in
 * the INSERT, not by a read-then-write. So this control is not just a
 * convenience: it is how a designer's decision becomes the thing that outranks
 * the model's, permanently.
 *
 * Only `colour` is editable here. Material, pattern, era, condition and fit are
 * real fields and a control for them is a different design question; offering a
 * half-built one would be worse than offering none.
 */
/**
 * ── THE KINDS A DESIGNER MAY EDIT, AND THE ONE THEY MAY NOT ──
 *
 * Colour has its own control: it is chosen from the PALETTE, which is a
 * production decision about a handful of colours, and it drives the swatch
 * render. These four are chosen from the controlled VOCABULARY instead.
 *
 * CONDITION IS DELIBERATELY ABSENT, and its absence is stated on screen rather
 * than left as a gap. In costume practice a condition state — clean, worn,
 * rain-soaked, blood stage one, burned — is a DISTINCT PHYSICAL GARMENT,
 * sourced and budgeted separately. Building it as an attribute now would mean
 * holding it in two places later and migrating out of one, so it is recorded
 * where the script states it and not editable here.
 */
const EDITABLE_KINDS = [
  { kind: 'material', label: 'material' },
  { kind: 'pattern', label: 'pattern' },
  { kind: 'era', label: 'era' },
  { kind: 'fit', label: 'fit' },
] as const;

/**
 * One attribute of one garment, picked from the controlled vocabulary.
 *
 * Same rules as the colour control: proposes nothing, stores nothing until a
 * human picks, writes through the same endpoint so provenance is recorded as
 * `user_edited`, and can only offer words the vocabulary already holds.
 */
function AttributeEditor({
  scriptId, costumeKey, item, chosen, kind, label, words, onSaved, alwaysOpen,
}: {
  scriptId: string;
  costumeKey: string;
  item: string;
  chosen: { kind: string; word: string }[];
  kind: string;
  label: string;
  words: string[];
  onSaved: () => void;
  alwaysOpen?: boolean;
}): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Nothing to pick from is not an editor. The vocabulary is a table that
  // grows, so an empty kind is a real state rather than an impossible one.
  if (words.length === 0) return null;

  const current = chosen.find((c) => c.kind === kind)?.word ?? null;
  const others = chosen.filter((c) => c.kind !== kind);

  const save = async (word: string | null): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/scripts/${scriptId}/choices`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          costumeKey,
          item,
          // Every OTHER kind is preserved. Editing the material is not a
          // decision about the colour, and dropping it would be one.
          chosen: word === null ? others : [...others, { kind, word }],
        }),
      });
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        setError(body.error ?? 'the choice was refused');
        return;
      }
      if (alwaysOpen !== true) setOpen(false);
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  if (!open && alwaysOpen !== true) {
    return (
      <button
        type="button" className="scene-card__action record__edit"
        data-testid="attribute-edit" data-kind={kind}
        onClick={() => setOpen(true)}
      >
        {current === null ? `choose a ${label}` : `change ${label}`}
      </button>
    );
  }

  return (
    <div className="record__editor" data-testid="attribute-editor" data-kind={kind}>
      <span className="record__editor-label">{label}</span>
      {error !== null ? (
        <p className="sheet-bar__merge-error" role="alert" data-testid="attribute-error">{error}</p>
      ) : null}
      <div className="record__words">
        {words.map((w) => (
          <button
            key={w}
            type="button"
            className={`record__word${current === w ? ' record__word--on' : ''}`}
            data-testid="attribute-word"
            disabled={busy}
            onClick={() => { void save(w); }}
          >
            {w}
          </button>
        ))}
      </div>
      <div className="record__editor-actions">
        <button
          type="button" className="scene-card__action" data-testid="attribute-clear"
          disabled={busy} onClick={() => { void save(null); }}
        >
          {/* Clearing is a DECISION, stored as an absence from `chosen` —
              distinct from never having been here. */}
          clear
        </button>
        {alwaysOpen === true ? null : (
          <button type="button" className="scene-card__action" onClick={() => setOpen(false)}>
            cancel
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * A GARMENT'S EXTRA CONDITION STATES.
 *
 * ── WHY THIS IS NOT AN ATTRIBUTE EDITOR ──
 *
 * `condition` was deliberately left out of the attribute editors, and the note
 * that used to be here said why: a rain-soaked coat is a SECOND COAT, sourced
 * and budgeted separately, so a field on the garment would be wrong about the
 * case it exists for — the clean one and the bloodied one exist at the same
 * time, in different boxes.
 *
 * The note was correct and it was all there was. The table, the price model and
 * the grid's marker all shipped while nothing on any screen could create a row,
 * so the marker was a field that stayed empty forever and the budget line was
 * unreachable. This is the act it was waiting for.
 *
 * ── AND THE NAME COMES FROM THE VOCABULARY, INCLUDING PHRASES ──
 *
 * `stateNames` is the FULL condition list, not the choosable one: a state name
 * may be a phrase — `blood stage one` — and a phrase is never choosable as a
 * garment attribute. Free text here would give `bloodstained` and
 * `blood-stained` as two states with nothing able to tell they are one.
 */
function StateEditor({
  scriptId, costumeKey, item, states, stateNames, onSaved,
}: {
  scriptId: string;
  costumeKey: string;
  item: string;
  states: { stateName: string; multiples: number; note: string | null }[];
  /** Every `condition` term, phrases included. Empty renders no editor. */
  stateNames: string[];
  onSaved: () => void;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [multiples, setMultiples] = useState(1);
  /** The authored-addition field. Its own state — never a list key. */
  const [newName, setNewName] = useState('');

  const add = async (stateName: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/scripts/${scriptId}/states`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ costumeKey, item, stateName, multiples }),
      });
      if (!response.ok) {
        const body = await response.json() as { error?: string; detail?: string };
        setError(body.detail ?? body.error ?? 'the state was refused');
        return;
      }
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (stateName: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const query = new URLSearchParams({ costumeKey, item, stateName });
      const response = await fetch(`/api/scripts/${scriptId}/states?${query.toString()}`,
        { method: 'DELETE' });
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        setError(body.error ?? 'the state could not be removed');
        return;
      }
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  /**
   * ADD A NAME THE PRODUCTION DOES NOT HAVE YET.
   *
   * The vocabulary is a table so that it can grow, and until there was a route
   * it could not. A designer who needs `blood stage two` and cannot have it
   * writes it in a note field instead, and then nothing can count it.
   */
  const addName = async (): Promise<void> => {
    const word = newName.trim();
    if (word === '') return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/vocabulary', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ word, kind: 'condition' }),
      });
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        // The REASON, not "invalid": a refusal that does not say why sends a
        // designer to retype the same word.
        setError(body.error ?? 'the term was refused');
        return;
      }
      setNewName('');
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="record__editor" data-testid="state-editor" data-item={item}>
      <span className="record__editor-label">condition states</span>
      {/*
        ── THE DEFAULT IS NOT A ROW ──

        Every garment is implicitly in one state, and that state is what the
        costume rate already covers. Storing `clean` would make "nobody has
        touched this" indistinguishable from "somebody chose clean", and it
        would put a £0 line on a budget for a garment that is already paid for.
      */}
      {states.length === 0 ? (
        <p className="record__condition-note" data-testid="state-none">
          One state, which the costume rate already covers. A rain-soaked or
          blood-stage copy is a second garment to source, and adding it here
          adds it to the budget.
        </p>
      ) : (
        <ul className="record__states" data-testid="state-list">
          {states.map((s) => (
            /* Keyed on the STORED name, which is not a field anybody is
               typing — unlike the palette row that lost focus mid-word. */
            <li key={s.stateName} className="record__state" data-testid="state-row"
              data-state={s.stateName}
            >
              <span className="record__state-name">{s.stateName}</span>
              {/* A COUNT, LABELLED AS ONE. Three rows pretending to be
                  separately tracked objects would claim a distinction nothing
                  here can make. */}
              {s.multiples > 1 ? (
                <span className="record__state-multiples" data-testid="state-multiples">
                  ×{s.multiples}
                </span>
              ) : null}
              <ConfirmAction
                label="remove"
                confirmLabel={`Remove ${s.stateName}`}
                consequence="This removes this state from the garment's record."
                className="scene-card__action" testid="state-remove"
                disabled={busy} onConfirm={() => { void remove(s.stateName); }}
              />
            </li>
          ))}
        </ul>
      )}
      {error !== null ? (
        <p className="sheet-bar__merge-error" role="alert" data-testid="state-error">{error}</p>
      ) : null}
      {!open ? (
        <button
          type="button" className="scene-card__action record__edit"
          data-testid="state-add-open" onClick={() => setOpen(true)}
        >
          add a state
        </button>
      ) : (
        <>
          <label className="record__editor-label" htmlFor={`multiples-${costumeKey}-${item}`}>
            how many of it
          </label>
          <input
            id={`multiples-${costumeKey}-${item}`}
            type="number" min={1} className="record__multiples"
            data-testid="state-multiples-input"
            value={multiples}
            onChange={(e) => {
              // FINITE, or it is not a count. An empty field parses to NaN,
              // which reaches an integer column and 500s.
              const n = Number.parseInt(e.target.value, 10);
              setMultiples(Number.isFinite(n) && n >= 1 ? n : 1);
            }}
          />
          <div className="record__words">
            {stateNames.map((w) => (
              <button
                key={w}
                type="button"
                className="record__word"
                data-testid="state-name" data-name={w}
                disabled={busy || states.some((s) => s.stateName === w)}
                onClick={() => { void add(w); }}
              >
                {w}
              </button>
            ))}
          </div>
          <div className="record__editor-actions">
            <input
              type="text" className="record__new-term" data-testid="state-new-name"
              placeholder="a name this production uses"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button
              type="button" className="scene-card__action" data-testid="state-new-name-save"
              disabled={busy || newName.trim() === ''}
              onClick={() => { void addName(); }}
            >
              add the name
            </button>
            <button type="button" className="scene-card__action" onClick={() => setOpen(false)}>
              cancel
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ChoiceEditor({
  scriptId, costumeKey, item, chosen, palette, onSaved, alwaysOpen,
}: {
  scriptId: string;
  costumeKey: string;
  item: string;
  chosen: { kind: string; word: string }[];
  palette: Choosable[] | null;
  onSaved: () => void;
  /**
   * ASSIGN MODE — the swatches are already on screen for every garment.
   *
   * Closed, this control costs two clicks per garment and shuts itself after
   * each one. That is fine for correcting a colour and hopeless for the actual
   * job, which is hundreds of empty garments in a sitting. Open, the palette
   * is present on every row and assigning is one click, then the next row.
   */
  alwaysOpen?: boolean;
}): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (palette === null || palette.length === 0) return null;

  const current = chosen.find((c) => c.kind === 'colour')?.word ?? null;
  const others = chosen.filter((c) => c.kind !== 'colour');

  const save = async (word: string | null): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/scripts/${scriptId}/choices`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          costumeKey,
          item,
          // The other kinds are preserved. Editing the colour is not a
          // decision about the material, and dropping it would be one.
          chosen: word === null ? others : [...others, { kind: 'colour', word }],
        }),
      });
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        setError(body.error ?? 'the choice was refused');
        return;
      }
      // In assign mode the panel STAYS. Collapsing after every pick is what
      // makes assigning a hundred garments feel like a hundred tasks.
      if (alwaysOpen !== true) setOpen(false);
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  if (!open && alwaysOpen !== true) {
    return (
      <button
        type="button" className="scene-card__action record__edit"
        data-testid="choice-edit"
        onClick={() => setOpen(true)}
      >
        {current === null ? 'choose a colour' : 'change'}
      </button>
    );
  }

  return (
    <div className="record__editor" data-testid="choice-editor">
      {error !== null ? (
        <p className="sheet-bar__merge-error" role="alert" data-testid="choice-error">{error}</p>
      ) : null}
      <div className="record__swatches">
        {palette.map((c) => (
          <button
            key={c.word}
            type="button"
            className={`record__swatch${current === c.word ? ' record__swatch--on' : ''}`}
            data-testid="choice-swatch"
            disabled={busy}
            // The REASON on the control. A designer picking a colour should see
            // why it is in the palette at the moment of picking it.
            title={c.reason}
            onClick={() => { void save(c.word); }}
          >
            <span
              className="palette__chip"
              style={{ background: CSS.supports('color', c.word) ? c.word : 'var(--inset)' }}
              aria-hidden="true"
            />
            {c.word}
          </button>
        ))}
      </div>
      <div className="record__editor-actions">
        <button
          type="button" className="scene-card__action" data-testid="choice-clear"
          disabled={busy} onClick={() => { void save(null); }}
        >
          {/* Clearing is a DECISION, stored as `[]` — distinct from the null
              that means nobody has been here. */}
          clear
        </button>
        {alwaysOpen === true ? null : (
          <button
            type="button" className="scene-card__action"
            onClick={() => setOpen(false)}
          >
            cancel
          </button>
        )}
      </div>
    </div>
  );
}

export function CostumeRecord({
  costume, scriptId, palette, vocabulary, stateNames, onChoiceSaved,
}: {
  costume: CostumeView;
  scriptId: string;
  /** The production's colours. Null renders the editor as unavailable. */
  palette: Choosable[] | null;
  /**
   * Every choosable word by kind. Colour comes from the palette instead — a
   * production decision about a few colours, not the whole table.
   */
  vocabulary: Record<string, string[]> | null;
  /**
   * Every `condition` term, PHRASES INCLUDED — a different set from
   * `vocabulary.condition`, which is choosable-only and therefore missing
   * exactly the multi-word names states are usually called.
   */
  stateNames: string[];
  onChoiceSaved: () => void;
}): React.ReactElement | null {
  /*
   * ── ASSIGN MODE ──
   *
   * One click from the costume view puts the palette on every row at once, so
   * setting a colour is a click and then the next row, rather than open,
   * click, watch it close, scroll, open. The mechanism was already there; the
   * cost was the ceremony around it.
   *
   * DELIBERATELY NOT A BULK ACTION. There is no "apply this colour to all",
   * because that would be the tool costuming the wardrobe — and worse than
   * leaving them empty, because the result would look like a decision somebody
   * made. Fast per-garment assignment is the goal; automatic assignment is
   * not.
   */
  const [assigning, setAssigning] = useState(false);
  if (costume.garments.length === 0) return null;

  /*
   * Ordered by layer, base outwards, because that is structural data the
   * parser and the extraction already carry. Ties keep the extraction's own
   * order so the list does not reshuffle between renders.
   */
  const ordered = [...costume.garments]
    .map((g, i) => ({ g, i }))
    .sort((a, b) => layerRank(a.g.layer) - layerRank(b.g.layer) || a.i - b.i)
    .map((x) => x.g);

  const withAttributes = ordered.filter((g) => (g.specified ?? []).length > 0).length;
  const withChoices = ordered.filter((g) => (g.chosen ?? []).length > 0).length;
  const declined = ordered.filter((g) => g.choiceState === 'proposal_empty').length;

  /*
   * PROGRESS, AS A FRACTION OF WHAT CAN ACTUALLY TAKE A COLOUR.
   *
   * The denominator excludes entries that do not name one garment: they cannot
   * take an attribute at all, so counting them would make the job look
   * permanently unfinished and the number would never reach its own total.
   */
  const colourable = ordered.filter((g) => g.choiceState !== 'not_applicable');
  const haveColour = colourable.filter(
    (g) => (g.chosen ?? []).some((c) => c.kind === 'colour'),
  ).length;
  const fromSwatch = colourable.filter((g) => g.render?.path === 'swatch').length;

  return (
    <section className="record" data-testid="costume-record">
      <div className="panel__eyebrow">WHAT THE COSTUME RECORD SAYS</div>
      <p className="panel__detail">
        {/*
          The subject is named in the copy as well as the heading. After the
          prompt becomes editable these two can describe different things, and
          the sentence a user reads while comparing them is this one.
        */}
        This is the record — {ordered.length} garment{ordered.length === 1 ? '' : 's'} extracted
        from the script, {withAttributes} with an attribute the script actually specified. It is
        not the prompt.
      </p>
      {/*
        ── THE DECLINE, SAID OUT LOUD ──

        Measured: the proposal returns nothing on 70–90% of calls, across every
        configuration tested — six levers, none of which moved it. So a blank
        `chosen` column is ambiguous between "nobody has asked" and "we asked,
        it cost money, and the model declined".

        Those are different facts and the second is the product telling the
        truth about itself. A screen that showed both as blank would be hiding
        its own failure rate behind an empty cell.
      */}
      {/*
        ── HOW FAR THROUGH THE COLOURS THIS COSTUME IS ──

        Visible because the job is long and invisible otherwise. Measured
        across both scripts, 93.5% of garments have no chosen colour, so
        without a count a designer cannot tell an untouched costume from a
        finished one without reading every row.
      */}
      {/*
        ── THE COLD START, SAID OUT LOUD ──

        A fresh project has no palette, and without one there is nothing to
        assign FROM — so the control below correctly does not render. What was
        wrong is that nothing then appeared in its place, leaving a designer on
        a screen full of colourless garments with no indication that the first
        step is elsewhere.

        A missing control is indistinguishable from a broken one. This says
        which it is, and where to go.
      */}
      {palette === null || palette.length === 0 ? (
        <div className="record__assign-bar" data-testid="record-no-palette">
          <span className="record__progress">
            {/*
              CAREFUL ABOUT WHAT IT PROMISES. `Start from the script's colours`
              only appears when the writer named colours somewhere in the
              script — a costume of unspecified garments offers nothing to
              count, and a signpost pointing at a button that is not there is
              worse than no signpost. So this names the PLACE, and the
              shortcut as a conditional.
            */}
            No palette yet, so there are no colours to assign from. Set one on the
            costume list — the panel above the table — and this row becomes an assign
            control. Where the script names colours it offers them, counted, as a
            starting point.
          </span>
        </div>
      ) : (
        <div className="record__assign-bar" data-testid="record-assign-bar">
          <span className="record__progress" data-testid="record-colour-progress">
            <b>{haveColour}</b> of {colourable.length} garment
            {colourable.length === 1 ? '' : 's'} have a colour
            {fromSwatch !== haveColour ? null : (
              <span className="record__progress-note">
                {' '}· {fromSwatch} will render from the colour itself
              </span>
            )}
          </span>
          <button
            type="button"
            className="scene-card__action"
            data-testid="record-assign-toggle"
            aria-pressed={assigning}
            onClick={() => setAssigning((a) => !a)}
          >
            {assigning ? 'done assigning' : 'assign colours'}
          </button>
        </div>
      )}
      {declined > 0 ? (
        <p className="panel__detail" data-testid="record-declined-note">
          <b>{declined}</b> garment{declined === 1 ? '' : 's'} here{declined === 1 ? ' was' : ' were'} asked
          about and the model <b>chose nothing</b>. That is not the same as nobody
          having asked, and it is marked as such below. It happens on most calls;
          choose by hand rather than waiting for it.
        </p>
      ) : null}
      {withChoices > 0 ? (
        <p className="panel__detail" data-testid="record-choice-note">
          {/* Said once in prose AND marked on every value. The prose explains;
              the per-value marker is what survives being photographed. */}
          <b>{withChoices}</b> garment{withChoices === 1 ? ' carries' : 's carry'} an
          attribute <b>we chose</b>, not one the script gave. Those are marked
          in the last-but-one column.
          {/*
            NO CLAIM THAT THEY CAN BE EDITED HERE.

            A first draft said "and can be edited". The write path exists
            (PUT /v1/scripts/:id/choices) and no control on this screen calls
            it, so the sentence promised a capability the page does not offer —
            which is the prototype's `Projects 12` in a different costume. The
            claim comes back when the control does.
          */}
        </p>
      ) : null}

      <div className="table-scroll"><table className="budget__table" data-testid="record-table">
        <thead>
          <tr>
            <th>Garment</th><th>Layer</th><th>The script specified</th><th>We chose</th>
            <th title="How many of the draws the validator accepted named this garment. The number ASKED is on the budget row and is always five.">
              Support
            </th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((g) => (
            <tr key={`${g.item}-${g.layer ?? ''}`} data-testid="record-row">
              <td>
                {g.item}
                {g.contingent === true ? (
                  <span className="summary__review"> · conditional</span>
                ) : null}
              </td>
              <td data-testid="record-layer">
                {/* `unspecified` is a member of the enum on purpose — the
                    honest answer when the scenes do not place a garment. */}
                {g.layer === undefined || g.layer === 'unspecified' ? (
                  <span className="summary__unset">not placed</span>
                ) : g.layer}
              </td>
              <td data-testid="record-specified">
                {(g.specified ?? []).length === 0 ? (
                  /* NOT an empty cell. An empty cell reads as missing data;
                     this is the script having said nothing, which is a fact
                     about the script and the reason the prompt stays silent. */
                  <span className="summary__unset">nothing</span>
                ) : (
                  (g.specified ?? []).map((a) => (
                    <span key={a.word} className="record__attr">
                      {a.word}<span className="record__kind"> {a.kind}</span>
                    </span>
                  ))
                )}
              </td>
              {/*
                WE CHOSE — ITS OWN COLUMN, AND EVERY VALUE IS LABELLED.
                =====================================================

                The founding rule of this path is that `specified` is what the
                SCRIPT says and `chosen` is a decision WE made. It is asserted
                mechanically in apps/api/test/chosen-is-never-specified.test.ts;
                this column is the screen half of it.

                A LABEL ON EVERY VALUE, in the same cell — not a legend
                elsewhere on the page. A legend is a promise about a screenshot
                nobody takes with them, and this table is exactly the thing
                somebody photographs and sends to a supplier.

                A garment has to be drawn in SOME colour whether or not the
                writer named one. Before this, the renderer decided — silently,
                differently in each scope, with nothing recorded. The decision
                did not appear; it just was not visible.
              */}
              <td data-testid="record-chosen">
                {g.choiceState === 'not_applicable' ? (
                  <span className="summary__review" data-testid="record-choice-na">
                    this entry names more than one garment — no attribute can apply
                    until it is one
                  </span>
                ) : g.choiceState === 'proposal_rejected' ? (
                  /*
                    WE ASKED AND COULD NOT KEEP THE ANSWER.
                    ======================================

                    NOT the same as "nothing chosen yet", and the difference is
                    what a designer does next: one is a button, this is the
                    vocabulary. Without this row the garment would look
                    un-proposed, the renderer would pick a colour anyway, and
                    the screen would say nobody had asked.

                    The rejected words are named, because that is the finding.
                    `oxblood, ecru` means the vocabulary is too small — a
                    decision somebody can make. A word nobody would add means
                    the prompt is wrong. Neither is visible without the words.
                  */
                  <>
                    {(g.chosen ?? []).map((a) => (
                      <span key={a.word} className="record__attr record__chose">
                        {a.word}<span className="record__kind"> {a.kind}</span>
                        <span className="record__choice-mark" data-testid="record-choice-mark">
                          {' '}· our choice
                        </span>
                      </span>
                    ))}
                    <span className="summary__review" data-testid="record-choice-rejected">
                      {(g.chosen ?? []).length > 0 ? ' · and ' : ''}
                      {g.choiceReason}
                    </span>
                  </>
                ) : g.choiceState === 'proposal_empty' ? (
                  /*
                    WE ASKED AND THE WHOLE CALL CAME BACK EMPTY.

                    Distinct from "nothing chosen yet", which means nobody has
                    asked. This is the shape that hid a completely wrong prompt
                    behind a perfect-looking hit rate — 101 garments, zero
                    attributes, every counter green — so it is on the screen
                    rather than inferable from an absence.
                  */
                  <span className="summary__review" data-testid="record-choice-empty">
                    asked, and nothing was chosen for any garment in that call
                  </span>
                ) : g.chosen === null || g.chosen === undefined ? (
                  /* NOT an empty cell, and not the same as `specified`'s
                     "nothing": that one is a fact about the script, this one is
                     a fact about us. */
                  <span className="summary__unset">nothing chosen yet</span>
                ) : g.chosen.length === 0 ? (
                  <span className="summary__unset">cleared by a designer</span>
                ) : (
                  g.chosen.map((a) => (
                    <span key={a.word} className="record__attr record__chose">
                      {a.word}<span className="record__kind"> {a.kind}</span>
                      {/* THE MARKER, in the same element as the value. */}
                      <span className="record__choice-mark" data-testid="record-choice-mark">
                        {' '}· our choice{g.chosenSource === 'user_edited' ? ', edited' : ''}
                      </span>
                    </span>
                  ))
                )}
                {/*
                  ── THE EDITOR ──

                  A labelled choice a designer cannot change is a decision
                  imposed rather than offered, and that was the largest gap in
                  the feature: the write path existed and nothing called it.

                  SWATCHES, NOT A COMBOBOX. Without a palette this would be a
                  search over 236 words; with one it is six colours a designer
                  already decided on, each carrying the reason it is there.
                  That is the control the palette made possible.
                */}
                {g.choiceState === 'not_applicable' ? null : (
                  <ChoiceEditor
                    scriptId={scriptId}
                    costumeKey={costume.id}
                    item={g.item}
                    chosen={g.chosen ?? []}
                    palette={palette}
                    onSaved={onChoiceSaved}
                    alwaysOpen={assigning}
                  />
                )}
                {/*
                  ── THE OTHER ATTRIBUTES ──

                  Same control, same rules: nothing is proposed, nothing is
                  stored until a human picks, and the words are the controlled
                  vocabulary rather than a list beside it.
                */}
                {g.choiceState === 'not_applicable' || vocabulary === null ? null : (
                  EDITABLE_KINDS.map((k) => (
                    <AttributeEditor
                      key={k.kind}
                      scriptId={scriptId}
                      costumeKey={costume.id}
                      item={g.item}
                      chosen={g.chosen ?? []}
                      kind={k.kind}
                      label={k.label}
                      words={vocabulary[k.kind] ?? []}
                      onSaved={onChoiceSaved}
                      alwaysOpen={assigning}
                    />
                  ))
                )}
                {/*
                  ── CONDITION IS STILL NOT AN ATTRIBUTE, AND NOW IT IS REACHABLE ──

                  This was a note explaining that condition is deliberately not
                  a field here, because a condition state — clean, worn,
                  rain-soaked, blood stage one, burned — is a DISTINCT PHYSICAL
                  GARMENT, sourced and budgeted separately.

                  The reasoning is unchanged; what changed is that the thing it
                  pointed at now exists on this screen. A table, a price model
                  and a grid marker with no way to create a row is a feature
                  that reads as broken from every direction a user can see.
                */}
                {g.choiceState === 'not_applicable' || stateNames.length === 0 ? null : (
                  <StateEditor
                    scriptId={scriptId}
                    costumeKey={costume.id}
                    item={g.item}
                    states={g.states ?? []}
                    stateNames={stateNames}
                    onSaved={onChoiceSaved}
                  />
                )}
                {/*
                  ── WHICH PATH THIS GARMENT'S PICTURE WILL TAKE ──

                  Two garments rendering at mean dE 7.62 and mean dE 41.76 look
                  identical on this screen otherwise, and the difference is
                  whether the colour in the picture is the colour anyone chose.
                  Measured across both scripts, 93.5% of garments are on the
                  word path — so this is the common case being marked, not an
                  exception.

                  NO NUMBER. A designer does not need dE; they need to know
                  which of the two they are looking at, and what to do about it.
                */}
                {g.render === undefined ? null : g.render.path === 'swatch' ? (
                  <span
                    className="record__path record__path--swatch"
                    data-testid="render-path" data-path="swatch"
                    title={g.render.hexFrom === 'representative'
                      ? `Rendered from ${g.render.hex ?? ''}, our standing reading of `
                        + `"${g.render.colourWord ?? ''}". Consistent, and ours — not a colour anyone picked.`
                      : `Rendered from ${g.render.hex ?? ''}, the colour picked for `
                        + `"${g.render.colourWord ?? ''}" on the palette.`}
                  >
                    <span
                      className="palette__chip"
                      style={{ background: g.render.hex ?? 'var(--inset)' }}
                      aria-hidden="true"
                    />
                    {/*
                      WHOSE COLOUR IT IS. `specified` means the writer named it
                      and nobody decided anything — the picture follows the
                      script. Saying "from the colour" for both would present
                      the writer's word as a design choice, which is the merge
                      the whole specified/chosen split exists to prevent.
                    */}
                    {g.render.colourFrom === 'specified'
                      ? "from the script's colour"
                      : 'from the colour'}
                  </span>
                ) : (
                  <span
                    className="record__path record__path--word"
                    data-testid="render-path" data-path="word"
                    title={g.render.reason === 'unresolvable-colour'
                      ? `We hold "${g.render.colourWord ?? ''}" but have no colour for it, so the picture will be asked for in words.`
                      : 'No colour chosen, so the picture will be asked for in words — which lands further from any particular colour.'}
                  >
                    {g.render.reason === 'unresolvable-colour'
                      ? 'named in words — no colour on file'
                      : 'named in words'}
                  </span>
                )}
              </td>
              <td data-testid="record-support">
                {/*
                  ACCEPTED DRAWS, AND THE WORD IS ON THE NUMBER.

                  There are two figures called `draws` on one costume and they
                  mean different things: this one is how many draws the
                  validator ACCEPTED, and the badge on the budget row is how
                  many were ASKED. Measured: every look asks 5; accepted runs
                  1 to 5. So "1 of 4 draws" sat beside "refused 1 of 5" on the
                  same screen, both correct, describing different denominators.

                  Naming the denominator costs one word and removes the only
                  reading under which they contradict each other.
                */}
                {g.support == null || g.draws == null ? (
                  <span className="summary__unset">asked once</span>
                ) : `${g.support} of ${g.draws} accepted draws`}
              </td>
              {/*
                THE NOTE, out of the name and in its own column.

                `cigarette (prop)` used to be a garment called "cigarette
                (prop)". The parenthetical was metadata inside a name, and the
                whole-costume plate rendered it literally. Nothing here
                classifies it — whether a prop belongs in wardrobe is a
                breakdown convention with production-specific boundaries.
              */}
              <td data-testid="record-note">
                {g.note === undefined || g.note === null || g.note === '' ? (
                  <span className="summary__unset">—</span>
                ) : g.note}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </section>
  );
}
