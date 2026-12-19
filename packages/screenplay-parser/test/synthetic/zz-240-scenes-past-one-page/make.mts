/**
 * Build zz: 240 short scenes in one file, more than one page of the scene
 * listing (the API answers 200 at a time). The screen walk then crosses that
 * page on the upload's own load, on a reload, and scene by scene, with our
 * `#n` labels running past #200.
 *
 *   pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/zz-240-scenes-past-one-page/make.mts
 *
 * script.fountain and truth.json are written from the SAME authored list
 * below. Nothing here reads a written file back, and nothing calls the parser.
 * Deterministic: no clock and no randomness, so a rebuild is byte-identical.
 * Every name, place and line is invented.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ID = path.basename(HERE);

/** More than the listing's page of 200, and not a multiple of it. */
const SCENES = 240;

const PLACES = [
  'INT. KESAR TAILORING HOUSE - CUTTING ROOM',
  'EXT. HARBOUR ROAD',
  'INT. VOBIM FAMILY FLAT - KITCHEN',
  'INT. CITY BUS',
  'EXT. TEMPLE STEPS',
  'INT. TEXTILE MARKET - DYE STALL',
  'INT. POLICE CHOWKI',
  'EXT. ROOFTOP WATER TANK',
  'INT. COLLEGE CANTEEN',
  'EXT. RAILWAY OVERBRIDGE',
  'INT. WEDDING HALL - GREEN ROOM',
  'INT. HOSPITAL CORRIDOR',
] as const;
const TIMES = ['DAY', 'NIGHT', 'MORNING', 'EVENING'] as const;

/** The cast, each with what they wear: these scripts exist for a costume breakdown. */
const PEOPLE = [
  { name: 'ANJALI', wears: 'a rust cotton saree with a grey cardigan over it' },
  { name: 'TOBIAS', wears: 'a creased linen shirt, sleeves rolled to the elbow' },
  { name: 'VOBIM', wears: 'a school-blue salwar kameez and a red hairband' },
  { name: 'RUSTOM', wears: 'a white vest under an open checked shirt' },
  { name: 'IRA', wears: 'a black kurta with mirror-work at the cuffs' },
  { name: 'VUKUP', wears: 'a khaki uniform, the belt one notch too tight' },
  { name: 'NOOR', wears: 'a mustard dupatta pinned over a green suit' },
  { name: 'SAMEER', wears: 'a borrowed blazer two sizes too big' },
] as const;

const DOING = [
  'chalks a line across a length of blue silk',
  'counts coins into a steel tiffin',
  'folds a wet shirt over the back of a chair',
  'ties a thread around one finger so as not to forget',
  'holds a torn sleeve up to the light',
  'wipes dye off both hands with a rag',
  'pins a paper pattern to the wall',
] as const;

const SAID = [
  'The hem is still wet. Give it an hour.',
  'Then we pin it tonight, before anyone asks.',
  'Nobody wears blue to a wedding in this family.',
  'Bring the other button. The brass one.',
  'If it fits him, it fits the photograph.',
  'Leave the label in. We may need to return it.',
  'That is what you said last Tuesday.',
  'Fine. But I am not ironing it twice.',
  'Ask the dye stall. They owe us a favour.',
  'It is not torn. It was always like that.',
  'Wear the cardigan. It is cold on the bridge.',
] as const;

interface AuthoredScene {
  heading: string;
  /** What is printed under the heading, a line per entry; a cue is `{ cue, line }`. */
  body: (string | { cue: string; line: string })[];
  /** The speakers as the truth names them: every cue, extensions removed, in order of first cue. */
  speakers: string[];
}

function pick<T>(list: readonly T[], i: number): T {
  const v = list[((i % list.length) + list.length) % list.length];
  if (v === undefined) throw new Error(`no entry ${i} in a list of ${list.length}`);
  return v;
}

/**
 * Scene n of 240. Every ninth has nobody speaking; every fourth one speaker;
 * the rest two, and every eleventh of those hears the second as a voice-over
 * (cued `(V.O.)`, which the truth names without its extension).
 */
function scene(n: number): AuthoredScene {
  const heading = `${pick(PLACES, n - 1)} - ${pick(TIMES, Math.floor((n - 1) / 3))}`;
  const a = pick(PEOPLE, n - 1);
  const b = pick(PEOPLE, n + 2);
  const doing = pick(DOING, n);
  if (n % 9 === 0) {
    return { heading, body: [`Nobody here. A dress form by the window wears ${a.wears}, half pinned.`], speakers: [] };
  }
  const body: AuthoredScene['body'] = [`${a.name}, in ${a.wears}, ${doing}.`];
  body.push({ cue: a.name, line: pick(SAID, n) });
  if (n % 4 === 0) return { heading, body, speakers: [a.name] };
  const voice = n % 11 === 0;
  if (!voice) body.push(`${b.name} comes in, in ${b.wears}.`);
  body.push({ cue: voice ? `${b.name} (V.O.)` : b.name, line: pick(SAID, n + 5) });
  return { heading, body, speakers: [a.name, b.name] };
}

const scenes = Array.from({ length: SCENES }, (_, i) => scene(i + 1));

const fountain = [
  'Title: The Long Block',
  'Credit: written by',
  'Author: Synthetic Fixture ZZ',
  'Contact: invented for parser testing, not a real screenplay',
  '',
  'FADE IN:',
  '',
  ...scenes.flatMap((s) => [
    s.heading,
    '',
    ...s.body.flatMap((x) => (typeof x === 'string' ? [x, ''] : [x.cue, x.line, ''])),
  ]),
].join('\n');

const characters: string[] = [];
for (const s of scenes) for (const p of s.speakers) if (!characters.includes(p)) characters.push(p);

const truth = {
  id: ID,
  kind: 'long serial block, 240 short scenes in one file: past the scene listing\'s 200-scene page',
  screenplay: true,
  formats: ['fountain'],
  notes: 'No traps on purpose. Its one property is volume: more scenes than one page of the listing, so the '
    + 'screen walk crosses the page (upload, reload, and scene by scene with #n labels past #200). Headings repeat '
    + '(12 places, 4 times of day), every ninth scene has nobody speaking, every eleventh two-hander hears its '
    + 'second speaker as (V.O.). Written by make.mts from one authored list.',
  scenes: scenes.map((s) => ({ heading: s.heading, number: null, speakers: s.speakers })),
  characters,
};

writeFileSync(path.join(HERE, 'script.fountain'), `${fountain}\n`);
writeFileSync(path.join(HERE, 'truth.json'), `${JSON.stringify(truth, null, 2)}\n`);
console.log(`${ID}: ${scenes.length} scenes, ${characters.length} speakers, ${scenes.filter((s) => s.speakers.length === 0).length} with nobody speaking`);
