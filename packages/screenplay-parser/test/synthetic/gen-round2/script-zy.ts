/**
 * zy — SAAT DHAAGE, a wordless fashion film in screenplay form: eight scenes,
 * one model in eight looks across a city in the rain, and not one line of
 * dialogue. Fashion films, music videos and ad films can be written this
 * way, and they are costume work from the first line to the last.
 *
 * No scene has a speaker, so every truth scene lists none. Every name, place
 * and label is invented.
 */
import { a, h, t } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, ...paragraphs: string[]): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...paragraphs.map((p) => a(p))],
});

export const ZY_TITLE = { Title: 'SAAT DHAAGE', Credit: 'a fashion film by', Author: 'Placeholder Writer' };

export const ZY_SCENES: AuthoredScene[] = [
  scene('EXT. MARINE PROMENADE - DAWN',
    'Grey sea, grey sky. The MODEL (24) walks into the wind in an ivory handloom sari, the pleats pinned with a silver brooch shaped like a needle. The pallu lifts behind her like a sail.',
    'She does not look at the sea. She looks at her hands, which are stained with indigo to the wrist.'),
  scene('INT. TRAM CAR - MOVING - DAY',
    'A wooden tram with brass rails. The Model, now in a rust ajrakh-print kurta with a mirror-work belt, sits beside an OLD WOMAN in a green nine-yard sari with a red border, tucked between the knees.',
    'The Old Woman threads a needle without looking. The Model watches the thread go through. Rain starts on the windows.'),
  scene('EXT. FLOWER MARKET - DAY',
    'Mountains of marigold under tarpaulin. A FLOWER SELLER in a faded orange vest and a checked lungi throws a string of flowers over the Model\'s wrist.',
    'She is in a yellow chanderi anarkali that darkens where the rain hits it. The marigold string bleeds orange into the sleeve.'),
  scene('INT. TAILOR\'S ATTIC - DAY',
    'Bolts of cloth to the rafters, one bulb on a wire. The TAILOR (60s), white vest and dhoti, a tape round his neck, pins a muslin toile on the Model at the shoulder.',
    'He chalks a line across her back. He steps away. The toile hangs like a drawing of a dress.'),
  scene('EXT. ROOFTOP WATER TANKS - DUSK',
    'Black plastic tanks, a sky the colour of a bruise. The Model in an indigo shibori kaftan, barefoot on wet concrete. A BOY in a school shirt and shorts flies a paper kite between the tanks.',
    'The wind takes the kaftan and the kite at the same moment, in the same direction.'),
  scene('INT. OLD CINEMA HALL - NIGHT',
    'Empty red seats, peeling gold paint. The Model in a black velvet jacket cut like a sherwani, over wide silk palazzos, sits alone in the middle row.',
    'The projector beam finds her. Dust turns in it like sequins.'),
  scene('EXT. HARBOUR STEPS - NIGHT',
    'Rain on the steps down to the water. FISHERWOMEN in purple-and-green checked saris carry baskets on their heads past the Model, who wears a clear raincoat over a silver tissue lehenga.',
    'One of them reaches out and straightens the Model\'s dupatta without breaking step.'),
  scene('INT. MIRROR ROOM - NIGHT',
    'A room of mirrors with damp in the corners. The Model in the ivory sari from the first scene, soaked through. She unpins the silver brooch and lets the pleats fall.',
    'SUPER: SAAT DHAAGE. MONSOON.',
  ),
];

/** Closes the film, after the last scene. */
export const ZY_END = t('FADE OUT.');
