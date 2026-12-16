'use client';

/** His Saved tab (#saved): the answers kept and the matters put aside. The frame draws his heading; the rest is to come. */
import { W } from '../site/Words';
import { LawTabSection } from './LawTabSection';

export function SavedTab({ active }: { active: boolean }): React.ReactElement {
  return (
    <LawTabSection tab="saved" testId="fl-tab-saved" active={active} needs="both" heading={
      <section className="fl-hero fl-sm">
        <p className="fl-eb"><W s="fashion-law.saved">[Saved]</W></p>
        <h1><W s="fashion-law.saved">Your answers and matters.</W></h1>
      </section>
    } />
  );
}
