/**
 * THE TEACHER'S COMPONENTS ENCYCLOPEDIA ("CostumeAI Studio", 30 November
 * 2026): ten subjects, each in categories, each category in tabs, each tab a
 * list of types. Copied verbatim from his file (its `S`); only the slug, which
 * names a subject in an address, is ours.
 *
 * THE ONE COPY. The API validates every picture and save against it and sends
 * it to the page, so the web holds no second spelling of a type name — only how
 * a subject and a category colour are drawn (apps/web/lib/components-taxonomy.ts).
 *
 * A type is identified by its whole path — subject, category, tab, type —
 * because his names repeat across tabs: "T-Shirts" is under Men's and Women's,
 * "Sweatshirts" under Men's and Men basics.
 *
 * His file also draws sample tiles made from these names (a variant word, a
 * caption and two tags picked by a hash of the name). Those are not here and
 * never drawn: a reference is a picture the studio uploaded, or nothing.
 */

/** His six category colours, by his keys. The colours themselves are drawing, so they live with the page. */
export type CategoryColour = 'a' | 'b' | 'c' | 'd' | 'e' | 'f';

export interface ComponentTab { name: string; types: readonly string[] }
export interface ComponentCategory { name: string; colour: CategoryColour; tabs: readonly ComponentTab[] }
export interface ComponentSubject { slug: string; name: string; caption: string; categories: readonly ComponentCategory[] }

export const COMPONENT_SUBJECTS: readonly ComponentSubject[] = [
  {
    slug: 'garments', name: 'Types of garments', caption: 'Every silhouette, cut and category',
    categories: [
      { name: 'Fashion Casuals', colour: 'a', tabs: [
        { name: 'Men\'s', types: ['T-Shirts', 'Casual Shirts', 'Formal Shirts', 'Sweatshirts', 'Sweaters', 'Jackets', 'Blazers', 'Suits', 'Jeans', 'Trousers'] },
        { name: 'Women\'s', types: ['Tops', 'T-Shirts', 'Dresses', 'Jeans', 'Skirts', 'Jackets', 'Shirts', 'Jumpsuits'] },
        { name: 'Kids', types: ['Tees', 'Frocks', 'Dungarees', 'Shorts', 'Hoodies', 'Rompers'] },
        { name: 'Home textiles', types: ['Bedsheets', 'Curtains', 'Cushion covers', 'Towels', 'Table linen'] },
      ] },
      { name: 'Fashion Couture', colour: 'b', tabs: [
        { name: 'Bridal', types: ['Bridal saree', 'Bridal gown', 'Reception gown', 'Bridal blouse', 'Bridal dupatta', 'Trousseau sets', 'Mehendi outfit', 'Haldi outfit', 'Sangeet outfit', 'Cocktail'] },
        { name: 'Groom', types: ['Sherwani', 'Bandhgala', 'Tuxedo', 'Achkan', 'Safa & turban', 'Stoles'] },
        { name: 'Evening & red carpet', types: ['Gowns', 'Cocktail dress', 'Cape dress', 'Saree gown', 'Jumpsuit'] },
        { name: 'Craft & fabrics', types: ['Hand embroidery', 'Zardozi panels', 'Brocade', 'Velvet', 'Organza'] },
      ] },
      { name: 'Fashion Ethnic', colour: 'c', tabs: [
        { name: 'Women ethnic', types: ['Co-ord sets', 'Anarkali', 'Straight kurta', 'A-line kurta', 'Kurti', 'Sarees', 'Lehenga choli', 'Sharara set', 'Gharara set', 'Blouses'] },
        { name: 'Men ethnic', types: ['Kurta', 'Sherwani', 'Nehru jacket', 'Dhoti', 'Pathani', 'Bandi'] },
        { name: 'Kids ethnic', types: ['Kurta set', 'Lehenga', 'Dhoti set', 'Angarkha'] },
        { name: 'Weaves & crafts', types: ['Banarasi', 'Kanjeevaram', 'Chanderi', 'Ikat', 'Bandhani'] },
      ] },
      { name: 'Fashion Basics', colour: 'd', tabs: [
        { name: 'Men basics', types: ['Polos', 'Vests', 'Sweatshirts', 'Thermals', 'Joggers', 'Track pants', 'Shorts', 'Pyjamas', 'Boxers', 'Briefs'] },
        { name: 'Women basics', types: ['Leggings', 'Camisoles', 'Innerwear', 'Tees', 'Shapewear'] },
        { name: 'Kids basics', types: ['Vests', 'Briefs', 'Leggings', 'Night suits'] },
        { name: 'Nightwear & lounge', types: ['Pyjama sets', 'Robes', 'Nightdresses', 'Lounge pants'] },
      ] },
      { name: 'Fashion Essentials', colour: 'e', tabs: [
        { name: 'Fasteners', types: ['Zips', 'Metal shanks', 'Snap buttons', 'Toggles', 'Coconut buttons', 'Fabric covered', 'Rivets', 'Eyelets', 'Hooks & bars', 'D-rings'] },
        { name: 'Labels & tags', types: ['Woven labels', 'Care labels', 'Hang tags', 'Size tags'] },
        { name: 'Trims & threads', types: ['Piping', 'Elastics', 'Laces', 'Threads', 'Tapes'] },
        { name: 'Packaging', types: ['Garment bags', 'Hangers', 'Boxes', 'Tissue'] },
      ] },
      { name: 'Machines', colour: 'f', tabs: [
        { name: 'Sewing', types: ['Lockstitch', 'Overlock', 'Flatlock', 'Buttonhole'] },
        { name: 'Embroidery', types: ['Single head', 'Multi head', 'Schiffli'] },
        { name: 'Cutting', types: ['Straight knife', 'Band knife', 'Laser'] },
        { name: 'Finishing', types: ['Steam press', 'Fusing', 'Iron table'] },
      ] },
    ],
  },
  {
    slug: 'embroideries', name: 'Types of embroideries', caption: 'Hand, machine and regional embroidery',
    categories: [
      { name: 'Hand embroidery', colour: 'b', tabs: [
        { name: 'Metal work', types: ['Zardozi', 'Zari', 'Gota patti', 'Badla', 'Tilla'] },
        { name: 'Thread work', types: ['Aari', 'Kantha', 'Phulkari', 'Chikankari', 'Kashida', 'Sujni'] },
        { name: 'Bead & stone', types: ['Mirror work', 'Beadwork', 'Kundan', 'Sequins'] },
      ] },
      { name: 'Machine embroidery', colour: 'a', tabs: [
        { name: 'Standard', types: ['Cording', 'Sequins', 'Schiffli', 'Appliqué', 'Cutwork'] },
        { name: 'Digital', types: ['Logo patches', 'Monograms', 'All-over', 'Border lines'] },
      ] },
      { name: 'Regional', colour: 'c', tabs: [
        { name: 'North', types: ['Kashmiri', 'Lucknowi', 'Phulkari', 'Chamba'] },
        { name: 'West', types: ['Kutch', 'Rabari', 'Sindhi', 'Mochi'] },
        { name: 'East & South', types: ['Kantha (Bengal)', 'Kasuti', 'Toda', 'Manipur'] },
      ] },
      { name: 'Borders & motifs', colour: 'd', tabs: [
        { name: 'Borders', types: ['Scallop', 'Paisley', 'Floral vine', 'Geometric'] },
        { name: 'Motifs', types: ['Butta', 'Peacock', 'Mango', 'Lotus', 'Mughal jaal'] },
      ] },
    ],
  },
  {
    slug: 'prints', name: 'Types of prints', caption: 'Block, screen, digital and traditional prints',
    categories: [
      { name: 'Block prints', colour: 'c', tabs: [
        { name: 'Indian block', types: ['Bagru', 'Sanganeri', 'Ajrakh', 'Dabu', 'Kalamkari'] },
        { name: 'Motifs', types: ['Floral', 'Paisley', 'Geometric', 'Birds', 'Stripes'] },
      ] },
      { name: 'Resist & dye', colour: 'e', tabs: [
        { name: 'Tie & dye', types: ['Bandhani', 'Leheriya', 'Shibori', 'Ombré'] },
        { name: 'Batik', types: ['Wax batik', 'Tjanting', 'Block batik'] },
      ] },
      { name: 'Screen & digital', colour: 'a', tabs: [
        { name: 'Screen', types: ['Flat bed', 'Rotary', 'Discharge', 'Foil'] },
        { name: 'Digital', types: ['Photographic', 'Placement', 'All-over', 'Engineered'] },
      ] },
      { name: 'Pattern families', colour: 'd', tabs: [
        { name: 'Classic', types: ['Polka dot', 'Checks', 'Plaid', 'Houndstooth', 'Ikat'] },
        { name: 'Modern', types: ['Abstract', 'Animal', 'Tropical', 'Camo', 'Typography'] },
      ] },
    ],
  },
  {
    slug: 'accessories', name: 'Accessories', caption: 'Belts, bags, dupattas, stoles and more',
    categories: [
      { name: 'Bags & belts', colour: 'a', tabs: [
        { name: 'Bags', types: ['Clutch', 'Potli', 'Tote', 'Backpack', 'Sling'] },
        { name: 'Belts', types: ['Waist belt', 'Kamarbandh', 'Leather belt', 'Sash'] },
      ] },
      { name: 'Drapes & scarves', colour: 'b', tabs: [
        { name: 'Drapes', types: ['Dupatta', 'Stole', 'Shawl', 'Scarf', 'Cape'] },
        { name: 'Veils', types: ['Ghunghat', 'Net veil', 'Odhni'] },
      ] },
      { name: 'Eyewear & more', colour: 'd', tabs: [
        { name: 'Eyewear', types: ['Aviators', 'Round', 'Cat-eye'] },
        { name: 'Misc', types: ['Gloves', 'Hand fans', 'Umbrellas', 'Watches', 'Ties'] },
      ] },
    ],
  },
  {
    slug: 'fabrics', name: 'Types of fabrics', caption: 'Weaves, weights, drape and care',
    categories: [
      { name: 'Natural', colour: 'd', tabs: [
        { name: 'Cotton', types: ['Mulmul', 'Khadi', 'Poplin', 'Denim', 'Voile'] },
        { name: 'Silk', types: ['Mulberry', 'Tussar', 'Dupion', 'Chiffon', 'Georgette'] },
        { name: 'Wool & linen', types: ['Pashmina', 'Merino', 'Tweed', 'Linen'] },
      ] },
      { name: 'Woven heritage', colour: 'c', tabs: [
        { name: 'Handloom', types: ['Banarasi', 'Kanjeevaram', 'Chanderi', 'Paithani', 'Patola'] },
        { name: 'Decorative', types: ['Brocade', 'Jacquard', 'Velvet', 'Organza', 'Net'] },
      ] },
      { name: 'Synthetic & blends', colour: 'a', tabs: [
        { name: 'Synthetic', types: ['Polyester', 'Nylon', 'Crepe', 'Satin', 'Lycra'] },
        { name: 'Blends', types: ['Cotton-poly', 'Silk-viscose', 'Rayon', 'Modal'] },
      ] },
    ],
  },
  {
    slug: 'footwear', name: 'Footwear & headwear', caption: 'Shoes, juttis, turbans and hats',
    categories: [
      { name: 'Footwear', colour: 'a', tabs: [
        { name: 'Traditional', types: ['Jutti', 'Mojari', 'Kolhapuri', 'Paduka'] },
        { name: 'Modern', types: ['Heels', 'Boots', 'Sneakers', 'Loafers'] },
      ] },
      { name: 'Headwear', colour: 'c', tabs: [
        { name: 'Traditional', types: ['Turban', 'Safa', 'Topi', 'Pagri'] },
        { name: 'Modern', types: ['Hats', 'Caps', 'Berets', 'Headbands'] },
      ] },
    ],
  },
  {
    slug: 'jewellery', name: 'Jewellery & ornaments', caption: 'Period and regional jewellery',
    categories: [
      { name: 'Traditional', colour: 'c', tabs: [
        { name: 'Gold', types: ['Temple', 'Kundan', 'Polki', 'Meenakari'] },
        { name: 'Silver & tribal', types: ['Oxidised', 'Tribal', 'Filigree'] },
      ] },
      { name: 'Pieces', colour: 'b', tabs: [
        { name: 'Neck & ears', types: ['Necklace', 'Choker', 'Jhumka', 'Chandbali'] },
        { name: 'Hands & hair', types: ['Bangles', 'Maang tikka', 'Hair pins', 'Armlets', 'Rings'] },
      ] },
    ],
  },
  {
    slug: 'colours', name: 'Colours & dyes', caption: 'Natural dyes, palettes and swatches',
    categories: [
      { name: 'Natural dyes', colour: 'd', tabs: [
        { name: 'Plant', types: ['Indigo', 'Madder', 'Turmeric', 'Pomegranate', 'Henna'] },
        { name: 'Mineral', types: ['Ochre', 'Iron black', 'Kaolin'] },
      ] },
      { name: 'Palettes', colour: 'e', tabs: [
        { name: 'By mood', types: ['Royal', 'Earthy', 'Pastel', 'Festive', 'Monochrome'] },
        { name: 'By era', types: ['Mughal', 'Colonial', 'Retro', 'Art deco'] },
      ] },
    ],
  },
  {
    slug: 'trims', name: 'Trims & closures', caption: 'Laces, buttons, hooks and borders',
    categories: [
      { name: 'Closures', colour: 'e', tabs: [
        { name: 'Buttons', types: ['Shank', 'Fabric', 'Coconut', 'Pearl', 'Metal'] },
        { name: 'Fasteners', types: ['Zips', 'Hooks', 'Snaps', 'Toggles', 'Velcro'] },
      ] },
      { name: 'Trims', colour: 'c', tabs: [
        { name: 'Edging', types: ['Gota', 'Lace', 'Piping', 'Tassels', 'Fringe'] },
        { name: 'Bands', types: ['Elastic', 'Ribbon', 'Tape', 'Braid'] },
      ] },
    ],
  },
  {
    slug: 'period', name: 'Period & regional dress', caption: 'Eras, regions and communities',
    categories: [
      { name: 'Indian eras', colour: 'c', tabs: [
        { name: 'Ancient & medieval', types: ['Vedic', 'Gupta', 'Rajput', 'Chola'] },
        { name: 'Mughal & colonial', types: ['Mughal', 'Maratha', 'Colonial', 'Parsi'] },
        { name: 'Modern', types: ['1950s', '1970s', '1990s'] },
      ] },
      { name: 'Regional', colour: 'd', tabs: [
        { name: 'North', types: ['Punjabi', 'Kashmiri', 'Rajasthani', 'Himachali'] },
        { name: 'South & East', types: ['Tamil', 'Kerala', 'Bengali', 'Assamese'] },
        { name: 'West', types: ['Gujarati', 'Maharashtrian', 'Goan'] },
      ] },
      { name: 'World', colour: 'a', tabs: [
        { name: 'Europe', types: ['Victorian', 'Regency', 'Edwardian'] },
        { name: 'Asia', types: ['Kimono', 'Hanbok', 'Cheongsam'] },
      ] },
    ],
  },
];

export const SUBJECT_SLUGS: readonly string[] = COMPONENT_SUBJECTS.map((s) => s.slug);

export function subjectBySlug(slug: string): ComponentSubject | null {
  return COMPONENT_SUBJECTS.find((s) => s.slug === slug) ?? null;
}

/** True when the path names one of his types, exactly as he spelled it. */
export function isComponentType(slug: string, category: string, tab: string, type: string): boolean {
  const s = subjectBySlug(slug);
  const t = s?.categories.find((c) => c.name === category)?.tabs.find((x) => x.name === tab);
  return t !== undefined && t.types.includes(type);
}

/**
 * The moodboard category a picture of this subject lands under when it is
 * saved to a board (moodboard_images_category_valid's vocabulary, 0079).
 */
export const BOARD_CATEGORY: Readonly<Record<string, 'costume' | 'fabric' | 'color' | 'print' | 'embroidery' | 'other'>> = {
  garments: 'costume', embroideries: 'embroidery', prints: 'print', accessories: 'costume', fabrics: 'fabric',
  footwear: 'costume', jewellery: 'costume', colours: 'color', trims: 'other', period: 'costume',
};
