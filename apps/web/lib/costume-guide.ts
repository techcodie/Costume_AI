/**
 * THE BUILT-IN COSTUME GUIDE of Write Your Own Scenes — sir's prototype's notes, written once and matched by the words
 * of a scene. Nothing here is written by a model and the screen says so: it is a lookup, the same answer every time.
 */
export interface GuideEntry { match: RegExp; name: string; garments: string[]; fabrics: string[]; palette: string[]; accessories: string[]; continuity: string[] }

export const GUIDE: readonly GuideEntry[] = [
  { match: /mughal|1[56]\d\d|nawab|emperor|courtier/i, name: 'Mughal court', garments: ['Angarkha or jama over churidar', 'Patka sash and turban with sarpech', 'Embroidered choga for nobles', 'Anarkali-style jama and dupatta for women'], fabrics: ['Muslin', 'Silk brocade', 'Velvet with zari work'], palette: ['#7a1f2b', '#c9a227', '#0f5f52', '#f1e6cf'], accessories: ['Pearl strings', 'Jewelled kamarband', 'Curved dagger for nobles'], continuity: ['Rank shows in fabric and jewels, not in cut', 'Keep zari work consistent across looks'] },
  { match: /victorian|18[3-9]\d|edwardian|19[01]\d|regency/i, name: 'Victorian and Edwardian', garments: ['Corset, bustle and layered petticoats', 'Frock coat, waistcoat and cravat', 'Bonnets and top hats', 'Tailored tweed for country scenes'], fabrics: ['Wool', 'Heavy cotton', 'Silk taffeta', 'Lace'], palette: ['#3b2f3a', '#6b4a2e', '#8c2f39', '#d9cdb4'], accessories: ['Pocket watch', 'Gloves', 'Parasol', 'Cameo brooch'], continuity: ['Layers mean long changes between scenes', 'Plan duplicates for stunts and rain'] },
  { match: /195\d|196\d|fifties|sixties|lucknow|post.?independence/i, name: '1950s to 1960s India', garments: ['Sherwani with churidar for formal scenes', 'Cotton sari with blouse puffed at the sleeve', 'High-waist trousers and half-sleeve shirts', 'Nehru jacket for public figures'], fabrics: ['Khadi', 'Cotton voile', 'Chikankari on muslin', 'Georgette'], palette: ['#f1e6cf', '#6b7f5e', '#b0763c', '#274b6a'], accessories: ['Horn-rimmed glasses', 'Old leather mojari', 'HMT-style watch'], continuity: ['Avoid zips and synthetic sheen', 'Prints stay small and geometric'] },
  { match: /197\d|seventies|disco|bell.?bottom/i, name: '1970s', garments: ['Flared trousers and wide collars', 'Printed polyester shirts', 'Safari suit', 'Kitsch sari with bold border'], fabrics: ['Polyester', 'Terrycot', 'Crepe'], palette: ['#c2410c', '#e0a800', '#5b3a1e', '#2d6a6a'], accessories: ['Aviator glasses', 'Wide belt', 'Platform shoes'], continuity: ['Keep collar width consistent'] },
  { match: /wedding|bridal|bride|groom|baraat|mehndi|haldi|sangeet/i, name: 'Wedding sequence', garments: ['Bridal lehenga or heavy sari', 'Sherwani with safa for the groom', 'Haldi look in soft cotton, kept sacrificial', 'Sangeet looks: lighter and festive'], fabrics: ['Raw silk', 'Banarasi', 'Velvet', 'Cotton for haldi'], palette: ['#9a1b2f', '#d4a017', '#f6e7c1', '#2f6f4f'], accessories: ['Maang tikka and kalire', 'Mojari', 'Garland'], continuity: ['Haldi and mehndi stains: carry 3 spare sets', 'Bridal look is hero. Photograph from every side'] },
  { match: /rain|monsoon|storm|drench|soaked|wet\b/i, name: 'Rain and wet scenes', garments: ['Light cotton that dries fast', 'Raincoat or umbrella for extras', 'Dark base layers under light fabrics'], fabrics: ['Cotton', 'Nylon', 'Avoid unlined silk and chiffon'], palette: ['#2f4a5c', '#8fa6b3', '#d9d2c0'], accessories: ['Umbrella', 'Waterproof shoes'], continuity: ['Plan 3 identical looks per wet scene', 'Light fabrics turn see-through when wet', 'Heat and dryer needed between takes'] },
  { match: /police|inspector|constable|cop\b|khaki/i, name: 'Police', garments: ['Khaki shirt and trousers with belt', 'Name plate and badge', 'Peaked cap or beret', 'Lathi and whistle for constables'], fabrics: ['Cotton drill', 'Polycotton'], palette: ['#a58c5a', '#3d3a2c', '#1e2a3a'], accessories: ['Whistle lanyard', 'Black shoes'], continuity: ['Check rank insignia against the story', 'Keep crease and dirt level the same within a day'] },
  { match: /school|college|student|uniform|classroom/i, name: 'School and college', garments: ['Uniform shirt, tie or scarf, skirt or trousers', 'Sweater for cold months', 'Canvas shoes and bag'], fabrics: ['Poly-cotton', 'Cotton'], palette: ['#1e3a8a', '#f3f4f6', '#8a1c1c'], accessories: ['Badge', 'School bag', 'Identity card'], continuity: ['Order extra for the whole class', 'Name tags need a matching font'] },
  { match: /soldier|army|military|war\b|battle|armou?r|general\b/i, name: 'Military and war', garments: ['Uniform or armour matched to the era', 'Greatcoat and boots', 'Field gear with webbing'], fabrics: ['Canvas', 'Wool', 'Leather', 'Metal-look foam for armour'], palette: ['#4b5320', '#6b5b3e', '#2b2b2b'], accessories: ['Helmet', 'Belt and pouches', 'Medals by rank'], continuity: ['Age and dirt build up through the film', 'Armour needs a lighter stunt version'] },
  { match: /\bking\b|queen|royal|palace|prince|princess|court\b|maharaja|\brani\b/i, name: 'Royal court', garments: ['Layered robes or jama with heavy trims', 'Crown or turban ornament by rank', 'Cape or shawl as a status piece'], fabrics: ['Silk brocade', 'Velvet', 'Zari'], palette: ['#6b1e3a', '#c9a227', '#143a5c', '#efe5d0'], accessories: ['Sceptre', 'Jewelled belt', 'Rings'], continuity: ['Costume weight limits movement: test with the actor', 'Keep rank order visible in the group shots'] },
  { match: /winter|snow|cold|frost|shiver/i, name: 'Winter', garments: ['Coat or greatcoat over knit layers', 'Scarf, cap and gloves', 'Boots with grip'], fabrics: ['Wool', 'Tweed', 'Fleece lining'], palette: ['#2f3e50', '#7b8794', '#8b3a3a', '#e8e4da'], accessories: ['Muffler', 'Wool gloves'], continuity: ['Bulky layers change silhouette: plan wide fittings', 'Breath and nose colour handled by makeup'] },
  { match: /beach|summer|swim|\bsea\b|goa|resort/i, name: 'Beach and summer', garments: ['Linen shirts and shorts', 'Light cotton dress', 'Swimwear with cover-up'], fabrics: ['Linen', 'Cotton', 'Rayon'], palette: ['#f4d35e', '#38a3a5', '#f5efe6', '#e76f51'], accessories: ['Sunglasses', 'Straw hat', 'Sandals'], continuity: ['Salt and sand ruin fabrics: carry duplicates', 'Check for tan lines against the grooming plan'] },
  { match: /doctor|nurse|hospital|clinic|surgeon/i, name: 'Hospital', garments: ['White coat with stethoscope', 'Scrubs in teal or green', 'Nurse uniform and cap'], fabrics: ['Cotton', 'Poly-cotton'], palette: ['#ffffff', '#2a9d8f', '#7ab6d1'], accessories: ['ID card', 'Stethoscope', 'Watch pinned to the uniform'], continuity: ['Keep whites clean with spares for every take'] },
  { match: /village|rural|farmer|field|harvest/i, name: 'Village life', garments: ['Dhoti and kurta or lungi', 'Cotton sari with a pallu tucked at the waist', 'Gamchha as headwrap'], fabrics: ['Handloom cotton', 'Khadi'], palette: ['#8a5a2b', '#c8b27a', '#a04a3a', '#3d5a40'], accessories: ['Brass bangles', 'Rope belt', 'Plain chappals'], continuity: ['Age the clothes by washing and sun', 'Avoid fresh creases and bright new dye'] },
  { match: /crime|gangster|\bdon\b|mafia|criminal|heist/i, name: 'Crime and noir', garments: ['Sharp suit, waistcoat and overcoat', 'Leather jacket for street scenes', 'Dark shirt and tie'], fabrics: ['Wool', 'Leather', 'Gabardine'], palette: ['#1b1b1d', '#4a1f26', '#6b6b6b', '#c9a227'], accessories: ['Fedora', 'Rings', 'Pocket square'], continuity: ['Blood and dirt need duplicates', 'Night scenes: avoid black on black'] },
  { match: /cricket|football|match\b|sport|athlete|jersey|stadium/i, name: 'Sports', garments: ['Team jersey with number', 'Track pants and sports shoes', 'Cap or headband'], fabrics: ['Dri-fit polyester', 'Cotton warm-up'], palette: ['#1d4ed8', '#f8fafc', '#f97316'], accessories: ['Wristband', 'Team towel', 'Kit bag'], continuity: ['Match the real team kit and sponsors', 'Sweat and mud: spares for every day'] },
];

const NEEDS = ['saree', 'sari', 'kurta', 'sherwani', 'lehenga', 'dupatta', 'turban', 'pagdi', 'uniform', 'khaki', 'coat', 'suit', 'blazer', 'gown', 'dress', 'armour', 'armor', 'crown', 'shawl', 'sweater', 'jacket', 'boots', 'mojari', 'heels', 'apron', 'robe', 'cape', 'hat', 'scarf', 'veil', 'bridal', 'wedding', 'school', 'police', 'soldier', 'nurse', 'doctor', 'king', 'queen', 'priest', 'monk', 'cricket', 'jersey', 'towel', 'swimsuit'];
const TIMES = ['day', 'night', 'morning', 'evening', 'dawn', 'dusk', 'afternoon', 'noon', 'midnight'];

/** The clothing words in a text, each with how often. */
export function clothingWords(text: string): { word: string; count: number }[] {
  return NEEDS.map((word) => ({ word, count: text.match(new RegExp(`\\b${word}s?\\b`, 'gi'))?.length ?? 0 })).filter((w) => w.count > 0);
}

/** A year or period named in the text, or null. */
export function eraOf(text: string): string | null {
  return /\b(1[5-9]\d\d|20[0-2]\d)s?\b/.exec(text)?.[0] ?? /\b(mughal|victorian|medieval|edwardian|regency|raj|colonial|ancient|vedic|renaissance)\b/i.exec(text)?.[1] ?? null;
}

/** The times of day the headings name. */
export function timesOf(headings: readonly string[]): string[] {
  return TIMES.filter((t) => headings.some((h) => new RegExp(`\\b${t}\\b`, 'i').test(h)));
}

export interface GuideAnswer { question: string; names: string[]; garments: string[]; fabrics: string[]; palette: string[]; accessories: string[]; continuity: string[] }
export type GuidePart = 'garments' | 'fabrics' | 'palette' | 'accessories' | 'continuity';

/** Up to three entries whose words the text holds; a part not asked for is left empty. */
export function guideAnswer(question: string, text: string, parts: readonly GuidePart[] | null): GuideAnswer {
  const hits = GUIDE.filter((g) => g.match.test(text)).slice(0, 3);
  const pick = (k: GuidePart): string[] => (parts === null || parts.includes(k) ? [...new Set(hits.flatMap((h) => h[k]))].slice(0, k === 'palette' ? 8 : 6) : []);
  return { question, names: hits.map((h) => h.name), garments: pick('garments'), fabrics: pick('fabrics'), palette: pick('palette'), accessories: pick('accessories'), continuity: pick('continuity') };
}

/** An answer as text, for the notes and the clipboard. */
export function answerText(a: GuideAnswer): string {
  const rows: [string, string[]][] = [['Garments', a.garments], ['Fabrics', a.fabrics], ['Palette', a.palette], ['Accessories', a.accessories], ['Continuity', a.continuity]];
  return [`${a.question} (${a.names.join(' + ')})`, ...rows.filter(([, v]) => v.length > 0).map(([k, v]) => `${k}: ${v.join(', ')}`)].join('\n');
}
