/**
 * HIS "FILL SAMPLE NAMES", AND ITS REAL-VIDEO SIBLING (lib/video-analysis.ts nameFromLabel, namesToFill).
 *
 * A label that is a name is written as one; a label that names nobody is left for a person; a name a person typed
 * is never written over; sample names go only where there is none, each used once. Names here are the anonymised
 * corpus's and his own made-up list.
 */
import { describe, expect, it } from 'vitest';

import { VA_SAMPLE_NAMES, nameFromLabel, namesToFill } from '../lib/video-analysis';

describe('nameFromLabel', () => {
  it('writes a label that is a name as a name', () => {
    expect(nameFromLabel('VESNA')).toBe('Vesna');
    expect(nameFromLabel('DRAGUTIN MILOSAVLJEVIC')).toBe('Dragutin Milosavljevic');
    expect(nameFromLabel("MRS. O'HARA")).toBe("Mrs. O'Hara");
    expect(nameFromLabel('ANNA-MARIA')).toBe('Anna-Maria');
    expect(nameFromLabel('  VESNA   PETROVA ')).toBe('Vesna Petrova');
  });

  it('leaves a label that names nobody', () => {
    for (const label of ['SPEAKER 2', 'Speaker 1', 'S1', 'SPK', 'VOICE', 'UNKNOWN', 'Interviewer', '2', '—', '']) {
      expect(nameFromLabel(label), label).toBeNull();
    }
  });

  it('has nothing to fill for a label already written as its own name', () => {
    expect(nameFromLabel('Vesna')).toBeNull();
  });
});

describe('namesToFill', () => {
  const labels = ['VESNA', 'SPEAKER 2', 'DRAGUTIN MILOSAVLJEVIC'];

  it('from the labels: each label that is a name, never over a typed one', () => {
    expect(namesToFill(labels, [], 'labels')).toEqual([
      { label: 'VESNA', name: 'Vesna' },
      { label: 'DRAGUTIN MILOSAVLJEVIC', name: 'Dragutin Milosavljevic' },
    ]);
    expect(namesToFill(labels, [{ label: 'VESNA', name: 'Vesna Petrova' }], 'labels')).toEqual([
      { label: 'DRAGUTIN MILOSAVLJEVIC', name: 'Dragutin Milosavljevic' },
    ]);
  });

  it('a name cleared to blank is open again', () => {
    expect(namesToFill(['VESNA'], [{ label: 'VESNA', name: '' }], 'labels')).toEqual([{ label: 'VESNA', name: 'Vesna' }]);
  });

  it('sample names: one each where there is none, never one already used', () => {
    const first = VA_SAMPLE_NAMES[0];
    const second = VA_SAMPLE_NAMES[1];
    const third = VA_SAMPLE_NAMES[2];
    expect(namesToFill(labels, [], 'sample')).toEqual([
      { label: 'VESNA', name: first }, { label: 'SPEAKER 2', name: second }, { label: 'DRAGUTIN MILOSAVLJEVIC', name: third },
    ]);
    // A typed name stays, and a sample name somebody already kept is not given twice.
    expect(namesToFill(labels, [{ label: 'VESNA', name: 'Vesna Petrova' }, { label: 'DRAGUTIN MILOSAVLJEVIC', name: first }], 'sample'))
      .toEqual([{ label: 'SPEAKER 2', name: second }]);
  });

  it('sample names run out after his thirty, and the rest are left', () => {
    const many = Array.from({ length: 32 }, (_v, i) => `SPEAKER ${i + 1}`);
    const filled = namesToFill(many, [], 'sample');
    expect(filled).toHaveLength(VA_SAMPLE_NAMES.length);
    expect(new Set(filled.map((n) => n.name)).size).toBe(VA_SAMPLE_NAMES.length);
  });
});
