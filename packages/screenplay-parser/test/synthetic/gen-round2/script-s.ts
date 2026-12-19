/**
 * s — THE LAST FITTING. A drama set in a costume-hire house in an invented
 * Mumbai lane, written once and delivered in six containers (s, s2-s6): US
 * Letter, A4, a scan, a scan with a scanner app's footer, a password-locked
 * PDF and a permissions-locked one. The content is deliberately ordinary — no
 * scene numbers, standard extensions, one long speech across a page break —
 * so a difference between the six rows is the paper or the container, never
 * the writing.
 *
 * Every name, firm and place is invented.
 */
import { a, d, h, p, t } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

export const S_TITLE = {
  Title: 'THE LAST FITTING',
  Credit: 'written by',
  Author: 'Placeholder Writer',
  'Draft date': 'First draft',
};

const scene = (heading: string, blocks: AuthoredScene['blocks'], extra: Partial<AuthoredScene> = {}): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks], ...extra,
});

export const S_SCENES: AuthoredScene[] = [
  scene('INT. KESARBAGH COSTUME HOUSE - CUTTING ROOM - DAY', [
    a('A long room under tube lights, three ceiling fans turning slowly. Racks of hired costumes run the length of one wall, each hanger tagged in red ink: POLICE, BARAAT, COLLEGE, VILLAGE, VAMP. Bolts of fabric lean in a corner like rolled carpets.'),
    a('FIPEBUF PUSUV (52) stands at the cutting table in a starched handloom cotton saree the colour of turmeric, sleeves of her blouse rolled to the elbow, reading glasses pushed into grey hair. A measuring tape hangs round her neck like a stethoscope.'),
    a('Across from her, MASTERJI (70), thin as a hanger, in a white kurta-pyjama gone ivory with age and a brown sleeveless sweater, chalks a line on maroon velvet without looking at it.'),
    d('FIPEBUF', 'Forty-two outfits by Friday. The wedding song alone is twenty-six dancers.'),
    d('MASTERJI', p('not looking up'), 'Twenty-six dancers is twenty-six tempers.'),
    a('SABI MERCHANT (24) bursts in with a garment bag over each shoulder. Ripped black jeans, a vintage band T-shirt knotted at the waist, silver rings on every finger, hair tied up with a pencil.'),
    d('SABI', 'The production sent the reference board. They want the dancers in peacock blue. All of them. Including the men.'),
    d('FIPEBUF', 'Peacock blue on twenty-six bodies under daylight is a swimming pool.'),
    d('SABI', 'That is what I said. Politely. In an email they have not opened.'),
    a('Masterji snips the velvet in one clean pass. The offcut falls on the floor beside a pile of gold gota trim.'),
    d('MASTERJI', 'Give them peacock. Break it with copper on the borders. Nobody notices a colour if the border is right.'),
    d('FIPEBUF', p('to Sabi'), 'Pull every copper border we own. And call Farhan. I want him at the market before the shops shut.'),
  ]),
  scene('EXT. KESARBAGH LANE - DAY', [
    a('A narrow lane of tailoring shops, each the width of a door. Sewing machines rattle from upper windows. A handcart loaded with steel trunks blocks half the lane.'),
    a('VIKRAM (35), the production driver, in a sky-blue polo shirt with the production logo over the heart, khaki cargo trousers and rubber slippers, leans on the cart and fans himself with a clipboard.'),
    a('Sabi comes out of the costume house, now in a denim jacket over the band T-shirt, phone at her ear.'),
    d('VIKRAM', 'Madam, six trunks. They said you will sign.'),
    d('SABI', 'They said four trunks.'),
    d('VIKRAM', 'They say many things.'),
    a('She opens the nearest trunk. Inside, folded in yellowing tissue: a stack of police uniforms in faded khaki, brass buttons, a lathi tied with string, three peaked caps.'),
    d('SABI', 'These are for a different film.'),
    d('VIKRAM', p('shrugging'), 'Same producer. Different film. Same trunk.'),
    d('FARHAN (O.S.)', 'Leave them. I will sort them tonight.'),
    a('FARHAN QURESHI (29) pushes past the cart on a scooter and kills the engine. Pressed white shirt, grey trousers, a tailor\'s tape draped over his shoulders, a canvas satchel stuffed with swatch cards.'),
    d('FARHAN', 'Fipebuf-ji called. Peacock blue?'),
    d('SABI', 'Peacock blue. With copper.'),
    d('FARHAN', 'Then we are going to the market.'),
  ]),
  scene('INT. FILM CITY STUDIO - MAKE-UP ROOM - DAY', [
    a('Bulb-ringed mirrors, a counter crowded with brushes, hairspray, a steamer hissing in a corner. RHEA SIVAVIV (31), the lead, sits in a make-up chair in a towelling robe, her hair in velcro rollers, feet in hotel slippers.'),
    a('Fipebuf kneels beside her with a garment bag. She unzips it: a lehenga in deep peacock silk, the skirt edged in a hand-span of copper zari, the blouse cut high at the neck with a keyhole at the back.'),
    d('RHEA', 'It is heavier than it looks.'),
    d('FIPEBUF', 'Eleven kilos. It will move like water on the turns. Stand.'),
    a('Rhea stands. Fipebuf holds the skirt against her waist, checks the hem against the slippers, frowns, and pins it two fingers shorter.'),
    d('RHEA', 'The director wants me barefoot for the song.'),
    d('FIPEBUF', 'Then the hem comes up another inch, or you will be wearing it on your face.'),
    d('DEV (O.S.)', 'Is she ready? We lose the light at four.'),
    a('Rhea catches Fipebuf\'s eye in the mirror.'),
    d('RHEA', p('calling out'), 'Ten minutes, Dev.'),
    d('RHEA', p('quietly, to Fipebuf'), 'Tell me honestly. Does the blue make me look ill?'),
    d('FIPEBUF', 'Under these bulbs everybody looks ill. Under the sun you will look like a queen who has not slept. Which is the scene.'),
  ]),
  scene('INT. KESARBAGH COSTUME HOUSE - CUTTING ROOM - NIGHT', [
    a('The fans are off. One lamp over the cutting table. The racks throw long shadows. Twenty-six peacock-blue kurtas hang on a rail, each with a paper tag pinned to the shoulder: a dancer\'s name and three measurements.'),
    a('Masterji sits on a low stool hand-stitching copper zari onto a hem, his spectacles on the end of his nose, a shawl of grey Kashmiri wool over his sweater. Fipebuf sits on the table itself, barefoot, saree hitched to the knee, eating from a steel tiffin.'),
    d('FIPEBUF', 'You should go home. Your daughter will blame me.'),
    d('MASTERJI', 'My daughter blames you for everything since nineteen eighty-eight.', p('he bites off a thread'), 'In nineteen eighty-eight I sewed sixty costumes for a film about a king who had four wives and one enemy, and the producer ran away to Dubai before the last reel. We were paid in fabric. My wife wore that king\'s brocade for twenty years, at every wedding, as a saree, as a blouse, as a cushion cover at the end. Nothing is wasted in this house, Fipebuf. Not the cloth, not the people, not the stories. You think the girl with the rings is temporary. She is not. She asked me today how to set a sleeve on a bias, and nobody has asked me that in ten years. Tomorrow I will show her. After that she will not need me, and that is how it is supposed to go. So eat your dinner and let me finish this hem.'),
    a('Fipebuf closes the tiffin. She looks at the rail of blue kurtas, at the copper borders catching the lamp.'),
    d('FIPEBUF', 'The men\'s kurtas are too long. The dancers will trip on the turns.'),
    d('MASTERJI', 'Then we cut them tonight.'),
    a('He holds out his hand. She puts the big shears in it.'),
  ]),
  scene('EXT. CHHAPRA FABRIC MARKET - DAY', [
    a('A covered market of a hundred stalls under a tin roof. Bolts of fabric stacked to the ceiling: georgette, chiffon, raw silk, block-printed cotton. Light comes through holes in the roof in narrow shafts.'),
    a('Sabi and Farhan push through the crowd. A STALL OWNER (60), in a cream safari suit with a pen in every pocket and a gold chain over the collar, sits cross-legged on a white mattress among the bolts.'),
    d('STALL OWNER', 'Peacock? I have nine peacocks.'),
    a('He unrolls them across the mattress in a fan: teal, cobalt, a blue so dark it is almost black, one with a green shot through it like oil on water.'),
    d('FARHAN', p('fingering the shot silk'), 'This one. Under sun it turns green. Under tube light it goes blue.'),
    d('SABI', 'How many metres do you have?'),
    d('STALL OWNER', 'For you? Whatever you need. For the production? Double the price.'),
    d('SABI', 'We are not the production. We are the costume house.'),
    d('STALL OWNER', p('laughing'), 'Then single price, and a cup of tea.'),
    a('A BOY (12) in an oversized school uniform, the tie loose, appears with three glasses of tea on a wire carrier.'),
  ]),
  scene('INT. RHEA\'S VANITY VAN - DAY', [
    a('A cramped van parked on the studio lot: a fold-down sofa, a mirror, a rail of the day\'s costumes in plastic covers. Rhea, now in the peacock lehenga with the hem raised, sits very still while Sabi adjusts the dupatta pinned at her shoulder.'),
    a('DEV MALHOTRA (45), the producer, fills the doorway in a linen blazer over a black T-shirt, sunglasses on his head, two phones in one hand.'),
    d('DEV', 'Why is it two colours?'),
    d('SABI', 'It is one colour. The light makes it two.'),
    d('DEV', 'The reference board was one colour.'),
    d('RHEA', 'The reference board was a photograph of a peacock, Dev.'),
    a('Dev looks at Rhea in the mirror for a long moment. She turns, and the skirt swings, and the silk goes from blue to green and back.'),
    d('DEV', p('quietly'), 'Okay.'),
    d('DEV', 'Okay. Do all of them like that.'),
    d('SABI', 'They already are.'),
  ]),
  scene('EXT. FILM CITY STUDIO - BACKLOT SQUARE - DAY', [
    a('A painted village square: a well, a banyan tree with a concrete trunk, strings of marigolds. Twenty-six DANCERS in peacock-blue kurtas and copper-bordered dupattas stand in rows while ASSISTANTS run between them with safety pins.'),
    a('Fipebuf walks the rows with a cloth bag of pins on her wrist, turning a collar here, tucking a dupatta there. She wears a cap against the sun now, and a cotton shirt over the saree blouse.'),
    d('AD (V.O.)', 'Positions, please. First positions. Costume, clear the frame.'),
    a('Nobody clears the frame. Fipebuf kneels to re-pin a MALE DANCER\'s hem, two fingers shorter.'),
    d('DEV', p('through a megaphone'), 'Fipebuf-ji. The light.'),
    d('FIPEBUF', p('not looking up'), 'The light will wait. The hem will not.'),
    a('She stands. She steps out of frame. The playback starts. Twenty-six dancers turn at once, and twenty-six skirts and kurtas flare from blue to green and back to blue, and the copper borders flash like a line of lamps.'),
    a('On the side of the set, Masterji, in a fresh white kurta and the grey shawl, sits on a folding chair and does not clap. He nods once.'),
    t('CUT TO:'),
  ]),
  scene('INT. KESARBAGH COSTUME HOUSE - CUTTING ROOM - NIGHT', [
    a('Late. The rail is empty except for one blue kurta with a torn sleeve. Sabi sits at the cutting table under the lamp, still in her denim jacket, a needle in her teeth. Masterji stands behind her, hands clasped behind his back.'),
    d('MASTERJI', 'On the bias. Not straight. The cloth must feel it is falling.'),
    d('SABI', 'It feels like it is falling off.'),
    d('MASTERJI', 'Good. Then it is listening.'),
    a('Fipebuf comes in from the dark with three glasses of tea on a wire carrier, the market boy\'s carrier, and sets them down.'),
    d('FIPEBUF', 'Dev wants us for the next one. Sixty costumes. A period film.'),
    d('MASTERJI', p('to himself'), 'A king with four wives and one enemy.'),
    d('SABI', 'What?'),
    d('MASTERJI', 'Nothing. Sew.'),
    a('Sabi sews. The sleeve settles on the bias like it was always meant to.'),
    t('FADE OUT.'),
  ]),
];
