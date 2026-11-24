/**
 * PREVIEW36'S SECTION HEAD (`.u-head`: design 5356–5357, the ochre rule under
 * the title at 6627) — the designer's pages as preview36, 23–24 November 2026.
 *
 * Under the page's own title, preview36 opens most screens with a second,
 * smaller heading: the screen's name in Fraunces with a short ochre rule under
 * it, one line saying what is here, and — at the right — the screen's one
 * action. This draws that, so every screen that has one draws it alike.
 *
 * An h2: the page title above it is the h1.
 */
export function SectionHead({ title, line, aside, testid, icon }: {
  title: React.ReactNode;
  /** A colour icon in a square before the title, where preview36 draws one (Discussion room's 💬). */
  icon?: React.ReactNode;
  /** One line under the title. */
  line?: React.ReactNode;
  /** The screen's action (or two), at the right. */
  aside?: React.ReactNode;
  testid?: string;
}): React.ReactElement {
  return (
    <div className={`pv-head${icon === undefined ? '' : ' pv-head--icon'}`} data-testid={testid}>
      {icon === undefined ? null : <span className="pv-head__icon" aria-hidden="true">{icon}</span>}
      <div className="pv-head__text">
        <h2 className="pv-head__title">{title}</h2>
        {line === undefined ? null : <p className="pv-head__line">{line}</p>}
      </div>
      {aside === undefined ? null : <div className="pv-head__aside">{aside}</div>}
    </div>
  );
}
