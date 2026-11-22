/**
 * "Retry" for one panel whose read failed (Update 5, Prompt 15j): re-renders
 * the page's server parts, so only what failed is read again, and nothing the
 * person typed elsewhere on the page is lost.
 */
'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

export function PanelRetry({ label = 'Retry' }: { label?: string }): React.ReactElement {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="button button--ghost button--sm" data-testid="panel-retry" disabled={pending}
      onClick={() => start(() => router.refresh())}>
      {pending ? 'Reading…' : label}
    </button>
  );
}
