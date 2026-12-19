/**
 * r / r2 — LOOM STRIKE, an excerpt of a locked shooting script (scenes 40-44
 * of an invented 1970s mill drama), as it arrives mid-production.
 *
 * The Fountain source below is the WHITE draft as locked: scene numbers in
 * `#n#`, an inserted 41A, a 42 that has been OMITTED, an inserted pair 43A and
 * 43B. The revision marks, coloured headers and page labels (21, 22, 22A, 23
 * ...) are what the production office adds on top, and are drawn by
 * build-shooting.mts.
 *
 * Every name and place is invented.
 */

export const R_FOUNTAIN = `Title: LOOM STRIKE
Credit: Shooting script
Author: Placeholder Writer
Draft date: White, 12/01/26

INT. SHANTI MILL - WEAVING SHED - NIGHT #40#

Two hundred power looms standing silent under caged bulbs. Cotton fluff drifts in the light like snow. KAMALA (38), a weaver, in a nine-yard cotton saree in faded maroon tucked up between her knees for work, a steel tiffin carrier in one hand, walks the aisle between the looms.

ANNA (66), the oldest weaver in the shed, in a white vest and a checked lungi, a Gandhi cap pushed back on his head, sits on an upturned crate oiling a shuttle.

ANNA
Twenty-two years on this loom. Tonight it sleeps.

KAMALA
Tonight we all sleep. Tomorrow we stand at the gate.

ANNA
(holding up the shuttle)
I am taking this home. When they open again, I will bring it back. Not before. They can count the looms in the morning and find one shuttle short, and let them write that in their ledger, in red ink, with the date. Twenty-two years, Kamala. My father wove on the loom by the door. His father carried bales on his head from the docks to this shed, barefoot, for four annas a day. You think a padlock on that gate tells me whose shed this is?

KAMALA
Nobody thinks that, Anna.

EXT. SHANTI MILL - GATE - NIGHT #41#

A tall iron gate under a tin arch painted SHANTI MILLS EST. 1921. A CHOWKIDAR (50), in a khaki uniform two sizes too big, a lathi and a whistle on a lanyard, padlocks the gate with a chain as thick as a wrist.

DESAI (45), the makum kemogo, in a white khadi kurta, a black shawl and heavy black spectacles, stands on the other side with a dozen WORKERS in vests and lungis, rolled banners on their shoulders.

DESAI
Who gave the order?

CHOWKIDAR
Vimib sahib. In writing.

DESAI
Then Vimib sahib can come and read it to us.

EXT. SHANTI MILL - GATE - LATER #41A#

The workers have sat down in the road. Somebody has lit a fire in an oil drum. Kamala arrives with the tiffin carrier and opens it: rotis wrapped in a cloth, a tin of pickle.

KAMALA
Eat. It is going to be a long night.

DESAI
(taking a roti)
It is going to be a long month.

.OMITTED #42#

INT. UNION OFFICE - NIGHT #43#

One room over a printing press, the walls papered with posters. PINTO (30), the printer, in a bell-bottomed shirt with wide collars, sleeves rolled, ink to the wrists, inks a stencil on the table. Desai paces.

PINTO
Five thousand leaflets by six. The paper is the problem, not the ink.

DESAI
Then print on both sides.

INT. UNION OFFICE - BACK ROOM - NIGHT #43A#

A cot, a ceiling fan, a calendar of a goddess. VIMIB (55), the mill manager, in a three-piece suit with a gold watch chain, sits on the edge of the cot holding his hat. Desai stands in the doorway.

VIMIB
I came alone. Nobody knows I am here.

DESAI
Everybody knows you are here. Pinto has a big mouth and a bigger window.

EXT. UNION OFFICE - ALLEY - NIGHT #43B#

A narrow lane, wet from a burst pipe. Vimib picks his way to his car in polished shoes. Kamala blocks the alley, the empty tiffin carrier in her hand.

KAMALA
You will open the gate?

VIMIB
I will open the gate when your Desai opens his eyes.

INT. CHAWL - DESAI'S ROOM - DAWN #44#

A single room in a tenement. A string bed, a kerosene stove, a trunk. Desai, still in yesterday's kurta, the shawl now over his head against the cold, writes at a low desk by the window. Kamala sits on the floor folding leaflets.

KAMALA
Anna went home with his shuttle.

DESAI
(not looking up)
Good. One of us should sleep with his tools.
`;

/** Phrases the production office revised, by colour: their lines get an asterisk in the right margin. */
export const R_REVISED: { colour: 'BLUE' | 'PINK'; snippet: string }[] = [
  { colour: 'BLUE', snippet: 'Then Vimib sahib can come' },
  { colour: 'BLUE', snippet: 'It is going to be a long month.' },
  { colour: 'PINK', snippet: 'Five thousand leaflets by six.' },
  { colour: 'PINK', snippet: 'Then print on both sides.' },
  { colour: 'BLUE', snippet: 'Pinto has a big mouth' },
  { colour: 'PINK', snippet: 'when your Desai opens his eyes' },
];
