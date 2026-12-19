/**
 * i — a 45-second commercial, written twice: once in screenplay format (what
 * an agency writer who came from film sends) and once in the two-column AV
 * format (what most agencies send). Same film, same people, same shots.
 *
 * Every name, brand and place here is invented.
 */
import { a, centered, d, h, p, t } from './layout.js';
import type { AuthoredScene, SceneTruth } from './model.js';

export const I_TITLE = {
  Title: 'THE SAME THREAD',
  Credit: ':45 TVC for Noorbagh Looms',
  Author: 'Placeholder Agency',
  'Draft date': 'Draft 3',
};

export const I_SCENES: AuthoredScene[] = [
  {
    number: null, heading: 'EXT. CHAWL BALCONY - DAWN', intExt: 'EXT', location: 'CHAWL BALCONY', timeOfDay: 'DAWN',
    trap: 'A V.O. from a character who IS on screen: speaking, and physically present in the shot.',
    blocks: [
      h('EXT. CHAWL BALCONY - DAWN'),
      a('Pigeons on the railing. A pressure cooker whistles two floors down. NANI (70s), in a faded green cotton saree with a safety pin at the shoulder and rubber chappals, pegs a deep red silk kurta on the clothes line. Its gold zari border has gone the colour of old tea.'),
      d('NANI (V.O.)', 'Tumhare Nana ne yeh apni shaadi mein pehna tha.'),
      t('CUT TO:'),
    ],
  },
  {
    number: null, heading: 'INT. CHAWL ROOM - NIGHT - FLASHBACK (1971)', intExt: 'INT', location: 'CHAWL ROOM', timeOfDay: 'NIGHT',
    silent: ['YOUNG NANA', 'YOUNG NANI'],
    trap: 'A flashback scene with no dialogue: two silent people in period wedding clothes. A costume designer needs both; a speaking-cast list has neither.',
    blocks: [
      h('INT. CHAWL ROOM - NIGHT - FLASHBACK (1971)'),
      a('Sepia. Marigold strings over the door. YOUNG NANA (20s), in the same red silk kurta, new and stiff, with a white cotton churidar and a pink safa, laughs at something off screen. YOUNG NANI (19), in a red Banarasi saree with a heavy nath, ties the end of her dupatta to his kurta.'),
      t('CUT TO:'),
    ],
  },
  {
    number: null, heading: 'INT. CHAWL ROOM - DAY', intExt: 'INT', location: 'CHAWL ROOM', timeOfDay: 'DAY',
    blocks: [
      h('INT. CHAWL ROOM - DAY'),
      a('KIFUKI (26), office shirt untucked, lanyard still round his neck, holds the kurta up against himself in the steel almirah mirror. It stops a hand above his wrists.'),
      d('KIFUKI', p('laughing'), 'Nani, yeh toh chhota padega.'),
      d('NANI', 'Dhaaga wahi hai. Naap naya lenge.'),
    ],
  },
  {
    number: null, heading: "INT. MASTERJI'S TAILORING SHOP - DAY", intExt: 'INT', location: "MASTERJI'S TAILORING SHOP", timeOfDay: 'DAY',
    blocks: [
      h("INT. MASTERJI'S TAILORING SHOP - DAY"),
      a('Bolts of cloth to the ceiling. MASTERJI (60s), white half-sleeve bandi, measuring tape round his neck and a pencil behind his ear, unpicks the kurta seam by seam. KIFUKI stands on a wooden stool, arms out.'),
      d('MASTERJI', 'Kandha thoda jhukta hai. Bilkul Nana jaisa.'),
      t('CUT TO:'),
    ],
  },
  {
    number: null, heading: 'EXT. WEDDING LAWN - NIGHT', intExt: 'EXT', location: 'WEDDING LAWN', timeOfDay: 'NIGHT',
    silent: ['VOBIM'],
    offScreen: ['ANNOUNCER'],
    notCharacters: ['NOORBAGH LOOMS'],
    trap: 'An announcer voice-over who is never seen, and an on-screen end card in caps at the cue margin.',
    blocks: [
      h('EXT. WEDDING LAWN - NIGHT'),
      a('Fairy lights. KIFUKI in the re-cut red silk kurta, new ivory churidar, the old gold border now a cuff. VOBIM (25), in a pale gold lehenga with a red dupatta, straightens his collar. In the front row NANI, in a new red silk saree of the same weave, does not wipe her eyes.'),
      centered('NOORBAGH LOOMS'),
      d('ANNOUNCER (V.O.)', 'Noorbagh Looms. Kapda badalta hai. Dhaaga wahi rehta hai.'),
      t('FADE OUT.'),
    ],
  },
];


// ---------------------------------------------------------------------------
// The same film in two-column AV format.
// ---------------------------------------------------------------------------

/** Rows of [VIDEO, AUDIO]. A row with an empty left cell is audio only. */
export const I_AV_HEADER = [
  'NOORBAGH LOOMS - "THE SAME THREAD"',
  ':45 TVC    DRAFT 3    CLIENT: NOORBAGH LOOMS',
];

export const I_AV_SHOTS: { video: string; audio: string }[] = [
  {
    video: '1. EXT. CHAWL BALCONY - DAWN\nWIDE. NANI (70s), faded green cotton saree, safety pin at the shoulder, pegs a deep red silk kurta on the line. Gold zari border gone dull.',
    audio: 'SFX: Pigeons. A pressure cooker whistles below.\nNANI (V.O.): Tumhare Nana ne yeh apni shaadi mein pehna tha.',
  },
  {
    video: '2. INT. CHAWL ROOM - NIGHT (1971)\nSEPIA. YOUNG NANA (20s) in the same kurta, new, white churidar, pink safa. YOUNG NANI (19), red Banarasi saree, heavy nath, ties her dupatta to his kurta.',
    audio: 'MUSIC: Shehnai, distant, warped like an old record.',
  },
  {
    video: '3. INT. CHAWL ROOM - DAY\nMCU. KIFUKI (26), office shirt untucked, lanyard on, holds the kurta against himself at the almirah mirror. Too short at the wrist.',
    audio: 'KIFUKI: Nani, yeh toh chhota padega.\nNANI: Dhaaga wahi hai. Naap naya lenge.',
  },
  {
    video: "4. INT. MASTERJI'S SHOP - DAY\nCU. MASTERJI (60s), white bandi, tape round his neck, unpicks the seam. KIFUKI on a stool, arms out.",
    audio: 'MASTERJI: Kandha thoda jhukta hai. Bilkul Nana jaisa.\nSFX: Scissors. A sewing machine starts.',
  },
  {
    video: '5. EXT. WEDDING LAWN - NIGHT\nWIDE to MCU. KIFUKI in the re-cut kurta, ivory churidar. VOBIM (25), pale gold lehenga, red dupatta, fixes his collar. NANI in the front row in a new red silk saree.',
    audio: 'MUSIC: Shehnai swells, clean now.',
  },
  {
    video: '6. END CARD\nSUPER: NOORBAGH LOOMS. THE SAME THREAD.\nLogo, centre.',
    audio: 'MVO: Noorbagh Looms. Kapda badalta hai. Dhaaga wahi rehta hai.',
  },
];

/**
 * Segments of the AV script. `speakers` are the voices LABELLED in the audio
 * column (`NANI (V.O.):`, `MVO:`); who is SEEN is in `trap`, because the truth
 * schema grades only cues.
 */
export const I_AV_TRUTH: SceneTruth[] = [
  { heading: 'EXT. CHAWL BALCONY - DAWN', number: '1', speakers: ['NANI'], omitted: false, trap: 'Seen: NANI.' },
  { heading: 'INT. CHAWL ROOM - NIGHT (1971)', number: '2', speakers: [], omitted: false, trap: 'Seen: YOUNG NANA, YOUNG NANI. Nobody speaks.' },
  { heading: 'INT. CHAWL ROOM - DAY', number: '3', speakers: ['KIFUKI', 'NANI'], omitted: false, trap: 'Seen: KIFUKI, NANI.' },
  { heading: "INT. MASTERJI'S SHOP - DAY", number: '4', speakers: ['MASTERJI'], omitted: false, trap: 'Seen: MASTERJI, KIFUKI.' },
  { heading: 'EXT. WEDDING LAWN - NIGHT', number: '5', speakers: [], omitted: false, trap: 'Seen: KIFUKI, VOBIM, NANI. Music only.' },
  { heading: 'END CARD', number: '6', speakers: ['MVO'], omitted: false, trap: 'An end card: nobody seen, the announcer heard.' },
];
