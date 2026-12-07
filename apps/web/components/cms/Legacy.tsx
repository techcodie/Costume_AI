/**
 * An older console screen, shown inside one of sir's cards until his own page
 * replaces it (docs/cms.md keeps the list). It is working code; only the frame
 * around it is his.
 */
import type { ReactNode } from 'react';

import { cx } from './format';

export function Legacy({ children }: { children: ReactNode }): React.ReactElement {
  return <div className={cx('card')} data-card data-legacy="true" style={{ marginBottom: 14 }}>{children}</div>;
}
