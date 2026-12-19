/**
 * n — an animated episode. Animation scripts are screenplay format with far
 * more action than dialogue, sound effects in capitals on lines of their own,
 * a talking object that is a full character (here an umbrella and a kettle),
 * and a crowd. "Costume" here is the character's model sheet: the umbrella's
 * patches and the boy's raincoat are as much wardrobe as any saree.
 *
 * Every name and place is invented.
 */
import { a, d, h, p, t } from './layout.js';
import type { AuthoredScene } from './model.js';

export const N_TITLE = {
  Title: 'CHHOTU AUR CHHATRI',
  Credit: 'Episode 7: "The Monsoon Parade"',
  Author: 'Placeholder Animation Studio',
  'Draft date': 'Recording draft',
};

export const N_SCENES: AuthoredScene[] = [
  {
    number: null, heading: "INT. DADI'S KITCHEN - MORNING", intExt: 'INT', location: "DADI'S KITCHEN", timeOfDay: 'MORNING',
    trap: 'A talking kettle. An all-caps sound effect on its own line, immediately followed by an action line with no blank between.',
    blocks: [
      h("INT. DADI'S KITCHEN - MORNING"),
      a('Rain hammers the window. Steam curls off KETLI, a dented aluminium kettle with a blue enamel lid worn like a beret and two dents for eyes. She is on the stove and furious about it.'),
      a('WHEEEEEEEE!\nKETLI\'s lid rattles like a drum roll.'),
      d('KETLI', p('boiling'), 'Somebody! Anybody! Before I lose my lid!'),
      a('CHHOTU (8) skids in on socks. Yellow raincoat over his school uniform, the hood up indoors for no reason, one gumboot on and the other in his hand.'),
      d('CHHOTU', 'Got you, Ketli!'),
      a('He yanks her off the flame. SSSSSSS. KETLI sighs a long cloud of steam.'),
      d('KETLI', 'My hero. Your hood is on backwards.'),
    ],
  },
  {
    number: null, heading: "INT. DADI'S HOUSE - HALLWAY - CONTINUOUS", intExt: 'INT', location: "DADI'S HOUSE", timeOfDay: 'CONTINUOUS',
    trap: 'The second talking object speaks first from INSIDE a stand — (O.S.) — and then on screen.',
    blocks: [
      h("INT. DADI'S HOUSE - HALLWAY - CONTINUOUS"),
      a('An umbrella stand by the door. Inside it, folded tight, CHHATRI: a big black umbrella with a bamboo handle, three mismatched patches (one red check, one floral, one denim) and a bent spoke he is sensitive about.'),
      d('CHHATRI (O.S.)', p('muffled'), 'Is it raining? Tell me it is raining.'),
      a('CHHOTU pulls him out. FWOOMP! CHHATRI springs open and spins, flinging drops across the wall.'),
      d('CHHATRI', 'It is raining! Parade day! Monsoon Parade day!'),
      d('CHHOTU', 'Dadi says we are not allowed to go.'),
      d('CHHATRI', p('slowly folding'), 'Dadi says a lot of things.'),
    ],
  },
  {
    number: null, heading: "INT. DADI'S HOUSE - FRONT ROOM - CONTINUOUS", intExt: 'INT', location: "DADI'S HOUSE", timeOfDay: 'CONTINUOUS',
    joint: { 'CHHOTU AND CHHATRI': ['CHHOTU', 'CHHATRI'] },
    trap: 'A joint cue: two characters speak one line together, typed as one cue. Two people speak; neither is called CHHOTU AND CHHATRI.',
    blocks: [
      h("INT. DADI'S HOUSE - FRONT ROOM - CONTINUOUS"),
      a('DADI (70s) sits knitting something enormous and orange. Purple cardigan over a white cotton saree, thick glasses on a chain, a hearing aid she switches off when it suits her.'),
      d('DADI', 'The parade route floods every year. Every year the drain eats somebody\'s chappal.'),
      d('CHHOTU AND CHHATRI', 'Pleeeeease.'),
      d('DADI', p('switching the hearing aid off'), 'What? Can\'t hear you.'),
      a('KETLI clanks in from the kitchen on her little tin feet.'),
      d('KETLI', 'Take me. I will keep him warm and I will keep him honest.'),
      d('DADI', p('switching it back on'), 'Fine. But you wear the orange scarf.'),
      a('The enormous orange thing is a scarf. It is three metres long.'),
    ],
  },
  {
    number: null, heading: 'EXT. GALI - DAY', intExt: 'EXT', location: 'GALI', timeOfDay: 'DAY',
    silent: ['KETLI', 'CHHATRI'],
    trap: 'A crowd cue (`KIDS`) and a loudspeaker announcer who is never seen. Sound effects in capitals inside the action.',
    blocks: [
      h('EXT. GALI - DAY'),
      a('A narrow lane turned river, ankle deep. Paper boats everywhere. KIDS in raincoats of every colour splash in a ragged line behind a cycle-cart with a loudspeaker tied to it. CHHOTU marches with CHHATRI held high, the orange scarf wound round his neck four times and still dragging. KETLI rides in his raincoat pocket, lid poking out.'),
      d('PARADE ANNOUNCER (V.O.)', p('through crackling loudspeaker'), 'Mon-soon Pa-rade! Best umbrella wins a samosa!'),
      d('KIDS', 'SAMOSA! SAMOSA! SAMOSA!'),
      a('KRA-KOOOOM!'),
      a('Thunder. Everybody looks up.'),
    ],
    offScreen: ['PARADE ANNOUNCER'],
  },
  {
    number: null, heading: 'EXT. SKY ABOVE THE GALI - CONTINUOUS', intExt: 'EXT', location: 'SKY ABOVE THE GALI', timeOfDay: 'CONTINUOUS',
    silent: ['CHHOTU', 'CHHATRI', 'KIDS'],
    trap: 'The villain is a cloud with a hyphenated name. Heavy action, one short line of dialogue.',
    blocks: [
      h('EXT. SKY ABOVE THE GALI - CONTINUOUS'),
      a('The clouds pile up, roll over, and grow a face. BADAL-BHOOT: a storm cloud with lightning for eyebrows, a raggedy grey shawl of drizzle trailing off his shoulders, and a crown of rusty TV antennas.'),
      d('BADAL-BHOOT', 'NOBODY... PARADES... IN MY RAIN!'),
      a('He inhales. The whole sky inhales.'),
      a('WHOOOOOSH!'),
      a('A gust tears down the lane. Raincoats balloon. Paper boats capsize. CHHATRI inverts with a horrible SPROING and drags CHHOTU off his feet.'),
    ],
  },
  {
    number: null, heading: 'EXT. ROOFTOPS - DAY', intExt: 'EXT', location: 'ROOFTOPS', timeOfDay: 'DAY',
    silent: ['BADAL-BHOOT'],
    trap: 'The talking object is now a vehicle: action-heavy, short lines, a parenthetical carrying the only spoken line of a beat.',
    blocks: [
      h('EXT. ROOFTOPS - DAY'),
      a('CHHOTU hangs from CHHATRI\'s handle, sailing over water tanks and clothes lines. A row of drying kurtas waves past like flags. KETLI clings to the scarf, rattling.'),
      d('CHHOTU', 'Chhatri! Turn right!'),
      d('CHHATRI', 'I am an umbrella! I do not have a right!'),
      d('KETLI', p('a tiny voice, lid clamped shut'), 'Eeeeee.'),
      a('CLANG-CLANG-CLANG! They bounce off a satellite dish, a pigeon coop, a TV antenna.'),
      a('SPLAT.'),
      a('They land in a heap on the last roof, face to face with BADAL-BHOOT.'),
    ],
  },
  {
    number: null, heading: 'EXT. LAST ROOFTOP - DAY', intExt: 'EXT', location: 'LAST ROOFTOP', timeOfDay: 'DAY',
    trap: 'The same characters, a new heading on a nearly identical location. An all-caps sound effect immediately before dialogue.',
    blocks: [
      h('EXT. LAST ROOFTOP - DAY'),
      a('BADAL-BHOOT looms, dripping. CHHOTU gets up, soaked, raincoat torn at one sleeve, and holds CHHATRI out like a sword. CHHATRI pops himself right side out with a THWUNK.'),
      d('CHHOTU', 'Why do you hate parades?'),
      d('BADAL-BHOOT', p('a pause; quieter'), 'Nobody... ever... invites... the cloud.'),
      a('Beat. KETLI pushes her lid up.'),
      d('KETLI', 'Well. That is just sad.'),
      d('CHHOTU', 'You can be in it! You can be the best umbrella!'),
      d('BADAL-BHOOT', 'I AM... NOT... AN UMBRELLA.'),
      d('CHHATRI', 'Nobody is perfect.'),
    ],
  },
  {
    number: null, heading: 'EXT. GALI - LATER', intExt: 'EXT', location: 'GALI', timeOfDay: 'LATER',
    silent: ['DADI', 'KIDS', 'CHHOTU'],
    trap: 'A return to the lane with `LATER` as the time: a new scene by heading, though LATER on its own line would not be.',
    blocks: [
      h('EXT. GALI - LATER'),
      a('The parade, back on. At its head floats BADAL-BHOOT, shrunk to the size of a bus, raining gently on nobody. DADI watches from her doorway in her purple cardigan, a samosa in each hand. The KIDS splash behind. CHHOTU marches, wet, happy, the orange scarf now tied round BADAL-BHOOT like a sash.'),
      d('PARADE ANNOUNCER (V.O.)', 'And the samosa for best umbrella goes to... the cloud?'),
      d('BADAL-BHOOT', p('tearing up; it rains harder'), 'Nobody has ever given me a samosa.'),
      d('CHHATRI', 'Do not cry on it. It will go soggy.'),
      a('PLOP. It goes soggy.'),
      t('IRIS OUT.'),
    ],
    offScreen: ['PARADE ANNOUNCER'],
  },
];
