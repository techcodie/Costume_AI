/**
 * p / p2 — दहेज़ का संदूक (THE TROUSSEAU TRUNK). A Hindi family drama in an
 * invented small town, written ONCE and rendered two ways:
 *
 *   p   everything in Devanagari: the heading as a Hindi writer types it in Word,
 *       `दृश्य 1 – अंदर – <जगह> – दिन`, Hindi action, Hindi cues and dialogue
 *   p2  English INT./EXT. sluglines and English action, Devanagari cues and
 *       dialogue — how a Mumbai writing room often mixes the two
 *
 * The cues and dialogue are identical in both. The traps are in the NAMES:
 * मीना/मोना and रीना/रानी differ only by a vowel sign (two different people
 * each); किरण starts with a pre-base vowel sign (ि is drawn BEFORE क but typed
 * after it); a Latin extension follows a Devanagari name (`किरण (V.O.)`,
 * `रानी (O.S.)`); and a SUPER line opens the film.
 *
 * Every name and place is invented. The Hindi heading form is an assumption
 * about how such scripts are typed; see the truth notes.
 */
import { d, h, p, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

/** An action paragraph in both languages. */
type Act = { en: string; hi: string };
type Item = Act | Block;

interface Bilingual {
  number: string;
  en: string;
  /** The Hindi heading WITHOUT the `दृश्य n –` keyword and number, as the truth holds it. */
  hi: string;
  items: Item[];
}

const act = (en: string, hi: string): Act => ({ en, hi });
const isAct = (i: Item): i is Act => 'en' in i && 'hi' in i;

const SCENES: Bilingual[] = [
  {
    number: '1', en: "INT. MEENA'S HOUSE - SEWING ROOM - DAY", hi: 'अंदर – मीना का घर, सिलाई का कमरा – दिन',
    items: [
      act('SUPER: CHANDANPUR, MARCH 2009', 'सुपर: चंदनपुर, मार्च 2009'),
      act('A small room full of cloth. A black treadle sewing machine by the window, a steel trunk under a printed bedsheet. MEENA (45), in a faded green cotton saree with the pallu tucked into her waist, measures a length of red banarasi silk with her arm.',
        'कपड़ों से भरा एक छोटा कमरा। खिड़की के पास काली पैडल वाली सिलाई मशीन, छपी हुई चादर के नीचे लोहे का संदूक। मीना (45), हल्की हरी सूती साड़ी में, पल्लू कमर में खोंसे, लाल बनारसी रेशम को बाँह से नाप रही है।'),
      act('MONA (19), her niece, in a college salwar-kameez of blue checks and a white dupatta, sits on the floor sorting gota lace into piles.',
        'उसकी भतीजी मोना (19), नीली चेक वाले कॉलेज के सलवार-कमीज़ और सफ़ेद दुपट्टे में, ज़मीन पर बैठी गोटे की लेस छाँट रही है।'),
      d('मीना', 'नौ गज़ पूरे हैं। रीना के लहँगे में एक धागा भी कम नहीं पड़ना चाहिए।'),
      d('मोना', p('हँसते हुए'), 'मौसी, आप हर बार यही कहती हो।'),
      d('मीना', 'और हर बार सच कहती हूँ।'),
    ],
  },
  {
    number: '2', en: "EXT. MEENA'S HOUSE - COURTYARD - DAY", hi: 'बाहर – मीना का घर, आँगन – दिन',
    items: [
      act('A courtyard with a tulsi plant and a washing line of saris drying in the sun. REENA (22), the bride, in a yellow haldi kurta and old rubber slippers, hangs a wet dupatta on the line.',
        'आँगन में तुलसी का पौधा और धूप में सूखती साड़ियों की रस्सी। दुल्हन रीना (22), पीले हल्दी वाले कुर्ते और पुरानी रबर की चप्पलों में, गीला दुपट्टा रस्सी पर डाल रही है।'),
      d('रीना', 'मौसी, मुझे भारी लहँगा नहीं चाहिए। मैं उसमें चल भी नहीं पाऊँगी।'),
      d('मीना', 'शादी में चलना नहीं होता, बेटा। बैठना होता है।'),
      d('रानी (O.S.)', 'और रोना होता है!'),
      act('Meena and Reena both laugh.', 'मीना और रीना दोनों हँस पड़ती हैं।'),
    ],
  },
  {
    number: '3', en: "INT. RANI'S HOUSE - VERANDAH - EVENING", hi: 'अंदर – रानी का बरामदा – शाम',
    items: [
      act('RANI (60), the neighbour everyone calls Bua, in a white chikan kurta over a cream petticoat, a woollen shawl the colour of mustard over her shoulders, sits on a charpai shelling peas.',
        'रानी (60), जिसे सब बुआ कहते हैं, सफ़ेद चिकन कुर्ते और क्रीम पेटीकोट में, कंधों पर सरसों के रंग की ऊनी शॉल, चारपाई पर बैठी मटर छील रही है।'),
      d('रानी', 'मेरे पास मेरी माँ का घाघरा है। सौ साल पुराना। असली ज़री।'),
      d('रीना', 'बुआ, सौ साल पुराना कपड़ा तो छूते ही फट जाएगा।'),
      d('मोना', 'फटेगा नहीं। मौसी उसे नया बना देंगी।'),
      d('रानी', p('मुस्कुराते हुए'), 'देखा? ये लड़की समझदार है।'),
    ],
  },
  {
    number: '4', en: 'EXT. CHANDANPUR CLOTH MARKET - DAY', hi: 'बाहर – चंदनपुर कपड़ा बाज़ार – दिन',
    items: [
      act("A lane of cloth shops under striped awnings. KIRAN (25), the groom's sister, in a pink anarkali and big silver jhumkas, sunglasses pushed up into her hair, waits outside a sari shop with a shopping bag on each arm.",
        'धारीदार तिरपालों के नीचे कपड़े की दुकानों की गली। दूल्हे की बहन किरण (25), गुलाबी अनारकली और बड़े चाँदी के झुमकों में, बालों में चश्मा चढ़ाए, दोनों बाँहों पर थैले लटकाए एक साड़ी की दुकान के बाहर खड़ी है।'),
      d('किरण', 'हमारी तरफ़ से लहँगा मरून होगा। माँ ने कहा है।'),
      d('मोना', 'पर दुल्हन लाल पहनेगी। ये तय हो चुका है।'),
      d('मीना', 'मरून और लाल, दोनों। चुन्नी मरून, लहँगा लाल। झगड़ा ख़त्म।'),
      d('किरण', p('चश्मा नीचे करते हुए'), 'आप तो जादूगर हैं, आंटी।'),
    ],
  },
  {
    number: '5', en: "INT. MEENA'S HOUSE - SEWING ROOM - NIGHT", hi: 'अंदर – मीना का घर, सिलाई का कमरा – रात',
    items: [
      act("One bulb overhead. A red bridal skirt lies open across a tin box, its maroon veil tacked at the waist. Meena, in a cardigan over her saree, works gold thread by hand. A message lights up the phone beside her.",
        'एक अकेला बल्ब। लाल लहँगा संदूक पर फैला है, मरून चुन्नी उसकी कमर पर पिन की हुई। मीना, अब साड़ी पर स्वेटर डाले, हाथ से ज़री टाँक रही है। उसका फ़ोन एक वॉइस नोट के साथ बजता है।'),
      d('किरण (V.O.)', 'आंटी, माँ पूछ रही हैं, ब्लाउज़ की बाँहें लंबी होंगी या छोटी?'),
      d('मोना', p('नींद में, दरवाज़े से'), 'छोटी। सब छोटी पहनते हैं।'),
      d('मीना', 'लंबी। सर्दी की शादी है।'),
    ],
  },
  {
    number: '6', en: "INT. WEDDING HALL - BRIDE'S ROOM - NIGHT", hi: 'अंदर – शादी हॉल, दुल्हन का कमरा – रात',
    items: [
      act('Mirrors, marigolds and a crush of relatives. Reena sits in the finished red lehenga, the maroon chunni over her head, gold kaleere hanging from her wrists. Rani adjusts her nath. Kiran, in a teal saree now, takes photos on her phone. Mona, in a borrowed purple lehenga, holds the safety pins.',
        'आईने, गेंदे के फूल और रिश्तेदारों की भीड़। रीना तैयार लाल लहँगे में बैठी है, सिर पर मरून चुन्नी, कलाइयों से सोने के कलीरे लटकते हुए। रानी उसकी नथ ठीक कर रही है। किरण, अब फ़िरोज़ी साड़ी में, फ़ोन से तस्वीरें ले रही है। मोना, माँगे हुए बैंगनी लहँगे में, सेफ़्टी पिन थामे खड़ी है।'),
      d('रीना', 'मौसी, ये तो बिलकुल भारी नहीं है।'),
      d('रानी', 'भारी तो आँसू होते हैं। कपड़ा नहीं।'),
      d('किरण', 'एक फ़ोटो! सब एक साथ!'),
      d('मीना', 'रुको। चुन्नी का कोना।'),
      d('मोना', p('पिन देते हुए'), 'ये लीजिए, मौसी।'),
    ],
  },
  {
    number: '7', en: 'EXT. WEDDING HALL - MANDAP - NIGHT', hi: 'बाहर – शादी हॉल, मंडप – रात',
    items: [
      act('The mandap under strings of lights. Reena walks towards the fire, the red lehenga swinging, the old zari border from Rani\'s mother\'s ghagra stitched along its hem and catching the light.',
        'रोशनी की लड़ियों के नीचे मंडप। रीना आग की ओर चलती है, लाल लहँगा लहराता हुआ, उसके घेर पर रानी की माँ के घाघरे का पुराना ज़री बॉर्डर टँका है जो रोशनी में चमकता है।'),
      d('रानी', p('धीरे से'), 'देखो। सौ साल बाद भी चमक रहा है।'),
      d('रीना', p('मुड़कर, मुस्कुराते हुए'), 'आपकी माँ का आशीर्वाद है, बुआ।'),
    ],
  },
];

function render(lang: 'hi' | 'en'): AuthoredScene[] {
  return SCENES.map((s) => {
    const printed = lang === 'hi' ? `दृश्य ${s.number} – ${s.hi}` : s.en;
    const blocks: Block[] = [h(printed)];
    for (const i of s.items) {
      if (isAct(i)) blocks.push({ kind: 'action', text: lang === 'hi' ? i.hi : i.en });
      else blocks.push(i);
    }
    return {
      // p prints `दृश्य n –` before the heading: the number is printed, and the
      // keyword and number are removed from the truth heading (README, SCENE rule).
      number: lang === 'hi' ? s.number : null,
      heading: lang === 'hi' ? s.hi : s.en,
      intExt: null, location: null, timeOfDay: null,
      blocks,
    };
  });
}

export const P_SCENES: AuthoredScene[] = render('hi');
export const P2_SCENES: AuthoredScene[] = render('en');
export const P_TITLE = { Title: 'दहेज़ का संदूक', Credit: 'लेखक', Author: 'Placeholder Writer' };
