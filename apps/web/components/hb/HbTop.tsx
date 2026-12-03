/**
 * His module bar, from "Production Houses, Budget & Size Universe" (2 December
 * 2026): Production houses · Budgeting · Size Universe, the current one filled.
 *
 * His logo and his "Sample data · all figures are estimates" note are not
 * drawn: the frame around the page carries the brand, and nothing on these
 * pages is sample data.
 */
import Link from 'next/link';

export type HbModule = 'houses' | 'budget' | 'size';

const MODS: readonly [HbModule, string, string][] = [
  ['houses', 'Production houses', '/houses'],
  ['budget', 'Budgeting', '/budget'],
  ['size', 'Size Universe', '/size-universe'],
];

export function HbTop({ mod }: { mod: HbModule }): React.ReactElement {
  return (
    <div className="hb-top">
      <div className="hb-in2">
        <nav className="hb-mods" aria-label="Houses, budget and sizes">
          {MODS.map(([k, label, href]) => (
            <Link key={k} href={href} className={`hb-mod hb-a${mod === k ? ' hb-on' : ''}`} aria-current={mod === k ? 'page' : undefined}
              data-testid={`hb-mod-${k}`}>{label}</Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
