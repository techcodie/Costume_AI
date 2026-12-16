'use client';

/** His Law library tab (#library): pick a book, tag chapters, ask. The frame draws his heading; the rest is to come. */
import { W } from '../site/Words';
import { LawTabSection } from './LawTabSection';

export function LibraryTab({ active }: { active: boolean }): React.ReactElement {
  return (
    <LawTabSection tab="lib" testId="fl-tab-library" active={active} needs="both" heading={
      <div className="fl-hrow">
        <h1><W s="fashion-law.library">Ask the right source.</W></h1>
        <p><W s="fashion-law.library">Pick a book, tag chapters, then ask.</W></p>
      </div>
    } />
  );
}
