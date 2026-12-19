/**
 * zb — THE LAST MONSOON, a period drama in an invented Rajput haveli, with
 * FIVE pages of front matter before FADE IN, the way scripts arrive for a
 * costume budget: a title page, a CAST OF CHARACTERS (three of whom never
 * appear in these pages), a LOCATIONS index in which every line is a
 * slugline, a WRITER'S NOTE with all-caps words and a SETTING: line, and a
 * SYNOPSIS. Then six scenes.
 *
 * Every name and place is invented.
 */
import { a, d, h, p, t } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

export const ZB_TITLE = { Title: 'THE LAST MONSOON', Credit: 'Written by', Author: 'Placeholder Writer', 'Draft date': 'Third draft, 14/12/2026' };

const centre = (s: string): string => `${' '.repeat(Math.max(0, Math.floor((60 - s.length) / 2)))}${s}`;
const blank = (n: number): string[] => new Array<string>(n).fill('');

/** Front matter, one array of rows per printed page. Nothing here is a scene. */
export const ZB_FRONT: string[][] = [
  [
    ...blank(18), centre('THE LAST MONSOON'), ...blank(2), centre('Written by'), '', centre('Placeholder Writer'),
    ...blank(20), 'Third draft, 14/12/2026', 'SWA Reg. No. 000000 (placeholder)',
  ],
  [
    centre('CAST OF CHARACTERS'), '',
    'RANI SAHIBA (62) - widow of the last Rao, keeper of the keys.',
    'Never seen without her white mulmul odhni and the ring of',
    'iron keys at her waist.', '',
    'KUNWAR VIKRAM (35) - her son, back from Bombay in a',
    'double-breasted suit he is beginning to regret.', '',
    'MEERA (28) - his wife, a schoolteacher, in starched cotton',
    'and one good silk for occasions.', '',
    'DEWAN SAHAB (70) - the steward, in a black achkan gone grey',
    'at the seams.', '',
    'LALI (16) - a maid, quick, in a printed ghaghra and a',
    'borrowed odhni.', '',
    'RAO JASWANT (deceased) - seen only as a portrait.', '',
    'MUNSHI GIRDHARI (50) - the accountant. Mentioned.', '',
    'THE POLITICAL AGENT (45) - a British officer. Mentioned.',
  ],
  [
    centre('LOCATIONS'), '',
    'INT. SIVAVIV HAVELI - DARBAR HALL',
    'INT. SIVAVIV HAVELI - ZENANA',
    'INT. SIVAVIV HAVELI - TOSHAKHANA',
    'EXT. SIVAVIV HAVELI - STEPWELL',
    'EXT. SIVAVIV HAVELI - ROOF TERRACE',
    'EXT. VILLAGE ROAD',
  ],
  [
    centre("WRITER'S NOTE"), '',
    'THE HAVELI IS THE THIRD CHARACTER. Every room has a colour',
    'and the colours drain as the film goes on.', '',
    'SETTING: Rajputana, 1947, the last monsoon before the',
    'princely states are merged.', '',
    'COSTUME: NOTHING NEW. Every garment in this film has been',
    'worn before, mended, dyed again or cut down from something',
    'grander. The only new cloth is the flag in the last scene.',
  ],
  [
    centre('SYNOPSIS'), '',
    'In the last monsoon before the merger, the widowed Rani',
    'Sahiba opens the toshakhana, the haveli\'s wardrobe room, to',
    'choose what will be sold. Her son wants the money; his wife',
    'wants the stories; the steward wants nothing to change. By',
    'the end of the rains the trunks are empty, and the family',
    'is wearing the history it could not afford to keep.',
  ],
];

const scene = (heading: string, blocks: AuthoredScene['blocks']): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
});

export const ZB_SCENES: AuthoredScene[] = [
  scene('INT. SIVAVIV HAVELI - DARBAR HALL - DAY', [
    a('A hall of faded frescoes, rain hammering on the courtyard beyond the arches. RANI SAHIBA (62), in a white mulmul odhni over a white ghaghra, a ring of iron keys at her waist, sits very straight on a carved chair. DEWAN SAHAB (70), in a black achkan gone grey at the seams and a red safa, stands with a ledger.'),
    d('DEWAN SAHAB', 'The Agent writes again, Hukum. He wants an inventory.'),
    d('RANI SAHIBA', 'He shall have one. Open the toshakhana.'),
    d('DEWAN SAHAB', p('shocked'), 'All of it?'),
    d('RANI SAHIBA', 'All of it.'),
  ]),
  scene('INT. SIVAVIV HAVELI - ZENANA - DAY', [
    a('A courtyard of the women\'s quarters, washing hung on lines under the eaves. MEERA (28), in a starched cotton saree of pale blue with a narrow black border, her hair in a plain bun, marks exercise books on a charpai. LALI (16), in a printed red ghaghra and a borrowed odhni too long for her, runs in barefoot.'),
    d('LALI', 'Bai-sa! They are opening the toshakhana!'),
    d('MEERA', 'Then put on your chappals. There will be dust.'),
  ]),
  scene('INT. SIVAVIV HAVELI - TOSHAKHANA - NIGHT', [
    a('A low room of iron trunks and cedar chests, lit by two lanterns. Trunk lids stand open: angrakhas of gold brocade, a pair of velvet jootis with curled toes, a pagdi of tie-dyed leheriya nine metres long, a wedding odhni with its silver gota black with age.'),
    a('Rani Sahiba lifts the wedding odhni. Meera holds the lantern.'),
    d('RANI SAHIBA', 'This was mine. Sixty years ago it was the colour of a pomegranate.'),
    d('MEERA', 'It still is. Underneath.'),
    d('RANI SAHIBA', p('almost a smile'), 'You talk like a dyer, not a schoolteacher.'),
  ]),
  scene('EXT. SIVAVIV HAVELI - STEPWELL - DAWN', [
    a('Rain on green water, steps going down into it in every direction. KUNWAR VIKRAM (35), in a double-breasted Bombay suit already ruined at the knees, sits on a step with his trousers rolled. Meera comes down to him with an umbrella and a folded angrakha over her arm.'),
    d('VIKRAM', 'Mother is selling everything.'),
    d('MEERA', 'Not everything. Try this on.'),
    d('VIKRAM', 'That was my grandfather\'s.'),
    d('MEERA', 'Then it fits.'),
  ]),
  scene('EXT. VILLAGE ROAD - DAY', [
    a('A mud road between fields of standing water. A bullock cart piled with roped trunks. Vikram walks beside it in the gold angrakha over his suit trousers, a strange half-and-half figure. Dewan Sahab, under a black umbrella, walks on the other side.'),
    d('DEWAN SAHAB', 'Kunwar-sa, people are looking.'),
    d('VIKRAM', 'Let them look. It is the last time they will see it.'),
  ]),
  scene('EXT. SIVAVIV HAVELI - ROOF TERRACE - NIGHT', [
    a('The rain has stopped. The whole family on the roof under a washed sky: Rani Sahiba in the pomegranate odhni at last, Vikram in the angrakha, Meera in her one good silk, a parrot-green Banarasi, and Lali in the velvet jootis three sizes too big. A new flag, cotton, unwashed, stiff with sizing, waits folded on a stool.'),
    d('RANI SAHIBA', 'Lali. The flag.'),
    d('LALI', p('struggling in the jootis'), 'Coming, Hukum!'),
    d('VIKRAM', 'Nothing new, she said.'),
    d('MEERA', 'One new thing.'),
    t('FADE OUT.'),
  ]),
];
