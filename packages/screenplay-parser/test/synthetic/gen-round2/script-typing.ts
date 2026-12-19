/**
 * How scripts are TYPED when nobody used screenwriting software.
 *
 *   zi — ALTERATIONS, twelve short scenes in one pamibovi, each slugline typed
 *        a different way: title case, lower case, no punctuation, `EXT -`,
 *        `I/E.`, `INT./EXT.`, `EXT/INT.`, `INTERIOR.`, no spaces, the time in
 *        brackets, a trailing full stop, and one standard heading as the
 *        control. Everything else is standard screenplay layout, so a
 *        difference is about the heading alone.
 *   zj — THE FINAL JURY, a fashion-school story typed in a word processor
 *        with NO indentation at all: every element at the left margin, a
 *        blank line between blocks, the cue on its own line above the
 *        speech. Only content can tell a cue from action.
 *
 * Every name, place and line is invented.
 */
import { a, d, h, p, t } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

const scene = (heading: string, blocks: AuthoredScene['blocks'], trap?: string): AuthoredScene => ({
  number: null, heading, intExt: null, location: null, timeOfDay: null, blocks: [h(heading), ...blocks],
  ...(trap === undefined ? {} : { trap }),
});

// ---------------------------------------------------------------------------
// zi — slugline typing variants
// ---------------------------------------------------------------------------

export const ZI_TITLE = { Title: 'ALTERATIONS', Credit: 'written by', Author: 'Placeholder Writer' };

export const ZI_SCENES: AuthoredScene[] = [
  scene('Int. Kapoor Pamibovi - Day', [
    a('A pamibovi the size of a railway compartment. A red bridal lehenga on a dress form, its skirt spread like a tent. NAINA (34), the owner, in a black kurta with a tape measure and a pincushion bracelet, circles it.'),
    d('NAINA', 'Forty kalis, and every one of them is a different length.'),
  ], 'Title case, as Word\'s autocorrect leaves it.'),
  scene('int. kapoor pamibovi - back room - night', [
    a('Two sewing machines, one bulb. FEBUP (58), the tailor, in a white vest and a lungi, unpicks a hem by hand.'),
    d('FEBUP', 'The bride grew an inch since the first fitting.'),
    d('NAINA', 'Brides do.'),
  ], 'All lower case.'),
  scene('INT KAPOOR PAMIBOVI DAY', [
    a('MRS. KAPOOR (55), the bride\'s mother, in a peach chiffon saree, pearls and oversized sunglasses pushed into her hair, sweeps in.'),
    d('MRS. KAPOOR', 'Is it ready? The wedding is on Sunday.'),
  ], 'No punctuation at all.'),
  scene('EXT - SITARA MARKET - DAY', [
    a('A lane of lace and trim shops. BOBBY (24), Naina\'s brother, in a football jersey and a backwards cap, haggles over a spool of gold gota.'),
    d('BOBBY', 'Forty rupees a metre or I go next door.'),
  ], 'A dash after EXT instead of a full stop.'),
  scene("I/E. BOBBY'S AUTO RICKSHAW - MOVING - DAY", [
    a('Bobby rides with the lehenga in a garment bag across his knees like a sleeping child.'),
    d('BOBBY', p('into phone'), 'It is on my lap, Didi. Nobody is sitting on it.'),
  ], 'I/E. — inside and outside at once.'),
  scene('INT./EXT. KAPOOR PAMIBOVI - DOORWAY - EVENING', [
    a('Naina takes the garment bag from Bobby on the step.'),
    d('NAINA', 'Where is the gota?'),
    d('BOBBY', 'In my other pocket.'),
  ], 'INT./EXT., the Final Draft spelling.'),
  scene('EXT/INT. BUS STOP - SHELTER - NIGHT', [
    a('Rain. Febup waits under the shelter in a plastic raincoat over his vest, the bride\'s blouse folded in newspaper under it.'),
    d('FEBUP', 'Not a drop on it. Not one.'),
  ], 'EXT/INT. with no full stop between: outside Fountain\'s list, so a Fountain writer forces it.'),
  scene('INTERIOR. KAPOOR PAMIBOVI - TRIAL ROOM - DAY', [
    a('A curtain on a rail. Behind it the BRIDE, TANYA (26), in the lehenga at last, the dupatta still in Naina\'s hands.'),
    d('TANYA', 'It fits. How does it fit?'),
    d('NAINA', 'Forty kalis.'),
  ], 'INTERIOR spelled out.'),
  scene('INT.KAPOOR PAMIBOVI-DAY', [
    a('Mrs. Kapoor inspects every seam with her sunglasses on.'),
    d('MRS. KAPOOR', 'This one is crooked.'),
    d('FEBUP', 'That one is the design, madam.'),
  ], 'No spaces around the punctuation.'),
  scene('INT. KAPOOR PAMIBOVI (DAY)', [
    a('Bobby asleep on a pile of fabric bolts. Naina hand-stitches the last of the gota.'),
    d('NAINA', 'Bobby. Bobby. The car is here.'),
  ], 'The time of day in brackets.'),
  scene('EXT. KAPOOR PAMIBOVI - DAY.', [
    a('Mrs. Kapoor\'s car pulls away with the garment bag strapped in the back seat like a passenger.'),
    d('BOBBY', 'Did she pay?'),
    d('NAINA', 'She will.'),
  ], 'A trailing full stop.'),
  scene('INT. KAPOOR PAMIBOVI - DAY', [
    a('Empty dress form. Febup sweeps threads into a dustpan.'),
    d('FEBUP', 'Same time next season?'),
    d('NAINA', 'Same time next season.'),
    t('FADE OUT.'),
  ], 'The control: a standard heading.'),
];

// ---------------------------------------------------------------------------
// zj — no indentation at all
// ---------------------------------------------------------------------------

export const ZJ_SCENES: AuthoredScene[] = [
  scene('INT. NATIONAL FASHION COLLEGE - STUDIO 4 - DAY', [
    a('Thirty dress forms in rows, each in half a garment. KAVYA (21), a final-year student, in paint-stained dungarees over a white tee, her hair held up with a pencil, pins muslin to a form.'),
    a('ROHAN (22), in a black turtleneck and round glasses, leans on her table.'),
    d('ROHAN', 'The jury is on Friday. You have a toile and a prayer.'),
    d('KAVYA', p('not looking up'), 'I have a toile. The prayer is yours.'),
  ]),
  scene("INT. KAVYA'S HOSTEL ROOM - NIGHT", [
    a('A single bed buried in fabric swatches. Kavya opens a steel trunk and lifts out her mother\'s old Banarasi silk saree, maroon with a silver border.'),
    a('SILENCE.'),
    a('She holds the saree against the dress form she has dragged in from the studio.'),
    d('KAVYA (V.O.)', 'Maa wore it once. At her own wedding. Then never again.'),
  ], 'SILENCE. — one all-caps word alone at the left margin, exactly where every cue sits in this layout. A voice-over cue.'),
  scene('INT. NATIONAL FASHION COLLEGE - CORRIDOR - DAY', [
    a('PROFESSOR VIMIB (60), the head of department, in a handloom kurta and a silver ponytail, stops Kavya with a raised hand.'),
    d('PROFESSOR VIMIB', 'You are cutting a vintage Banarasi? For a student jury?'),
    d('KAVYA', 'Yes.'),
    d('PROFESSOR VIMIB', 'Good.'),
  ], 'A one-word speech under a cue, twice.'),
  scene('INT. NATIONAL FASHION COLLEGE - STUDIO 4 - NIGHT', [
    a('Rohan holds the torch. Kavya cuts. The scissors sound enormous.'),
    d('ROHAN', p('whispering'), 'If you are wrong, you cannot uncut it.'),
    d('KAVYA', 'Then I will not be wrong.'),
    t('CUT TO:'),
  ], 'A parenthetical and a transition, both at the left margin.'),
  scene('INT. NATIONAL FASHION COLLEGE - AUDITORIUM - DAY', [
    a('THE JURY BEGINS.'),
    a('A runway of masking tape on a wooden floor. Five JURORS at a table. MAA (48), Kavya\'s mother, in a simple cotton saree and a cardigan, sits at the very back.'),
    a('Kavya\'s model walks: the maroon Banarasi cut into a structured jacket and a pleated skirt, the silver border running down the front like a zip.'),
    d('PROFESSOR VIMIB', 'Who wore it first?'),
    d('MAA', p('standing'), 'I did.'),
  ], 'An all-caps action line at the margin (THE JURY BEGINS.), and a one-word cue, MAA.'),
  scene('EXT. NATIONAL FASHION COLLEGE - STEPS - DAY', [
    a('Kavya and Maa on the steps, the jacket folded between them.'),
    d('MAA', 'You cut my wedding.'),
    d('KAVYA', 'I kept the border.'),
    d('MAA', 'That was the best part anyway.'),
    t('FADE OUT.'),
  ]),
];
