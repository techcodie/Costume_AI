/**
 * j — a short film typed in Word on A4 by a writer with the habits Indian
 * scripts arrive with:
 *
 *  - scene numbers written five different ways in one document: `SCENE 1` on
 *    its own line above the heading, `Sc. 2`, `SCENE 3 –`, `SC 4.`, `SCENE 5:`
 *  - en dashes as separators, not hyphens
 *  - times outside the usual set: `DAY/NIGHT`, `EARLY MORNING`, `CONTINUOUS`
 *  - locations in Hinglish (`MEENU KA KAMRA`, `CHAI KI TAPRI, OFFICE KE BAAHAR`)
 *  - cue extensions without the full stop: `(O.S)`, `(CONTD)`, `(ON PHONE)`
 *  - a title block on the same page as scene 1, and a Word footer
 *    `Page N of M` at the foot of every page
 *
 * Every name and place is invented.
 */
import { a, d, h, p, pre, t } from './layout.js';
import type { AuthoredScene } from './model.js';

export const J_TITLE_LINES = [
  '                        "PEHLI TANKHWAH"',
  '                       (The First Salary)',
  '',
  '                   Written by: Placeholder Writer',
  '                       Draft 2 - November',
];

export const J_TITLE = {
  Title: 'PEHLI TANKHWAH (The First Salary)',
  Author: 'Placeholder Writer',
  'Draft date': 'Draft 2 - November',
};

export const J_SCENES: AuthoredScene[] = [
  {
    number: '1', heading: 'INT. SHARMA NIWAS – MEENU KA KAMRA – MORNING', intExt: 'INT',
    location: 'SHARMA NIWAS', timeOfDay: 'MORNING',
    trap: '`SCENE 1` is typed on its own line ABOVE the heading. The number belongs to the scene below it; it is not a scene of its own and the heading is not number-less.',
    blocks: [
      pre('SCENE 1'),
      h('INT. SHARMA NIWAS – MEENU KA KAMRA – MORNING'),
      a('A small room with a ceiling fan that ticks. MEENU (24) stands in front of the steel almirah in a petticoat and a borrowed black blazer that is two sizes too big. On the bed: a salwar kameez in parrot green, and a crisp white shirt with the price tag still on.'),
      a('She holds up the shirt. Then the kameez. Then the shirt again.'),
      d('MEENU', p('to the mirror'), 'Corporate. Corporate log kameez nahi pehente.'),
      d('BAUJI (O.S)', 'Meenu! Chai thandi ho rahi hai!'),
      d('MEENU', 'Aayi Bauji!'),
      a('She tears the price tag off the shirt with her teeth.'),
      t('CUT TO:'),
    ],
  },
  {
    number: '2', heading: 'EXT. GALI NO. 4, KAROL NAGAR – MORNING', intExt: 'EXT',
    location: 'GALI NO. 4, KAROL NAGAR', timeOfDay: 'MORNING',
    silent: ['DOODHWALA'],
    trap: '`Sc. 2` — abbreviated keyword with a full stop. A location containing `NO. 4`, whose full stop is not a separator.',
    blocks: [
      h('Sc. 2  EXT. GALI NO. 4, KAROL NAGAR – MORNING'),
      a('A lane barely wide enough for a scooter. A DOODHWALA in a vest and lungi rattles past with steel cans. MEENU walks out in the white shirt, black trousers and the big blazer, sleeves pushed up. Her chappals slap. She stops, looks at them, and goes back inside.'),
      a('She comes out again in black bellies that pinch. KAMLA MAUSI (50s), in a printed nylon saree and a cardigan over it, is hanging pickle jars out on the parapet.'),
      d('KAMLA MAUSI', 'Arre waah! Aaj toh madam bilkul angrez lag rahi hai.'),
      d('MEENU', 'Mausi, interview nahi hai. Pehla din hai.'),
      d('KAMLA MAUSI', p('to herself'), 'Pehla din bhi koi kam hai kya.'),
      t('CUT TO:'),
    ],
  },
  {
    number: '3', heading: 'INT. AUTO RICKSHAW (MOVING) – DAY', intExt: 'INT',
    location: 'AUTO RICKSHAW (MOVING)', timeOfDay: 'DAY',
    trap: '`SCENE 3 –` keyword followed by an en dash, then the full intext heading.',
    blocks: [
      h('SCENE 3 – INT. AUTO RICKSHAW (MOVING) – DAY'),
      a('The AUTOWALA (40s), khaki uniform shirt over a vest, a tilak on his forehead and a cassette of old songs playing, watches MEENU in the mirror. She is practising.'),
      d('MEENU', 'Good morning, thank you for calling, how may I help you. Good morning. Thank you for calling...'),
      d('AUTOWALA', 'Madam, aap call centre mein ho?'),
      d('MEENU', 'Aaj se.'),
      d('AUTOWALA', p('grinning'), 'Toh meri bhi complaint le lo. Petrol bahut mehenga hai.'),
      a('She laughs despite herself.'),
    ],
  },
  {
    number: '4', heading: 'INT. CALL CENTRE – TRAINING ROOM – DAY', intExt: 'INT',
    location: 'CALL CENTRE', timeOfDay: 'DAY',
    silent: ['TRAINEES'],
    trap: '`SC 4.` — keyword without a full stop, number with one. A cue with a title (`AHUJA SIR`) and a group of silent extras.',
    blocks: [
      h('SC 4. INT. CALL CENTRE – TRAINING ROOM – DAY'),
      a('Rows of grey cubicles. Twenty TRAINEES in every idea of office wear: a boy in a shiny purple shirt, a girl in a kurti with jeans, two in identical company T-shirts that came in the joining kit. Headsets everywhere.'),
      a('AHUJA SIR (40s), team leader, pale blue shirt with a company logo, ID card clipped to the pocket, a Bluetooth earpiece he never takes out, claps twice.'),
      d('AHUJA SIR', 'Listen up batch! Phone pe aapka naam Meenu nahi, Mandy hai. Smile karo, customer ko awaaz mein smile sunai deni chahiye.'),
      d('MEENU', 'Sir, Mandy kyun?'),
      d('AHUJA SIR', 'Kyunki Meenu ko koi refund nahi deta.'),
      a('The TRAINEES laugh. MEENU does not. She writes MANDY on her name tag in block letters and sticks it on the blazer, crooked.'),
      t('CUT TO:'),
    ],
  },
  {
    number: '5', heading: 'EXT. CHAI KI TAPRI, OFFICE KE BAAHAR – DAY/NIGHT', intExt: 'EXT',
    location: 'CHAI KI TAPRI, OFFICE KE BAAHAR', timeOfDay: 'DAY/NIGHT',
    trap: '`SCENE 5:` keyword with a colon, and the `DAY/NIGHT` habit — the writer means dusk, the slug says both.',
    blocks: [
      h('SCENE 5: EXT. CHAI KI TAPRI, OFFICE KE BAAHAR – DAY/NIGHT'),
      a('Dusk turning to night. A tea stall under a tarpaulin. MEENU, blazer off and tied round her waist, shirt sleeves rolled, drinks cutting chai with the headset still round her neck. Her phone buzzes. SALARY CREDITED - the bank SMS. She stares at it.'),
      d('MEENU', p('into the phone'), 'Bauji... pehli tankhwah aa gayi.'),
      d('BAUJI (ON PHONE)', 'Kitni?'),
      d('MEENU', 'Itni ki aapka naya kurta aa jayega.'),
      d('BAUJI (ON PHONE)', p('a beat'), 'Kurta mere paas bahut hai. Tu ghar aa.'),
    ],
    offScreen: ['BAUJI'],
  },
  {
    number: '6', heading: 'INT. SHARMA NIWAS – ANGAN – NIGHT', intExt: 'INT',
    location: 'SHARMA NIWAS', timeOfDay: 'NIGHT',
    trap: '`Sc. 6 –` mixes the abbreviation with the dash. The same house as scene 1, a different room.',
    blocks: [
      h('Sc. 6 – INT. SHARMA NIWAS – ANGAN – NIGHT'),
      a('The courtyard. A charpai, a tulsi pot, a tube light with a moth. PAPPU (15), school uniform shirt untucked over track pants, does homework on the floor. BAUJI (60s), white kurta-pyjama gone grey with washing, a muffler round his neck even in October, sits with his reading glasses on his forehead.'),
      a('MEENU comes in with a shopping bag from a mall. She pulls out a navy blue Nehru jacket, still folded round its cardboard.'),
      d('PAPPU', 'Didi, mere liye kya laayi?'),
      d('MEENU', 'Tere liye report card ka darr.'),
      d('BAUJI', p('turning the jacket over'), 'Silai kachchi hai. Kandhe pe dekh. Machine ka kaam hai.'),
      d('MEENU', 'Bauji, aaj kal sab machine ka hi hota hai.'),
      d('BAUJI', 'Isiliye toh dukaan band hui.'),
      a('Silence. PAPPU looks from one to the other and goes back to his homework, loudly.'),
    ],
  },
  {
    number: '7', heading: 'INT. SHARMA NIWAS – BAUJI KI PURANI DUKAAN – CONTINUOUS', intExt: 'INT',
    location: 'SHARMA NIWAS', timeOfDay: 'CONTINUOUS',
    trap: '`SCENE 7 –` and `CONTINUOUS` as the time. The same house a third time.',
    blocks: [
      h('SCENE 7 – INT. SHARMA NIWAS – BAUJI KI PURANI DUKAAN – CONTINUOUS'),
      a('A front room that used to be a shop. A shuttered counter. An old Usha machine under a cloth cover. Paper patterns hang on a nail, brown and brittle. BAUJI pulls the cover off. MEENU follows him in.'),
      d('BAUJI', 'Jacket de.'),
      d('MEENU', 'Bauji, raat ke das baj rahe hain—'),
      d('BAUJI (CONTD)', 'Jacket de. Kandha theek kar deta hoon.'),
      a('He threads the needle on the first try. MEENU sits on the floor next to the machine, the way she did when she was small, and holds the end of the cloth.'),
      t('CUT TO:'),
    ],
  },
  {
    number: '8', heading: 'EXT. CHHAT (TERRACE) – EARLY MORNING', intExt: 'EXT',
    location: 'CHHAT (TERRACE)', timeOfDay: 'EARLY MORNING',
    trap: '`SCENE 8` with only spaces before the heading; `EARLY MORNING` as a two-word time.',
    blocks: [
      h('SCENE 8   EXT. CHHAT (TERRACE) – EARLY MORNING'),
      a('Water tanks, a TV antenna, clothes lines. BAUJI, in the navy Nehru jacket over his white kurta, the shoulder re-stitched by hand, stands very straight. MEENU, in the parrot green salwar kameez this time, with the company ID card round her neck, takes his photo on her phone.'),
      d('MEENU', 'Smile, Bauji. Customer ko awaaz mein smile sunai deni chahiye.'),
      d('BAUJI', 'Kaun customer?'),
      d('MEENU', 'Main.'),
      a('He smiles.'),
      t('FADE OUT.'),
    ],
  },
];

/** Word footer: `Page N of M`, centred. */
export const J_FOOTER = (n: number, total: number): { row: 'bottom'; text: string } => ({
  row: 'bottom',
  text: `${' '.repeat(26)}Page ${n} of ${total}`,
});

/**
 * j2 — the same film by a CONSISTENT writer: every heading typed
 * `SCENE n – INT. ...` on one line. Same pages, same Word footer, same
 * en dashes, same cues. It separates the two things j tests: whether the
 * parser survives MIXED numbering habits (j), and whether it reads the film
 * once the numbering is uniform (j2).
 */
export const J2_SCENES: AuthoredScene[] = J_SCENES.map((s) => ({
  ...s,
  trap: `Heading typed \`SCENE ${s.number ?? '?'} – ${s.heading}\` — the consistent hybrid form.`,
  blocks: s.blocks
    .filter((b) => b.kind !== 'preheading')
    .map((b) => (b.kind === 'heading' ? h(`SCENE ${s.number ?? '?'} – ${s.heading}`) : b)),
}));
