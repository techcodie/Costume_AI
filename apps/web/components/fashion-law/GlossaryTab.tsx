'use client';

/** His Glossary tab (#glossary): the terms, each opening the chapter behind it. The frame draws his heading; the rest is to come. */
import { W } from '../site/Words';
import { LawTabSection } from './LawTabSection';

export function GlossaryTab({ active }: { active: boolean }): React.ReactElement {
  return (
    <LawTabSection tab="gloss" testId="fl-tab-glossary" active={active} needs="library" heading={
      <section className="fl-hero fl-sm">
        <p className="fl-eb"><W s="fashion-law.glossary">[Glossary]</W></p>
        <h1><W s="fashion-law.glossary">Copyright and design, in plain words.</W></h1>
      </section>
    } />
  );
}
