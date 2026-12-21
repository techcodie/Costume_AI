/**
 * "CONTINUE WHERE YOU LEFT OFF" — the last page visited, from browser storage
 * (`VisitRecorder`). Renders nothing until it has read storage, and nothing
 * at all when there is no visit to continue, so a first visit is not offered
 * a link back to nowhere.
 */
'use client';

import { useEffect, useState } from 'react';

import { NavIcon } from './NavIcon';
import { readLastVisit, type LastVisit } from './VisitRecorder';

export function ContinueCard(): React.ReactElement | null {
  const [visit, setVisit] = useState<LastVisit | null>(null);
  useEffect(() => { setVisit(readLastVisit()); }, []);
  if (visit === null) return null;
  return (
    <a className="home__continue" href={visit.path} data-testid="home-continue">
      <span className="home__continue-label">Continue where you left off</span>
      <span className="home__continue-title" title={visit.title}>{visit.title}</span>
      <NavIcon name="arrow" />
    </a>
  );
}
