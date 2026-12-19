/**
 * u — ALTERATIONS, an episode of an invented multi-camera sitcom, in the
 * US multi-camera layout: a COLD OPEN, ACT ONE with lettered scenes, END OF
 * ACT ONE and a TAG; every scene on a new page under a centred `SCENE B`
 * line; the slugline underlined with a day marker `(DAY 1)`; the scene's cast
 * listed in brackets under it; ACTION IN CAPITALS; dialogue DOUBLE-SPACED.
 *
 * Every name and place is invented. The layout is our reading of the common
 * multi-camera convention, not any one show's.
 */

export type USpeech = { cue: string; lines: (string | { paren: string })[] };
export type UItem = { action: string } | USpeech;

export interface UScene {
  /** The act or section header printed above the scene, if this scene opens one. */
  section: string | null;
  letter: string;
  heading: string;
  cast: string[];
  items: UItem[];
  /** A line printed after the scene, e.g. END OF ACT ONE. */
  after?: string;
}

const s = (cue: string, ...lines: (string | { paren: string })[]): USpeech => ({ cue, lines });
const act = (action: string): UItem => ({ action });
const paren = (p: string): { paren: string } => ({ paren: `(${p})` });

export const U_TITLE = ['ALTERATIONS', '"The Lehenga Situation"', 'Episode 104', 'Written by', 'Placeholder Writer', 'Table draft, 12/10/26'];

export const U_SCENES: UScene[] = [
  {
    section: 'COLD OPEN', letter: 'A', heading: 'INT. SHARMA FLAT - LIVING ROOM - MORNING (DAY 1)', cast: ['MEERA', 'RAVI', 'DADI'],
    items: [
      act('MEERA (34), IN A HOT-PINK VELOUR TRACKSUIT AND A FACE MASK THE COLOUR OF CLAY, IRONS A BRIDAL LEHENGA ON THE DINING TABLE. RAVI (36), IN A HALF-BUTTONED OFFICE SHIRT, TIE ROUND HIS NECK LIKE A SCARF, HUNTS UNDER THE SOFA CUSHIONS.'),
      s('RAVI', 'Have you seen my other shoe?'),
      s('MEERA', 'Have you seen the WEDDING that is in four days?'),
      act('DADI (78) ENTERS FROM THE BEDROOM IN A WHITE COTTON SAREE, CARDIGAN, AND RAVI\'S OTHER SHOE ON HER LEFT FOOT.'),
      s('DADI', paren('regally'), 'It fits me better.'),
      act('BIG LAUGH. MEERA TAKES A PHOTO.'),
    ],
  },
  {
    section: 'ACT ONE', letter: 'B', heading: 'INT. SHARMA FLAT - KITCHEN - CONTINUOUS (DAY 1)', cast: ['MEERA', 'RAVI', 'DADI'],
    items: [
      act('A TINY KITCHEN. THE LEHENGA NOW HANGS FROM THE CABINET DOOR IN A DRY-CLEANING BAG. MEERA, MASK STILL ON, CHOPS ONIONS. RAVI WEARS BOTH SHOES NOW, MISMATCHED.'),
      s('RAVI', 'Why is the lehenga in the kitchen?'),
      s('MEERA', 'Because the living room has your mother in it, and your mother has opinions about sequins.'),
      s('DADI', paren('from off'), 'I heard that.'),
      s('MEERA', 'You were meant to.'),
      act('RAVI LIFTS THE BAG TO LOOK. A SEQUIN DROPS OFF. THEN ANOTHER. THEN SEVERAL.'),
      s('RAVI', 'Is it supposed to do that?'),
      s('MEERA', paren('a terrible calm'), 'No, Ravi. It is not supposed to do that. It is supposed to stay on the lehenga, on my sister, at her wedding, in four days, in front of four hundred people and a drone.'),
    ],
  },
  {
    section: null, letter: 'C', heading: 'INT. STITCH IN TIME PAMIBOVI - DAY (DAY 1)', cast: ['MEERA', 'BUNTY'],
    items: [
      act('A CRAMPED PAMIBOVI OF MANNEQUINS IN HALF-FINISHED BLOUSES. BUNTY (50), THE TAILOR, IN A SHINY PRINTED SHIRT, GOLD CHAIN AND READING GLASSES ON A CORD, INSPECTS THE LEHENGA UNDER A DESK LAMP.'),
      s('BUNTY', 'Who sewed these sequins? A pigeon?'),
      s('MEERA', 'You did, Bunty-ji.'),
      s('BUNTY', paren('without a pause'), 'A very talented pigeon.'),
      act('MEERA STARES. BUNTY THREADS A NEEDLE IN ONE MOVE.'),
      s('BUNTY', 'Four days. I need three.'),
    ],
  },
  {
    section: null, letter: 'D', heading: 'INT. SHARMA FLAT - LIVING ROOM - NIGHT (NIGHT 1)', cast: ['MEERA', 'RAVI', 'DADI'],
    items: [
      act('THE LEHENGA IS BACK, ON A MANNEQUIN IN THE MIDDLE OF THE ROOM, SPARKLING. DADI SITS IN FRONT OF IT IN HER NIGHTIE AND A MONKEY CAP, WATCHING IT LIKE TELEVISION.'),
      s('DADI', 'In my day the bride sewed her own.'),
      s('RAVI', 'In your day the bride was fourteen, Ma.'),
      s('DADI', 'Fifteen. I was tall for my age.'),
      act('MEERA ENTERS IN A BATHROBE WITH A TOWEL TURBAN. SHE STOPS DEAD.'),
      s('MEERA', 'Why is it facing the window?'),
      s('DADI', 'So the neighbours can see.'),
    ],
    after: 'END OF ACT ONE',
  },
  {
    section: 'TAG', letter: 'E', heading: 'EXT. SHARMA FLAT - BALCONY - NIGHT (NIGHT 1)', cast: ['MEERA', 'RAVI'],
    items: [
      act('A BALCONY CRAMMED WITH POTTED PLANTS AND A DRYING RACK. MEERA AND RAVI SIT ON PLASTIC CHAIRS IN THEIR NIGHT CLOTHES, SHARING A PACKET OF BISCUITS. ACROSS THE ROAD, A NEIGHBOUR\'S WINDOW GLOWS WITH THE REFLECTED SPARKLE OF THE LEHENGA.'),
      s('RAVI', 'It does look nice.'),
      s('MEERA', 'It looks like a disco ball got married.'),
      s('RAVI', 'That is what I said. Nice.'),
    ],
    after: 'END OF EPISODE',
  },
];
