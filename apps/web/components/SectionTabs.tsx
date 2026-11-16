/**
 * A PAGE'S TABS, AS THE DESIGN DRAWS THEM (preview25 `.tp-tabs`, `.pw-tabs`):
 * one rounded bar, each tab a link, the current one filled Prussian, a count
 * beside a tab only when one was read.
 *
 * LINKS, NOT CLIENT TABS. Each tab is its own page with its own URL, so it can
 * be sent, reloaded and printed — the rule every tab strip here follows.
 *
 * Used where a page left the sidebar for its parent's tabs (Characters · Cast
 * & Mood), and by the Tailor Network's screens.
 */
import Link from 'next/link';

export interface SectionTab {
  key: string;
  label: string;
  href: string;
  /** Null or absent: no count shown, never a 0 that was not read. */
  count?: number | null;
  disabled?: boolean;
}

export function SectionTabs({ tabs, active, label, testid = 'section-tab', variant = 'page' }: {
  tabs: readonly SectionTab[];
  active: string;
  /** The accessible name of the strip. */
  label: string;
  /** Each tab is `${testid}-${key}`. */
  testid?: string;
  /** `profile` is the tailor profile's denser bar (preview25 `.tp-tabs`). */
  variant?: 'page' | 'profile';
}): React.ReactElement {
  return (
    <nav className={`ptabs${variant === 'profile' ? ' ptabs--profile' : ''}`} aria-label={label}>
      {tabs.map((t) => {
        const current = t.key === active;
        const count = t.count === undefined || t.count === null ? null : (
          <span className="ptabs__count" data-testid={`${testid}-${t.key}-count`}>{t.count}</span>
        );
        if (t.disabled === true) {
          return (
            <span key={t.key} className="ptabs__tab is-disabled" aria-disabled="true" data-testid={`${testid}-${t.key}`}>
              {t.label}
            </span>
          );
        }
        return (
          <Link
            key={t.key}
            href={t.href}
            className={`ptabs__tab${current ? ' is-current' : ''}`}
            aria-current={current ? 'page' : undefined}
            data-testid={`${testid}-${t.key}`}
          >
            {t.label}{count}
          </Link>
        );
      })}
    </nav>
  );
}
