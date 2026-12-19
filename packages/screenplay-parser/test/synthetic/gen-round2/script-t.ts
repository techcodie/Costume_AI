/**
 * t — THE EMPORIUM, a feature-length spec (about 120 pages) built to measure
 * the parser at scale: some 115 scenes and 25 speakers in an invented
 * department store over three generations.
 *
 * Built the way script-o was: hand-written trap scenes, and filler scenes
 * assembled from a fixed line pool by a SEEDED generator, each row naming its
 * own speakers — so the truth is the authored running order, never a reading
 * of the output. Traps at scale:
 *   - one slugline, `INT. ROSHAN EMPORIUM - SHOP FLOOR - DAY`, more than thirty times
 *   - a six-scene CONTINUOUS chain through the building
 *   - a single-take scene running several pages
 *   - NARGIS cued with six different extensions, one of them (PRE-LAP)
 *   - dozens of long speeches broken across pages with (MORE) / (CONT'D)
 *
 * Every name and place is invented.
 */
import { a, d, h, p, t, type Block, type Part } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

export const T_TITLE = { Title: 'THE EMPORIUM', Credit: 'written by', Author: 'Placeholder Writer', 'Draft date': 'Second draft' };

/** The 25 speakers, with what each wears when we first meet them. */
const WARDROBE: Record<string, string> = {
  AMRIT: 'AMRIT (70), the founder, in a cream sherwani and a karakul cap',
  BEENA: 'BEENA (45), his daughter, in a crisp cotton saree and a man\'s wristwatch',
  CHANDU: 'CHANDU (19), the lift boy, in a maroon uniform with brass buttons',
  DOLLY: 'DOLLY (30), the perfume counter girl, in a polyester sari and cat-eye glasses',
  ESHAN: 'ESHAN (28), Beena\'s son, in a slim black suit and no tie',
  FIRDAUS: 'FIRDAUS (55), the head tailor, in a white kurta with a tape round his neck',
  GOPI: 'GOPI (40), the doorman, in a turban and a long red coat',
  HEMA: 'HEMA (35), the accountant, in a printed salwar suit and a cardigan',
  IRFAN: 'IRFAN (25), a window dresser, in paint-spattered jeans and a denim jacket',
  JYOTI: 'JYOTI (22), a sales trainee, in a too-big blazer over a kurta',
  VUKUP: 'VUKUP (50), a rival pufos bibak, in a three-piece suit and tinted glasses',
  LATA: 'LATA (60), the cook, in a nine-yard saree and an apron',
  MOHAN: 'MOHAN (45), the security chief, in a safari suit',
  NARGIS: 'NARGIS (40), a radio jockey, in a leather jacket over a silk shirt',
  OMKAR: 'OMKAR (33), a banker, in a grey suit and a tie pin',
  PALLAVI: 'PALLAVI (27), a fashion journalist, in a jumpsuit and big earrings',
  QASIM: 'QASIM (65), a fabric supplier, in a pathani suit and a skullcap',
  RUBY: 'RUBY (8), Beena\'s granddaughter, in a school pinafore',
  SUNDAR: 'SUNDAR (50), a mill owner, in a khadi bandhgala',
  VIMEM: 'VIMEM (31), an architect, in a linen shirt and loafers',
  USHA: 'USHA (68), Amrit\'s sister, in a white saree and a shawl',
  VARUN: 'VARUN (24), a delivery boy, in a vest and cargo shorts',
  WAHEEDA: 'WAHEEDA (58), a regular customer, in a burqa over a gold-embroidered suit',
  YUSUF: 'YUSUF (36), the electrician, in overalls with a tool belt',
  ZARINA: 'ZARINA (42), a costume designer, in a kaftan and silver rings',
};
const wear = (who: string): string => WARDROBE[who] ?? who;

const LINES: string[] = [
  'The new stock came in this morning. Half of it is the wrong colour.',
  'Nobody buys silk in the monsoon. Everybody buys it the week after.',
  'Your grandfather opened these doors with one bolt of cloth and a borrowed table.',
  'Put the mannequins in the window by six. The street lights come on at seven.',
  'That is not a price. That is an insult with a number on it.',
  'I counted the till twice. It is short by exactly what you spent on lunch.',
  'The lift is stuck between the second and third floors again.',
  'Tell them the wedding collection is on the fourth floor. Tell them twice.',
  'If Vukup opens his store across the road, we will be the old shop overnight.',
  'I do not want a discount. I want the blue one, in my size, today.',
  'Every sari on that shelf has a story. Most of them are about my mother.',
  'The journalist from the magazine is here. Hide the sale signs.',
  'You cannot sell velvet in a city this hot. You can only sell the idea of it.',
  'The bank wants an answer by Friday.',
  'Then give them one. Give them the wrong one, but give it nicely.',
  'Fold it again. A customer can tell when a shirt has been folded in a hurry.',
  'My feet hurt. My feet have hurt since nineteen ninety-one.',
  'There is a man asking for the founder. He says he has a debt to pay.',
  'Close the shutters. Nobody leaves until the stock is counted.',
  'She tried on eleven lehengas and bought a handkerchief.',
  'The window is not finished. The window is never finished.',
  'Did anybody order four hundred metres of yellow?',
  'We are not a museum. We are a shop. Shops change.',
  'Then change the light bulbs first. Half of them are dead.',
  'Waheeda-ji is here, and she wants the room with the good mirror.',
  'He said the store is worth more empty than full.',
  'I have been the doorman here for twenty years. I know who walks in angry.',
  'Bring the ledger. The red one, not the one we show the bank.',
  'Your tie is crooked. Your whole generation is crooked.',
  'The radio said rain. The radio is always wrong about rain.',
];

/** Long enough to break across a page at 35 columns, more than once in a long scene. */
const LONG: string[] = [
  'When I was your age this floor was a godown full of rice sacks, and my father stood exactly where you are standing and said one day there will be glass here, and lights, and women from the whole city walking up those stairs in their best clothes to buy better ones. Everybody laughed. The rice merchant laughed loudest. He bought his daughter\'s wedding sari from us nine years later, and he paid full price, and he did not laugh then. So when you tell me the store is old, I hear the rice merchant, and I know how that story ends.',
  'Listen to me. The customer does not come for the cloth. Cloth is everywhere. She comes because somebody here remembers that her mother wore green to her own wedding, and that she hates the colour orange, and that her husband pays in cash and always asks for the bill to be written in pencil. You cannot put that in a computer. You cannot sell that to Vukup. You can only keep the people who know it, and pay them, and give them tea at four.',
];

const ACTION: string[] = [
  'Shop assistants in matching maroon waistcoats roll bolts of fabric back onto the shelves.',
  'A ceiling fan turns slowly over glass counters of bangles, cufflinks and folded handkerchiefs.',
  'Racks of wedding lehengas in plastic covers sway as the lift doors open and close.',
  'The brass bell over the main door rings. Nobody looks up.',
  'Bolts of chiffon in sweet-shop colours lean against a pillar like a row of guests.',
  'Through the window, the street: hawkers, umbrellas, a bus with a cinema poster on its side.',
];

function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 2 ** 32;
  };
}

interface Row {
  heading: string;
  speakers: string[];
  turns?: number;
  /** Extensions to use for a speaker's cue, in order of that speaker's turns. */
  ext?: Record<string, string[]>;
  long?: boolean;
  end?: Block;
  trap?: string;
}

function scene(row: Row, seed: number): AuthoredScene {
  const rnd = lcg(seed);
  const pick = <T>(xs: T[]): T => {
    const v = xs[Math.floor(rnd() * xs.length)];
    if (v === undefined) throw new Error('empty pool');
    return v;
  };
  const blocks: Block[] = [h(row.heading), a(`${pick(ACTION)} ${row.speakers.map(wear).join('; ')}.`)];
  const turns = row.turns ?? 6;
  const used: Record<string, number> = {};
  let last = '';
  for (let i = 0; i < turns; i += 1) {
    let who = i < row.speakers.length ? row.speakers[i] : pick(row.speakers);
    if (who === undefined) throw new Error('no speakers');
    if (who === last && row.speakers.length > 1) who = row.speakers[(row.speakers.indexOf(who) + 1) % row.speakers.length] ?? who;
    last = who;
    const n = used[who] ?? 0;
    used[who] = n + 1;
    const ext = row.ext?.[who]?.[n];
    const parts: Part[] = [];
    if (rnd() < 0.2) parts.push(p(pick(['quietly', 'not looking up', 'beat', 'to the room', 'sharp', 'smiling'])));
    parts.push(row.long === true && i % 3 === 1 ? pick(LONG) : pick(LINES));
    if (rnd() < 0.3) parts.push(pick(LINES));
    blocks.push(d(ext === undefined ? who : `${who} (${ext})`, ...parts));
    if (rnd() < 0.25) blocks.push(a(pick(ACTION)));
  }
  if (row.end !== undefined) blocks.push(row.end);
  return { number: null, heading: row.heading, intExt: null, location: null, timeOfDay: null, blocks, ...(row.trap === undefined ? {} : { trap: row.trap }) };
}

const FLOOR = 'INT. ROSHAN EMPORIUM - SHOP FLOOR - DAY';
const PEOPLE = Object.keys(WARDROBE);

/** The running order: hand-placed traps among seeded filler. */
function order(): Row[] {
  const rnd = lcg(20261219);
  const pickN = (n: number): string[] => {
    const pool = [...PEOPLE];
    const out: string[] = [];
    while (out.length < n && pool.length > 0) {
      const i = Math.floor(rnd() * pool.length);
      const [who] = pool.splice(i, 1);
      if (who !== undefined) out.push(who);
    }
    return out;
  };
  const places = [
    'INT. ROSHAN EMPORIUM - TAILORING ROOM - DAY', 'INT. ROSHAN EMPORIUM - OFFICE - NIGHT', 'EXT. ROSHAN EMPORIUM - MAIN DOOR - DAY',
    "INT. AMRIT'S HOUSE - DINING ROOM - NIGHT", 'INT. VUKUP FASHIONS - SHOWROOM - DAY', 'EXT. CLOTH MARKET - DAY',
    'INT. RADIO STATION - STUDIO - NIGHT', 'INT. BANK - MANAGER\'S CABIN - DAY', 'EXT. ROSHAN EMPORIUM - ROOF - NIGHT',
    'INT. ROSHAN EMPORIUM - GODOWN - DAY',
  ];
  const rows: Row[] = [];
  for (let i = 0; rows.length < 108; i += 1) {
    // Every third scene returns to the shop floor: the repeated slugline.
    const heading = i % 3 === 0 ? FLOOR : places[Math.floor(rnd() * places.length)] ?? FLOOR;
    rows.push({ heading, speakers: pickN(2 + Math.floor(rnd() * 3)), long: i % 4 === 1 });
  }
  // A six-scene CONTINUOUS chain through the building.
  const chain: Row[] = [
    { heading: 'INT. ROSHAN EMPORIUM - MAIN STAIRS - DAY', speakers: ['ESHAN', 'JYOTI'], turns: 4 },
    { heading: 'INT. ROSHAN EMPORIUM - FIRST FLOOR LANDING - CONTINUOUS', speakers: ['ESHAN', 'IRFAN'], turns: 4 },
    { heading: 'INT. ROSHAN EMPORIUM - LIFT - CONTINUOUS', speakers: ['ESHAN', 'CHANDU'], turns: 4 },
    { heading: 'INT. ROSHAN EMPORIUM - FOURTH FLOOR - BRIDAL - CONTINUOUS', speakers: ['ZARINA', 'ESHAN'], turns: 4 },
    { heading: 'INT. ROSHAN EMPORIUM - FITTING ROOM - CONTINUOUS', speakers: ['WAHEEDA', 'ZARINA'], turns: 4 },
    { heading: 'EXT. ROSHAN EMPORIUM - ROOF - CONTINUOUS', speakers: ['ESHAN', 'BEENA'], turns: 4 },
  ];
  rows.splice(40, 0, ...chain);
  // The single take: one long scene with the whole floor in it.
  rows.splice(70, 0, {
    heading: 'INT. ROSHAN EMPORIUM - GRAND SALE - DAY', speakers: ['AMRIT', 'BEENA', 'DOLLY', 'GOPI', 'HEMA', 'FIRDAUS', 'WAHEEDA'],
    turns: 40, long: true, trap: 'A single-take scene running several pages: seven speakers, long speeches broken across pages.',
  });
  // NARGIS with six extensions, the last a PRE-LAP at the foot of the scene before a cut.
  rows.splice(90, 0, {
    heading: 'INT. RADIO STATION - STUDIO - NIGHT', speakers: ['NARGIS', 'VIMEM'], turns: 12,
    ext: { NARGIS: ['V.O.', 'O.S.', "CONT'D", 'ON PHONE', 'INTO MIC', 'PRE-LAP'] },
    trap: 'NARGIS is cued with six different extensions, the sixth (PRE-LAP) being her last line in the scene. One person.',
  });
  return rows;
}

export const T_SCENES: AuthoredScene[] = order().map((row, i) => scene(row, 1000 + i));
T_SCENES.push({
  number: null, heading: FLOOR, intExt: null, location: null, timeOfDay: null,
  blocks: [h(FLOOR), a('Empty. Dust sheets over the counters. The brass bell over the door rings once more, and RUBY (8), in her school pinafore, comes in alone.'), d('RUBY', 'Hello? Is the shop open?'), t('FADE OUT.')],
});
