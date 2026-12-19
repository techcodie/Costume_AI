/**
 * zl — THE BUTTON BOX, written in Fountain and using the parts of the syntax
 * a plain-text screenplay never has. A Fountain file arrives from apps such as
 * Highland, Slugline and Beat, and the parser claims to read it.
 *
 * Traps, each one a rule of the Fountain spec (fountain.io/syntax):
 *   - a title page with a multi-line, indented `Contact:` value
 *   - `#` sections and `=` synopses: structure, never printed
 *   - scene numbers `#1#`, `#2#`, `#4A#` at the end of the heading
 *   - a forced heading `.BUTTON GALI - DAY` (no INT/EXT)
 *   - `[[notes]]`, one of them over three lines whose middle line is a
 *     complete slugline — a note is never printed, so it is not a scene
 *   - a `/* boneyard *\/` holding a whole cut scene with a heading and a cue —
 *     everything in it is removed, so it is not a scene and its cue is nobody
 *   - `@Mrs. Irani`, a forced cue in mixed case
 *   - dual dialogue with `^`
 *   - a speech with a two-space line inside it, which keeps it one speech
 *   - `~` lyrics with no cue above them, `!` forced action, `>centred<` text,
 *     `===` page break, `> FADE OUT.` forced transition, *emphasis*
 *
 * Every name, place and line is invented.
 */
import type { TruthScene } from './lib/truth.js';

export const ZL_FOUNTAIN = `Title: _**THE BUTTON BOX**_
Credit: Written by
Author: Placeholder Writer
Draft date: 12 October 2026
Contact:
    Placeholder Agency
    Mumbai

# ACT ONE

= Vobim inherits her grandmother's button box and cannot stop counting.

INT. VOBIM'S FLAT - BEDROOM - DAY #1#

A tin box of buttons tipped out on the bed: brass, horn, mother-of-pearl, cloth-covered, and one enamel button shaped like a parrot. VOBIM (30), in a faded marathon T-shirt and striped pyjamas, sorts them into saucers.

[[Make the parrot button matter in act two.]]

VOBIM
(counting)
Three hundred and twelve. Three hundred and thirteen.

[[Alternative opening:
INT. RAILWAY STATION - PLATFORM - DAY
Vobim arrives with the box on her lap.]]

/*
INT. VOBIM'S FLAT - KITCHEN - DAY #1A#

Vobim makes chai with the box beside the stove.

VOBIM
This whole scene was cut in the second draft.
*/

INT. NANI'S TAILORING SHOP - DAY - FLASHBACK #2#

A shop with one window and a hundred jars of buttons. NANI (70), in a starched white saree with a narrow black border, spectacles on a chain and a thimble on her finger, sews a parrot button onto a child's red velvet coat. YOUNG VOBIM (8), in a school pinafore with a missing button, watches.

NANI
A coat is only as good as its buttons.

YOUNG VOBIM
Then why do you sew the cheap ones on first?

NANI
*Because* the good ones go on last.

!BANG. THE JAR OF BRASS BUTTONS FALLS. NOBODY MOVES.

.BUTTON GALI - DAY #3#

A lane of shops no wider than a cupboard, each one walled with cards of buttons. NOOR (32), Vobim's cousin, in a linen shirt-dress and white sneakers, a tote bag over her shoulder, holds up the parrot to a SHOPKEEPER (60) in a grey safari suit.

SHOPKEEPER
Enamel. Nineteen-sixties. I have not seen one since.

NOOR
How much?

SHOPKEEPER
It is not for sale. It is yours.

===

# ACT TWO

= The cousins argue over the box.

INT. VOBIM'S FLAT - BEDROOM - NIGHT #4#

The buttons in saucers now, by colour. Noor sits on the bed in her shirt-dress; Vobim on the floor in her pyjamas.

VOBIM
I'll keep the parrot.

NOOR ^
I'll keep the parrot.

VOBIM
She sewed it on *my* coat.

NOOR
She sewed it on *every* coat. Then she took it off again.
  
That was the joke.

EXT. VOBIM'S FLAT - BALCONY - NIGHT #4A#

A transistor radio on the ledge plays an old film song, crackling.

~Button, button, who has the button?
~Not me, not me, said the cotton.

Noor laughs. Vobim does not.

NOOR
She sang that.

VOBIM
(quietly)
She sang it wrong.

INT. NANI'S TAILORING SHOP - DAY #5#

The shop, empty, for sale. A broker's board in the window. MRS. IRANI (65), the buyer, in a polka-dot dress, a cardigan and a string of pearls, walks the counter with Vobim.

@Mrs. Irani
You will leave the jars?

VOBIM
I will leave the jars. I am taking the buttons.

> FADE OUT.

>THE END<
`;

export const ZL_SCENES: TruthScene[] = [
  {
    heading: "INT. VOBIM'S FLAT - BEDROOM - DAY", number: '1', speakers: ['VOBIM'], omitted: false,
    trap: 'A section and a synopsis before it; a one-line note and a three-line note after it, the second holding a complete slugline. Then a boneyard holding a whole cut scene (#1A#, with a VOBIM cue): none of it is printed.',
  },
  {
    heading: "INT. NANI'S TAILORING SHOP - DAY - FLASHBACK", number: '2', speakers: ['NANI', 'YOUNG VOBIM'], omitted: false,
    trap: '*Emphasis* inside a speech; `!` forced all-caps action.',
  },
  {
    heading: 'BUTTON GALI - DAY', number: '3', speakers: ['SHOPKEEPER', 'NOOR'], omitted: false,
    trap: 'A forced heading with no INT/EXT; then a page break `===`.',
  },
  {
    heading: "INT. VOBIM'S FLAT - BEDROOM - NIGHT", number: '4', speakers: ['VOBIM', 'NOOR'], omitted: false,
    trap: 'Dual dialogue with `^`; a speech carried over a two-space line.',
  },
  {
    heading: "EXT. VOBIM'S FLAT - BALCONY - NIGHT", number: '4A', speakers: ['NOOR', 'VOBIM'], omitted: false,
    trap: 'Scene number 4A. Two `~` lyric lines with no cue above them: nobody in the scene speaks them.',
  },
  {
    heading: "INT. NANI'S TAILORING SHOP - DAY", number: '5', speakers: ['Mrs. Irani', 'VOBIM'], omitted: false,
    trap: '`@Mrs. Irani`: a forced cue in mixed case. `> FADE OUT.` forced transition, `>THE END<` centred.',
  },
];
