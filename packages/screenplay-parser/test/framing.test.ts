/**
 * ON CAMERA, OFF-SCREEN, OR A VOICE — from the scene's own cues.
 *
 * `physicallyPresent` says whether a character needs a costume in a scene, and
 * (O.S.) rightly says yes. It never said whether the character is SEEN, and a
 * screen that printed "on camera" for every present character put a voice from
 * down the corridor in shot. `characterFraming` reads the cues for that.
 *
 * Every number comes from the parser run inside this test.
 */
import { describe, expect, it } from 'vitest';

import { characterFraming, cueFraming, type Framing, type SpeechLine } from '../src/speech.js';
import { loadFixtures, runFixture } from './corpus-runner.js';

describe('one cue', () => {
  it('reads a voice-over as a voice, an off-screen or off-camera cue as off-screen, and a bare cue as seen', () => {
    expect(cueFraming('VESNA (V.O.)')).toBe('voice');
    expect(cueFraming('VESNA (FILTERED)')).toBe('voice');
    expect(cueFraming('VESNA (O.S.)')).toBe('off-screen');
    expect(cueFraming('VESNA (O.C.)')).toBe('off-screen');
    expect(cueFraming("VESNA (OS) (CONT'D)")).toBe('off-screen');
    expect(cueFraming("VESNA (CONT'D)")).toBe('on-camera');
    expect(cueFraming('VESNA')).toBe('on-camera');
  });

  it('lets a voice extension win over an off-screen one on the same cue, as extractCharacters does', () => {
    expect(cueFraming('VESNA (O.S.) (V.O.)')).toBe('voice');
  });
});

describe('one character in a scene', () => {
  const present = (extensions: string[], jointCues: string[] = []) => ({ cue: 'VESNA', physicallyPresent: true, extensions, jointCues });
  const cue = (text: string): SpeechLine => ({ type: 'character', text });

  it('is off-screen when every cue that is not a voice is (O.S.)', () => {
    const lines = [cue('VESNA (O.S.)'), { type: 'dialogue', text: 'Not yet.' }, cue('VESNA (O.S.)')];
    expect(characterFraming(lines, present(['O.S.']))).toBe('off-screen');
  });

  it('is on camera once a single cue is seen — the extensions union cannot tell these two apart', () => {
    expect(characterFraming([cue('VESNA (O.S.)'), cue('VESNA')], present(['O.S.']))).toBe('on-camera');
    expect(characterFraming([cue('VESNA'), cue('VESNA (O.S.)')], present(['O.S.']))).toBe('on-camera');
  });

  it('is off-screen when its only other cue is a voice-over', () => {
    expect(characterFraming([cue('VESNA (V.O.)'), cue('VESNA (O.S.)')], present(['V.O.', 'O.S.']))).toBe('off-screen');
  });

  it('is a voice exactly when the parser says it is not physically present', () => {
    expect(characterFraming([cue('VESNA (V.O.)')], { ...present(['V.O.']), physicallyPresent: false })).toBe('voice');
  });

  it("reads another character's cues as nobody's but theirs", () => {
    expect(characterFraming([cue('DRAGUTIN MILOSAVLJEVIC'), cue('VESNA (O.S.)')], present(['O.S.']))).toBe('off-screen');
  });

  it('reads a joint cue it was credited under', () => {
    const joint = present(['O.S.'], ['VESNA AND DRAGUTIN MILOSAVLJEVIC']);
    expect(characterFraming([cue('VESNA AND DRAGUTIN MILOSAVLJEVIC (O.S.)')], joint)).toBe('off-screen');
    expect(characterFraming([cue('VESNA AND DRAGUTIN MILOSAVLJEVIC (O.S.)'), cue('VESNA')], joint)).toBe('on-camera');
  });

  it('says unread — never a guess — when the lines hold none of its cues', () => {
    expect(characterFraming([], present(['O.S.']))).toBe('unread');
  });

  it('needs no lines at all when no cue was printed off-screen', () => {
    expect(characterFraming([], present([]))).toBe('on-camera');
  });
});

const fixtures = await loadFixtures();
const parseable = fixtures.filter((f) => f.expected.expectError === undefined);

const counts: Record<Framing, number> = { 'on-camera': 0, 'off-screen': 0, voice: 0, unread: 0 };

describe('characterFraming on every corpus script', () => {
  for (const fixture of parseable) {
    it(`${fixture.name}: every cast member framed from its own scene's lines, none unread`, async () => {
      const { result } = await runFixture(fixture);
      expect(result, `${fixture.name} did not parse`).not.toBeNull();
      if (result === null) return;
      for (const scene of result.scenes) {
        const lines = result.lines.slice(scene.lineStart, scene.lineEnd + 1);
        for (const c of scene.characters) {
          const framing = characterFraming(lines, { ...c, jointCues: c.jointCues ?? [] });
          const where = `${fixture.name} / ${scene.slug} / ${c.normalized}`;
          // The rule's own impossibilities, before anything is counted.
          if ((framing === 'voice') !== !c.physicallyPresent) {
            throw new Error(`impossible: ${where} framed ${framing} with physicallyPresent ${String(c.physicallyPresent)}`);
          }
          expect(framing, `${where}: its scene's lines hold its cues, so its framing is read`).not.toBe('unread');
          counts[framing] += 1;
        }
      }
    });
  }

  it('frames text-vo-os as printed: the corridor voice and the man out of frame are present and off-screen', async () => {
    const fixture = parseable.find((f) => f.name === 'text-vo-os');
    expect(fixture, 'the corpus holds text-vo-os').toBeDefined();
    if (fixture === undefined) return;
    const { result } = await runFixture(fixture);
    if (result === null) throw new Error('text-vo-os did not parse');
    const framed = result.scenes.map((scene) => Object.fromEntries(scene.characters.map((c) => [
      c.normalized,
      characterFraming(result.lines.slice(scene.lineStart, scene.lineEnd + 1), { ...c, jointCues: c.jointCues ?? [] }),
    ])));
    expect(framed[1]).toEqual({ DUBROV: 'off-screen', ALEXEI: 'on-camera', VIKTORIA: 'voice' });
    expect(framed[2]).toEqual({ VIKTORIA: 'on-camera', ALEXEI: 'voice', YEVGENI: 'off-screen' });
  });

  it('checked a real population, off-screen included', () => {
    expect(parseable.length).toBeGreaterThan(0);
    expect(counts['on-camera']).toBeGreaterThan(0);
    expect(counts['off-screen']).toBeGreaterThan(0);
    console.log(`[framing] ${parseable.length} fixtures: ${counts['on-camera']} on camera, ${counts['off-screen']} off-screen, ${counts.voice} voice, ${counts.unread} unread`);
  });
});
