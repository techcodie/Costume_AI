/**
 * ONE MEASUREMENT, ONE WAY (Update 5, Prompt 15h): in the page's chosen unit,
 * to one decimal, in mono — `formatLength` (lib/sizes.ts) with the unit beside
 * it. A number not recorded says so rather than printing a zero.
 */
import { formatLength } from '../lib/sizes';

export function Measure({ cm, unit = 'cm' }: { cm: number | null; unit?: 'cm' | 'in' }): React.ReactElement {
  if (cm === null) return <span className="fact fact--none" data-testid="measure" data-cm="">not measured</span>;
  return <span className="fact fact--measure" data-testid="measure" data-cm={cm}>{formatLength(cm, unit)} {unit}</span>;
}
