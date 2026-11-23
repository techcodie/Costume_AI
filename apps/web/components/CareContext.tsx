'use client';

/**
 * THE CARE DETAILS, READ ONCE PER PAGE — Update 5, Prompt 12.
 *
 * PageShell reads `GET /v1/care` on the server beside its other reads and
 * provides the answer here; the care strip, its popover and the sidebar's
 * care button and line read it with `useCare()`. One read, so the strip and
 * the sidebar can never show two different addresses.
 */
import { createContext, useContext } from 'react';

import type { CareState } from '../lib/care';

const CareContext = createContext<CareState>({ status: 'off' });

export function CareProvider({ value, children }: { value: CareState; children: React.ReactNode }): React.ReactElement {
  return <CareContext.Provider value={value}>{children}</CareContext.Provider>;
}

export function useCare(): CareState {
  return useContext(CareContext);
}
