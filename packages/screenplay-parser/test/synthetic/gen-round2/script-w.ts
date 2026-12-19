/**
 * w — THE LAST BUTTON, a short two-hander: a bride and her family's tailor on
 * the morning of her wedding. Two people speak, in short exchanges, for four
 * pages — which is what a two-hander is, and why its two cues keep landing at
 * the top and the bottom of pages. Short films, ad films and web episodes run
 * to a handful of pages, so a cue printed near a page edge on two of them is
 * an ordinary thing for a script to do.
 *
 * Every name, place and line is invented.
 */
import { a, d, h, t, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, blocks: Block[], trap?: string): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
  ...(trap === undefined ? {} : { trap }),
});

export const W_TITLE = { Title: 'THE LAST BUTTON', Credit: 'written by', Author: 'Placeholder Writer' };

export const W_SCENES: AuthoredScene[] = [
  scene('INT. FEBUP TAILORS - FITTING ROOM - DAWN', [
    a('A narrow shop above a shuttered market. One tube light, a long mirror with a crack taped over, a rail of finished suits in brown paper. MASTER FEBUP (64), white kurta, a cardigan with leather buttons, spectacles on a string, unlocks the inside door.'),
    a('AMNA (26), in a grey tracksuit with her hair in a towel, pushes past him with a garment bag held over her head like a canopy.'),
    d('AMNA', 'Six hours, Masterji.'),
    d('MASTER FEBUP', 'Good morning to you also.'),
    d('AMNA', 'The hem. It drags.'),
    d('MASTER FEBUP', 'It drags because you tried it on in flat chappals.'),
    d('AMNA', 'I will be wearing flat chappals.'),
    d('MASTER FEBUP', 'Since when?'),
    d('AMNA', 'Since my sister wore heels to hers and fell into the cake.'),
    a('He unzips the bag. A gharara in old-rose raw silk, gold zardozi down every panel, the kurta heavy with sequins. He lifts it into the light like a man lifting a child.'),
    d('MASTER FEBUP', 'Your grandmother chose this colour.'),
    d('AMNA', 'I know.'),
    d('MASTER FEBUP', 'In this shop. On that stool.'),
    d('AMNA', 'I know, Masterji.'),
    d('MASTER FEBUP', 'Then stand on the stool.'),
  ], 'Short alternating speeches, as a two-hander is written. Every cue is AMNA or MASTER FEBUP.'),
  scene('INT. FEBUP TAILORS - WORKROOM - DAWN', [
    a('Behind a curtain: two black Usha machines, a cutting table scarred with chalk, bobbins in a biscuit tin. Febup pins the gharara hem on a dress form. Amna sits on the cutting table, swinging her legs, eating a rusk from the tin.'),
    d('MASTER FEBUP', 'Not on the table.'),
    d('AMNA', 'Where else?'),
    d('MASTER FEBUP', 'On the floor, like a customer.'),
    d('AMNA', 'Customers pay.'),
    d('MASTER FEBUP', 'Your father has not paid since nineteen ninety-eight.'),
    d('AMNA', 'Then I am not a customer.'),
    a('He takes up the hem by two fingers, folds it, runs a line of tacking stitches in red thread so fast the needle flickers.'),
    d('AMNA', 'Will it be ready?'),
    d('MASTER FEBUP', 'It was ready last week. You made it unready.'),
    d('AMNA', 'Will it be ready again?'),
    d('MASTER FEBUP', 'Pass me the gold thread.'),
    d('AMNA', 'Which gold?'),
    d('MASTER FEBUP', 'There is only one gold.'),
    a('She holds up three spools: brass-yellow, antique, and a pale champagne. He takes the antique without looking.'),
    d('AMNA', 'There are three golds.'),
    d('MASTER FEBUP', 'Two of them are mistakes.'),
  ]),
  scene('INT. FEBUP TAILORS - FITTING ROOM - MORNING', [
    a('Sun through the shutter slats now. Amna on the stool in the finished gharara and kurta, the towel gone, her hair pinned up. The dupatta, net with a scalloped gold border, hangs over Febup\'s arm. He walks round her once, slowly.'),
    d('MASTER FEBUP', 'Turn.'),
    a('She turns. The hem clears the floor by the width of a finger.'),
    d('AMNA', 'Well?'),
    d('MASTER FEBUP', 'Turn again.'),
    d('AMNA', 'Masterji, the car comes at nine.'),
    d('MASTER FEBUP', 'The car can wait. The kurta cannot.'),
    a('At the back of the neck, a row of twelve covered buttons in the same rose silk. He counts them under his breath. He stops at eleven.'),
    d('AMNA', 'What?'),
    d('MASTER FEBUP', 'Nothing.'),
    d('AMNA', 'You stopped counting.'),
    d('MASTER FEBUP', 'I am old. I count slowly.'),
    d('AMNA', 'There is a button missing.'),
    d('MASTER FEBUP', 'There is a button resting.'),
  ], 'The twelfth button is described, not shown: a costume note a breakdown must keep with this scene.'),
  scene('EXT. FEBUP TAILORS - MARKET LANE - MORNING', [
    a('The market waking: shutters rattling up, a boy with a kettle of tea. A white car with marigold garlands on the bonnet idles at the foot of the stairs. Its DRIVER, in a cream safari suit, leans on the horn.'),
    a('Amna comes down the stairs holding the gharara off the steps in both fists, chappals slapping. Febup follows with the dupatta over his shoulder and a needle in his teeth.'),
    d('AMNA', 'Masterji, the dupatta!'),
    d('MASTER FEBUP', 'I have it.'),
    d('AMNA', 'You have it on you!'),
    d('MASTER FEBUP', 'Where else would I have it?'),
    a('He drapes it over her head at the car door, pins it at the crown with two quick pins, steps back.'),
    d('AMNA', 'And the button?'),
    d('MASTER FEBUP', 'Nobody will look at the back of your neck.'),
    d('AMNA', 'Everybody will look at the back of my neck. I will be sitting on a stage for three hours.'),
    d('MASTER FEBUP', 'Then sit straight, and they will look at your face.'),
    a('She laughs, and gets in, and the car pulls away trailing marigold petals.'),
  ]),
  scene('INT. FEBUP TAILORS - WORKROOM - DAY', [
    a('Febup alone. He sweeps the floor under the cutting table with a hand brush. Something rolls out of the dust: a covered button in old-rose silk.'),
    a('He holds it up to the window. His mobile phone buzzes on the machine table. He answers without his spectacles.'),
    d('AMNA (V.O.)', 'Did you find it?'),
    d('MASTER FEBUP', 'Find what?'),
    d('AMNA (V.O.)', 'Masterji.'),
    a('He looks at the button. He puts it in the pocket of his cardigan, beside the leather ones.'),
    d('MASTER FEBUP', 'Next time. Bring the kurta next time, for Eid. I will put it on.'),
    t('FADE OUT.'),
  ], 'AMNA (V.O.) on the telephone: she speaks in this scene and is not in the room.'),
];
