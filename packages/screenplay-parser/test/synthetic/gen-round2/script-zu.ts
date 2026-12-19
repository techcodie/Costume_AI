/**
 * zu — THE SANGEET, a wedding designer's long day, written with sluglines
 * long enough to WRAP. Screenwriting software wraps a scene heading at the
 * right margin like any paragraph, so on the printed page (and in a text or
 * PDF export) the end of the heading — very often the time of day, the thing
 * a costume breakdown needs from it — lands on a second line at the heading's
 * own margin, in capitals, with no blank line before it.
 *
 * Five of the six headings wrap; one short heading is the control. The
 * Fountain and FDX carry each heading as one line, as their writers typed it.
 *
 * Every name, place and line is invented.
 */
import { a, d, h, p, t } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, blocks: AuthoredScene['blocks'], trap?: string): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
  ...(trap === undefined ? {} : { trap }),
});

export const ZU_TITLE = { Title: 'THE SANGEET', Credit: 'written by', Author: 'Placeholder Writer' };

export const ZU_SCENES: AuthoredScene[] = [
  scene('INT. HOTEL SEA PALACE - FOURTH FLOOR - BRIDAL SUITE - DRESSING ROOM - EARLY MORNING', [
    a('Garment bags hang from every door. ISHA (35), the wedding designer, in black palazzos, a black tee and a lanyard of safety pins, unzips the first bag. MANAV (24), her assistant, in a pastel kurta with three phones, reads from a clipboard.'),
    d('MANAV', 'Haldi at nine, mehendi at two, sangeet at eight. Four looks for the bride, three for her mother.'),
    d('ISHA', 'And none of them can be yellow after nine.'),
  ], 'The heading wraps after BRIDAL SUITE -: the second row is `DRESSING ROOM - EARLY MORNING`.'),
  scene('EXT. HOTEL SEA PALACE - LAWNS - HALDI CEREMONY - UNDER THE MARIGOLD CANOPY - DAY', [
    a('Turmeric paste in brass bowls. The BRIDE, ANAYA (27), in an old yellow cotton saree meant to be ruined, laughs as cousins smear her. Isha stands at the edge with a towel over her arm.'),
    d('ANAYA', 'Isha! It is in my ears!'),
    d('ISHA', 'It is meant to be. Keep the lehenga out of the splash zone, Manav.'),
    d('MANAV', p('backing away'), 'The lehenga is in the car.'),
  ], 'The second row is `MARIGOLD CANOPY - DAY`.'),
  scene("INT. ISHA'S CAR - MOVING - DAY", [
    a('The bridal lehenga lies across the back seat in its bag, seat-belted in. Manav sits beside it like a guard.'),
    d('MANAV', 'It has its own seat belt and I have none.'),
    d('ISHA (O.S.)', 'It is worth more than you.'),
  ], 'The control: a short heading on one line.'),
  scene("INT. HOTEL SEA PALACE - BALLROOM - MEHENDI - THE BRIDE'S MOTHER'S TABLE - AFTERNOON", [
    a('Henna artists in a row. The BRIDE\'S MOTHER, MRS. MALHOTRA (55), in a green silk kaftan and diamond studs, holds out both hands to be painted and talks to Isha over the artist\'s head.'),
    d('MRS. MALHOTRA', 'The sangeet saree is too plain. I want more work on it.'),
    d('ISHA', 'There are eleven thousand sequins on it.'),
    d('MRS. MALHOTRA', 'Then twelve.'),
  ], 'The second row is `MOTHER\'S TABLE - AFTERNOON`, after a possessive.'),
  scene('INT. HOTEL SEA PALACE - SERVICE CORRIDOR BEHIND THE BALLROOM - CONTINUOUS', [
    a('Isha walks fast between trolleys of glasses, a sequin card and a needle already in her hand. Manav jogs after her.'),
    d('MANAV', 'Where do we get a thousand sequins at four o\'clock?'),
    d('ISHA', 'From the hem. Nobody looks at the hem.'),
  ], 'The second row is `- CONTINUOUS`: it starts with the dash.'),
  scene('EXT. HOTEL SEA PALACE - POOLSIDE - SANGEET - MAIN STAGE AND DANCE FLOOR - NIGHT', [
    a('Fairy lights over the water. Anaya in a silver lehenga, Mrs. Malhotra in the sangeet saree with a shorter hem than she knows, both dancing. Isha and Manav watch from behind a speaker stack.'),
    d('MRS. MALHOTRA', p('passing, delighted'), 'Twelve thousand! I can feel it!'),
    d('ISHA', 'She can feel it.'),
    d('MANAV', 'She is standing on the other thousand.'),
    t('FADE OUT.'),
  ], 'The second row is `DANCE FLOOR - NIGHT`.'),
];
