/**
 * THE TRANSCRIPTION PRICE TABLE, AND THE MODEL'S END (Update 5, Prompt 10d).
 *
 * Guarded like the other price tables: a date it was read on, and a red build
 * when it is ninety days old. And one guard the others do not need: the only
 * model that returns segment timestamps (`whisper-1`) has a published shutdown
 * date, 2027-02-26. A month before it, this fails — saying to move to a model
 * that returns segments — rather than the job failing on the day.
 */
import { describe, expect, it } from 'vitest';

import {
  MODEL_SHUTS_DOWN, SEGMENT_MODELS, TRANSCRIBE_PRICES, TRANSCRIBE_PRICES_VERIFIED_AT, TRANSCRIBE_PRICE_STALE_AFTER_DAYS,
  transcriptionCostUsd,
} from '../src/transcription/price.js';

const DAY = 86_400_000;

describe('the transcription price table', () => {
  it('has not gone stale', () => {
    const verified = new Date(TRANSCRIBE_PRICES_VERIFIED_AT).getTime();
    expect(Number.isNaN(verified)).toBe(false);
    const age = (Date.now() - verified) / DAY;
    expect(age, `transcription prices were read ${Math.round(age)} days ago: re-read https://developers.openai.com/api/docs/pricing and move TRANSCRIBE_PRICES_VERIFIED_AT`)
      .toBeLessThan(TRANSCRIBE_PRICE_STALE_AFTER_DAYS);
  });

  it('prices every model it accepts, at the published rate, and an unknown one as UNKNOWN', () => {
    for (const model of SEGMENT_MODELS) expect(TRANSCRIBE_PRICES[model].perMinuteUsd).toBeGreaterThan(0);
    expect(transcriptionCostUsd('whisper-1', 60)).toBeCloseTo(0.006, 10);
    expect(transcriptionCostUsd('whisper-1', 90)).toBeCloseTo(0.009, 10);
    expect(transcriptionCostUsd('gpt-4o-transcribe', 60)).toBeNull();
  });

  it('turns red a month before an accepted model shuts down', () => {
    for (const model of SEGMENT_MODELS) {
      const ends = new Date(`${MODEL_SHUTS_DOWN[model]}T00:00:00Z`).getTime();
      expect(Number.isNaN(ends)).toBe(false);
      expect(Date.now(), `${model} shuts down on ${MODEL_SHUTS_DOWN[model]}: move TRANSCRIBE_MODEL to a model that returns segment timestamps (read the speech-to-text guide), and SEGMENT_MODELS with it`)
        .toBeLessThan(ends - 30 * DAY);
    }
  });
});
