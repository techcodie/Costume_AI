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
function ChoiceEditor({
  scriptId, costumeKey, item, chosen, palette, onSaved,
}: {
  scriptId: string;
  costumeKey: string;
  item: string;
  chosen: { kind: string; word: string }[];
  palette: Choosable[] | null;
  onSaved: () => void;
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
      setOpen(false);
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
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
        <button
          type="button" className="scene-card__action"
          onClick={() => setOpen(false)}
        >
          cancel
        </button>
      </div>
    </div>
  );
}

export function CostumeRecord({
  costume, scriptId, palette, onChoiceSaved,
}: {
  costume: CostumeView;
  scriptId: string;
  /** The production's colours. Null renders the editor as unavailable. */
  palette: Choosable[] | null;
  onChoiceSaved: () => void;
}): React.ReactElement | null {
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
                  />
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
