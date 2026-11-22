/**
 * THE FIT CARD (Update 5, Prompt 14f): one person's body on one card, the way
 * a workshop receives it. Body-simulation work requested by techcodie
 * (Update 5, Prompt 14).
 *
 * Header — production, character, actor (by name only), build. Figures —
 * front, side and back, from the same `drawBody` the Body view uses. Every
 * number in centimetres and inches, in mono, with "Not measured" where there is
 * none; the three sizes and the notes; and where the numbers came from.
 *
 * NO PHONE, NO EMAIL, NO ADDRESS. A performer's contact details stay inside
 * the organisation (0107's rule), so nothing here takes one: the props have no
 * field that could carry it.
 */
import type { BodyNumbers } from '../../lib/body-figure';
import {
  BODY_ROWS, bodyDrawing, buildLine, provenanceLines, type ChosenBuild, type Provenance,
} from '../../lib/body-view';
import { cmToIn } from '../../lib/units';
import { BodyFigure, BodyOutlineEmpty } from './BodyFigure';

const VIEWS = ['front', 'side', 'back'] as const;

const cmText = (v: number): string => String(Number(v.toFixed(1)));
const inText = (v: number): string => cmToIn(v).toFixed(1);

export function FitCard({
  characterName, production, actor, numbers, chosen, sizes, notes, provenance, figures, footer, unitFirst = 'cm',
}: {
  characterName: string;
  production: string | null;
  /** The actor's name, never their contact details; null is "not cast". Left out
   * where the card does not know (a sent card records no casting), so the card
   * never says "not cast" about somebody who is. */
  actor?: string | null;
  numbers: BodyNumbers;
  chosen: ChosenBuild | null;
  sizes: { shirt: string | null; trouser: string | null; shoe: string | null };
  notes: string | null;
  provenance: Provenance;
  /** Three views on paper; on a screen card, the front alone or none. */
  figures: 'three' | 'front' | 'none';
  /** Lines under the provenance: "Printed …", "Sent …", "Updated …". */
  footer: readonly { key: string; text: string }[];
  /** Which unit leads; the other is always beside it. */
  unitFirst?: 'cm' | 'in';
}): React.ReactElement {
  const views = figures === 'three' ? VIEWS : figures === 'front' ? (['front'] as const) : [];
  return (
    <article className="bodyv__card" data-testid="fit-card" data-character={characterName}>
      <dl className="bodyv__card-head">
        {production === null ? null : <><dt>Production</dt><dd data-testid="fit-card-production">{production}</dd></>}
        <dt>Character</dt><dd data-testid="fit-card-character">{characterName}</dd>
        {actor === undefined ? null : <><dt>Actor</dt><dd data-testid="fit-card-actor">{actor ?? 'Not cast'}</dd></>}
        <dt>Build</dt>
        <dd data-testid="fit-card-build">{chosen === null ? 'No build chosen — no figure is drawn' : buildLine(chosen, 'character')}</dd>
      </dl>
      {views.length === 0 ? null : (
        <div className="bodyv__card-figures" data-testid="fit-card-figures">
          {views.map((view) => {
            const drawing = bodyDrawing(numbers, chosen, view);
            return (
              <figure key={view} className="bodyv__card-figure" data-view={view} data-state={drawing.state}>
                {drawing.state === 'drawn'
                  ? <BodyFigure body={drawing.body} unit="cm" size="full" />
                  : <BodyOutlineEmpty size="full" label={drawing.state === 'no-build' ? 'No build chosen' : 'Not measured'} />}
                <figcaption>{view[0]?.toUpperCase()}{view.slice(1)}</figcaption>
              </figure>
            );
          })}
        </div>
      )}
      <table className="bodyv__card-table" data-testid="fit-card-table">
        <thead>
          <tr><th scope="col">Measurement</th><th scope="col">{unitFirst}</th><th scope="col">{unitFirst === 'cm' ? 'in' : 'cm'}</th></tr>
        </thead>
        <tbody>
          {BODY_ROWS.map((row) => {
            const v = numbers[row.field];
            const has = typeof v === 'number';
            const weight = row.kind === 'weight';
            const first = !has ? null : weight ? `${cmText(v)} kg` : unitFirst === 'cm' ? cmText(v) : inText(v);
            const second = !has || weight ? null : unitFirst === 'cm' ? inText(v) : cmText(v);
            return (
              <tr key={row.field} data-testid={`fit-card-row-${row.field}`} data-cm={has ? v.toFixed(1) : ''}>
                <th scope="row">{row.label}</th>
                {has ? (
                  <>
                    <td className="bodyv__card-figure-text">{first}</td>
                    <td className="bodyv__card-figure-text">{second ?? '—'}</td>
                  </>
                ) : (
                  <td colSpan={2} className="bodyv__card-unmeasured">Not measured</td>
                )}
              </tr>
            );
          })}
          {([['shirtSize', 'Shirt size', sizes.shirt], ['trouserSize', 'Trouser size', sizes.trouser], ['shoeSize', 'Shoe size', sizes.shoe]] as const)
            .map(([field, label, value]) => (
              <tr key={field} data-testid={`fit-card-row-${field}`}>
                <th scope="row">{label}</th>
                {value === null
                  ? <td colSpan={2} className="bodyv__card-unmeasured">Not recorded</td>
                  : <td colSpan={2} className="bodyv__card-figure-text">{value}</td>}
              </tr>
            ))}
        </tbody>
      </table>
      <p className="bodyv__card-notes" data-testid="fit-card-notes"><b>Notes</b> {notes ?? 'None.'}</p>
      <footer className="bodyv__card-foot">
        {provenanceLines(provenance).map((line) => <p key={line} data-testid="fit-card-provenance">{line}</p>)}
        {footer.map((f) => <p key={f.key} data-testid={`fit-card-${f.key}`}>{f.text}</p>)}
      </footer>
    </article>
  );
}
