/**
 * WHO USES COSTUME AI (preview36 layer 18: `ROLE_DEFS`, `ROLE_TILES`): the
 * eight roles the design signs people up as, the five questions each is
 * asked, and where each starts.
 *
 * ACCOUNTS PER ROLE ARE NOT BUILT (decision D17). Everyone signs in to the
 * same kind of account and sees every page; the design's sign-up by role and
 * its navigation trimmed for each role wait for that decision. What is here:
 * each role's home, its tiles pointing at the pages that role uses today, and
 * your own answers to your role's questions, kept in this browser.
 *
 * The questions are the design's; its example answers (sample people and
 * banners) are not copied. A tile's `looks` is the current production's Look
 * reviews tab, whose address the page fills in. No React here.
 */
export const ROLE_KEYS = ['production', 'designer', 'tailor', 'freelancer', 'cast', 'crew', 'director', 'student'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];
export const isRoleKey = (v: string | undefined): v is RoleKey => ROLE_KEYS.some((k) => k === v);

export interface RoleQuestion { key: string; label: string; kind: 'text' | 'select' | 'multi'; options?: readonly string[] }
export interface RoleTile { name: string; what: string; href: string }
export interface RoleDef { key: RoleKey; label: string; description: string; questions: readonly RoleQuestion[]; tiles: readonly RoleTile[] }

const FORMATS = ['Feature Film', 'TV Series', 'OTT Series', 'Web Series', 'Commercial'] as const;
const YEARS = ['0–2', '3–5', '6–10', '10+'] as const;
export const LOOKS = 'looks';

export const ROLES: readonly RoleDef[] = [
  {
    key: 'production', label: 'Production House', description: 'Studios and producers: productions, the designer’s team, approvals.',
    questions: [
      { key: 'banner', label: 'Production house or banner name', kind: 'text' },
      { key: 'formats', label: 'What do you produce?', kind: 'multi', options: FORMATS },
      { key: 'city', label: 'Head-office city', kind: 'text' },
      { key: 'perYear', label: 'Productions a year', kind: 'select', options: ['1–2', '3–5', '6–10', '10+'] },
      { key: 'budget', label: 'Typical costume budget for a production', kind: 'select', options: ['Under ₹10 L', '₹10 L – ₹50 L', '₹50 L – ₹2 Cr', '₹2 Cr +'] },
    ],
    tiles: [
      { name: 'Production House Directory', what: 'Your houses and their productions', href: '/houses' },
      { name: 'Projects', what: 'Every production', href: '/projects' },
      { name: 'Look reviews', what: 'Approve looks, look by look', href: LOOKS },
      { name: 'Budgeting', what: 'Every production’s budget', href: '/budget/overview' },
      { name: 'Reports', what: 'Every printable document', href: '/reports' },
    ],
  },
  {
    key: 'designer', label: 'Costume Designer', description: 'Lead designers: productions, characters and your team.',
    questions: [
      { key: 'studio', label: 'Studio or professional name', kind: 'text' },
      { key: 'years', label: 'Years of experience', kind: 'select', options: YEARS },
      { key: 'specialisation', label: 'Specialisation', kind: 'multi', options: ['Period', 'Contemporary', 'Fantasy', 'Action', 'Commercial'] },
      { key: 'formats', label: 'Formats you design for', kind: 'multi', options: FORMATS },
      { key: 'portfolio', label: 'Portfolio or IMDb link', kind: 'text' },
    ],
    tiles: [
      { name: 'Designer House', what: 'Your productions, houses and team', href: '/designer' },
      { name: 'Scene Studio', what: 'A script’s scenes and who is in them', href: '/scene' },
      { name: 'Characters', what: 'Who wears what', href: '/characters' },
      { name: 'Tailor Network', what: 'Workshops, catalogues and requests', href: '/vendors' },
    ],
  },
  {
    key: 'tailor', label: 'Tailor', description: 'Workshops and masters: orders, sizes, fittings.',
    questions: [
      { key: 'workshop', label: 'Workshop name', kind: 'text' },
      { key: 'area', label: 'City or area', kind: 'text' },
      { key: 'specialities', label: 'Specialities', kind: 'multi', options: ['Stitching', 'Embroidery', 'Period wear', 'Alterations', 'Leather'] },
      { key: 'capacity', label: 'Garments a month', kind: 'select', options: ['Under 50', '50–150', '150–400', '400+'] },
      { key: 'rush', label: 'Rush-order turnaround', kind: 'select', options: ['24 hours', '2–3 days', '1 week', 'Not available'] },
    ],
    tiles: [
      { name: 'Tailor Requests', what: 'What designers have sent you', href: '/tailor-requests' },
      { name: 'Tailor Network', what: 'Workshops and their catalogues', href: '/vendors' },
      { name: 'Sizes & Measurements', what: 'Fitting sheets', href: '/measurements' },
      { name: 'Marketplace', what: 'Fabrics and trims', href: '/marketplace' },
    ],
  },
  {
    key: 'freelancer', label: 'Freelancer', description: 'Stylists, illustrators, pattern makers, buyers.',
    questions: [
      { key: 'skill', label: 'Main skill', kind: 'select', options: ['Stylist', 'Illustrator', 'Pattern maker', 'Dresser', 'Buyer or sourcing', 'Graphic designer'] },
      { key: 'years', label: 'Years of experience', kind: 'select', options: YEARS },
      { key: 'dayRate', label: 'Day rate (₹)', kind: 'text' },
      { key: 'availability', label: 'Availability', kind: 'select', options: ['Now', 'Within two weeks', 'Next month', 'Weekends only'] },
      { key: 'portfolio', label: 'Portfolio link', kind: 'text' },
    ],
    tiles: [
      { name: 'Freelance gigs', what: 'Work posted by teams', href: '/gigs' },
      { name: 'Community', what: 'Portfolios and hiring', href: '/graphic-designers' },
      { name: 'Marketplace', what: 'Buy, sell and rent', href: '/marketplace' },
      { name: 'Movie Merchandise', what: 'Merchandise designs', href: '/merchandise' },
    ],
  },
  {
    key: 'cast', label: 'Cast', description: 'Actors: your productions, and looks to review.',
    questions: [
      { key: 'screenName', label: 'Screen name', kind: 'text' },
      { key: 'agency', label: 'Agency or manager', kind: 'text' },
      { key: 'height', label: 'Height', kind: 'text' },
      { key: 'sizes', label: 'Standard sizes (shirt, waist, shoe)', kind: 'text' },
      { key: 'fitting', label: 'Fitting notes or fabric sensitivities', kind: 'text' },
    ],
    tiles: [
      { name: 'Look reviews', what: 'Your looks, marked up and approved', href: LOOKS },
      { name: 'Sizes & Measurements', what: 'Your measurements', href: '/measurements' },
      { name: 'Mood board', what: 'Reference boards', href: '/moodboards' },
    ],
  },
  {
    key: 'crew', label: 'Crew', description: 'Wardrobe, hair and makeup, art, continuity and production crew.',
    questions: [
      { key: 'department', label: 'Department', kind: 'select', options: ['Wardrobe', 'Hair & Makeup', 'Art', 'Continuity', 'Camera', 'Production'] },
      { key: 'designation', label: 'Designation', kind: 'text' },
      { key: 'years', label: 'Years of experience', kind: 'select', options: YEARS },
      { key: 'production', label: 'Current production', kind: 'text' },
      { key: 'phone', label: 'Phone for call sheets', kind: 'text' },
    ],
    tiles: [
      { name: 'Look reviews', what: 'Mark up looks', href: LOOKS },
      { name: 'Scene Studio', what: 'Scenes and who is in them', href: '/scene' },
      { name: 'Characters', what: 'Who wears what', href: '/characters' },
      { name: 'Sizes & Measurements', what: 'Measurements on set', href: '/measurements' },
    ],
  },
  {
    key: 'director', label: 'Director', description: 'Review and approve looks.',
    questions: [
      { key: 'credit', label: 'Name as credited', kind: 'text' },
      { key: 'production', label: 'Current production', kind: 'text' },
      { key: 'formats', label: 'Formats you direct', kind: 'multi', options: FORMATS },
      { key: 'house', label: 'Production house', kind: 'text' },
      { key: 'approves', label: 'How do you approve looks?', kind: 'select', options: ['Scene by scene', 'Character by character', 'In a weekly batch'] },
    ],
    tiles: [
      { name: 'Look reviews', what: 'Approve looks', href: LOOKS },
      { name: 'Projects', what: 'Every production', href: '/projects' },
      { name: 'Scene Studio', what: 'The breakdown', href: '/scene' },
      { name: 'Reports', what: 'Every printable document', href: '/reports' },
    ],
  },
  {
    key: 'student', label: 'Student', description: 'Learners: assignments, moodboards and community.',
    questions: [
      { key: 'institute', label: 'Institute', kind: 'text' },
      { key: 'programme', label: 'Programme and semester', kind: 'text' },
      { key: 'interest', label: 'Area of interest', kind: 'multi', options: ['Film costume', 'Fashion', 'Textiles', 'Styling', 'Merchandise'] },
      { key: 'graduation', label: 'Graduation year', kind: 'select', options: ['2026', '2027', '2028', '2029', '2030'] },
      { key: 'lookingFor', label: 'Looking for', kind: 'multi', options: ['An internship', 'Assisting a designer', 'A portfolio review', 'A mentor'] },
    ],
    tiles: [
      { name: 'Students Workspace', what: 'Assignments and community', href: '/students' },
      { name: 'Mood board', what: 'Reference boards', href: '/moodboards' },
      { name: 'My Canvas', what: 'Scripts and e-books', href: '/content-studio' },
      { name: 'Marketplace', what: 'Rent and buy', href: '/marketplace' },
    ],
  },
];

export function roleOf(key: RoleKey): RoleDef {
  const r = ROLES.find((x) => x.key === key);
  if (r === undefined) throw new Error(`impossible: no role ${key} in ROLES`);
  return r;
}

/** What this browser keeps of your role: which one is yours, and your answers, by role and question key. */
export const MY_ROLE = 'my-role';
export interface MyRoleDoc { role: RoleKey | ''; answers: Partial<Record<RoleKey, Record<string, string | string[]>>> }
export const EMPTY_MY_ROLE: MyRoleDoc = { role: '', answers: {} };
