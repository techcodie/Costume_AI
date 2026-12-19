/**
 * w3 — POLAROID FORTY, a five-scene short on a night shoot: between two takes
 * a costume assistant finds a pearl missing from the bride's nose ring and has
 * to make it match the continuity polaroid before the camera turns over again.
 *
 * Every scene carries SHOT HEADINGS — CLOSE ON, INSERT, a POV, ANGLE ON,
 * EXTREME CLOSE UP, WIDE ON, ON <something> — and two markers from the
 * secondary-heading vocabulary, BACK TO SCENE and LATER: capitals at the
 * action margin, on a line of their own, exactly where a slugline would sit.
 * None of them starts a scene. Scene 4's slugline ends `MOMENTS LATER`, and
 * a full slugline does start one, whatever its time of day.
 *
 * Every name, place and line is invented.
 */
import { a, d, h, p, t, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, blocks: Block[]): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
});

export const W3_TITLE = { Title: 'POLAROID FORTY', Credit: 'written by', Author: 'Placeholder Writer' };

/** Every shot heading and secondary marker in the script, by its text. */
export const W3_SHOTS: ReadonlySet<string> = new Set([
  'CLOSE ON THE POLAROID WALL',
  "TARA'S POV",
  'BACK TO SCENE',
  'ANGLE ON THE MONITOR',
  'INSERT - THE CONTINUITY POLAROID',
  'LATER',
  'WIDE ON THE BRIDAL ROOM',
  'EXTREME CLOSE UP - THE NATH',
  "ON TARA'S HANDS",
  'CLOSE ON HER PALM',
]);

/** A shot heading is typed as action in capitals; only the declared ones are allowed. */
function shot(text: string): Block {
  if (!W3_SHOTS.has(text)) throw new Error(`w3: "${text}" is not a declared shot heading`);
  return a(text);
}

export const W3_END: Block = t('FADE OUT.');

export const W3_SCENES: AuthoredScene[] = [
  scene('INT. COSTUME TRUCK - NIGHT', [
    a('A narrow corridor of garment rails, every costume bagged and tagged by scene number. TARA (24), costume assistant, black cotton kurta, a pincushion strapped to her wrist and a tape measure round her neck, steams the hem of a red lehenga on an ironing board.'),
    a('BHUPEN (58), wardrobe supervisor, half-moon glasses, a grey cardigan over a starched white shirt, climbs the steps with a torch and a cloth-bound ledger.'),
    d('BHUPEN', 'Scene forty. The bride. Who dressed her for the first take?'),
    d('TARA', 'I did.'),
    d('BHUPEN', 'Then you photographed her.'),
    d('TARA', 'Front, back, both sides, and the hands.'),
    shot('CLOSE ON THE POLAROID WALL'),
    a('Rows of polaroids pinned under scene numbers. Under 40, the bride: a red Banarasi lehenga, a gold nath with a cluster of seven pearls round a ruby drop, the chain looped up to her left ear.'),
    d('BHUPEN', 'Count the pearls.'),
    shot("TARA'S POV"),
    a('The polaroid, close. One, two, three, four, five, six, seven. The ruby in the middle.'),
    shot('BACK TO SCENE'),
    d('TARA', 'Seven.'),
    d('BHUPEN', p('handing her the torch'), 'Then go and count them on her face.'),
  ]),
  scene('EXT. HAVELI SET - COURTYARD - NIGHT', [
    a('A haveli of plywood and plaster under fairy lights, a mandap of marigolds, cables everywhere. Crew in black. RUSTOM (35), second assistant director, walkie on his hip, cap on backwards, waves Tara through the cables.'),
    d('RUSTOM', 'Two minutes, costume. We are going again.'),
    shot('ANGLE ON THE MONITOR'),
    a('The last take frozen on the screen: the bride mid-turn, the nath catching the light.'),
    shot('INSERT - THE CONTINUITY POLAROID'),
    a('Tara holds the polaroid up beside the monitor. Seven pearls in the photograph. On the screen, six.'),
    shot('BACK TO SCENE'),
    d('TARA', 'Hold the turnover. She has lost a pearl.'),
    d('RUSTOM', 'One pearl. Nobody will see one pearl.'),
    d('TARA', 'The camera saw seven in the wide.'),
    shot('LATER'),
    a('The crew sit on apple boxes. Rustom paces. Tara is on her knees on the marigold carpet with the torch, sweeping the petals aside with her palm.'),
    d('RUSTOM', p('into the walkie'), 'Costume says ten minutes.'),
  ]),
  scene('INT. HAVELI SET - BRIDAL ROOM - NIGHT', [
    shot('WIDE ON THE BRIDAL ROOM'),
    a('A canopy bed, brass lamps, a mirror with painted flowers. NOOR (29), the lead, sits very still on the bed in the red lehenga, the heavy net dupatta pinned to her hair with twelve gold pins, her hands hennaed to the elbow.'),
    d('NOOR', 'Is it my nose ring?'),
    d('TARA', 'It is your nose ring.'),
    shot('EXTREME CLOSE UP - THE NATH'),
    a('Six pearls on their wire. A bare loop of gold where the seventh was.'),
    d('NOOR', 'I sneezed in the last take.'),
    d('TARA', p('opening her kit'), 'Then the pearl is in the marigolds.'),
    d('NOOR', 'Bhupen-da will kill you.'),
    d('TARA', 'Slowly. He keeps a ledger.'),
  ]),
  scene('INT. HAVELI SET - BRIDAL ROOM - MOMENTS LATER', [
    shot("ON TARA'S HANDS"),
    a('A pearl from her own kit, a shade whiter than the others. Fine brass wire, flat-nosed pliers. She threads it onto the bare loop and closes the wire with one squeeze.'),
    d('NOOR', 'It does not match.'),
    d('TARA', 'Not in daylight. Under fairy lights it matches.'),
    a('Bhupen in the doorway, the ledger under his arm. He takes off his glasses, looks, puts them back on.'),
    d('BHUPEN', 'Seven.'),
    d('TARA', 'Seven.'),
    d('BHUPEN', 'Write it in the book. Scene forty, nath, one pearl replaced, take three onward.'),
  ]),
  scene('EXT. COSTUME TRUCK - DAWN', [
    a('The set is being struck. Garment bags go up the ramp in a line. Tara sits on the truck steps, her kurta creased, the pincushion still on her wrist.'),
    shot('CLOSE ON HER PALM'),
    a('A single pearl, a shade yellower than the six. Found in the marigolds.'),
    a('Bhupen sits down beside her with two glasses of chai and holds one out.'),
    d('BHUPEN', 'Keep it. Tomorrow we shoot the reception, and she wears the same nath.'),
    d('TARA', 'With six old pearls and one new one?'),
    d('BHUPEN', 'With seven pearls. That is all the polaroid knows.'),
  ]),
];
