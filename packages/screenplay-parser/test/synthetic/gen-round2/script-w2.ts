/**
 * w2 — THE HEM, a four-scene short in the world of w: the night before a
 * wedding a bride brings her torn gharara back to the old tailor, and the
 * night after it she comes back to thank him. The story returns to his
 * fitting room, so that slugline is printed twice, word for word.
 *
 * Every name, place and line is invented.
 */
import { a, d, h, p, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, blocks: Block[]): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
});

export const W2_FITTING_ROOM = 'INT. FEBUP TAILORS - FITTING ROOM - NIGHT';

export const W2_SCENES: AuthoredScene[] = [
  scene('EXT. MARKET LANE - NIGHT', [
    a('Every shutter down. One street light, moths in it. AMNA (26) runs up the lane in a black abaya thrown over a yellow kurta still stained with haldi at the cuffs, a bundle of old-rose silk held against her chest.'),
    a('She bangs on a shutter with the flat of her hand. Again.'),
    d('AMNA', 'Masterji! Masterji, please!'),
    a('A side door opens. MASTER FEBUP (64), white vest, checked lungi, spectacles hanging on a string, a torch in his hand.'),
    d('MASTER FEBUP', 'It is eleven o\'clock.'),
    d('AMNA', 'I know what time it is.'),
    d('MASTER FEBUP', 'The wedding is tomorrow.'),
    d('AMNA', 'I know when the wedding is.'),
    a('She opens the bundle an inch. He shines the torch into it. A long tear, right across the knee of the gharara, threads hanging.'),
    d('MASTER FEBUP', p('quietly'), 'Who did this?'),
    d('AMNA', 'My cousin stood on it at the mehendi. In heels.'),
    d('MASTER FEBUP', 'Come in. Mind the step.'),
  ]),
  scene(W2_FITTING_ROOM, [
    a('One tube light flickers on. The cracked mirror, the brown-paper parcels, the high stool. Febup spreads the gharara over the cutting table and runs his thumb along the torn panel, gold zardozi on either side of the tear.'),
    a('Amna pulls off the abaya. The yellow kurta underneath is crushed, the dupatta pinned crooked with a safety pin.'),
    d('MASTER FEBUP', 'The silk is fine. The silk is forty years old and it is fine.'),
    d('AMNA', 'Then what is torn?'),
    d('MASTER FEBUP', 'The lining. And your temper.'),
    d('AMNA', 'Can you fix it by tomorrow?'),
    d('MASTER FEBUP', 'I can fix it by morning. Sit.'),
    a('He threads a needle against the light on the first try. She watches.'),
    d('AMNA', 'Ammi says I should have worn a new one.'),
    d('MASTER FEBUP', 'Your Ammi wore this one.'),
    d('AMNA', 'That is what I told her.'),
    d('MASTER FEBUP', 'Then you were right twice. Now be quiet once.'),
  ]),
  scene('INT. AMNA\'S HOUSE - COURTYARD - DAWN', [
    a('Grey light. Women in pastel shararas string marigolds on the steps, a radio playing low. AMMI (52), white chikan kurta, dupatta over her head, a phone in each hand, stops dead as Amna comes in through the gate with nothing in her arms.'),
    d('AMMI', 'Where is it?'),
    d('AMNA', 'At Masterji\'s.'),
    d('AMMI', 'You left your wedding clothes with a man in a vest?'),
    d('AMNA', 'He has had them for forty years, Ammi. He made them.'),
    a('Ammi sits down on the step, among the marigolds, and laughs in spite of herself.'),
    d('AMMI', 'He made mine in one night too.'),
    d('AMNA', 'He told me.'),
    d('AMMI', 'He did not tell you I cried on that stool.'),
    d('AMNA', 'He said you were quiet once.'),
    d('AMMI', p('wiping her eyes'), 'Liar. Go and bathe.'),
  ]),
  scene(W2_FITTING_ROOM, [
    a('The next night. The tube light, the cracked mirror. Febup at his machine in the same vest, a cup of tea going cold beside him. The bell over the door rings.'),
    a('Amna in the gharara, the hem whole, the zardozi catching the light, a garland of jasmine still in her hair, her husband\'s sherwani jacket over her shoulders against the cold.'),
    d('MASTER FEBUP', 'You are supposed to be at your own wedding dinner.'),
    d('AMNA', 'I came to pay.'),
    d('MASTER FEBUP', 'Your Ammi paid in nineteen eighty-four.'),
    d('AMNA', 'Then I came to show you.'),
    a('She turns once, slowly, on the spot where the stool usually stands. He takes off his spectacles to look properly.'),
    d('MASTER FEBUP', 'The hem does not drag.'),
    d('AMNA', 'I wore flat chappals.'),
    d('MASTER FEBUP', 'Good girl. Now go before your husband comes looking for his jacket.'),
  ]),
];
