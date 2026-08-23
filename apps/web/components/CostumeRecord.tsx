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

import type { CostumeView } from '../lib/api';

/** The parser's own layer order, base outwards. Not a judgement. */
const LAYER_ORDER = ['base', 'mid', 'outer', 'accessory', 'footwear', 'headwear', 'unspecified'];

function layerRank(layer: string | undefined): number {
  const i = LAYER_ORDER.indexOf(layer ?? 'unspecified');
  return i === -1 ? LAYER_ORDER.length : i;
}

export function CostumeRecord({ costume }: { costume: CostumeView }): React.ReactElement | null {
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

      <table className="budget__table" data-testid="record-table">
        <thead>
          <tr>
            <th>Garment</th><th>Layer</th><th>The script specified</th>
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
    </section>
  );
}
