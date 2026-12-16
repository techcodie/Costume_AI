'use client';

/**
 * One of his five tabs, as the frame draws it: his page width (fl-wrap), a section named after the tab, and the
 * reads the tab needs (LawGate). Hidden, not removed, while another tab is open, so what was typed in it stays.
 */
import { LAW_TAB_LIST, type LawTab } from '../../lib/fashion-law/tabs';
import { useWordOf } from '../site/Words';
import { LawGate } from './LawProvider';

export function LawTabSection({ tab, testId, active, needs, heading, children }: {
  tab: LawTab; testId: string; active: boolean; needs: 'library' | 'state' | 'both'; heading: React.ReactNode; children?: React.ReactNode;
}): React.ReactElement {
  const word = useWordOf();
  const entry = LAW_TAB_LIST.find((t) => t.key === tab);
  if (entry === undefined) throw new Error(`no such law library tab: ${tab}`);
  return (
    <div className="fl-wrap" hidden={!active}>
      <section data-testid={testId} aria-label={word('fashion-law.tabs', entry.name)}>
        {heading}
        <LawGate needs={needs}>{children}</LawGate>
      </section>
    </div>
  );
}
