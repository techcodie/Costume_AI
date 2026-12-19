/**
 * za — THREAD, a three-minute fashion film for an invented label, written in
 * Fountain the way a fashion-film director writes one.
 *
 * Kept as a string so that one cue can carry a DECOMPOSED accent: RENÉE is
 * typed with a precomposed É (U+00C9) in scenes 1 and 4 and as E + U+0301
 * (combining acute) in scene 3 — what a Mac keyboard or a paste from a PDF can
 * produce. Both print identically and are one person.
 *
 * Every name, label and place is invented.
 */

/** RENÉE with a precomposed É. */
const RENEE = 'RENÉE';
/** RENÉE with E followed by a combining acute accent: the same printed name. */
const RENEE_DECOMPOSED = 'RENÉE';

export const ZA_FOUNTAIN = `Title: THREAD
Credit: a fashion film for
Author: MAISON KIRMIZ
Draft date: Look book, spring-summer 27

INT. WHITE CYC STUDIO - GOLDEN HOUR

>CHAPTER I – WARP<

A white cyclorama blushing orange where the low sun comes through the loading door. Dust in the light. A single bentwood chair.

${RENEE} (30s), the muse, stands with her back to us in a raw silk column dress the colour of wet sand. Her hair is a low knot pinned with a wooden comb. Barefoot.

!LOOK 01 — SAND SILK COLUMN, HAND-ROLLED HEM, WOODEN COMB.

She turns, slowly. The hem moves a beat after she does.

${RENEE} (V.O.)
I was born in a house of threads. Every wall had a loom against it.

Six MODELS cross behind her in single file, MODEL 1 to MODEL 6, each in a different weight of the same undyed khadi: a shift, a tunic, wide trousers, a wrap skirt, a cape, a slip.

AMMA (V.O.)
(old, amused)
Stand still, child. The cloth cannot hear you if you fidget.

INT. INFINITY COVE - BLUE HOUR

>CHAPTER II – WEFT<

The infinity cove lit cold blue, no horizon at all. The six models stand on marks like chess pieces.

!LOOK 02 — INDIGO KHADI TUNIC OVER WIDE TROUSERS, BARE ANKLES.

!LOOK 03 — WRAP SKIRT IN SHIBORI, CROPPED BLOUSE WITH A SINGLE MOTHER-OF-PEARL BUTTON.

${RENEE} walks between them in a coat of quilted indigo, the lining a shock of madder red. She touches each model's sleeve as she passes.

AMMA (V.O.)
Warp is what holds. Weft is what wanders.

INT./EXT. VINTAGE CAR (MOVING) - MAGIC HOUR

An open-top car the colour of cream, chrome gone soft with age, driven slowly along an empty sea road. The CHAUFFEUR (60s), in a grey wool tunic with brass buttons and a peaked cap, keeps both hands on the wheel.

${RENEE_DECOMPOSED} sits in the back in a saffron tulle cape over a bias-cut slip, the tulle lifting and folding in the wind like a flag.

!LOOK 04 — SAFFRON TULLE CAPE OVER A BIAS SLIP, GOLD THREAD AT THE NECK.

${RENEE_DECOMPOSED}
Faster.

CHAUFFEUR
Madam, the cape.

${RENEE_DECOMPOSED}
(laughing)
The cape knows what it is doing.

EXT. ROOFTOP - CONTINUOUS

>CHAPTER III – SELVEDGE<

A flat roof over the sea, washing lines strung corner to corner. On every line, lengths of undyed cloth snap in the wind. The six models stand in a row in front of them, now in the finished collection: madder, indigo, saffron, sand.

!LOOK 05 — MADDER-RED KHADI SHIFT, SELVEDGE LEFT RAW AT THE HEM.

!LOOK 06 — SAND CAPE OVER INDIGO, A RED THREAD RUNNING THROUGH BOTH.

MODEL 3 steps out of the line, takes off her cape and holds it out to ${RENEE}.

MODEL 3
Yours.

${RENEE}
(taking it)
Ours.

AMMA (V.O.)
And that is the selvedge. The edge that does not fray.

INT. WHITE CYC STUDIO - NIGHT

The studio dark except for one work light. The bentwood chair. The sand silk column dress lies folded on it.

>MAISON KIRMIZ<

>SPRING-SUMMER 27 — THREAD<

>FADE OUT.
`;

/**
 * The truth, written by hand from the source above. Scene 3's speaker is
 * written as it is printed there — decomposed — and the roster holds one
 * RENÉE, because canonically equivalent spellings are one name.
 */
export const ZA_TRUTH = [
  { heading: 'INT. WHITE CYC STUDIO - GOLDEN HOUR', number: null, speakers: [RENEE, 'AMMA'], omitted: false },
  { heading: 'INT. INFINITY COVE - BLUE HOUR', number: null, speakers: ['AMMA'], omitted: false },
  { heading: 'INT./EXT. VINTAGE CAR (MOVING) - MAGIC HOUR', number: null, speakers: [RENEE_DECOMPOSED, 'CHAUFFEUR'], omitted: false },
  { heading: 'EXT. ROOFTOP - CONTINUOUS', number: null, speakers: ['MODEL 3', RENEE, 'AMMA'], omitted: false },
  { heading: 'INT. WHITE CYC STUDIO - NIGHT', number: null, speakers: [], omitted: false },
];
