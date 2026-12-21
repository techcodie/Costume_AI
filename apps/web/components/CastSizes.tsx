/**
 * SIZES — one per character, however many scenes: sir's 10 December sizes
 * area in the Costume workspace.
 *
 * His row lets a size be tapped in from XS to 10XL. Here a size is never typed
 * into this block: it is the character page's quick label, worked out from
 * the chest recorded on their measurements by a rule this block states
 * (lib/quick-size.ts). No chest, no size — "no measurements yet" — and each
 * name opens the character, where measurements are taken.
 */
import { hrefFor } from '../lib/entities';
import { QUICK_SIZE_RULE, type SizeRow } from '../lib/quick-size';

const WHY: Record<Exclude<SizeRow['state'], 'sized'>, string> = {
  unmeasured: 'no measurements yet',
  'no-chest': 'measured, no chest yet',
  'off-roster': 'no measurements yet',
};

export function CastSizes({ rows }: {
  /** Null when the cast or its measurements could not be read. */
  rows: readonly SizeRow[] | null;
}): React.ReactElement {
  const sized = rows === null ? 0 : rows.filter((r) => r.state === 'sized').length;
  return (
    <section className="costume-sizes" data-testid="cast-sizes" aria-labelledby="cast-sizes-title">
      <div className="costume-sizes__head">
        <h2 className="costume-sizes__title" id="cast-sizes-title">
          Sizes <span className="costume-sizes__sub">one per character, however many scenes</span>
        </h2>
        <a className="costume-sizes__link" href="/measurements" data-testid="cast-sizes-measure">Take measurements →</a>
      </div>
      {rows === null ? (
        <p className="costume-sizes__note" data-testid="cast-sizes-unread">
          The cast or its measurements could not be read, so which sizes are known is UNKNOWN — not none.
        </p>
      ) : rows.length === 0 ? (
        <p className="costume-sizes__note" data-testid="cast-sizes-none">Nobody speaks in this draft, so there is nobody to size.</p>
      ) : (
        <>
          <p className="costume-sizes__note" data-testid="cast-sizes-rule">
            {sized} of {rows.length} sized. A quick shirt size from the recorded chest — {QUICK_SIZE_RULE}.
            Suggested only; confirm at the fitting.
          </p>
          <ul className="costume-sizes__list">
            {rows.map((row) => (
              <li
                key={row.key}
                className="costume-sizes__row"
                data-testid="cast-size"
                data-key={row.key}
                data-state={row.state}
                data-size={row.size ?? ''}
              >
                {row.characterId !== null ? (
                  <a className="costume-sizes__name" href={hrefFor('character', row.characterId)}>{row.name}</a>
                ) : (
                  <span className="costume-sizes__name">{row.name}</span>
                )}
                {row.state === 'sized' ? (
                  <span className="costume-sizes__size" title={`Chest ${row.chestCm ?? ''} cm`}>
                    <b>{row.size}</b> <span className="costume-sizes__chest">chest {row.chestCm} cm</span>
                  </span>
                ) : (
                  <span className="costume-sizes__none">{WHY[row.state]}</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
