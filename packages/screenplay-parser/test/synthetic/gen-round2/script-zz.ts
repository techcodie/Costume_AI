/**
 * zz — मीना की साड़ी (Meena's sari), a six-scene Hindi family short written
 * twice: once entirely in Hindi (zz) and once with English sluglines over Hindi
 * cues, action and dialogue (zz2). The build types both in a legacy Hindi font,
 * which is the point of the family: see build-legacyfont.mts.
 *
 * The Hindi is kept to plain words (few conjuncts, no reph) so that the
 * legacy-font encoding in the build covers every character and can refuse
 * anything it does not know. Every name, place and line is invented.
 */
import { a, d, h, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, blocks: Block[]): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
});

/** One scene's body, shared by both headings. */
interface Body {
  hindi: string;
  english: string;
  blocks: Block[];
}

const BODIES: Body[] = [
  {
    hindi: 'दृश्य 1 - अंदर - मीना का कमरा - सुबह',
    english: "INT. MEENA'S ROOM - MORNING",
    blocks: [
      a('मीना आईने के सामने लाल साड़ी पहन कर खड़ी है। दादी पीछे से देखती है।'),
      d('दादी', 'लाल रंग तुझ पर अच्छा लगता है।'),
      d('मीना', 'दादी, यह तो माँ की साड़ी है।'),
    ],
  },
  {
    hindi: 'दृश्य 2 - बाहर - गली - दिन',
    english: 'EXT. LANE - DAY',
    blocks: [
      a('राजू साइकिल पर नीली कमीज और खाकी पैंट में आता है।'),
      d('राजू', 'मीना! जल्दी चलो।'),
    ],
  },
  {
    hindi: 'दृश्य 3 - अंदर - टेलर की दुकान - दिन',
    english: 'INT. TAILOR SHOP - DAY',
    blocks: [
      a('पापा मीना के लिए हरा लहंगा नापते हैं।'),
      d('पापा', 'बाजू थोड़ा ढीला करो।'),
      d('मीना', 'नहीं, ऐसे ही ठीक है।'),
    ],
  },
  {
    hindi: 'दृश्य 4 - बाहर - छत - शाम',
    english: 'EXT. TERRACE - EVENING',
    blocks: [
      a('सोनू पीली चुनरी हवा में उड़ाता है। मीना हंसती है।'),
      d('सोनू', 'दीदी, यह मेरा झंडा है!'),
      d('मीना', 'वापस दो, सोनू!'),
    ],
  },
  {
    hindi: 'दृश्य 5 - अंदर - रसोई - रात',
    english: 'INT. KITCHEN - NIGHT',
    blocks: [
      a('दादी सफेद सूती साड़ी में रोटी बेलती है। मीना पास बैठी है।'),
      d('दादी', 'कल सब तुझे ही देखेंगे।'),
      d('मीना', 'और मैं साड़ी को।'),
    ],
  },
  {
    hindi: 'दृश्य 6 - बाहर - आंगन - रात',
    english: 'EXT. COURTYARD - NIGHT',
    blocks: [
      a('रोशनी के बीच मीना लाल साड़ी में आती है। सब चुप हो जाते हैं।'),
      d('राजू', 'वाह!'),
      d('पापा', 'बिल्कुल माँ जैसी।'),
    ],
  },
];

/** zz: every line in Hindi, headings included. */
export const ZZ_SCENES: AuthoredScene[] = BODIES.map((b) => scene(b.hindi, b.blocks));

/** zz2: English sluglines over the same Hindi scenes. */
export const ZZ2_SCENES: AuthoredScene[] = BODIES.map((b) => scene(b.english, b.blocks));
