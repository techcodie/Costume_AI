/**
 * l — a documentary shooting script in the two-column audio/visual layout
 * documentaries are written in: VISUAL on the left, AUDIO on the right,
 * grouped into SEQUENCES. Interview subjects are named in the audio column
 * with (SYNC) when they speak on camera, the narrator is (V.O.), and archival
 * footage brings its own voice. Lower thirds are `SUPER:` lines in the visual
 * column. Places are `LOCATION:` lines, not sluglines — documentaries are
 * shot where the subject is, and few documentary writers use INT./EXT.
 *
 * NOT a screenplay. A costume designer on a documentary still dresses the
 * presenter and checks what each interview subject will wear on camera, so the
 * truth is "each sequence, and who is heard in it" — the only thing the truth
 * schema grades. Who is SEEN is in each sequence's `trap` note.
 *
 * Every name and place is invented.
 */
import type { SceneTruth } from './model.js';

export interface AvRow {
  video: string;
  audio: string;
}

export interface AvSequence {
  number: string;
  title: string;
  time: string;
  rows: AvRow[];
  speakers: string[];
  seen: string;
}

export const L_HEADER = [
  'THREADS OF THE DELTA',
  'Documentary, 52 minutes. Shooting script / paper edit, version 4.',
];

export const L_SEQUENCES: AvSequence[] = [
  {
    number: '1', title: 'THE LOOM TOWN', time: '00:00 - 04:30',
    speakers: ['NARRATOR', 'RUKHSANA'],
    seen: 'RUKHSANA BEGUM (interview, on camera); unnamed women walking to the sheds.',
    rows: [
      {
        video: 'LOCATION: Kesharpur, the river delta, dawn.\nDrone. Mist on the water. A line of women in printed cotton sarees walks along the embankment to the weaving sheds, tiffin boxes in hand.',
        audio: 'SFX: Birds. Then, faintly, the first loom.\nNARRATOR (V.O.): In Kesharpur the day does not begin with a bell. It begins with a shuttle.',
      },
      {
        video: 'LOCATION: The weaving shed.\nRUKHSANA BEGUM (60s) at her pit loom in a faded lilac cotton saree, reading glasses pushed up into grey hair, a red thread tied round one wrist.\nSUPER: RUKHSANA BEGUM, MASTER WEAVER',
        audio: 'RUKHSANA (SYNC): My mother wove at this loom. Her mother before her. The pit is older than the house.',
      },
      {
        video: 'CU. Her feet on the treadles. CU. The shuttle. CU. A half-finished jamdani motif, white on white.',
        audio: 'RUKHSANA (SYNC): You do not see the pattern while you weave it. You see it when you stop.',
      },
    ],
  },
  {
    number: '2', title: 'WHAT THE RIVER GAVE', time: '04:30 - 11:00',
    speakers: ['NEWSREEL VOICE', 'DR. LATA KAPUFASOM', 'NARRATOR'],
    seen: 'DR. LATA KAPUFASOM (interview, on camera). The archival weavers are footage: seen, but no costume to make.',
    rows: [
      {
        video: 'ARCHIVAL: Black-and-white newsreel, 1972. Rows of handlooms, men in vests and dhotis, a minister in a white Gandhi cap cutting a ribbon.',
        audio: 'NEWSREEL VOICE (ARCHIVAL): The handloom sector, pride of the nation, enters a new decade of progress.',
      },
      {
        video: 'LOCATION: University library, reading room.\nDR. LATA KAPUFASOM (50s), historian, in a starched handloom saree with a grey pashmina shawl, a stack of ledgers in front of her.\nSUPER: DR. LATA KAPUFASOM, TEXTILE HISTORIAN',
        audio: 'DR. LATA KAPUFASOM (SYNC): The river gave them two things: the cotton, and the humidity to weave it fine. Take away either and the cloth changes.',
      },
      {
        video: 'Archival photographs: a weavers\' cooperative, 1978. Women in the front row.',
        audio: 'NARRATOR (V.O.): By the end of the decade the cooperative had four hundred members. Most of them were women. None of them are in the minister\'s photograph.',
      },
    ],
  },
  {
    number: '3', title: 'THE POWERLOOM YEARS', time: '11:00 - 19:20',
    speakers: ['ANWAR', 'NARRATOR'],
    seen: 'ANWAR (interview, on camera, shouting over the machines).',
    rows: [
      {
        video: 'LOCATION: Anwar\'s powerloom factory.\nNoise. Forty powerlooms. ANWAR (40s) in a shiny polyester shirt, a gold watch, ear defenders round his neck.\nSUPER: ANWAR, POWERLOOM OWNER',
        audio: 'ANWAR (SYNC): One handloom, one sari a week. One of these, one sari an hour. You tell me which one feeds a family.',
      },
      {
        video: 'Slow push along the rows of machines. Nobody tending them looks up.',
        audio: 'NARRATOR (V.O.): Anwar\'s father was a handloom weaver. Anwar kept his father\'s loom. It is in the store room, under a sheet.',
      },
      {
        video: 'LOCATION: The factory store room.\nANWAR pulls the sheet off an old pit loom.',
        audio: 'ANWAR (SYNC): I don\'t know why I keep it. Yes I do.',
      },
    ],
  },
  {
    number: '4', title: 'THE DAUGHTER', time: '19:20 - 31:00',
    speakers: ['MEHRU', 'RUKHSANA'],
    seen: 'MEHRU (interview, on camera); RUKHSANA seen only on a phone screen.',
    rows: [
      {
        video: 'LOCATION: Design college studio, night.\nMEHRU (24), Rukhsana\'s daughter, in a denim jacket over a block-printed kurta, nose ring, drapes a white jamdani on a dress form.\nSUPER: MEHRU, FASHION STUDENT',
        audio: 'MEHRU (SYNC): My mother thinks I left. I did not leave. I took the loom with me. It just fits in a laptop now.',
      },
      {
        video: 'INSERT: Her phone. A video call. RUKHSANA, at home, squints at the camera.',
        audio: 'RUKHSANA (SYNC): Turn it. Turn the cloth. I can\'t see the border.',
      },
      {
        video: 'MEHRU turns the dress form to the phone and laughs.',
        audio: 'MEHRU (SYNC): See? It is your border. I did not change it.',
      },
    ],
  },
  {
    number: '5', title: 'THE SHOW', time: '31:00 - 38:40',
    speakers: ['NARRATOR'],
    seen: 'RUKHSANA in the front row in a new lilac jamdani; MEHRU backstage; MODELS on the ramp. Nobody interviewed.',
    rows: [
      {
        video: 'LOCATION: City fashion week, the ramp.\nMODELS walk in white-on-white jamdani pieces cut as jackets, trousers, a long coat. In the front row, RUKHSANA in a new lilac jamdani saree, her reading glasses on.',
        audio: 'MUSIC: A shuttle rhythm, slowed down, under electronic strings.',
      },
      {
        video: 'Backstage. MEHRU, headset on, black T-shirt, pins in her mouth, sends the last model out.',
        audio: 'NARRATOR (V.O.): The pattern, she said, is the thing you see when you stop.',
      },
      {
        video: 'END CARD\nSUPER: THE KESHARPUR WEAVERS\' COOPERATIVE HAS 61 MEMBERS TODAY.',
        audio: 'SFX: One loom, alone.',
      },
    ],
  },
];

export const L_TRUTH: SceneTruth[] = L_SEQUENCES.map((s) => ({
  heading: null,
  number: s.number,
  speakers: s.speakers,
  omitted: false,
  trap: `SEQUENCE ${s.number} - ${s.title}. Seen: ${s.seen}`,
}));
