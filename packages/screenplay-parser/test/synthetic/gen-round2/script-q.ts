/**
 * q — பட்டு (SILK). A drama in an invented silk shop in Chennai, typed the way
 * a Tamil crew types a shooting draft: English sluglines and action, cues in
 * Latin capitals, the DIALOGUE in Tamil script. Traps: Tamil parentheticals;
 * a short song under a `(singing)` direction; a one-word reply alone at the
 * dialogue margin (`சரி.`); the shop's Tamil sign inside an action line;
 * English words inside Tamil lines, as people speak; and Tamil vowel signs
 * that are drawn before (ெ ே ை) or around (ொ ோ) the consonant they follow.
 *
 * Every name, shop and song line is invented.
 */
import { a, d, h, p } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

export const Q_TITLE = { Title: 'PATTU', Credit: 'written by', Author: 'Placeholder Writer' };

const scene = (heading: string, blocks: AuthoredScene['blocks']): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
});

export const Q_SCENES: AuthoredScene[] = [
  scene('INT. VALLI SILKS - SHOP FLOOR - DAY', [
    a('A long counter covered in white cotton sheets. Behind it, shelves of silk saris folded in glossy stacks: temple-border Kanjivarams in mustard, parrot green, arakku red. A painted board over the door reads வள்ளி சில்க்ஸ் in red and gold.'),
    a('VALLI (55), the owner, in a starched cotton saree of bottle green with a thin gold border, reading glasses on a chain, counts notes at the cash box. Her daughter SELVI (24), in a cotton kurti, leggings and a tight braid with jasmine in it, unfolds a saree for nobody in particular.'),
    d('VALLI', 'இந்த கல்யாண சீசன்ல நூறு புடவை விற்கணும்.'),
    d('SELVI', 'அம்மா, நூறு இல்லை. ஐம்பது போதும்.'),
    d('VALLI', p('சிரித்துக்கொண்டே'), 'ஐம்பது உனக்கு. ஐம்பது எனக்கு.'),
  ]),
  scene("EXT. WEAVERS' STREET - DAY", [
    a('A street of low houses, each with a pit loom behind the front door. Warp threads stretched between poles dry in the sun, saffron and magenta. The clack of shuttles from every doorway.'),
    a('MURUGESAN (65), a master weaver, in a white veshti folded to the knee and a vest, a towel on his shoulder, holds a half-woven border up to the light. Selvi, now with a canvas tote of thread cones, squints at it.'),
    d('MURUGESAN', 'இந்த பார்டர் கொஞ்சம் கனம். ஜரி அதிகம்.'),
    d('SELVI', 'மாப்பிள்ளை வீட்டுக்கு கனம் தான் பிடிக்கும்.'),
    d('MURUGESAN', 'சரி.'),
  ]),
  scene('INT. VALLI SILKS - SHOP FLOOR - EVENING', [
    a('Tube lights now, and a crowd at the counter. ARUN (28), in a crisp blue office shirt, grey trousers and an ID card still round his neck, waits with his hands in his pockets.'),
    d('ARUN', 'எனக்கு ஒரு பட்டு வேஷ்டி வேணும். கோல்டு பார்டர்.'),
    d('VALLI', 'மாப்பிள்ளையா?'),
    d('ARUN', p('வெட்கத்துடன்'), 'ஆமாம்.'),
    d('SELVI', 'அப்போ பொண்ணுக்கு மேட்சிங் புடவையும் வேணுமே.'),
    a('Selvi throws a saree open across the counter in one practised movement: deep arakku red with a mustard temple border, the pallu thick with gold peacocks.'),
  ]),
  scene("INT. MURUGESAN'S HOUSE - LOOM ROOM - NIGHT", [
    a('One bulb over the pit loom. Murugesan, a shawl over his vest against the cold, throws the shuttle in a steady rhythm. Selvi sits on the step, her chin on her knees.'),
    d('MURUGESAN', p('singing'), 'தறியில் ஓடும் நூலே,', 'தங்கம் போல மின்னுதே,', 'கல்யாண பொண்ணுக்கு', 'காலம் எல்லாம் நிலைக்குதே.'),
    d('SELVI', 'நாளைக்குள் முடியுமா?'),
    d('MURUGESAN', 'சரி.'),
  ]),
  scene('INT. VALLI SILKS - STOCKROOM - NIGHT', [
    a('Boxes to the ceiling, each saree wrapped in a white cloth and tagged. Valli, a cardigan over her saree, climbs a wooden step-ladder in her bare feet. Selvi holds the ladder.'),
    d('VALLI', 'அந்த peacock blue சேலை எங்கே?'),
    d('SELVI', 'Top shelf-ல இருக்கு, அம்மா. Second box.'),
    d('VALLI', 'Price tag போடு. Discount கிடையாது.'),
  ]),
  scene('EXT. TEMPLE STREET - WEDDING PROCESSION - DAY', [
    a('A procession under a canopy of marigolds, a nadaswaram and drums in front. Arun, in the gold-bordered silk veshti and a cream silk shirt, walks beside the BRIDE in the arakku red saree, jasmine thick in her hair. Selvi and Valli, both in new silk, walk behind.'),
    d('ARUN', p('மெதுவாக'), 'புடவை ரொம்ப அழகா இருக்கு.'),
    d('SELVI', 'மூணு மாசம் வேலை.'),
    d('VALLI', 'நூத்துல ஒண்ணு.'),
  ]),
];
