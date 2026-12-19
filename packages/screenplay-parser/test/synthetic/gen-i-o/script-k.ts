/**
 * k — a stage play, typed in Word. NOT a screenplay: the parser does not claim
 * to read it. A costume designer for a stage production still wants the same
 * thing from it — each scene, and who is on stage — so the truth is written
 * that way and any miss is reported as "a format the parser does not read".
 *
 * Conventions on the page (two typists, as a play often has):
 *  - `ACT ONE` / `SCENE 1` headers centred; scene numbers restart in each act
 *  - Act One: speaker in capitals at the left margin with a FULL STOP, speech
 *    on the same line — `MOHINI. You are late.`
 *  - Act Two: the same, with a COLON — `MOHINI: You are late.`
 *  - stage directions in round brackets (Act One) and square brackets (Act Two)
 *  - a cast list with every name in capitals at the left margin
 *
 * Every name and place is invented.
 */
import { wrap } from './layout.js';
import type { SceneTruth } from './model.js';

type Item =
  | { kind: 'center'; text: string }
  | { kind: 'direction'; text: string }
  | { kind: 'speech'; who: string; text: string }
  | { kind: 'plain'; text: string };

const WIDTH = 65;
const centerCol = (s: string): number => Math.max(0, Math.floor((WIDTH - s.length) / 2));

interface PlayScene {
  act: 'ONE' | 'TWO';
  number: string;
  style: 'period' | 'colon';
  items: Item[];
  trap?: string;
}

const dir = (text: string): Item => ({ kind: 'direction', text });
const say = (who: string, text: string): Item => ({ kind: 'speech', who, text });

const SCENES: PlayScene[] = [
  {
    act: 'ONE', number: '1', style: 'period',
    trap: 'Speaker names at the left margin with a full stop and the speech on the same line. Nothing is at a cue margin.',
    items: [
      dir('(A tailor\'s shop in the old quarter. Evening. Bolts of cloth stacked to the ceiling, a treadle machine, a long mirror. MOHINI, fifties, in a mustard cotton saree with the pallu tucked in at the waist, sits at the machine. A pincushion is strapped to her wrist.)'),
      say('MOHINI', '(Without looking up.) You are late again.'),
      dir('(DEVRAJ enters, sixties, in a grey Nehru jacket over a kurta that has been ironed by somebody else. He hangs the jacket on its hook, carefully.)'),
      say('DEVRAJ', 'The bus. Always the bus.'),
      say('MOHINI', 'The bus has been on time for thirty years. It is you who changed.'),
      say('DEVRAJ', 'Is there tea?'),
      say('MOHINI', 'There is a wedding order for eleven blouses and a groom\'s achkan, and there is tea when they are done.'),
      dir('(A BOY, about twelve, in a torn vest and shorts, runs in with a cardboard box of thread spools, puts it down, holds out his hand. MOHINI gives him a coin. He runs out. Nobody speaks to him.)'),
      say('DEVRAJ', 'The achkan. Who is cutting it?'),
      say('MOHINI', 'You are.'),
      dir('(Silence. DEVRAJ looks at his hands.)'),
    ],
  },
  {
    act: 'ONE', number: '2', style: 'period',
    trap: 'A scene opened by a stage direction naming two people who enter; one of them (SETH GOVARDHAN) is introduced by title.',
    items: [
      dir('(The same. The next morning. TARA, twenty-five, in black jeans and a studio crew T-shirt with a lanyard, a tape measure round her neck and a tote bag full of fabric swatches, is unpacking a garment bag on the counter.)'),
      say('TARA', 'Amma, don\'t shout. It is a costume, not a dress. It is for a film. They want it aged.'),
      say('MOHINI', 'Aged. We spend our lives making things new and now they pay to make them old.'),
      dir('(SETH GOVARDHAN enters, sixties, in a white dhoti and a silk kurta with gold buttons, a folded newspaper under his arm, a red tilak.)'),
      say('SETH GOVARDHAN', 'Mohini-ben. The rent.'),
      say('MOHINI', 'On Friday, Seth-ji.'),
      say('SETH GOVARDHAN', 'It was on Friday last Friday.'),
      say('TARA', '(Stepping between them.) I will pay it. Today.'),
      dir('(SETH GOVARDHAN looks at the T-shirt, the lanyard, the tote bag, and decides something about her.)'),
    ],
  },
  {
    act: 'ONE', number: '3', style: 'period',
    trap: 'A two-hander that ends the act; ACT TWO follows. The scene number 3 is followed by an act header, not another scene.',
    items: [
      dir('(Night. The shop lit by one bulb. DEVRAJ alone, in his vest and pyjama, the achkan cloth spread on the cutting table. He holds the scissors and does not cut. TARA watches from the doorway, in a nightshirt, her hair down.)'),
      say('TARA', 'Appa.'),
      say('DEVRAJ', 'My hands shake. Not much. Enough.'),
      say('TARA', 'Then tell me where to cut. I will cut.'),
      say('DEVRAJ', 'You cut for films. Things that are worn once and thrown away.'),
      say('TARA', 'Things that are worn once, by somebody who has to become somebody else in them. Tell me where.'),
      dir('(A long pause. He hands her the chalk.)'),
      { kind: 'center', text: 'END OF ACT ONE' },
    ],
  },
  {
    act: 'TWO', number: '1', style: 'colon',
    trap: 'A different typist: speaker names now end in a COLON, directions in square brackets. Scene numbers restart at 1 in Act Two.',
    items: [
      dir('[Three weeks later. The shop has changed: costume sketches pinned on every wall, a rail of finished period clothes in plastic covers. MOHINI wears a new printed synthetic saree and reading glasses on a chain. TARA is on the phone.]'),
      say('TARA', 'Yes, sir. Twenty-two costumes, aged, by Monday. Yes. My father is cutting.'),
      say('MOHINI', 'Your father is cutting. Your father is also eating, sleeping, and complaining. Tell them that.'),
      dir('[DEVRAJ enters in the grey Nehru jacket, with a tape measure round his neck again. He walks taller.]'),
      say('DEVRAJ', 'Who is the achkan for? The real one.'),
      say('TARA', 'The groom. The wedding is the same day as the shoot.'),
      say('DEVRAJ', 'Then we finish it first.'),
    ],
  },
  {
    act: 'TWO', number: '2', style: 'colon',
    trap: 'The final scene: the whole cast on stage, the BOY silent again, and SETH GOVARDHAN without his title once.',
    items: [
      dir('[The wedding day. The groom\'s achkan, ivory with gold thread, on a dress form centre stage. Everyone in their best: MOHINI in a red Kanjeevaram, DEVRAJ in a fresh white kurta and the Nehru jacket, TARA in a borrowed silk saree with her crew lanyard still round her neck. The BOY, in a new shirt too big for him, sits on the thread box. SETH GOVARDHAN in a cream silk sherwani.]'),
      say('SETH GOVARDHAN', 'Devraj. You cut this?'),
      say('DEVRAJ', 'My daughter cut it. I told her where.'),
      say('GOVARDHAN', 'Then the rent can wait for Friday.'),
      say('MOHINI', 'Which Friday?'),
      say('TARA', 'Any Friday, Amma. Any Friday at all.'),
      dir('[Lights fade on the achkan last.]'),
      { kind: 'center', text: 'CURTAIN' },
    ],
  },
];

const CAST = [
  'MOHINI, a seamstress, fifties',
  'DEVRAJ, her husband, a tailor who has stopped working',
  'TARA, their daughter, a costume assistant at a film studio',
  'SETH GOVARDHAN, the landlord',
  'A BOY, who delivers thread',
];

export const K_TEXT_LINES: string[] = (() => {
  const out: string[] = [];
  const push = (...ls: string[]): void => {
    out.push(...ls);
  };
  const center = (s: string): string => `${' '.repeat(centerCol(s))}${s}`;
  push(center('THE LAST FITTING'), center('A play in two acts'), '', '', 'CHARACTERS', '');
  for (const c of CAST) push(c);
  push('', '');
  let act: string | null = null;
  for (const s of SCENES) {
    if (s.act !== act) {
      act = s.act;
      push('', center(`ACT ${s.act}`), '');
    }
    push(center(`SCENE ${s.number}`), '');
    for (const it of s.items) {
      if (it.kind === 'center') push('', center(it.text), '');
      else if (it.kind === 'direction') push(...wrap(it.text, WIDTH), '');
      else if (it.kind === 'plain') push(...wrap(it.text, WIDTH), '');
      else {
        const lead = s.style === 'period' ? `${it.who}. ` : `${it.who}: `;
        const lines = wrap(`${lead}${it.text}`, WIDTH);
        push(...lines, '');
      }
    }
    push('');
  }
  return out;
})();

export const K_TRUTH: SceneTruth[] = SCENES.map((s) => {
  const speakers: string[] = [];
  for (const it of s.items) if (it.kind === 'speech' && !speakers.includes(it.who)) speakers.push(it.who);
  return {
    heading: null,
    number: s.number,
    speakers,
    omitted: false,
    ...(s.trap === undefined ? {} : { trap: `ACT ${s.act}, SCENE ${s.number}. ${s.trap}` }),
  };
});
