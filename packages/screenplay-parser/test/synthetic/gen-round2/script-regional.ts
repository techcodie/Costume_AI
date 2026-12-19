/**
 * zd, ze, zf — three regional-language drafts typed the way Indian regional
 * crews often type them: English sluglines and action, the CUES and the
 * DIALOGUE in the language's own script. Each is five scenes about clothes.
 *
 *   zd  Bengali    LAAL PAAR    a saree shop and a tailor before Durga Puja
 *   ze  Telugu     PATTU PANCHE a groom's silk dhoti, bought, argued over, worn
 *   zf  Malayalam  CHUTTI       a Kathakali green room
 *
 * The same kind of pair in all three, on purpose: two DIFFERENT people whose
 * names differ only by vowel signs, speaking in the same scenes —
 *   রীনা RINA / রানা RANA,  రాము VUSO / రమ RAMA,  ലീല LEELA / ലാലു LALU.
 * Whether a pair collides depends on WHERE the vowel signs fall, not only on
 * their being there: a normaliser that turns each mark into a space makes
 * RINA/RANA one string and LEELA/LALU one string, but leaves VUSO and RAMA
 * apart (a space after ర in one, none in the other).
 *
 * Bengali (ি ে ৈ) and Malayalam (െ േ ൈ) draw some vowel signs BEFORE their
 * consonant; Telugu draws none that way, but builds its conjuncts from
 * positioned glyphs. See build-regional.mts for what each PDF's text layer
 * returns.
 *
 * Every name, shop and line is invented.
 */
import { a, d, h, p } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, blocks: AuthoredScene['blocks'], trap?: string): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
  ...(trap === undefined ? {} : { trap }),
});

// ---------------------------------------------------------------------------
// zd — Bengali
// ---------------------------------------------------------------------------

export const ZD_TITLE = { Title: 'LAAL PAAR', Credit: 'written by', Author: 'Placeholder Writer' };

export const ZD_SCENES: AuthoredScene[] = [
  scene('INT. SUSMITA SAREE BHANDAR - SHOP FLOOR - DAY', [
    a('A narrow shop stacked to the ceiling with folded tant sarees: white bodies, red borders, a few in mustard and peacock blue. A calendar of the goddess hangs crooked over the cash box.'),
    a('SUSMITA (50), the owner, in a white saree with a broad red border, sindoor in her parting, a conch-shell bangle and a red coral bangle on each wrist, counts sarees with a pencil behind her ear. Her daughter RINA (24), in a cotton salwar kameez and a cloth jhola bag, refolds what her mother has counted.'),
    d('সুস্মিতা', 'পুজোর আগে সব শাড়ি ভাঁজ করে রাখতে হবে।'),
    d('রীনা', 'মা, লাল পাড়ের শাড়ি আর মাত্র দশটা আছে।'),
    d('সুস্মিতা', p('হেসে'), 'দশটাই যথেষ্ট।'),
  ]),
  scene('INT. BISHU TAILORS - BACK ROOM - DAY', [
    a('A treadle machine under a bare bulb. Paper patterns hang from a nail. BISHU (60), the old tailor, in a vest and a checked lungi, a measuring tape round his neck and tailor\'s chalk behind his ear, holds a cream panjabi up to the light. RANA (26), his apprentice, in a faded kurta with the sleeves rolled, waits for the verdict.'),
    d('বিশু', 'পাঞ্জাবির হাতা আরও এক ইঞ্চি লম্বা কর।'),
    d('রানা', 'দাদু, মাপ তো ঠিকই নেওয়া হয়েছিল।'),
    d('বিশু', 'মাপ ঠিক, কাপড় ছোট।'),
  ], 'BISHU (বিশু) begins with ব and the PRE-BASE vowel sign ি, drawn before the consonant.'),
  scene('EXT. NOTUN PARA LANE - EVENING', [
    a('Half-finished clay idols under blue tarpaulin, straw showing through. Rina, the jhola now full of thread reels, meets Rana coming the other way with a parcel wrapped in newspaper and tied with jute string.'),
    d('রানা', 'এই নাও, তোমার মায়ের ব্লাউজ।'),
    d('রীনা', 'এত তাড়াতাড়ি?'),
    d('রানা', p('লাজুক'), 'তোমার জন্য রাত জেগে সেলাই করেছি।'),
    d('রীনা', 'মায়ের জন্য, না আমার জন্য?'),
  ], 'RINA and RANA alone together: two people, one string once each vowel sign is removed or turned into a space.'),
  scene('INT. SUSMITA SAREE BHANDAR - TRIAL ROOM - NIGHT', [
    a('A curtained corner with a long mirror. Susmita, in the new red blouse, cannot close the last hook. Rina tugs at it from behind.'),
    d('সুস্মিতা', 'ব্লাউজটা একটু টাইট।'),
    d('রীনা', 'মা, তুমি এবার একটু মিষ্টি কম খাও।'),
    d('রানা (O.S.)', 'আমি কাল সকালে ঠিক করে দেব!'),
    d('সুস্মিতা', p('রীনাকে'), 'ছেলেটা দরজার বাইরে কী করছে?'),
  ], 'A Bengali cue with a Latin extension: রানা (O.S.).'),
  scene('EXT. PANDAL - NIGHT', [
    a('Dhak drummers in white dhotis, feathers on their drums. Susmita in the red-bordered saree and the red blouse, closed at last. Rina in a new white-and-red saree, her first. Rana in the cream panjabi with the longer sleeves. Bishu in a starched dhoti and panjabi, a shawl over one shoulder.'),
    d('বিশু', 'হাতা এবার ঠিক আছে।'),
    d('রানা', 'এক ইঞ্চি, দাদু।'),
    d('রীনা', p('রানাকে'), 'ব্লাউজটাও ঠিক হয়েছে।'),
    d('সুস্মিতা', 'সবাই চুপ। অঞ্জলি শুরু হচ্ছে।'),
  ]),
];

// ---------------------------------------------------------------------------
// ze — Telugu
// ---------------------------------------------------------------------------

export const ZE_TITLE = { Title: 'PATTU PANCHE', Credit: 'written by', Author: 'Placeholder Writer' };

export const ZE_SCENES: AuthoredScene[] = [
  scene('INT. LAKSHMI SILKS - COUNTER - DAY', [
    a('A long counter under white sheets, silk panches stacked in tissue paper. LAKSHMI (50), the owner, in a starched cotton saree with a zari border, a mangalsutra and reading glasses on a cord, unfolds a cream silk pancha with a gold border. VUSO (28), the groom, in jeans and a checked shirt, looks at it as if it might bite. His sister RAMA (25) in a langa voni, a long skirt with a half-saree draped over it, fingers the border.'),
    d('లక్ష్మి', 'పెళ్లికొడుకు కోసం పట్టు పంచె కావాలా?'),
    d('రాము', 'అవును అండి. బంగారు అంచు.'),
    d('రమ', p('నవ్వుతూ'), 'అన్నయ్యకి ఎరుపు అంచు బాగుంటుంది.'),
    d('లక్ష్మి', 'ఎరుపు అమ్మాయికి. బంగారం అబ్బాయికి.'),
  ], 'VUSO and RAMA in one scene: two people whose names differ only by vowel signs, falling in different places.'),
  scene("INT. VUSO'S HOUSE - HALL - NIGHT", [
    a('The pancha unfolded across the floor like a river. SUBBARAO (60), the father, in a white cotton pancha and a vest, sits in a cane chair with the bill in his hand. Rama measures the cloth with her palm.'),
    d('సుబ్బారావు', 'ఇంత ఖరీదా?'),
    d('రమ', 'నాన్నా, పెళ్లి ఒక్కసారే.'),
    d('రాము', p('చిరాకుగా'), 'నాకు జీన్స్ చాలు.'),
    d('సుబ్బారావు', 'జీన్స్ లో తాళి కడతావా?'),
  ]),
  scene('EXT. TEMPLE STREET - DAY', [
    a('Flower sellers on the steps, jasmine strung by the arm-length. Rama buys two lengths. Lakshmi passes, in a temple-visit Kanchi silk of deep green, a jasmine string in her bun.'),
    d('లక్ష్మి', 'పంచె సరిపోయిందా?'),
    d('రమ', 'పొడవు ఎక్కువ అయింది అండి.'),
    d('లక్ష్మి', 'మడత పెట్టండి. పట్టు కత్తిరించకూడదు.'),
  ]),
  scene('INT. KALYANA MANDAPAM - DRESSING ROOM - DAY', [
    a('Vuso, in the silk pancha folded at the waist and a cream silk kurta, sits on a stool while Rama ties a gold-edged turban round his head. Safety pins between her lips.'),
    d('రమ', 'కదలకు అన్నయ్యా.'),
    d('రాము', 'ఈ తలపాగా బరువుగా ఉంది.'),
    d('సుబ్బారావు (O.S.)', 'ముహూర్తం దగ్గర పడుతోంది!'),
    d('రాము', 'వస్తున్నా నాన్నా!'),
  ], 'A Telugu cue with a Latin extension: సుబ్బారావు (O.S.).'),
  scene('INT. KALYANA MANDAPAM - STAGE - DAY', [
    a('Banana trunks tied to the pillars, marigold strings overhead. Vuso in the pancha and turban; Rama in a red silk saree now, her first; Subbarao in a new silk pancha himself; Lakshmi, a guest, in the green Kanchi silk.'),
    d('లక్ష్మి', p('రమతో'), 'అంచు బాగా కనిపిస్తోంది.'),
    d('రమ', 'మీ పట్టు, మా మడత.'),
    d('సుబ్బారావు', 'ఇప్పుడు ఖరీదు గుర్తు లేదు.'),
    d('రాము', 'నాకు గుర్తుంది.'),
  ]),
];

// ---------------------------------------------------------------------------
// zf — Malayalam
// ---------------------------------------------------------------------------

export const ZF_TITLE = { Title: 'CHUTTI', Credit: 'written by', Author: 'Placeholder Writer' };

export const ZF_SCENES: AuthoredScene[] = [
  scene('INT. KALIYARANGU - GREEN ROOM - NIGHT', [
    a('Oil lamps on the floor. Carved wooden crowns on a bench, their mirrors catching the flame. Layered white skirts hang from a bamboo pole like folded sails.'),
    a('LEELA (55), the costume mistress, in a cream mundu and neriyathu with a gold kasavu border, threads a needle by lamplight. UNNI (40), the make-up man, grinds rice paste on a stone. LALU (22), bare-chested in a white mundu, lies flat on a mat while the paste dries into a white frame round his green face.'),
    d('ലീല', 'ഇന്ന് പച്ച വേഷം ആർക്കാണ്?'),
    d('ലാലു', 'എനിക്കാണ് ചേച്ചി.'),
    d('ഉണ്ണി', p('ചിരിച്ചുകൊണ്ട്'), 'അനങ്ങരുത്. ചുട്ടി ഉണങ്ങട്ടെ.'),
  ], 'LEELA and LALU in one scene: two people, one string once each vowel sign is removed or turned into a space.'),
  scene("INT. LEELA'S HOUSE - VERANDAH - DAY", [
    a('Leela stitches mirror-work back onto a red velvet jacket. Her daughter SARADA (25), in a churidar with a college ID on a lanyard, holds the box of loose mirrors.'),
    d('ശാരദ', 'അമ്മേ, ഈ കുപ്പായം പഴയതാണ്.'),
    d('ലീല', 'പഴയതാണ് നല്ലത്. കണ്ണാടി ഇപ്പോഴും തിളങ്ങുന്നു.'),
    d('ശാരദ', 'ലാലുവിന് ഇത് ചേരുമോ?'),
    d('ലീല', p('തുന്നൽ നിർത്തി'), 'അവന് എല്ലാം ചേരും.'),
  ]),
  scene('EXT. TEMPLE GROUND - EVENING', [
    a('A tall brass lamp burns at the front of a bare stage. Drummers in white mundus. Lalu in full costume: the crown, the red jacket, the skirts, the green face in its white frame. Unni and Sarada hold up a hand-held curtain of red cloth.'),
    d('ഉണ്ണി', 'തിരശ്ശീല പിടിക്ക്!'),
    d('ശാരദ', 'ലാലു, നിന്റെ കിരീടം ചരിഞ്ഞിരിക്കുന്നു.'),
    d('ലാലു', 'അത് സ്റ്റൈൽ ആണ്.'),
  ]),
  scene('INT. KALIYARANGU - GREEN ROOM - NIGHT', [
    a('After the show. Crowns back on the bench. Lalu, half out of costume, holds up a skirt with a long tear in it.'),
    d('ലാലു', 'ചേച്ചി, ഒരു ഉടുത്തുകെട്ട് കീറി.'),
    d('ലീല (O.S.)', 'ഏതാണ്?'),
    d('ലാലു', 'വെള്ള.'),
    d('ഉണ്ണി', 'ഞാൻ നാളെ തുന്നിത്തരാം.'),
  ], 'The heading of scene 1 again; a Malayalam cue with a Latin extension: ലീല (O.S.).'),
  scene('EXT. TEMPLE GROUND - DAWN', [
    a('The lamp is out. Leela folds the skirts into a wooden trunk. Sarada helps. Lalu, face scrubbed, in a plain shirt and mundu; Unni with the paste stone under his arm.'),
    d('ലീല', 'എല്ലാ വേഷവും പെട്ടിയിൽ വെക്ക്.'),
    d('ശാരദ', 'അമ്മേ, ഞാനും തുന്നാൻ പഠിക്കും.'),
    d('ലാലു', 'എനിക്കൊരു പുതിയ കുപ്പായം വേണം.'),
    d('ഉണ്ണി', 'ആദ്യം ചുട്ടി കഴുകിക്കളയ്.'),
  ]),
];
