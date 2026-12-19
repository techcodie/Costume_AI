/**
 * o — the stress script: a 40+ page feature built to put every naming and
 * repetition hazard a real feature has into one document.
 *
 *  - the SAME location again and again (`INT. RAJAN'S TAILORING SHOP - DAY`
 *    many times, twice back to back)
 *  - three characters whose names nest: RAJ, RAJA, RAJAN — often in one scene
 *  - a character who is cued THE STRANGER until he is revealed as ARJUN, and
 *    is cued ARJUN from then on (alias resolution is the LLM's job by design,
 *    docs/parser-design.md §7: the truth lists cues as printed)
 *  - cues with titles: DR. MEHTA, MRS. KAPOOR, INSPECTOR SAWANT, SETH DHANRAJ
 *    (and the same people once each without the full stop / title)
 *  - numbers in names: GUARD 1, GUARD 2, YOUNG RAJAN and YOUNG ARJUN in a
 *    flashback
 *  - all-caps action lines at the action margin that look like cues
 *  - a SUPER typed the way Final Draft users get centred text: `SUPER` in the
 *    Character element and the card text in Dialogue. It looks EXACTLY like a
 *    cue and a speech. It is not a person.
 *  - a date set at the cue margin with nothing under it
 *  - `LATER` on its own line inside a scene (not a new scene)
 *  - speeches long enough to break across pages with (MORE) / (CONT'D)
 *
 * The body of the script is long on purpose. Scenes that carry a trap are
 * written by hand; the scenes between them are assembled from the per-scene
 * table at the bottom, so the document reaches feature length without the
 * truth being any less authored: each table row names its speakers.
 *
 * Every name and place is invented.
 */
import { a, centered, d, h, p, type Block, type Part } from './layout.js';
import type { AuthoredScene } from './model.js';

export const O_TITLE = {
  Title: 'THE STRANGER\'S SUIT',
  Credit: 'Written by',
  Author: 'Placeholder Writer',
  'Draft date': 'Second draft',
};

// ---------------------------------------------------------------------------
// Wardrobe — every scene's first action line describes what its people wear.
// ---------------------------------------------------------------------------

const WARDROBE: Record<string, string> = {
  RAJAN: "RAJAN (45) in a white half-sleeve shirt with a pen in the pocket, grey terry-cot trousers, a measuring tape round his neck and reading glasses on a black cord",
  RAJ: "RAJ (17) in an oversized blue cricket jersey with somebody else's name on the back, torn jeans, rubber slippers and earphones round his neck",
  RAJA: 'RAJA (30s) in a maroon satin shirt open two buttons, a gold chain, aviator sunglasses pushed up into oiled hair',
  MEERA: 'MEERA (40) in a starched bottle-green cotton saree, a steel wristwatch, her hair in a tight bun with a pencil through it',
  'THE STRANGER': 'THE STRANGER (35) in a grey overcoat too heavy for the weather, a flat cap pulled low, a burn scar across the back of his left hand',
  ARJUN: 'ARJUN in the grey overcoat, open now over a cheap checked shirt, the burn scar on his left hand',
  'DR. MEHTA': 'DR. MEHTA (60) in a tweed waistcoat over a khadi kurta, stethoscope, half-moon glasses',
  'DR MEHTA': 'DR. MEHTA in the same tweed waistcoat, sleeves rolled, no glasses',
  'MRS. KAPOOR': 'MRS. KAPOOR (55) in a sequinned chiffon saree at eleven in the morning, oversized sunglasses, a Pomeranian under one arm',
  'MRS KAPOOR': 'MRS. KAPOOR in a quilted dressing gown over her saree',
  'INSPECTOR SAWANT': 'INSPECTOR SAWANT (50) in a khaki uniform straining at the belt, a cane under his arm, a gold ring on every other finger',
  SAWANT: 'SAWANT, out of uniform, in a vest and a checked lungi',
  'SETH DHANRAJ': 'SETH DHANRAJ (60s) in a white safari suit, a pen in every pocket, a red tilak, rubber chappals that go with none of it',
  'GUARD 1': 'GUARD 1 (50s) in a khaki guard\'s uniform with a whistle on a lanyard and a lathi',
  'GUARD 2': 'GUARD 2 (20s) in the same khaki uniform two sizes too large, a muffler, leaning on his lathi',
};

const wear = (who: string): string => WARDROBE[who] ?? who;

// ---------------------------------------------------------------------------
// The filler pool. Generic enough to sit in any scene of this story.
// ---------------------------------------------------------------------------

const LINES: string[] = [
  'You are late. You are always late on the days it matters.',
  'Nobody in this town pays for a suit before it is finished.',
  'The cloth came from the mill. The mill has been shut for six years.',
  'Ask him where he was in the monsoon of the fire.',
  'I do not want trouble. I want my money and my shop.',
  'Measure twice. Cut once. My father said it, his father said it.',
  'He paid in old notes. Old notes, folded in four, like a man who saved them.',
  'Then why are you whispering?',
  'The rent is due on the first, not the fifth, not the tenth.',
  'There is a man outside who has been standing there since the tea stall opened.',
  'You think the police in this town work for the police?',
  'Give me one week. One. Then ask me anything.',
  'I saw the scar. Anybody who was there that night has a scar.',
  'If it is not your business, stop making it your business.',
  'Where did you learn to sew like that? Not here.',
  'Shut the shutter halfway. Halfway means we are open and we are not.',
  'The lining is wrong. It is a lining from twenty years ago.',
  'Everybody owes Dhanraj-seth something. The trick is to owe him the smallest thing.',
  'I have known you since you were in short pants. Do not lie to me.',
  'He asked for a suit for a funeral. He did not say whose.',
  'Do you want tea or do you want the truth? Only one is ready.',
  'The guards changed shifts at two. Nobody changes shifts at two.',
  'Then we go tonight, before the rain.',
  'You sound exactly like him. That is what frightens me.',
  'Stop. Listen. Somebody is on the stairs.',
  'Your mother kept every receipt. Every one. Look at the dates.',
  'Burn it. No. Do not burn it. Hide it.',
  'I am a tailor. I measure men. I do not judge them.',
  'He knew the old name of this street. Nobody under forty knows that.',
  'Put the cloth down and step back from the table.',
  'Bring the black thread, the good one, from the tin.',
  'If he comes back tonight, you do not open the door.',
  'Seth-ji does not wait. Seth-ji sends people who wait for him.',
  'Twenty years. You could have written one letter.',
  'The buttons are horn. Real horn. Who sews real horn buttons any more?',
  'It is only rain. It has been only rain for three days.',
  'Tell the inspector nothing. Tell him the weather.',
  'I thought you were dead. We all thought you were dead.',
  'Then whose name is on the mill register?',
  'Sit. Eat something. You look like a ghost wearing a coat.',
];

const ACTION_BEATS: string[] = [
  'A ceiling fan ticks round. Nobody looks at anybody.',
  'Rain finds a hole in the tin roof and starts on a bucket.',
  'The radio plays an old film song, badly tuned.',
  'Somewhere below, a pressure cooker gives up its third whistle.',
  'A moth circles the tube light and loses.',
  'A bus goes past and the whole room shakes.',
  'The dog next door barks at nothing and stops.',
  'Bolts of suiting lean against the wall like tired men.',
];

/** A deterministic generator: the same script every run. */
function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 2 ** 32;
  };
}

interface FillerRow {
  heading: string;
  speakers: string[];
  /** Speaking turns. Default 10. */
  turns?: number;
  opening?: string;
  /** Hand-written blocks inserted after the opening action. */
  extra?: Block[];
  trap?: string;
}

function filler(row: FillerRow, seed: number): AuthoredScene {
  const rnd = lcg(seed);
  const pick = <T>(xs: T[]): T => {
    const v = xs[Math.floor(rnd() * xs.length)];
    if (v === undefined) throw new Error('empty pool');
    return v;
  };
  const people = row.speakers.map(wear).join('; ');
  const blocks: Block[] = [h(row.heading)];
  blocks.push(a(`${row.opening ?? pick(ACTION_BEATS)} ${people}.`));
  if (row.extra) blocks.push(...row.extra);
  const turns = row.turns ?? 10;
  let last = '';
  for (let i = 0; i < turns; i += 1) {
    // Everybody named speaks at least once, in the order named; then at random.
    let who = i < row.speakers.length ? row.speakers[i] : pick(row.speakers);
    if (who === undefined) throw new Error('no speakers');
    if (who === last && row.speakers.length > 1) who = row.speakers[(row.speakers.indexOf(who) + 1) % row.speakers.length] ?? who;
    last = who;
    const parts: Part[] = [];
    if (rnd() < 0.2) parts.push(p(pick(['quietly', 'not looking up', 'too fast', 'beat', 'to himself', 'sharp'])));
    parts.push(pick(LINES));
    if (rnd() < 0.3) parts.push(pick(LINES));
    blocks.push(d(who, ...parts));
    if (rnd() < 0.25) blocks.push(a(pick(ACTION_BEATS)));
  }
  return {
    number: null, heading: row.heading, intExt: null, location: null, timeOfDay: null,
    ...(row.trap === undefined ? {} : { trap: row.trap }),
    blocks,
  };
}

const SHOP_DAY = "INT. RAJAN'S TAILORING SHOP - DAY";
const SHOP_NIGHT = "INT. RAJAN'S TAILORING SHOP - NIGHT";
const KITCHEN = "INT. RAJAN'S FLAT - KITCHEN - NIGHT";
const GATE = 'EXT. SAPTAPUR MILL GATE - NIGHT';

/** A long speech: long enough that pagination may break it with (MORE). */
const LONG_SPEECH = [
  'You want to know about the fire. Everybody wants to know about the fire and nobody wants to know what came before it.',
  'Before it there was a mill with eleven hundred looms and a siren that told the whole town when to wake up and when to eat.',
  'Our father cut suits for the managers and shirts for the weavers, and he charged them the same, and they hated him for it equally.',
  'Then the mill stopped paying, and then the mill stopped, and then one night the mill was burning, and in the morning I had this hand and you had the shop.',
  'That is the whole story. Anything else you heard, you heard from a man in a safari suit.',
];

const handWritten = {
  opening: (): AuthoredScene => ({
    number: null, heading: GATE, intExt: 'EXT', location: 'SAPTAPUR MILL GATE', timeOfDay: 'NIGHT',
    trap: 'GUARD 1 and GUARD 2: numbers in the name. A conventional `SUPER:` in the action, and an all-caps action line at the action margin.',
    blocks: [
      h(GATE),
      a('SUPER: SAPTAPUR, 1998'),
      a(`Rain on a padlocked iron gate taller than a house. Behind it, the black shape of a mill with every window broken. ${wear('GUARD 1')}. ${wear('GUARD 2')}. They share one umbrella and an argument.`),
      d('GUARD 1', 'Two o\'clock. Nobody comes at two o\'clock.'),
      d('GUARD 2', 'Somebody is coming.'),
      a('HEADLIGHTS SWEEP THE GATE.'),
      a(`A figure walks out of them. ${wear('THE STRANGER')}. He does not hurry.`),
      d('THE STRANGER', 'Is there still a tailor on Mill Road?'),
      d('GUARD 1', 'There is a tailor. Whether he is still a tailor, ask him.'),
      d('GUARD 2', p('as the man walks off'), 'He knew the road.'),
      d('GUARD 2', 'Nobody calls it Mill Road any more.'),
    ],
  }),
  firstShop: (): AuthoredScene => ({
    number: null, heading: SHOP_NIGHT, intExt: 'INT', location: "RAJAN'S TAILORING SHOP", timeOfDay: 'NIGHT',
    notCharacters: [],
    trap: 'RAJ and RAJAN in one scene. The date set at the cue margin with nothing spoken under it is on-screen text, not a person. `LATER` on its own line is not a new scene.',
    blocks: [
      h(SHOP_NIGHT),
      centered('MARCH 9, 1998'),
      a(`A narrow shop: a counter, a Singer machine, a mirror with a crack across one corner. ${wear('RAJAN')} is chalking a pattern. ${wear('RAJ')} is asleep on a bolt of suiting.`),
      a('A knock on the shutter. Then another.'),
      d('RAJAN', 'Raj. Raj! Get up. See who it is.'),
      d('RAJ', p('not moving'), 'It is two in the morning, Papa. It is a ghost or the police.'),
      a('RAJAN lifts the shutter halfway. THE STRANGER ducks under it, dripping.'),
      d('THE STRANGER', 'I need a suit. Black. For a funeral.'),
      d('RAJAN', 'Whose funeral?'),
      d('THE STRANGER', 'I will know by the time it is finished.'),
      a('LATER'),
      a('The tape is round THE STRANGER\'s chest. RAJAN reads the numbers aloud and RAJ writes them in a school notebook.'),
      d('RAJAN', 'Chest thirty-eight. Shoulder seventeen and a half.'),
      d('RAJ', 'Seventeen and a half. Same as you, Papa.'),
      a('RAJAN does not answer. He has seen the scar.'),
    ],
  }),
  stationRoad: (): AuthoredScene => ({
    number: null, heading: 'EXT. STATION ROAD - DAY', intExt: 'EXT', location: 'STATION ROAD', timeOfDay: 'DAY',
    trap: 'RAJ and RAJA, one letter apart, talking about RAJAN. An all-caps action line immediately followed by more action, no blank between.',
    blocks: [
      h('EXT. STATION ROAD - DAY'),
      a(`Auto stands, a cinema hoarding, a paan shop with a mirror. A white Ambassador pulls up beside ${wear('RAJ')}. ${wear('RAJA')} leans out.`),
      a('RAJA KILLS THE ENGINE.\nThe street goes quiet in a ring around the car.'),
      d('RAJA', 'You are Rajan\'s boy.'),
      d('RAJ', 'I am Raj. Rajan is my father. You are?'),
      d('RAJA', 'Raja. Easy to remember. Hard to forget.'),
      d('RAJ', 'Raj, Raja, Rajan. Like a joke nobody finishes.'),
      d('RAJA', p('not smiling'), 'Tell your father Seth-ji wants to see the stranger\'s suit before the stranger does.'),
      a('He starts the car. RAJ watches it go, earphones in, music off.'),
    ],
  }),
  superCard: (): AuthoredScene => ({
    number: null, heading: 'EXT. SAPTAPUR MILL - NIGHT - FLASHBACK', intExt: 'EXT', location: 'SAPTAPUR MILL', timeOfDay: 'NIGHT',
    notCharacters: ['SUPER'],
    trap: 'THE HARD SUPER: `SUPER` at the cue margin and the card text at the dialogue margin, exactly the shape of a cue and a speech. Nobody named SUPER is in this film. Then a flashback with YOUNG RAJAN and YOUNG ARJUN — two more names that nest.',
    blocks: [
      h('EXT. SAPTAPUR MILL - NIGHT - FLASHBACK'),
      d('SUPER', '"TWENTY YEARS EARLIER"'),
      a('The mill, whole and lit, a siren winding down. YOUNG RAJAN (25), in a white shirt with the sleeves rolled exactly twice and pressed trousers, waits at the gate. YOUNG ARJUN (15), in a school uniform shirt with the tie in his pocket and a borrowed mill-worker\'s cap, runs up late.'),
      d('YOUNG RAJAN', 'Where were you?'),
      d('YOUNG ARJUN', 'Inside. Looking.'),
      d('YOUNG RAJAN', 'Nobody goes inside after the siren.'),
      d('YOUNG ARJUN', 'Then nobody will see me come out.'),
      a('Behind them a window glows orange. Then another.'),
    ],
  }),
  superBack: (): AuthoredScene => ({
    number: null, heading: SHOP_NIGHT, intExt: 'INT', location: "RAJAN'S TAILORING SHOP", timeOfDay: 'NIGHT',
    notCharacters: ['SUPER'],
    trap: 'The hard SUPER again, bringing us back. The shop at night for the third time.',
    blocks: [
      h(SHOP_NIGHT),
      d('SUPER', '"PRESENT DAY"'),
      a(`${wear('RAJAN')} sits at the dark machine. The half-made black suit hangs on the form like a man without a head.`),
      d('RAJAN', p('to the suit'), 'Who are you for?'),
      a('SILENCE.'),
      a('He switches on the machine.'),
    ],
  }),
  reveal: (): AuthoredScene => ({
    number: null, heading: SHOP_DAY, intExt: 'INT', location: "RAJAN'S TAILORING SHOP", timeOfDay: 'DAY',
    trap: 'THE REVEAL: the man cued THE STRANGER for thirty scenes is cued ARJUN from here. Both are cues as printed; joining them is alias resolution, not the parser\'s job. The long speech may break across a page.',
    blocks: [
      h(SHOP_DAY),
      a(`Morning, the shutter fully up for once. ${wear('THE STRANGER')} stands in front of the cracked mirror in the finished black suit. ${wear('RAJAN')} kneels, pinning the hem.`),
      d('THE STRANGER', 'You still pin from the left.'),
      d('RAJAN', 'Everybody pins from the left.'),
      d('THE STRANGER', 'Our father pinned from the right. You were the only one who did it wrong.'),
      a('RAJAN stops. Slowly stands. THE STRANGER takes off the flat cap.'),
      a('It is ARJUN. Twenty years older than the photograph in the drawer, and the same.'),
      d('RAJAN', 'Arjun.'),
      d('ARJUN', 'Bhaiya.'),
      d('RAJAN', 'They said you burned with the mill.'),
      d('ARJUN', ...LONG_SPEECH),
      d('RAJAN', 'Then whose funeral is the suit for?'),
      d('ARJUN', 'Dhanraj\'s. He just does not know it yet.'),
    ],
  }),
  clinic: (): AuthoredScene => ({
    number: null, heading: "INT. DR. MEHTA'S CLINIC - DAY", intExt: 'INT', location: "DR. MEHTA'S CLINIC", timeOfDay: 'DAY',
    trap: 'A title with a full stop inside the heading as well as the cue. The full stop in DR. is not a heading separator.',
    blocks: [
      h("INT. DR. MEHTA'S CLINIC - DAY"),
      a(`A waiting room of plastic chairs and a calendar from four years ago. ${wear('DR. MEHTA')} unwraps the bandage on ${wear('ARJUN')}.`),
      d('DR. MEHTA', 'This was never treated properly.'),
      d('ARJUN', 'It was treated by a river.'),
      d('DR. MEHTA', p('beat'), 'I signed a death certificate in your name, you know. I was told there was a body.'),
      d('ARJUN', 'Who told you?'),
      d('DR. MEHTA', 'A man in a safari suit.'),
    ],
  }),
  clinicNoStop: (): AuthoredScene => ({
    number: null, heading: "INT. DR. MEHTA'S CLINIC - NIGHT", intExt: 'INT', location: "DR. MEHTA'S CLINIC", timeOfDay: 'NIGHT',
    trap: 'The same doctor cued DR MEHTA, no full stop, as a hurried writer types it. Mechanically the same name.',
    blocks: [
      h("INT. DR. MEHTA'S CLINIC - NIGHT"),
      a(`The shutters down. ${wear('DR MEHTA')} opens a steel cupboard of files. ${wear('RAJAN')} holds the torch.`),
      d('DR MEHTA', 'Nineteen seventy-eight. Here. Signed by me, witnessed by Dhanraj.'),
      d('RAJAN', 'You knew.'),
      d('DR MEHTA', 'I knew what I was paid to know.'),
    ],
  }),
  landlady: (): AuthoredScene => ({
    number: null, heading: SHOP_DAY, intExt: 'INT', location: "RAJAN'S TAILORING SHOP", timeOfDay: 'DAY',
    trap: 'MRS. KAPOOR first heard from upstairs (O.S.), then in the room. The shop by day again.',
    blocks: [
      h(SHOP_DAY),
      a(`${wear('RAJAN')} irons a collar with a coal iron. Footsteps overhead, and a dog.`),
      d('MRS. KAPOOR (O.S.)', 'Rajan-ji! The first of the month was a week ago!'),
      d('RAJAN', p('calling up'), 'Coming, Mrs. Kapoor!'),
      a(`She comes down anyway. ${wear('MRS. KAPOOR')}.`),
      d('MRS. KAPOOR', 'A man in a grey coat sleeps in your shop now? Is that a lodger? Lodgers pay rent.'),
      d('RAJAN', 'He is a customer.'),
      d('MRS. KAPOOR', 'Customers go home.'),
    ],
  }),
  landladyNoStop: (): AuthoredScene => ({
    number: null, heading: 'INT. KAPOOR HOUSE - STAIRCASE - NIGHT', intExt: 'INT', location: 'KAPOOR HOUSE', timeOfDay: 'NIGHT',
    trap: 'MRS KAPOOR without the full stop, (O.S.) without the full stops either.',
    blocks: [
      h('INT. KAPOOR HOUSE - STAIRCASE - NIGHT'),
      a(`A staircase with a carpet held down by brass rods. ${wear('RAJ')} creeps up it, shoes in hand.`),
      d('MRS KAPOOR (O.S)', 'Who is that? I have a dog and a husband and only one of them is asleep!'),
      d('RAJ', 'It is Raj, aunty. Papa sent the rent.'),
      a(`A door opens. ${wear('MRS KAPOOR')}.`),
      d('MRS KAPOOR', 'At midnight. Your father pays rent like a thief.'),
    ],
  }),
  police: (): AuthoredScene => ({
    number: null, heading: 'INT. POLICE CHOWKI - DAY', intExt: 'INT', location: 'POLICE CHOWKI', timeOfDay: 'DAY',
    trap: 'A title cue (INSPECTOR SAWANT).',
    blocks: [
      h('INT. POLICE CHOWKI - DAY'),
      a(`One room, one desk, one constable asleep in the corner. ${wear('INSPECTOR SAWANT')} eats peanuts from a newspaper cone. ${wear('RAJAN')} stands; there is no second chair.`),
      d('INSPECTOR SAWANT', 'A dead man ordered a suit from you. And you came to tell me.'),
      d('RAJAN', 'I came to ask if he is dead.'),
      d('INSPECTOR SAWANT', 'Everybody on the mill register is dead, Rajan. It is the safest list in Saptapur.'),
    ],
  }),
  policeHome: (): AuthoredScene => ({
    number: null, heading: "INT. SAWANT'S HOUSE - NIGHT", intExt: 'INT', location: "SAWANT'S HOUSE", timeOfDay: 'NIGHT',
    trap: 'The same inspector cued SAWANT, no title, at home. A different cue for one person.',
    blocks: [
      h("INT. SAWANT'S HOUSE - NIGHT"),
      a(`A television with the sound off. ${wear('SAWANT')}. ${wear('ARJUN')} stands in the doorway, dripping.`),
      d('SAWANT', 'You should have stayed dead. It was a good arrangement.'),
      d('ARJUN', 'For whom?'),
      d('SAWANT', 'For everybody who signed it.'),
    ],
  }),
  climaxGate: (): AuthoredScene => ({
    number: null, heading: GATE, intExt: 'EXT', location: 'SAPTAPUR MILL GATE', timeOfDay: 'NIGHT',
    trap: 'The opening heading, repeated at the climax. GUARD 2 speaks, action interrupts, GUARD 2 resumes with (CONT\'D).',
    blocks: [
      h(GATE),
      a(`The same gate, the same rain. ${wear('GUARD 1')}. ${wear('GUARD 2')}. The Ambassador's headlights. ${wear('RAJA')} at the wheel; ${wear('SETH DHANRAJ')} in the back.`),
      d('GUARD 2', 'Seth-ji. Nobody comes at two o\'clock.'),
      a('BANG. BANG.\nTwo shots, somewhere inside the mill.'),
      d('GUARD 2 (CONT\'D)', 'Except tonight, everybody comes at two o\'clock.'),
      d('SETH DHANRAJ', 'Open it.'),
      d('GUARD 1', 'The key is with the inspector, Seth-ji.'),
      d('RAJA', p('getting out'), 'Then the inspector opens it.'),
    ],
  }),
  climaxShed: (): AuthoredScene => ({
    number: null, heading: 'INT. SAPTAPUR MILL - WEAVING SHED - NIGHT', intExt: 'INT', location: 'SAPTAPUR MILL', timeOfDay: 'NIGHT',
    trap: 'RAJ, RAJA, RAJAN and ARJUN in one scene, every one of them speaking. A run of all-caps action lines.',
    blocks: [
      h('INT. SAPTAPUR MILL - WEAVING SHED - NIGHT'),
      a(`Eleven hundred dead looms in rows. Moonlight through the broken roof. ${wear('ARJUN')}, now in the black suit. ${wear('RAJAN')}. ${wear('RAJ')} behind a loom. ${wear('RAJA')} with a torch. ${wear('SETH DHANRAJ')}.`),
      a('THE TORCH FINDS ARJUN.'),
      d('SETH DHANRAJ', 'A good suit. Who made it?'),
      d('RAJAN', 'I did.'),
      d('RAJA', 'Seth-ji, the boy is here too. Rajan\'s boy.'),
      d('RAJ', p('stepping out'), 'Raj. My name is Raj.'),
      d('ARJUN', 'Twenty years, Dhanraj. I came back to be buried properly.'),
      a('BLACKOUT.'),
      a('The torch is gone. Somebody runs. A loom shuttle clatters across the floor.'),
      d('SETH DHANRAJ (O.S.)', 'Raja! RAJA!'),
      d('RAJA (O.S.)', 'I cannot see!'),
      a('THE LIGHTS COME UP. The whole shed. Every tube light the mill has left.'),
      a(`INSPECTOR SAWANT is at the switchboard, in full uniform, cane under his arm.`),
      d('INSPECTOR SAWANT', 'Everybody on the register is dead. Everybody not on it, hands where I can see them.'),
    ],
  }),
  ending: (): AuthoredScene => ({
    number: null, heading: SHOP_DAY, intExt: 'INT', location: "RAJAN'S TAILORING SHOP", timeOfDay: 'DAY',
    trap: 'The last of many visits to the shop by day. A final SUPER card typed as a cue.',
    notCharacters: ['SUPER'],
    blocks: [
      h(SHOP_DAY),
      a(`The shutter all the way up. ${wear('RAJAN')} cuts cloth. ${wear('ARJUN')} threads a needle, the burned hand steady. ${wear('RAJ')} sweeps. ${wear('MEERA')} comes in with three glasses of tea.`),
      d('MEERA', 'Three tailors and one broom. This shop will be rich.'),
      d('RAJ', 'Four tailors. I am learning.'),
      d('ARJUN', 'Measure twice.'),
      d('RAJAN', 'Cut once.'),
      d('SUPER', '"THE MILL REOPENED IN 2001 AS A MARKET. THE SHOP IS STILL THERE."'),
    ],
  }),
};

// ---------------------------------------------------------------------------
// The running order.
// ---------------------------------------------------------------------------

type Entry = { hand: keyof typeof handWritten } | FillerRow;

const ORDER: Entry[] = [
  { hand: 'opening' },
  { hand: 'firstShop' },
  { heading: KITCHEN, speakers: ['MEERA', 'RAJAN', 'RAJ'], turns: 12, trap: 'The flat\'s kitchen, the first of several visits.' },
  { hand: 'landlady' },
  { hand: 'stationRoad' },
  { heading: "INT. DHANRAJ'S GODOWN - DAY", speakers: ['SETH DHANRAJ', 'RAJA'], turns: 10 },
  { heading: SHOP_DAY, speakers: ['RAJAN', 'THE STRANGER'], turns: 10, opening: 'The first fitting. The black cloth is basted with white thread.', trap: 'The shop by day.' },
  { heading: SHOP_DAY, speakers: ['RAJAN', 'RAJ'], turns: 8, opening: 'An hour later. The same table, the same cloth, cut now.', trap: 'THE SAME HEADING TWICE IN A ROW: a new heading after a time jump is a new scene.' },
  { heading: 'EXT. MILL ROAD - NIGHT', speakers: ['THE STRANGER', 'GUARD 2'], turns: 8 },
  { heading: KITCHEN, speakers: ['MEERA', 'RAJAN'], turns: 10 },
  { heading: 'INT. TEA STALL - DAY', speakers: ['RAJ', 'RAJA', 'THE STRANGER'], turns: 12, trap: 'RAJ and RAJA again, with the stranger.' },
  { hand: 'police' },
  { heading: SHOP_NIGHT, speakers: ['RAJAN', 'THE STRANGER'], turns: 12 },
  { heading: "INT. DHANRAJ'S GODOWN - NIGHT", speakers: ['SETH DHANRAJ', 'RAJA', 'INSPECTOR SAWANT'], turns: 12 },
  { heading: 'EXT. RAILWAY OVERBRIDGE - DAY', speakers: ['RAJ', 'MEERA'], turns: 10 },
  { heading: SHOP_DAY, speakers: ['RAJAN', 'MRS. KAPOOR', 'RAJ'], turns: 10 },
  { heading: GATE, speakers: ['GUARD 1', 'GUARD 2', 'RAJA'], turns: 10, opening: 'The gate again. A different night, the same umbrella.', trap: 'The opening heading repeated mid-film.' },
  { heading: KITCHEN, speakers: ['RAJ', 'MEERA', 'RAJAN'], turns: 12 },
  { hand: 'clinic' },
  { heading: SHOP_DAY, speakers: ['RAJAN', 'THE STRANGER', 'MRS. KAPOOR'], turns: 12 },
  { heading: 'EXT. STATION ROAD - NIGHT', speakers: ['RAJA', 'RAJ'], turns: 10, trap: 'Station Road by night; RAJ and RAJA.' },
  { heading: "INT. DHANRAJ'S HOUSE - DINING ROOM - NIGHT", speakers: ['SETH DHANRAJ', 'INSPECTOR SAWANT', 'DR. MEHTA'], turns: 14 },
  { hand: 'superCard' },
  { heading: 'INT. SAPTAPUR MILL - WEAVING SHED - NIGHT - FLASHBACK', speakers: ['YOUNG ARJUN', 'YOUNG RAJAN'], turns: 8, opening: 'Smoke along the ceiling. YOUNG ARJUN (15) in the school shirt, the tie gone, the borrowed cap gone; YOUNG RAJAN (25) in the white shirt, one sleeve on fire and beaten out.', trap: 'A second flashback scene; the YOUNG names again.' },
  { hand: 'superBack' },
  { heading: KITCHEN, speakers: ['MEERA', 'RAJAN'], turns: 10 },
  { heading: 'EXT. MILL ROAD - DAY', speakers: ['THE STRANGER', 'RAJ'], turns: 10 },
  { hand: 'landladyNoStop' },
  { heading: SHOP_DAY, speakers: ['RAJAN', 'RAJ', 'RAJA'], turns: 12, trap: 'RAJ, RAJA and RAJAN in the shop together.' },
  { heading: "INT. DHANRAJ'S GODOWN - DAY", speakers: ['RAJA', 'SETH DHANRAJ'], turns: 10 },
  { hand: 'reveal' },
  { heading: SHOP_NIGHT, speakers: ['ARJUN', 'RAJAN', 'RAJ'], turns: 14, trap: 'ARJUN cued by name from here on.' },
  { heading: KITCHEN, speakers: ['MEERA', 'ARJUN', 'RAJAN'], turns: 14 },
  { hand: 'clinicNoStop' },
  { heading: 'EXT. RAILWAY OVERBRIDGE - NIGHT', speakers: ['ARJUN', 'RAJ'], turns: 10 },
  { hand: 'policeHome' },
  { heading: "INT. DHANRAJ'S HOUSE - DINING ROOM - NIGHT", speakers: ['SETH DHANRAJ', 'RAJA'], turns: 10 },
  { heading: SHOP_DAY, speakers: ['RAJAN', 'MRS. KAPOOR', 'ARJUN'], turns: 12 },
  { heading: 'INT. TEA STALL - NIGHT', speakers: ['RAJ', 'RAJA'], turns: 10 },
  { heading: KITCHEN, speakers: ['MEERA', 'RAJ', 'ARJUN', 'RAJAN'], turns: 14 },
  { heading: "INT. DR. MEHTA'S CLINIC - DAY", speakers: ['DR. MEHTA', 'RAJAN', 'ARJUN'], turns: 10 },
  { heading: SHOP_DAY, speakers: ['RAJAN', 'ARJUN'], turns: 12 },
  { heading: 'INT. POLICE CHOWKI - NIGHT', speakers: ['INSPECTOR SAWANT', 'ARJUN', 'RAJAN'], turns: 12 },
  { heading: GATE, speakers: ['GUARD 2', 'GUARD 1'], turns: 8, opening: 'Two nights before the end. GUARD 2 has a new muffler.' },
  { heading: "INT. DHANRAJ'S GODOWN - NIGHT", speakers: ['SETH DHANRAJ', 'RAJA', 'GUARD 1'], turns: 12 },
  { heading: SHOP_NIGHT, speakers: ['RAJAN', 'ARJUN', 'MEERA', 'RAJ'], turns: 16 },
  { heading: 'EXT. STATION ROAD - DAY', speakers: ['RAJ', 'RAJA'], turns: 10, trap: 'Station Road by day, a second time.' },
  { heading: KITCHEN, speakers: ['MEERA', 'RAJAN'], turns: 10 },
  { hand: 'climaxGate' },
  { hand: 'climaxShed' },
  { heading: 'EXT. SAPTAPUR MILL GATE - DAWN', speakers: ['INSPECTOR SAWANT', 'GUARD 1', 'GUARD 2', 'RAJAN'], turns: 10, trap: 'The gate at DAWN — same location, a different time.' },
  { heading: "INT. DR. MEHTA'S CLINIC - DAY", speakers: ['DR. MEHTA', 'ARJUN', 'RAJ'], turns: 10 },
  { heading: KITCHEN, speakers: ['MEERA', 'ARJUN', 'RAJAN', 'RAJ'], turns: 12 },
  { hand: 'ending' },
];

export const O_SCENES: AuthoredScene[] = ORDER.map((e, i) =>
  'hand' in e ? handWritten[e.hand]() : filler(e, 1009 + i * 7919),
);
