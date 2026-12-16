'use client';

/** His Protect and enforce tab (#protect): the right protection, the filing roadmap, and what to do when copied. The frame draws his heading; the rest is to come. */
import { W } from '../site/Words';
import { LawTabSection } from './LawTabSection';

export function ProtectTab({ active }: { active: boolean }): React.ReactElement {
  return (
    <LawTabSection tab="protect" testId="fl-tab-protect" active={active} needs="both" heading={
      <section className="fl-hero fl-sm">
        <p className="fl-eb"><W s="fashion-law.protect">[Protect and enforce]</W></p>
        <h1><W s="fashion-law.protect">Know your rights. Act in order.</W></h1>
      </section>
    } />
  );
}
