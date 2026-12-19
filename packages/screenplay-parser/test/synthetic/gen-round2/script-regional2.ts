/**
 * zq, zr, zs, zt — four more regional-language drafts, built like zd/ze/zf:
 * English sluglines and action, cues and dialogue in the language's script,
 * four scenes each, every one about a regional textile.
 *
 *   zq  Gujarati           BANDHANI   tie-dye in a dyers' courtyard
 *   zr  Punjabi (Gurmukhi) PHULKARI   a grandmother's wedding embroidery
 *   zs  Kannada            ILKAL      a handloom saree and its red pallu
 *   zt  Marathi            PAITHANI   a peacock pallu in gold zari
 *
 * Each again has two different people whose names differ only by vowel
 * signs, chosen so the signs fall in the SAME places (a deliberate choice,
 * like the Bengali and Malayalam pairs; how often such pairs meet in a real
 * cast is not known): નીલા NEELA / નીલ VIFI, ਜੀਤ JEET / ਜੋਤ JOT,
 * ರಾಣಿ RANI / ರೇಣು RENU, शीला SHEELA / शालू SHALU.
 *
 * Every name, place and line is invented.
 */
import { a, d, h, p } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, blocks: AuthoredScene['blocks'], trap?: string): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
  ...(trap === undefined ? {} : { trap }),
});

export const ZQ_TITLE = { Title: 'BANDHANI', Credit: 'written by', Author: 'Placeholder Writer' };
export const ZQ_SCENES: AuthoredScene[] = [
  scene("EXT. DYERS' COURTYARD - DAY", [
    a('Lengths of red and yellow tie-dyed cloth dry on ropes strung between neem trees. KANJIBHAI (60), the master dyer, in a white pleated kediyu, a dhoti and a red turban, his forearms stained to the elbow. NEELA (24), his daughter, in a mirror-work chaniya choli, her fingertips red. VIFI (26), her brother, in jeans and a cotton kurta, a phone in his hand.'),
    d('કાનજીભાઈ', 'આ લાલ રંગ ત્રણ દિવસ સુકાવો.'),
    d('નીલા', 'બાપુ, ઓર્ડર કાલે જોઈએ છે.'),
    d('નીલ', 'હું ડિઝાઇનરને ફોન કરું છું.'),
  ], 'NEELA and VIFI in one scene: two people whose names differ only by a vowel sign.'),
  scene("INT. KANJIBHAI'S HOUSE - WORKROOM - NIGHT", [
    a('A lamp on the floor. Neela ties tiny knots into a length of white cloth, the thread wound round a pointed nail on her finger.'),
    d('નીલા', 'એક ઓઢણીમાં પાંચ હજાર ગાંઠ.'),
    d('નીલ', p('હસીને'), 'અને તું ગણે છે?'),
    d('નીલા', 'ના. આંગળીઓ ગણે છે.'),
  ]),
  scene('EXT. BUS STAND - DAY', [
    a('Vifi waits with a parcel in brown paper and string. Kanjibhai has walked him there, a cloth umbrella under his arm.'),
    d('કાનજીભાઈ', 'પાર્સલ ભીનું ન થાય.'),
    d('નીલ', 'બાપુ, વરસાદ નથી.'),
    d('કાનજીભાઈ', 'રંગ પર ભરોસો, વાદળ પર નહીં.'),
  ]),
  scene("INT. KANJIBHAI'S HOUSE - WORKROOM - DAY", [
    a('Neela holds the phone between ear and shoulder, untying the knots of a finished odhni: a field of tiny white dots blooms on the red.'),
    d('નીલા', 'ઓર્ડર પહોંચી ગયો?'),
    d('નીલ (O.S.)', 'પહોંચી ગયો! ડિઝાઇનરને લાલ બહુ ગમ્યો.'),
    d('કાનજીભાઈ', 'ત્રણ દિવસ સુકાવ્યો હતો ને.'),
  ], 'A Gujarati cue with a Latin extension: નીલ (O.S.).'),
];

export const ZR_TITLE = { Title: 'PHULKARI', Credit: 'written by', Author: 'Placeholder Writer' };
export const ZR_SCENES: AuthoredScene[] = [
  scene("INT. KARTAR'S HAVELI - COURTYARD - DAY", [
    a('Charpais in the sun. BIBI KARTAR (70), in a white salwar kameez and a white chunni, embroiders golden silk floss into a length of rust-red khaddar. JEET (22), her granddaughter, in a bright Patiala salwar suit with a tasselled parandi in her braid. JOT (25), her cousin, in a navy turban and a kurta pyjama.'),
    d('ਬੀਬੀ ਕਰਤਾਰ', 'ਇਹ ਫੁਲਕਾਰੀ ਤੇਰੇ ਵਿਆਹ ਲਈ ਹੈ।'),
    d('ਜੀਤ', 'ਬੀਬੀ, ਵਿਆਹ ਤਾਂ ਅਜੇ ਦੂਰ ਹੈ।'),
    d('ਜੋਤ', p('ਹੱਸ ਕੇ'), 'ਫੁਲਕਾਰੀ ਨੂੰ ਦੋ ਸਾਲ ਲੱਗਦੇ ਨੇ।'),
  ], 'JEET and JOT in one scene: two people whose names differ only by a vowel sign.'),
  scene('EXT. MUSTARD FIELDS - DAY', [
    a('Yellow to the horizon. Jeet and Jot walk the bund between the fields, her chunni flying.'),
    d('ਜੋਤ', 'ਤੂੰ ਸ਼ਹਿਰ ਜਾ ਕੇ ਕੀ ਪਹਿਨੇਂਗੀ?'),
    d('ਜੀਤ', 'ਜੀਨ ਅਤੇ ਫੁਲਕਾਰੀ ਦਾ ਦੁਪੱਟਾ।'),
  ]),
  scene("INT. KARTAR'S HAVELI - COURTYARD - NIGHT", [
    a('A lantern. Bibi Kartar turns the cloth over and shows Jeet the back, where the stitches are.'),
    d('ਬੀਬੀ ਕਰਤਾਰ', 'ਟਾਂਕਾ ਉਲਟਾ ਲਾ। ਪਿੱਛੋਂ।'),
    d('ਜੀਤ', 'ਪਿੱਛੋਂ ਕਿਉਂ?'),
    d('ਬੀਬੀ ਕਰਤਾਰ', 'ਤਾਂ ਜੋ ਅੱਗੇ ਸੋਹਣਾ ਲੱਗੇ।'),
  ]),
  scene("INT. KARTAR'S HAVELI - COURTYARD - DAY", [
    a('Jeet packs a tin trunk. On top, folded, the half-finished phulkari.'),
    d('ਜੋਤ (O.S.)', 'ਬੀਬੀ! ਬੱਸ ਆ ਗਈ!'),
    d('ਜੀਤ', 'ਮੈਂ ਫੁਲਕਾਰੀ ਲੈ ਜਾਵਾਂ?'),
    d('ਬੀਬੀ ਕਰਤਾਰ', 'ਲੈ ਜਾ। ਬਾਕੀ ਟਾਂਕੇ ਤੂੰ ਆਪ ਲਾਈਂ।'),
  ], 'A Gurmukhi cue with a Latin extension: ਜੋਤ (O.S.).'),
];

export const ZS_TITLE = { Title: 'ILKAL', Credit: 'written by', Author: 'Placeholder Writer' };
export const ZS_SCENES: AuthoredScene[] = [
  scene("INT. SIDDAPPA'S LOOM SHED - DAY", [
    a('A pit loom in a mud-floored shed, the warp running out of the door into the sun. SIDDAPPA (62), the weaver, in a white panche and a vest, works the treadles. RANI (30), his daughter, in a dark green handloom saree with a red pallu. RENU (28), her friend, in a churidar with a college bag.'),
    d('ಸಿದ್ದಪ್ಪ', 'ಈ ಸೆರಗು ಕೆಂಪು ಇರಬೇಕು.'),
    d('ರಾಣಿ', 'ಅಪ್ಪಾ, ಹಸಿರು ಚೆನ್ನಾಗಿದೆ.'),
    d('ರೇಣು', 'ಕೆಂಪು ಮತ್ತು ಹಸಿರು ಎರಡೂ.'),
  ], 'RANI and RENU in one scene: two people whose names differ only by vowel signs.'),
  scene('EXT. WEEKLY MARKET - DAY', [
    a('Sarees fanned out on a tarpaulin. Renu fingers a red one; Rani watches the seller\'s hands.'),
    d('ರೇಣು', 'ಈ ಸೀರೆ ಎಷ್ಟು?'),
    d('ರಾಣಿ', 'ನಮ್ಮದೇ ನೇಯ್ಗೆ. ಬೆಲೆ ಇಲ್ಲ.'),
  ]),
  scene("INT. SIDDAPPA'S LOOM SHED - NIGHT", [
    a('The last bobbin runs empty. Siddappa holds it up to the lamp.'),
    d('ಸಿದ್ದಪ್ಪ', 'ದಾರ ಮುಗಿಯಿತು.'),
    d('ರಾಣಿ', 'ನಾಳೆ ಪೇಟೆಗೆ ಹೋಗುತ್ತೇನೆ.'),
    d('ರೇಣು (O.S.)', 'ನಾನೂ ಬರುತ್ತೇನೆ!'),
  ], 'A Kannada cue with a Latin extension: ರೇಣು (O.S.).'),
  scene("EXT. SIDDAPPA'S HOUSE - VERANDAH - DAY", [
    a('Rani shakes out a new saree: green body, red pallu, the border a row of temple spires.'),
    d('ರಾಣಿ', 'ಹೊಸ ಸೀರೆ ಸಿದ್ಧ.'),
    d('ಸಿದ್ದಪ್ಪ', 'ಕೆಂಪು ಸೆರಗು?'),
    d('ರೇಣು', 'ಕೆಂಪು ಮತ್ತು ಹಸಿರು!'),
  ]),
];

export const ZT_TITLE = { Title: 'PAITHANI', Credit: 'written by', Author: 'Placeholder Writer' };
export const ZT_SCENES: AuthoredScene[] = [
  scene("INT. GOVIND'S WORKSHOP - DAY", [
    a('A handloom with a purple silk saree half woven, a peacock in gold zari growing on the pallu. GOVIND (50), the weaver, in a white dhotar and a Gandhi cap. SHEELA (45), his wife, in a green nine-yard nauvari saree draped between the legs, a nose ring of pearls. SHALU (20), their daughter, in jeans and a short kurti.'),
    d('गोविंद', 'मोराचा पदर अजून अर्धा आहे.'),
    d('शीला', 'लग्न पुढच्या महिन्यात आहे.'),
    d('शालू', 'आई, मी मदत करू?'),
  ], 'SHEELA and SHALU in one scene: two people whose names differ only by vowel signs. GOVIND (गोविंद) holds the pre-base vowel sign ि.'),
  scene("INT. GOVIND'S WORKSHOP - NIGHT", [
    a('Shalu holds a spool of gold thread up to the bulb.'),
    d('शालू', 'हा धागा सोन्याचा आहे का?'),
    d('गोविंद', p('हसत'), 'सोन्याचा रंग आहे.'),
  ]),
  scene('EXT. TEMPLE STEPS - DAY', [
    a('Sheela drapes a borrowed nauvari on Shalu over her jeans, pleat by pleat, while Shalu films it on her phone.'),
    d('शीला', 'नऊवारी नेसायला शिक.'),
    d('शालू', 'यूट्यूबवर शिकेन.'),
    d('शीला', 'आईकडून शिक.'),
  ]),
  scene("INT. GOVIND'S WORKSHOP - DAY", [
    a('Govind cuts the finished saree from the loom and lets the pallu fall open.'),
    d('गोविंद', 'पैठणी पूर्ण झाली.'),
    d('शीला (O.S.)', 'मोर दाखवा!'),
    d('शालू', 'आई, मोर हसतोय.'),
  ], 'A Devanagari cue with a Latin extension: शीला (O.S.).'),
];
