/**
 * zc — RANG, a drama in an invented dye works, written to put every common
 * TRANSITION on the page in every place a writer types one: right-aligned
 * (the template), typed at the LEFT margin, centred, directly on top of the
 * next heading with no blank line, and once on the SAME line as the next
 * heading (`CUT TO: INT. ...`). A transition ends a scene; it never starts one
 * and is never a person.
 *
 * Each scene is authored twice over the same content: PRINTED rows for the
 * text and PDF (where the irregular forms live), and DECLARED blocks for
 * Fountain and Final Draft, where a transition is a transition wherever it
 * was typed.
 *
 * Every name and place is invented.
 */
import { a, d, h, p, t, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';

export const ZC_TITLE = { Title: 'RANG', Credit: 'written by', Author: 'Placeholder Writer' };

/** Transition column: right edge at column 62, as gen-i-o's layout sets it. */
const right = (s: string): string => `${' '.repeat(62 - s.length)}${s}`;
const centre = (s: string): string => `${' '.repeat(Math.floor((60 - s.length) / 2))}${s}`;

interface TwoWay {
  printed: AuthoredScene;
  declared: AuthoredScene;
}

/**
 * One scene. `lead` is what is printed above its body: by default the heading
 * on its own, or irregular rows (a transition glued to the heading) for the
 * text and PDF, with the declared equivalent for Fountain and Final Draft.
 */
function scene(heading: string, body: Block[], lead?: { printed: string[]; declared: Block[] }): TwoWay {
  const base = { number: null, heading, intExt: null, location: null, timeOfDay: null } as const;
  return {
    printed: { ...base, blocks: [...(lead === undefined ? [h(heading)] : [{ kind: 'raw', lines: lead.printed } as Block]), ...body] },
    declared: { ...base, blocks: [...(lead === undefined ? [] : lead.declared), h(heading), ...body] },
  };
}

/** A transition at the end of a scene: printed as `rows`, declared as a transition. */
const ending = (text: string, rows: string[]): { printed: Block[]; declared: Block } => ({
  // No rows: the transition is printed by the NEXT scene's lead instead (glued to its heading).
  printed: rows.length === 0 ? [] : [{ kind: 'raw', lines: rows }],
  declared: t(text),
});

function withEnding(s: TwoWay, e: { printed: Block[]; declared: Block }): TwoWay {
  return {
    printed: { ...s.printed, blocks: [...s.printed.blocks, ...e.printed] },
    declared: { ...s.declared, blocks: [...s.declared.blocks, e.declared] },
  };
}

const SCENES: TwoWay[] = [
  withEnding(scene('EXT. NEELGANJ DYE WORKS - YARD - DAY', [
    a('A yard of sun-bleached brick. Lengths of freshly dyed cotton hang from bamboo frames to dry: turmeric, indigo, madder, in rows like flags. SHABNAM (40), the dye master, walks between them in a man\'s khaki work shirt over a cotton salwar, her forearms stained blue to the elbow, a red bandhani scarf tied over her hair.'),
    d('SHABNAM', 'Who hung the indigo in the sun? It will be grey by noon.'),
    a('PARO (17), the apprentice, in a too-big apron over a school uniform, runs to pull the cloth into the shade.'),
    d('PARO', 'Sorry, Apa!'),
  ]), ending('CUT TO:', [right('CUT TO:')])),

  withEnding(scene('INT. NEELGANJ DYE WORKS - VAT ROOM - DAY', [
    a('Steam over six sunken vats. IQBAL (45), Shabnam\'s brother, in a vest and a lungi hitched to the knee, rubber boots to the shin, stirs the indigo vat with a pole.'),
    d('IQBAL', 'The buyer comes tomorrow. Mr. Mufibe. He wants forty pieces.'),
    d('SHABNAM', 'He will get forty. And he will pay for forty.'),
  ]), ending('SMASH CUT TO:', ['SMASH CUT TO:'])),

  withEnding(scene('INT. NEELGANJ DYE WORKS - OFFICE - NIGHT', [
    a('A cramped office of ledgers and swatch books. MR. MUFIBE (55), in a cream linen suit and tan loafers, a silk pocket square the colour of saffron, sits on the only good chair. Iqbal stands, cap in hand, now in a pressed white kurta.'),
    d('MR. MUFIBE', 'Forty pieces. Indigo. Half the price you said.'),
    d('IQBAL', p('quietly'), 'My sister will not agree.'),
  ]), ending('MATCH CUT TO:', [centre('MATCH CUT TO:')])),

  withEnding(scene('EXT. RIVER GHAT - DAWN', [
    a('Stone steps down to a grey river. Shabnam, a shawl over the work shirt, rinses a length of indigo cloth in the current; the blue runs off it into the water like smoke.'),
    d('SHABNAM', p('to the river'), 'Half the price. For the best blue on this river.'),
  ]), ending('DISSOLVE TO:', [])),

  withEnding(scene('INT. NEELGANJ DYE WORKS - VAT ROOM - DAY', [
    a('The vats again, the light now from the other side. Paro, in the apron, a kerchief over her mouth against the fumes, lowers a bundle of tied cloth into the madder vat.'),
    d('PARO', 'Apa says the red must sit until the call to prayer.'),
    d('IQBAL', 'Then sit with it.'),
  ], {
    // The previous scene's DISSOLVE TO:, with this heading DIRECTLY under it — no blank line.
    printed: [right('DISSOLVE TO:'), 'INT. NEELGANJ DYE WORKS - VAT ROOM - DAY'],
    declared: [],
  }), ending('WHIP PAN TO:', ['WHIP PAN TO:'])),

  withEnding(scene('EXT. NEELGANJ BAZAAR - DAY', [
    a('A crowded lane of cloth shops. Shabnam walks through it in her one good kameez, bottle green with white chikan work, a bag of swatches on her shoulder. MRS. BHASIN (60), a shop owner in a silk saree and a lot of gold, calls from her stall.'),
    d('MRS. BHASIN', 'Shabnam! Is it true Mufibe is buying your blue for nothing?'),
    d('SHABNAM', 'Nothing is not a price, Bhasin-ji.'),
  ]), ending('JUMP CUT TO:', [right('JUMP CUT TO:')])),

  withEnding(scene('INT. BHASIN CLOTH HOUSE - BACK ROOM - DAY', [
    a('Bolts to the ceiling. Mrs. Bhasin unrolls a length of Shabnam\'s indigo on the counter and runs her thumb along the selvedge.'),
    d('MRS. BHASIN', 'Forty pieces. Full price. And you sell to nobody else.'),
    d('SHABNAM', 'Thirty-nine. I keep one.'),
  ]), ending('TIME CUT:', [right('TIME CUT:')])),

  scene('INT. NEELGANJ DYE WORKS - OFFICE - DAY', [
    a('Mr. Mufibe in the good chair again, the linen suit creased now. Iqbal, grinning, leans on the doorframe.'),
    d('MR. MUFIBE', 'Sold? To Bhasin?'),
    d('IQBAL', 'All forty. Thirty-nine.'),
  ]),

  withEnding(scene('EXT. NEELGANJ DYE WORKS - DRYING ROOF - DAY', [
    a('The flat roof, late afternoon. One length of indigo dries alone on a line. Shabnam and Paro sit beneath it, eating oranges, their hands blue.'),
    d('PARO', 'Why did you keep one?'),
    d('SHABNAM', 'For your wedding. Not yet. But one day.'),
  ], {
    // `CUT TO:` and the next heading typed on ONE line at the action margin.
    printed: ['CUT TO: EXT. NEELGANJ DYE WORKS - DRYING ROOF - DAY'],
    declared: [t('CUT TO:')],
  }), ending('FADE TO BLACK.', [centre('FADE TO BLACK.')])),

  withEnding(scene('EXT. RIVER GHAT - NIGHT', [
    a('The river under a moon. A single length of red cloth floats past, unrolling in the current.'),
  ]), ending('CUT TO BLACK.', [right('CUT TO BLACK.')])),
];

export const ZC_PRINTED: AuthoredScene[] = SCENES.map((s) => s.printed);
export const ZC_DECLARED: AuthoredScene[] = SCENES.map((s) => s.declared);
