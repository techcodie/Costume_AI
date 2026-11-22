/**
 * WHO USES COSTUME AI (preview36 layer 18: `ROLE_DEFS`, `ROLE_TILES`): the
 * eight roles, what each does, and where each starts (its tiles).
 *
 * THE FIVE QUESTIONS EACH ROLE IS ASKED LIVE IN THE API since Update 5,
 * Prompt 6 (`apps/api/src/accounts/roles.ts`, served at `GET /v1/roles`), which
 * also checks the answers; this file keeps only what the web draws. A tile's
 * `looks` is the current production's Look reviews tab, whose address the page
 * fills in. Each description is the HTML's `desc`, word for word, as the
 * API's is (Update 5, Prompt 18.4). No React here.
 */
export const ROLE_KEYS = ['production', 'designer', 'tailor', 'freelancer', 'cast', 'crew', 'director', 'student'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];
export const isRoleKey = (v: string | undefined): v is RoleKey => ROLE_KEYS.some((k) => k === v);

export interface RoleTile { name: string; what: string; href: string }
export interface RoleDef { key: RoleKey; label: string; description: string; tiles: readonly RoleTile[] }

export const LOOKS = 'looks';

export const ROLES: readonly RoleDef[] = [
  {
    key: 'production', label: 'Production House', description: 'Studios & producers — projects, designer hierarchy, approvals.',
    tiles: [
      { name: 'Production House Directory', what: 'Your houses and their productions', href: '/houses' },
      { name: 'Projects', what: 'Every production', href: '/projects' },
      { name: 'Look reviews', what: 'Approve looks, look by look', href: LOOKS },
      { name: 'Budgeting', what: 'Every production’s budget', href: '/budget/overview' },
      { name: 'Reports', what: 'Every printable document', href: '/reports' },
    ],
  },
  {
    key: 'designer', label: 'Costume Designer', description: 'Lead designers — build projects, characters & your team.',
    tiles: [
      { name: 'Designer House', what: 'Your productions, houses and team', href: '/designer' },
      { name: 'Scene Studio', what: 'A script’s scenes and who is in them', href: '/scene' },
      { name: 'Characters', what: 'Who wears what', href: '/characters' },
      { name: 'Tailor Network', what: 'Workshops, catalogues and requests', href: '/vendors' },
    ],
  },
  {
    key: 'tailor', label: 'Tailor', description: 'Workshops & masters — orders, sizes, fittings.',
    tiles: [
      { name: 'Tailor Requests', what: 'What designers have sent you', href: '/tailor-requests' },
      { name: 'Tailor Network', what: 'Workshops and their catalogues', href: '/vendors' },
      { name: 'Sizes & Measurements', what: 'Fitting sheets', href: '/measurements' },
      { name: 'Marketplace', what: 'Fabrics and trims', href: '/marketplace' },
    ],
  },
  {
    key: 'freelancer', label: 'Freelancer', description: 'Stylists, illustrators, pattern makers, buyers.',
    tiles: [
      { name: 'Freelance gigs', what: 'Work posted by teams', href: '/gigs' },
      { name: 'Community', what: 'Portfolios and hiring', href: '/graphic-designers' },
      { name: 'Marketplace', what: 'Buy, sell and rent', href: '/marketplace' },
      { name: 'Movie Merchandise', what: 'Merchandise designs', href: '/merchandise' },
    ],
  },
  {
    key: 'cast', label: 'Cast', description: 'Actors — your projects, scenes and looks to review.',
    tiles: [
      { name: 'Look reviews', what: 'Your looks, marked up and approved', href: LOOKS },
      { name: 'Sizes & Measurements', what: 'Your measurements', href: '/measurements' },
      { name: 'Mood board', what: 'Reference boards', href: '/moodboards' },
    ],
  },
  {
    key: 'crew', label: 'Crew', description: 'Wardrobe, HMU, art, continuity & production crew.',
    tiles: [
      { name: 'Look reviews', what: 'Mark up looks', href: LOOKS },
      { name: 'Scene Studio', what: 'Scenes and who is in them', href: '/scene' },
      { name: 'Characters', what: 'Who wears what', href: '/characters' },
      { name: 'Sizes & Measurements', what: 'Measurements on set', href: '/measurements' },
    ],
  },
  {
    key: 'director', label: 'Director', description: 'Review and approve looks, scene by scene.',
    tiles: [
      { name: 'Look reviews', what: 'Approve looks', href: LOOKS },
      { name: 'Projects', what: 'Every production', href: '/projects' },
      { name: 'Scene Studio', what: 'The breakdown', href: '/scene' },
      { name: 'Reports', what: 'Every printable document', href: '/reports' },
    ],
  },
  {
    key: 'student', label: 'Student', description: 'Learners — assignments, moodboards & community.',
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
