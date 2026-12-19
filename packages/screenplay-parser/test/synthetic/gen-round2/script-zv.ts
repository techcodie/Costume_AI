/**
 * zv — RED CARPET, a stylist's night at a film premiere, written to stress how
 * a CUE can be typed. Every person in the costume plot comes from a cue, so a
 * cue read wrongly is a person missing from the plot or a person counted
 * twice. Each scene carries its cue variants in its trap note.
 *
 * The truth lists each cue as the person's name as printed, with extensions
 * and a trailing colon removed — `VUKUP:` is VUKUP — and a joint cue as
 * printed (`MEERA/VUKUP`), per the README.
 *
 * Every name, place and line is invented.
 */
import { a, d, h, p, t, type Block, type Part } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, blocks: Block[], trap: string): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks], trap,
});

/** A cue typed exactly as given, with no extension split off. */
const typed = (cue: string, ...parts: Part[]): Block => ({ kind: 'dialogue', cue, ext: null, parts });
/** A cue with TWO extensions, `NAME (A) (B)`: the person is NAME. */
const twoExt = (cue: string, first: string, second: string, ...parts: Part[]): Block =>
  ({ kind: 'dialogue', cue, ext: `${first}) (${second}`, parts });

export const ZV_TITLE = { Title: 'RED CARPET', Credit: 'written by', Author: 'Placeholder Writer' };

export const ZV_SCENES: AuthoredScene[] = [
  scene('INT. MEERA\'S APARTMENT - WALK-IN CLOSET - EVENING', [
    a('Rails of gowns in garment bags, a full-length mirror ringed with bulbs. MEERA (32), an actor, in a silk robe with her hair in rollers. Her stylist VUKUP (30), in a black suit with a lint roller in the breast pocket, unzips a bag: a red velvet gown with a cape.'),
    d('MEERA (whispering)', 'Is that the one?'),
    typed('VUKUP:', 'That is the one. Nobody else in the city has seen it.'),
    d('MEERA', 'Then why are you whispering too?'),
  ], 'A lower-case parenthetical typed on the cue line: MEERA (whispering). A cue typed with a colon: VUKUP:.'),
  scene("INT. MEERA'S CAR - MOVING - NIGHT", [
    a('Meera in the red gown, the cape folded on her knees so it will not crease. Vukup beside her with a steamer the size of a hairdryer. The driver, SHERU (50), in a white uniform and cap, watches them in the mirror.'),
    d('SHERU', 'Madam, the cape is in the door.'),
    twoExt('MEERA', 'V.O.', "CONT'D", 'Every year the same car, the same door, the same cape.'),
    d('VUKUP', 'Every year a different cape.'),
  ], 'A double extension: MEERA (V.O.) (CONT\'D).'),
  scene('EXT. REGAL CINEMA - RED CARPET - NIGHT', [
    a('Flashbulbs. A rope line of PHOTOGRAPHERS shouting names. A WOMAN IN A GOLD SARI, sixties, diamonds at her throat, sweeps past Meera.'),
    typed('WOMAN IN GOLD SARI', 'Darling. Velvet. In this heat.'),
    d('MEERA', 'Darling. Gold. In this light.'),
    typed('PHOTOGRAPHERS', 'Meera! Meera! This side!'),
    typed('MEERA/VUKUP', p('together, through their smiles'), 'Keep walking.'),
  ], 'A descriptive cue of four words, WOMAN IN GOLD SARI, whose costume is her name. A group cue, PHOTOGRAPHERS. A joint cue with a slash, MEERA/VUKUP.'),
  scene('INT. REGAL CINEMA - FOYER - NIGHT', [
    a('Champagne on trays. MRS. MALHOTRA-SINGH (58), a producer, in a black silk pantsuit, takes Vukup by the elbow. DANCER #2 (22), in a sequinned costume from the film\'s song, waits to be photographed with the cast.'),
    typed('MRS. MALHOTRA-SINGH', 'Who made the cape?'),
    d('VUKUP', 'A tailor in a lane you will never find.'),
    typed('DANCER #2', 'Is it true it has its own seat in the car?'),
    typed('MEERA & VUKUP', 'Yes.'),
  ], 'A hyphenated surname with a title: MRS. MALHOTRA-SINGH. A number with a hash: DANCER #2. A joint cue with an ampersand: MEERA & VUKUP.'),
  scene('INT. REGAL CINEMA - AUDITORIUM - NIGHT', [
    a('The lights go down. Meera, in the front row, lets the cape fall over the back of her seat. On the screen, the film\'s title. A TV ANCHOR (40) in a powder-blue jacket speaks from a monitor at the side of the stage.'),
    d('TV ANCHOR (ON TV)', 'And the gown everyone is talking about tonight —'),
    d('MEERA’S MOTHER (O.S.)', 'Meera! Sit up straight!'),
    d('MEERA (CONT’D)', p('not turning round'), 'Ma, they can see you on the monitor.'),
  ], 'An ON TV extension. A possessive cue typed with a curly apostrophe, as Word autocorrects it: MEERA’S MOTHER (O.S.). A curly apostrophe inside CONT’D.'),
  scene("INT. MEERA'S APARTMENT - WALK-IN CLOSET - NIGHT", [
    a('Two in the morning. The gown back in its bag. Meera in the robe again; Vukup asleep on a pile of shoe boxes.'),
    d('MEERA', 'Vukup. The cape.'),
    typed('VUKUP:', p('not waking'), 'It has its own seat.'),
    typed('ALL', p('V.O., from the television'), 'Good night from the red carpet!'),
    t('FADE OUT.'),
  ], 'A group cue, ALL, for every voice on the television. VUKUP: with a colon again.'),
];
