/**
 * THE MEASUREMENT SPECIFICATION'S SCENE PICKER (lib/spec-scene-options.ts).
 *
 * The listing is the edited breakdown, so it holds merged (`m:`) and added
 * (`a:`) scenes, and the specification route can only link a parsed scene by
 * its row uuid. A merged or added scene must therefore be shown and NOT be
 * choosable, said in words; a parsed scene must stay choosable. Names are the
 * anonymised corpus's.
 */
import { describe, expect, it } from 'vitest';

import { specSceneOptions } from '../lib/spec-scene-options';

const PARSED = { id: '11111111-1111-4111-8111-111111111111', slug: 'INT. WAR ROOM - NIGHT' };
const MERGED = { id: 'm:0123456789abcdef', slug: 'EXT. HARBOUR - DAY' };
const ADDED = { id: 'a:7', slug: 'INT. VESNA\'S FLAT - NIGHT' };

describe('specSceneOptions', () => {
  it('keeps a parsed scene choosable, as its slug', () => {
    expect(specSceneOptions([PARSED])).toEqual([{ id: PARSED.id, label: PARSED.slug, linkable: true }]);
  });

  it('offers merged and added scenes as not linkable, and says why', () => {
    const options = specSceneOptions([PARSED, MERGED, ADDED]);
    expect(options).toHaveLength(3);
    expect(options.filter((o) => !o.linkable).map((o) => o.id)).toEqual([MERGED.id, ADDED.id]);
    expect(options.find((o) => o.id === MERGED.id)?.label)
      .toBe('EXT. HARBOUR - DAY (merged by hand: cannot be linked yet)');
    expect(options.find((o) => o.id === ADDED.id)?.label)
      .toBe("INT. VESNA'S FLAT - NIGHT (added by hand: cannot be linked yet)");
  });
});
