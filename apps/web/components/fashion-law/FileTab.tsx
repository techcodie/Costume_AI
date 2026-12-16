'use client';

/** His File a design tab (#file-a-design): the filing dossier, step by step. The frame draws his heading; the rest is to come. */
import { W } from '../site/Words';
import { LawTabSection } from './LawTabSection';

export function FileTab({ active }: { active: boolean }): React.ReactElement {
  return (
    <LawTabSection tab="file" testId="fl-tab-file" active={active} needs="both" heading={
      <section className="fl-hero fl-sm">
        <p className="fl-eb"><W s="fashion-law.file">[File a design]</W></p>
        <h1><W s="fashion-law.file">Build your filing dossier.</W></h1>
      </section>
    } />
  );
}
