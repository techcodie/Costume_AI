/**
 * PREVIEW36'S WORKSPACE TITLE HEAD — the head of the designer's workspace
 * screens (`.dw-screen`: Courier Partners, Inventory, Patterns, Clients,
 * Vendors; the Tailor Network's toolbar): the screen's title in Fraunces with,
 * where preview36 draws one, a count in a small pill beside it; one `p.mini`
 * line under it; and the screen's actions at the right.
 *
 * It is the smaller sibling of SectionHead (`.u-head`, 24px with the ochre
 * rule): preview36 uses both, screen by screen, and this draws the one these
 * screens have. An h2: the page title above it is the h1.
 *
 * The count is a figure read from saved rows, passed already worded
 * ("11 items"); absent or null, no pill — never a 0 that was not read.
 *
 * WITHOUT A TITLE where the screen's name is the page's own (the client, 20
 * December 2026: a page names itself once). The count, the line and the
 * actions stay, because they say something the page's title does not.
 */
export function TitleHead({ title, count, line, aside, testid, size = 'md' }: {
  /** Left out where it would repeat the page's own title: the count, line and actions are drawn alone. */
  title?: React.ReactNode;
  count?: string | null;
  line?: React.ReactNode;
  aside?: React.ReactNode;
  testid?: string;
  /** `lg` is the Tailor Network toolbar's 22px title; the workspace screens' is 20px. */
  size?: 'md' | 'lg';
}): React.ReactElement {
  const pill = count === undefined || count === null ? null
    : <span className="pvt__pill" data-testid={testid === undefined ? undefined : `${testid}-count`}>{count}</span>;
  return (
    <div className={`pvt${size === 'lg' ? ' pvt--lg' : ''}`} data-testid={testid}>
      <div className="pvt__text">
        {title === undefined ? pill : (
          <h2 className="pvt__title">
            {title}
            {pill}
          </h2>
        )}
        {line === undefined ? null : <p className="pvt__line">{line}</p>}
      </div>
      {aside === undefined ? null : <div className="pvt__aside">{aside}</div>}
    </div>
  );
}
