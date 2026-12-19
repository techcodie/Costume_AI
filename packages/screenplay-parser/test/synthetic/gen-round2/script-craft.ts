/**
 * Two kinds of scene a costume department reads first, because they are where
 * the clothes change most.
 *
 *   zg — PEHLI BAARISH, a film song picturised across three locations and three
 *        costume LOOKS in four minutes, the way a Hindi film script prints it:
 *        `SONG: ... BEGINS.`, cues with `(SINGING)`, a `CHORUS` cue, a joint
 *        `MEERA AND VUKUP (SINGING)` cue, and headings that carry
 *        `- SONG CONTINUES`.
 *   zm — TEEN PEEDHIYAN, one tailoring shop in three periods (1947, 1975 and
 *        the present), with the period printed in the heading four different
 *        ways, a `FLASHBACK:` line above a heading, `END FLASHBACK.` and
 *        `BACK TO PRESENT.` lines, a `SUPER:` and a dream sequence.
 *
 * Every name, place, lyric and line is invented.
 */
import { a, d, h, p, pre, t } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, blocks: AuthoredScene['blocks'], trap?: string): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
  ...(trap === undefined ? {} : { trap }),
});

// ---------------------------------------------------------------------------
// zg — a song picturisation
// ---------------------------------------------------------------------------

export const ZG_TITLE = { Title: 'PEHLI BAARISH', Credit: 'written by', Author: 'Placeholder Writer' };

export const ZG_SCENES: AuthoredScene[] = [
  scene('INT. ST. AGNES COLLEGE - AUDITORIUM - NIGHT', [
    a('The annual day. Paper lanterns, a plywood stage, three hundred students on folding chairs. Backstage, MEERA (21) in LOOK 1: a white cotton anarkali with a red dupatta pinned at one shoulder, glass bangles to the elbow. VUKUP (23), in a black kurta and a borrowed Nehru jacket two sizes too big, tunes a guitar.'),
    d('VUKUP', 'If you forget the second verse, look at me.'),
    d('MEERA', 'If I look at you, I will forget the first one.'),
    a('The curtain opens. A spotlight finds her.'),
    a('SONG: "PEHLI BAARISH" BEGINS.'),
    d('MEERA (SINGING)', 'Baadal aaye, chhatri bhool gayi,', 'Pehli baarish, main bheeg gayi.'),
    d('CHORUS', 'Pehli baarish! Pehli baarish!'),
  ], 'SONG: ... BEGINS. is an all-caps action line, not a heading or a cue. MEERA (SINGING): the extension is removed. CHORUS is a printed cue: the dancers who sing it need costumes.'),
  scene('EXT. MARINE PROMENADE - DAY - SONG CONTINUES', [
    a('Rain. Meera in LOOK 2: a yellow chiffon saree, sleeveless blouse, hair loose and wet, barefoot with her sandals in one hand. Vukup in a white shirt soaked through, sleeves rolled. Twelve DANCERS in yellow and white umbrellas behind them.'),
    d('VUKUP (SINGING)', 'Geeli sadak pe, peeli saari,', 'Saari duniya lage hamaari.'),
    d('CHORUS', 'Pehli baarish! Pehli baarish!'),
    d('MEERA (SINGING)', 'Chhatri gayi, sandal bhi gaye,', 'Hum dono yahin reh gaye.'),
  ], 'A slugline that carries `- SONG CONTINUES`: a new scene, and the costume department\'s LOOK 2.'),
  scene('EXT. MUSTARD FIELDS - DAY - SONG CONTINUES', [
    a('A dream. Meera in LOOK 3: a green lehenga with a mirror-work choli and a mustard dupatta flying behind her. Vukup in a cream kurta pyjama and a turquoise turban. The dancers now in Punjabi suits, phulkari dupattas.'),
    d('MEERA AND VUKUP (SINGING)', 'Sarson ke khet mein dhoop ki chaadar,', 'Tu bhi bheega, main bhi bheegi.'),
    d('CHORUS', 'Pehli baarish!'),
  ], 'A joint cue with an extension: MEERA AND VUKUP (SINGING). Listed as printed, as the README says.'),
  scene('INT. ST. AGNES COLLEGE - AUDITORIUM - NIGHT', [
    a('Back on the plywood stage. Meera in LOOK 1 again, not a drop of rain on her. The last chord.'),
    a('SONG ENDS.'),
    a('Silence, then the hall erupts. PRINCIPAL D\'FIPEV (60), in a grey habit and sensible shoes, stands to clap first.'),
    d('PRINCIPAL D\'FIPEV', 'Encore. And someone fetch that boy a jacket that fits.'),
    d('VUKUP', p('to Meera'), 'You remembered the second verse.'),
    d('MEERA', 'I was not looking at you.'),
  ], 'The opening heading again. SONG ENDS. is an all-caps action line. A cue with an apostrophe: PRINCIPAL D\'FIPEV.'),
  scene('INT. ST. AGNES COLLEGE - GREEN ROOM - NIGHT', [
    a('Racks of costumes. MAPUK (26), the costume assistant, in a black T-shirt with a pincushion strapped to her wrist, holds up the wet yellow saree on a hanger and the dry white anarkali on another.'),
    d('MAPUK', 'Three looks in four minutes. And she has to be dry in the last one.'),
    d('MEERA', 'Can I keep the yellow one?'),
    d('MAPUK', 'It is the only one we have. It goes to the dhobi tonight and back in the rain tomorrow.'),
  ]),
];

// ---------------------------------------------------------------------------
// zm — flashbacks and periods
// ---------------------------------------------------------------------------

export const ZM_TITLE = { Title: 'TEEN PEEDHIYAN', Credit: 'written by', Author: 'Placeholder Writer' };

export const ZM_SCENES: AuthoredScene[] = [
  scene('INT. MEHTA TAILORS - DAY - PRESENT', [
    a('A narrow shop in an old market. Bolts of suiting on shelves to the ceiling, a brass-edged counter, a sewing machine older than the building. HARI (99), the founder, in a white khadi kurta, a Nehru cap and thick spectacles, sits in a cane chair by the door. ANYA (25), his great-granddaughter, in a denim jacket over a printed kurta, photographs the shelves on her phone.'),
    d('ANYA', 'Dada, which of these is the oldest?'),
    d('HARI', 'The scissors. Everything else came later.'),
    pre('FLASHBACK:', 1),
  ], 'The period printed as `- PRESENT` at the end of the heading. The scene ends with `FLASHBACK:` on its own line above the next heading: action, not a heading.'),
  scene('EXT. OLD CITY GATE - NIGHT (1947)', [
    a('SUPER: AUGUST, 1947.'),
    a('A crowd with bundles and tin trunks pushes through a stone gate. YOUNG HARI (20), in a torn vest and striped pyjama, a pair of tailor\'s scissors tied to his belt with string, holds his mother\'s hand. KAMLA (45), in a white cotton saree with the pallu over her head, carries a sewing machine head wrapped in a quilt.'),
    d('KAMLA', 'Leave the machine if you have to. Never the scissors.'),
    d('YOUNG HARI', 'I can carry both, Maa.'),
  ], 'The period in brackets at the end of the heading: (1947). A SUPER in the action is not a speaker.'),
  scene('INT. MEHTA TAILORS - DAY (1947)', [
    a('The same shop, bare: one table, one machine, a curtain for a door. MASTER JI (60), in a white turban, a black waistcoat over a long kurta and a tape measure round his neck, watches Young Hari cut cloth.'),
    d('MASTER JI', 'You cut like a man who has lost everything.'),
    d('YOUNG HARI', 'I have.'),
    d('MASTER JI', 'Then cut slower. Cloth is not cheap.'),
    a('END FLASHBACK.'),
  ], 'The same shop in another period: (1947) in brackets. END FLASHBACK. closes the scene: an all-caps action line, not a heading.'),
  scene('INT. MEHTA TAILORS - DAY - PRESENT', [
    a('Anya lowers the phone. Hari turns the old scissors over in his hands.'),
    d('ANYA', 'You never told me about the gate.'),
    d('HARI', 'You never asked about the scissors.'),
  ], 'Back to the first heading, word for word.'),
  scene('INT. MEHTA TAILORS - DAY - 1975', [
    a('The shop at its peak: three machines, a glass showcase, a framed photograph of Master Ji. VIJAY (25), Hari\'s son, in bell-bottoms, a wide-collared floral shirt and sideburns to his jaw, holds up a pair of flared trousers. HARI (48), in a safari suit, does not look up from his ledger.'),
    d('VIJAY', 'Papa, everybody wants these now. Thirty-two inches at the bottom.'),
    d('HARI', 'Everybody wanted Nehru jackets in 1962. Where are they now?'),
    d('VIJAY', 'In your cupboard.'),
    t('BACK TO PRESENT.'),
  ], 'The period printed bare at the end: - 1975, with no FLASHBACK label. HARI is cued HARI here, aged 48 in a safari suit, and HARI in the present, aged 99 in khadi: one cue, two looks. BACK TO PRESENT. is set where a transition goes.'),
  scene('EXT. MEHTA TAILORS - ROOF - NIGHT - PRESENT', [
    a('Washing lines of shirts waiting for collection. VIJAY (76), in a cardigan over a kurta, a muffler round his neck, sits with Anya on a charpai.'),
    d('VIJAY', 'He kept every pattern he ever cut. Paper, in tin trunks.'),
    d('ANYA', 'Then we can make the 1975 trousers again.'),
    d('VIJAY', p('laughing'), 'Please do not.'),
  ]),
  scene('INT. MEHTA TAILORS - DAY - DREAM SEQUENCE', [
    a('The shop in no particular year: the bare table of 1947, the showcase of 1975, Anya\'s phone on the counter. Kamla, in her white saree, sits at the old machine. Hari, aged 99, in his khadi, watches her.'),
    d('KAMLA', 'You kept the scissors.'),
    d('HARI', 'I kept everything, Maa.'),
    t('FADE OUT.'),
  ], 'DREAM SEQUENCE at the end of the heading; KAMLA in her 1947 clothes in a scene with no period at all.'),
];
