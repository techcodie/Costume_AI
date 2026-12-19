/**
 * m — one episode of a fashion-competition reality show, written the way a
 * show's story producer writes a shooting script: SEGMENT headers with
 * running times, a screenplay-style scene under each, hosts and judges with
 * their role in brackets after the name, confessionals marked (ITC), graphics
 * and lower thirds as action lines, and a ramp walk where most of the people
 * who need a costume never say a word.
 *
 * Every name, show and place is invented.
 */
import { a, d, h, p, pre, t } from './layout.js';
import type { AuthoredScene } from './model.js';

export const M_TITLE = {
  Title: 'SILAI SHOWDOWN - EPISODE 4: THE WEDDING BRIEF',
  Credit: 'Shooting script',
  Author: 'Placeholder Productions',
  'Draft date': 'Shoot day 11',
};

const CONTESTANTS = ['VEVOSE', 'PREETO', 'SIAMI', 'FARHAN', 'DEEPA', 'ARUNA'];

export const M_SCENES: AuthoredScene[] = [
  {
    number: null, heading: 'INT. WORKROOM - DAY', intExt: 'INT', location: 'WORKROOM', timeOfDay: 'DAY',
    silent: ['SIAMI', 'FARHAN', 'DEEPA', 'ARUNA'],
    trap: 'A SEGMENT header with a running time sits one blank line above the heading, all caps at the action margin. It labels the segment; it is not a scene and not a cue.',
    blocks: [
      pre('SEGMENT 1 - COLD OPEN (00:00 - 01:40)', 1),
      h('INT. WORKROOM - DAY'),
      a('Six cutting tables under hard white light. Dress forms in a row like a queue. The SIX CONTESTANTS are at their stations before the cameras roll: VEVOSE (27) in a black kurta and paint-flecked sneakers; PREETO (34) in a mustard phulkari dupatta over a denim shirt; SIAMI (23) in an oversized puffer vest and a handwoven puan wrap; FARHAN (30), crisp white shirt, tailor\'s tape as a necktie; DEEPA (41), cotton saree pinned up to work; ARUNA (26), gym shorts, pins in her mouth.'),
      a('SFX: a heartbeat bed under the music.'),
      d('VEVOSE (ITC)', 'Last week I was bottom two. This week I am not going home in a kurta I made myself.'),
      d('PREETO (ITC)', p('laughing'), 'He says that every week.'),
    ],
  },
  {
    number: null, heading: 'EXT. HAVELI COURTYARD - DAY', intExt: 'EXT', location: 'HAVELI COURTYARD', timeOfDay: 'DAY',
    silent: [...CONTESTANTS.filter((c) => c !== 'DEEPA' && c !== 'VEVOSE'), 'BRIDE-TO-BE'],
    trap: 'The host cue carries her role in brackets — `SABI (HOST)` — which is not a standard extension. The person is SABI.',
    blocks: [
      pre('SEGMENT 2 - THE BRIEF (01:40 - 05:10)', 1),
      h('EXT. HAVELI COURTYARD - DAY'),
      a('Marigold torans, a brass urli full of rose petals. SABI (HOST), in a structured ivory pantsuit with a mirror-work bustier under it, walks down the line of contestants. Beside her a BRIDE-TO-BE (28), in a simple cotton kurta and no jewellery at all, smiles nervously.'),
      a('LOWER THIRD: SABI - HOST'),
      d('SABI (HOST)', 'Designers. This is Kavya. She gets married in six weeks and she has a problem.'),
      d('SABI (HOST)', 'She has her grandmother\'s wedding saree. And she does not want to wear a saree.'),
      d('DEEPA', 'Oh no.'),
      d('VEVOSE', p('under his breath'), 'Oh yes.'),
      d('SABI (HOST)', 'Your brief: cut it. Make her something she will actually want to wear. You have one day, and one saree each.'),
      a('GFX: THE WEDDING BRIEF / ONE SAREE / ONE DAY'),
    ],
  },
  {
    number: null, heading: 'INT. WORKROOM - DAY', intExt: 'INT', location: 'WORKROOM', timeOfDay: 'DAY',
    silent: ['PREETO'],
    trap: 'The same heading as segment 1. A second visit to a location is a second scene, not a continuation of the first.',
    blocks: [
      pre('SEGMENT 3 - WORKROOM (05:10 - 11:00)', 1),
      h('INT. WORKROOM - DAY'),
      a('Fabric everywhere. SIAMI has her saree on the floor and is drawing on it with chalk. FARHAN measures twice and does not cut. DEEPA has hers on a form already, draped, pinned. PREETO is ripping out a seam with her teeth.'),
      d('SIAMI', 'It is a Kanjeevaram. You do not cut a Kanjeevaram. You negotiate with it.'),
      d('FARHAN', 'I am going to make a sherwani-style jacket for her. Brides should get pockets.'),
      d('DEEPA (ITC)', 'Twenty years I have been draping sarees on other people. Today I cut one. My hands are shaking.'),
    ],
  },
  {
    number: null, heading: 'INT. WORKROOM - DAY', intExt: 'INT', location: 'WORKROOM', timeOfDay: 'DAY',
    trap: 'The mentor\'s cue is a full name; his role is in the action line, not the cue. Same heading again, immediately after the previous scene: a time jump, still a new scene because a new heading was written.',
    blocks: [
      pre('SEGMENT 4 - MENTOR WALKTHROUGH (11:00 - 16:20)', 1),
      h('INT. WORKROOM - DAY'),
      a('VUKUP SETHNA (50s), the mentor, in a rumpled linen bandhgala and round tortoiseshell glasses, walks the tables with a coffee he never drinks.'),
      d('VUKUP SETHNA', 'Farhan. Pockets. Good. Where is the bride in this?'),
      d('FARHAN', 'In the pockets?'),
      d('VUKUP SETHNA', 'Vevose, that is a lehenga.'),
      d('VEVOSE', 'It is a skirt with ambition.'),
      d('VUKUP SETHNA', p('moving on'), 'Deepa. You are hiding the zari border. Why?'),
      d('DEEPA', 'Because it is the best part, and she will see it when she turns.'),
    ],
  },
  {
    number: null, heading: 'INT. CONFESSIONAL BOOTH - DAY', intExt: 'INT', location: 'CONFESSIONAL BOOTH', timeOfDay: 'DAY',
    trap: 'A confessional segment: one person, (ITC) on every cue, and a lower third naming her that is NOT a cue.',
    blocks: [
      pre('SEGMENT 5 - ITC: ARUNA (16:20 - 17:30)', 1),
      h('INT. CONFESSIONAL BOOTH - DAY'),
      a('Black drape, one stool. ARUNA, still in gym shorts, now with a dupatta knotted over her shoulder like a sash.'),
      a('LOWER THIRD: ARUNA, 26, RATANPUR'),
      d('ARUNA (ITC)', 'Everybody else is making a wedding outfit. I am making something she can dance in. If the judges want a museum, they can go to a museum.'),
    ],
  },
  {
    number: null, heading: 'INT. MAIN STAGE - RAMP - NIGHT', intExt: 'INT', location: 'MAIN STAGE', timeOfDay: 'NIGHT',
    silent: ['MODELS', 'JUDGES', ...CONTESTANTS],
    trap: 'The ramp walk: six MODELS in six finished outfits, the most costume-dense minute of the episode, and nobody on the ramp speaks. Each walk is an all-caps action line that names the designer.',
    blocks: [
      pre('SEGMENT 6 - RAMP WALK (17:30 - 22:00)', 1),
      h('INT. MAIN STAGE - RAMP - NIGHT'),
      a('A long mirrored ramp, a wall of LED marigolds. The JUDGES sit at a glass desk. The CONTESTANTS watch from a riser at the side, in their own clothes, terrified.'),
      d('SABI (HOST)', 'Designers, it is time. Let us see what you did to six grandmothers\' sarees.'),
      a('MUSIC: dhol into electronic.'),
      a("LOOK 1 - VEVOSE.\nA MODEL in a fishtail skirt cut from a maroon Banarasi, a cropped choli from the pallu, the border running down one side like a stripe."),
      a("LOOK 2 - PREETO.\nA MODEL in a phulkari-trimmed kurta dress, the saree's gold buti scattered across the hem."),
      a("LOOK 3 - SIAMI.\nA MODEL in a draped one-shoulder gown, uncut on one side, the Kanjeevaram's temple border across the chest."),
      a("LOOK 4 - FARHAN.\nA MODEL in a structured bridal jacket with four pockets over cigarette pants, green silk with a red border."),
      a("LOOK 5 - DEEPA.\nA MODEL in a pleated lehenga whose zari border shows only on the turn — the hem lifts and it is suddenly there."),
      a("LOOK 6 - ARUNA.\nA MODEL in a short anarkali with a flared hem and trainers, spinning at the end of the ramp."),
    ],
  },
  {
    number: null, heading: 'INT. MAIN STAGE - JUDGES DESK - NIGHT', intExt: 'INT', location: 'MAIN STAGE', timeOfDay: 'NIGHT',
    trap: 'Judges cued with a title (`JUDGE NAVROZE`), a group cue (`CONTESTANTS`), and a split between the two judges who talk over each other.',
    blocks: [
      pre('SEGMENT 7 - JUDGING (22:00 - 27:30)', 1),
      h('INT. MAIN STAGE - JUDGES DESK - NIGHT'),
      a('JUDGE NAVROZE (60s), silver hair in a bun, a handloom saree in indigo with a silver cuff, and JUDGE ANAHITA (30s), sequinned blazer over a T-shirt, confer.'),
      d('JUDGE NAVROZE', 'Deepa. You made me wait for the border. I have not waited for anything in thirty years.'),
      d('DEEPA', p('crying'), 'Thank you, ma\'am.'),
      d('JUDGE ANAHITA', 'Aruna. Trainers. At a wedding.'),
      d('ARUNA', 'She told us she wants to dance.'),
      d('JUDGE ANAHITA', 'She did. I hate that you are right.'),
      d('CONTESTANTS', p('in unison, nervous laughter'), 'Ohhh.'),
    ],
  },
  {
    number: null, heading: 'INT. MAIN STAGE - RAMP - NIGHT', intExt: 'INT', location: 'MAIN STAGE', timeOfDay: 'NIGHT',
    silent: ['CONTESTANTS'],
    trap: 'A repeat of the ramp heading for the elimination, after a different scene.',
    blocks: [
      pre('SEGMENT 8 - ELIMINATION (27:30 - 30:00)', 1),
      h('INT. MAIN STAGE - RAMP - NIGHT'),
      a('The CONTESTANTS line up on the ramp. SABI holds a single gold thread.'),
      d('SABI (HOST)', 'Farhan. Your bride had pockets, and nowhere to go. Tonight, the thread is cut.'),
      d('FARHAN', p('to the others'), 'Use the pockets. Promise me.'),
      a('He takes off the tailor\'s tape from around his neck and leaves it on the ramp.'),
      t('FADE OUT.'),
    ],
  },
];
