/**
 * `attributeSpeech` IS HELD TO `extractCharacters`, ON EVERY CORPUS SCRIPT.
 *
 * The web app highlights one character's lines in the script. The cast list
 * beside it carries the parser's own count of those lines. If the two came
 * from different rules, a reader would be shown nine highlighted lines under a
 * heading that says eleven — and neither number would say which one is wrong.
 *
 * So the per-line rule is checked against the per-scene totals, scene by
 * scene, over the whole corpus, in two views of each scene:
 *
 *   - RAW: the scene's ClassifiedLines exactly as `extractCharacters` sees them
 *   - STORED: the same lines after the API's persist filter, which drops the
 *     slugline, page furniture and blank lines — this is what the browser has
 *
 * and in each view: the dialogue attributed to each character equals that
 * character's `lineCount`, and the cues found equal the scene's cast.
 *
 * Every number comes from the parser run inside this test. Nothing here is a
 * remembered figure.
 */
import { describe, expect, it } from 'vitest';

import { attributeSpeech, cueIdentity, cueName, type SpeechLine } from '../src/speech.js';
import type { ClassifiedLine } from '../src/types.js';
import { loadFixtures, runFixture } from './corpus-runner.js';

/**
 * What `apps/api/src/persist.ts` stores as `body_elements`: its filter, and its
 * fields. The dual-dialogue block travels as `dual`, not `dualGroupId`, and
 * only on dual lines — so this view is the one the browser attributes from.
 */
function asStored(lines: readonly ClassifiedLine[]): SpeechLine[] {
  return lines
    .filter((l) => l.type !== 'slugline' && l.type !== 'page_furniture' && l.text.trim() !== '')
    .map((l) => ({
      type: l.type,
      text: l.text,
      ...(l.dualGroupId !== null && l.column !== null ? { column: l.column, dual: l.dualGroupId } : {}),
    }));
}

/**
 * Dialogue lines per speaker, every cue present even at zero.
 *
 * THE RULE'S OWN IMPOSSIBILITIES ARE ASSERTED HERE, before anything is
 * compared. `attributeSpeech` gives a speaker only to a cue, a parenthetical or
 * dialogue, and only a name a cue in the same lines resolved to. A row outside
 * that is not a disagreement with the roster — it means this measurement is
 * reading something other than the rule, and the table below would be noise.
 */
function tally(lines: readonly SpeechLine[]): { cues: string[]; dialogue: Map<string, number> } {
  const speakers = attributeSpeech(lines);
  const cues = new Set<string>();
  for (const line of lines) {
    if (line.type !== 'character') continue;
    const who = cueIdentity(line.text);
    if (who !== null) cues.add(who);
  }
  const dialogue = new Map<string, number>([...cues].map((c) => [c, 0]));
  lines.forEach((line, i) => {
    const who = speakers[i] ?? null;
    if (who === null) return;
    if (line.type !== 'character' && line.type !== 'dialogue' && line.type !== 'parenthetical') {
      throw new Error(`impossible: a ${line.type} line was given a speaker (${who})`);
    }
    if (!cues.has(who)) {
      throw new Error(`impossible: a line was given to ${who}, who has no cue in these lines`);
    }
    if (line.type === 'dialogue') dialogue.set(who, (dialogue.get(who) ?? 0) + 1);
  });
  return { cues: [...cues].sort(), dialogue };
}

describe('the rule, on lines a reader can check by eye', () => {
  const lines: SpeechLine[] = [
    { type: 'action', text: 'VESNA crosses to the window.' },
    { type: 'character', text: "VESNA (CONT'D)" },
    { type: 'parenthetical', text: '(quietly)' },
    { type: 'dialogue', text: 'Not yet.' },
    { type: 'action', text: 'A long pause.' },
    { type: 'dialogue', text: 'Not tonight.' },
    { type: 'character', text: 'DRAGUTIN MILOSAVLJEVIC (V.O.)' },
    { type: 'dialogue', text: 'Then when.' },
    { type: 'super', text: 'NOVEMBER 3, 1991' },
    { type: 'transition', text: 'CUT TO:' },
  ];

  it('gives the cue, its parenthetical and its dialogue to the speaker, and nothing else', () => {
    expect(attributeSpeech(lines)).toEqual([
      null,
      'VESNA', 'VESNA', 'VESNA',
      null,
      // Speech runs to the NEXT CUE, as extractCharacters counts it — an
      // action line between two speeches does not hand the second to nobody.
      'VESNA',
      'DRAGUTIN MILOSAVLJEVIC', 'DRAGUTIN MILOSAVLJEVIC',
      // On-screen text is nobody's line, even under a cue.
      null,
      null,
    ]);
  });

  it('resolves a cue to the roster key: extensions dropped, punctuation folded', () => {
    expect(cueIdentity("VESNA (V.O.) (CONT'D)")).toBe('VESNA');
    expect(cueIdentity('DR. VESNA')).toBe(cueIdentity('DR VESNA'));
    expect(cueIdentity('(V.O.)')).toBeNull();
  });

  it('names a cue as printed, extensions dropped and nothing else changed', () => {
    expect(cueName("DR. VESNA (V.O.) (CONT'D)")).toBe('DR. VESNA');
    expect(cueName('(V.O.)')).toBe('');
  });

  it('ends a speech at a slugline, and credits a nameless cue to nobody', () => {
    expect(attributeSpeech([
      { type: 'character', text: 'VESNA' },
      { type: 'slugline', text: 'INT. HALL - NIGHT' },
      { type: 'dialogue', text: 'Orphaned.' },
      { type: 'character', text: '(O.S.)' },
      { type: 'dialogue', text: 'Nobody.' },
    ])).toEqual(['VESNA', null, null, null, null]);
  });
});

const fixtures = await loadFixtures();
/*
 * A fixture that is SUPPOSED to fail to parse has no lines to attribute. It is
 * excluded by name and the exclusion is printed with its count — a run that
 * checked fewer scripts than the corpus holds says so.
 */
const parseable = fixtures.filter((f) => f.expected.expectError === undefined);
const excluded = fixtures.filter((f) => f.expected.expectError !== undefined).map((f) => f.name);

let scenesChecked = 0;
let dialogueChecked = 0;

describe('attributeSpeech agrees with extractCharacters on every corpus script', () => {
  for (const fixture of parseable) {
    it(`${fixture.name}: per scene, attributed dialogue equals lineCount, raw and stored`, async () => {
      const { result } = await runFixture(fixture);
      expect(result, `${fixture.name} did not parse`).not.toBeNull();
      if (result === null) return;

      for (const scene of result.scenes) {
        const raw = result.lines.slice(scene.lineStart, scene.lineEnd + 1);
        const want = new Map(scene.characters.map((c) => [c.normalized, c.lineCount]));
        const cast = [...want.keys()].sort();
        /*
         * A JOINT CUE THE PARSER SPLIT (`creditJointCues`) keeps its lines
         * under its own identity, which is not a cast member — the contract
         * written on attributeSpeech and SceneCharacter.lineCount: a line
         * spoken together counts to neither name, and each name carries the
         * printed cue in `jointCues`. So such a cue is a cue found in the
         * lines without being in the cast, and a name it credits may be in the
         * cast without a cue of its own. Both are accounted for here and
         * nowhere else; with no split joint cue in the scene the two
         * assertions below are exactly "cues found = cast" and "lines per
         * speaker = lineCount".
         */
        const jointIds = new Set<string>();
        for (const c of scene.characters) {
          for (const j of c.jointCues ?? []) {
            const id = cueIdentity(j);
            if (id !== null) jointIds.add(id);
          }
        }

        for (const [view, lines] of [['raw', raw], ['stored', asStored(raw)]] as const) {
          const got = tally(lines);
          const where = `${fixture.name} / ${scene.slug} (${view})`;
          const creditedOnlyJointly = cast.filter((name) => !got.cues.includes(name));
          for (const name of creditedOnlyJointly) {
            const entry = scene.characters.find((c) => c.normalized === name);
            expect(entry?.jointCues?.length ?? 0, `${where}: ${name} is in the cast with no cue in the scene`)
              .toBeGreaterThan(0);
          }
          const cues = [...cast.filter((name) => !creditedOnlyJointly.includes(name)), ...jointIds].sort();
          expect(got.cues, `${where}: cues found vs the scene's cast`).toEqual(cues);
          expect(
            Object.fromEntries(cast.map((name) => [name, got.dialogue.get(name) ?? 0])),
            `${where}: dialogue per speaker`,
          ).toEqual(Object.fromEntries(want));
        }
        scenesChecked += 1;
        dialogueChecked += [...want.values()].reduce((a, b) => a + b, 0);
      }
    });
  }

  it('checked a real population, and says what it left out', () => {
    // A green run over zero scenes would be the vacuous pass this repo bans.
    expect(parseable.length).toBeGreaterThan(0);
    expect(scenesChecked).toBeGreaterThan(0);
    expect(dialogueChecked).toBeGreaterThan(0);
    console.log(
      `[speech] ${parseable.length} fixtures, ${scenesChecked} scenes, `
      + `${dialogueChecked} dialogue lines attributed and matched; `
      + `${excluded.length} fixture(s) expect a parse error and have no lines`
      + `${excluded.length > 0 ? `: ${excluded.join(', ')}` : ''}`,
    );
  });
});
