/**
 * THE TEACHER'S 30 NOVEMBER MENUS, item for item.
 *
 * Labels, icons, colours, captions and order are his ("CostumeAI Studio 30th
 * november.html": `TOP`, `SIDE`, `GCAP`, `LEFT`, `RIGHT`). What is ours is
 * where each item goes: the page that already does it, or `/soon/<slug>` for
 * the ones not built yet, which says so (`SOON`).
 *
 * His file also gives every item a number ("Closet 28", "My Space 253
 * sheets"). Those are a prototype's examples, not anybody's data, so none of
 * them is copied: a count shows only where the app has the real figure, and
 * his own "—" stands everywhere else.
 */
import type { NavCountKey } from './nav';
import type { StudioIconName } from './studio-icons';

export interface StudioItem {
  label: string;
  icon: StudioIconName;
  caption: string;
  href: string;
  /** The navigation key it lights and its test id (`nav-<key>` in the side menu). */
  key: string;
  /** The real figure, where the app keeps one. */
  count?: NavCountKey;
}

export interface StudioMenu {
  k: string;
  n: string;
  i: StudioIconName;
  c: string;
  cap: string;
  /** His "Open the page". */
  home: string;
  /** The "Open the page" link's test id: the id the page's link had in the menu bar before his. */
  openId?: string;
  items: StudioItem[];
}

export interface StudioGroup {
  n: string;
  slug: string;
  i: StudioIconName;
  c: string;
  bg: string;
  cap: string;
  items: StudioItem[];
}

export interface SoonPage { title: string; where: string; caption: string }

/** Every page the teacher drew that the app has not built. Each link to one says "Coming soon" rather than going nowhere. */
export const SOON: Readonly<Record<string, SoonPage>> = {
  'about-us': { title: 'About us', where: 'About us', caption: 'Who we are, and why we build for costume designers.' },
  'about-home': { title: 'Home', where: 'About us', caption: 'One global platform, in one page' },
  'about-innovations': { title: 'Innovations', where: 'About us', caption: 'What makes CostumeAI Studio different' },
  'about-who-we-are': { title: 'Who are we', where: 'About us', caption: 'Our story and studio' },
  'about-team': { title: 'Team', where: 'About us', caption: 'The people behind CostumeAI' },
  'about-vision': { title: 'Vision', where: 'About us', caption: 'Where we are taking this' },
  'about-services': { title: 'Services', where: 'About us', caption: 'What we do for you' },
  'about-faq': { title: 'FAQ', where: 'About us', caption: 'Quick answers' },
  'about-contact': { title: 'Contact us', where: 'About us', caption: 'Call, WhatsApp or email' },
  'consult-us': { title: 'Consult us', where: 'Consult us', caption: 'Talk to our team about your film or series.' },
  'consult-design': { title: 'Design a movie project', where: 'Consult us', caption: 'Consult on costume design' },
  'consult-merchandise': { title: 'Manufacture movie merchandise', where: 'Consult us', caption: 'From idea to made product' },
  'consult-scripts': { title: 'Prepare multiple scripts', where: 'Consult us', caption: 'Scene and script breakdowns' },
  'consult-ai': { title: 'Implement AI services', where: 'Consult us', caption: 'AI inside your movie project' },
  'consult-ask': { title: 'Ask us more', where: 'Consult us', caption: 'Anything else, just ask' },
  schedules: { title: 'Schedules', where: 'My Space', caption: 'Fittings and shoots' },
  'call-sheets': { title: 'Call sheets', where: 'My Space', caption: 'Daily sheets' },
  components: { title: 'Components', where: 'Design Studio', caption: 'Garments, fabrics, embroidery, prints' },
  'write-scenes': { title: 'Write Your Own Scenes', where: 'Content Studio', caption: 'Draft scenes' },
  'audio-transcriptions': { title: 'Audio transcriptions', where: 'Content Studio', caption: 'From recordings' },
  'components-garments': { title: 'Types of garments', where: 'Components', caption: 'Silhouettes, cuts and categories' },
  'components-embroideries': { title: 'Types of embroideries', where: 'Components', caption: 'Zari, zardozi, chikan and more' },
  'components-prints': { title: 'Types of prints', where: 'Components', caption: 'Block, screen, digital and florals' },
  'components-accessories': { title: 'Accessories', where: 'Components', caption: 'Belts, bags, dupattas, stoles' },
  'components-fabrics': { title: 'Types of fabrics', where: 'Components', caption: 'Weaves, weights and drape' },
  'components-footwear': { title: 'Footwear & headwear', where: 'Components', caption: 'Juttis, boots, turbans, hats' },
  'components-jewellery': { title: 'Jewellery & ornaments', where: 'Components', caption: 'Period and regional pieces' },
  'components-colours': { title: 'Colours & dyes', where: 'Components', caption: 'Natural dyes and palettes' },
  'components-trims': { title: 'Trims & closures', where: 'Components', caption: 'Laces, buttons, hooks, borders' },
  'components-period': { title: 'Period & regional dress', where: 'Components', caption: 'Eras, regions and communities' },
};

const soon = (slug: keyof typeof SOON & string): string => `/soon/${slug}`;

const item = (label: string, icon: StudioIconName, caption: string, href: string, key: string, count?: NavCountKey): StudioItem =>
  count === undefined ? { label, icon, caption, href, key } : { label, icon, caption, href, key, count };

/** His top menu, `TOP` — the eight in the bar plus My Library and Send proposal, which open from the top bar's utilities. */
export const STUDIO_TOP: Readonly<Record<string, StudioMenu>> = {
  abt: {
    k: 'abt', n: 'About us', i: 'users', c: '#334155', cap: 'Who we are, and why we build for costume designers.', home: soon('about-us'),
    items: [
      item('Home', 'globe', 'One global platform, in one page', soon('about-home'), 'about-home'),
      item('Innovations', 'spark', 'What makes CostumeAI Studio different', soon('about-innovations'), 'about-innovations'),
      item('Who are we', 'user', 'Our story and studio', soon('about-who-we-are'), 'about-who-we-are'),
      item('Team', 'users', 'The people behind CostumeAI', soon('about-team'), 'about-team'),
      item('Vision', 'eye', 'Where we are taking this', soon('about-vision'), 'about-vision'),
      item('Services', 'spark', 'What we do for you', soon('about-services'), 'about-services'),
      item('FAQ', 'chat', 'Quick answers', soon('about-faq'), 'about-faq'),
      item('Contact us', 'chat', 'Call, WhatsApp or email', soon('about-contact'), 'about-contact'),
    ],
  },
  con: {
    k: 'con', n: 'Consult us', i: 'chat', c: '#a21caf', cap: 'Talk to our team about your film or series.', home: soon('consult-us'),
    items: [
      item('Design a movie project', 'pen', 'Consult on costume design', soon('consult-design'), 'consult-design'),
      item('Manufacture movie merchandise', 'shirt', 'From idea to made product', soon('consult-merchandise'), 'consult-merchandise'),
      item('Prepare multiple scripts', 'file', 'Scene and script breakdowns', soon('consult-scripts'), 'consult-scripts'),
      item('Implement AI services', 'spark', 'AI inside your movie project', soon('consult-ai'), 'consult-ai'),
      item('Ask us more', 'chat', 'Anything else, just ask', soon('consult-ask'), 'consult-ask'),
    ],
  },
  lib: {
    k: 'lib', n: 'My Library', i: 'book', c: '#6a2fd0', cap: 'Everything you have collected for your work.', home: '/library',
    items: [
      item('Closet', 'shirt', 'Garments and looks you own', '/designer/closet', 'dh-closet'),
      item('Brands', 'tag', 'Labels and houses you follow', '/designer/brands', 'dh-brands'),
      item('E-Commerce', 'bag', 'Saved shop listings', '/designer/shops', 'dh-shops'),
      item('Articles', 'file', 'Reading and references', '/designer/articles', 'dh-articles'),
      item('Glossary', 'open', 'Costume terms explained', '/designer/articles?tab=glossary', 'dh-glossary'),
    ],
  },
  des: {
    k: 'des', n: 'Design Studio', i: 'pen', c: '#1a14b8', cap: 'Create looks, boards, fits and tech packs.', home: '/studio/design-studio',
    items: [
      item('Pinterest Moodboard', 'image', 'Pin and arrange inspiration', '/designer/moodboards', 'dh-moodboards'),
      item('Made to Measure', 'ruler', 'Fit sheets per character', '/designer/made-to-measure', 'dh-made-to-measure'),
      item('Measurements Library', 'layers', 'Saved body measurements', '/designer/measurements', 'dh-measurements'),
      item('3D Design & Styling', 'box', 'Drape looks on a model', '/designer/styling', 'dh-styling'),
      item('Tech Pack Creator', 'clip', 'Production-ready specs', '/designer/tech-packs', 'dh-tech-packs'),
    ],
  },
  mer: {
    k: 'mer', n: 'Merchandise', i: 'shirt', c: '#0a6b4a', cap: 'Movie merchandise, planned and printed.', home: '/merchandise', openId: 'workspace-merchandise',
    items: [
      item('Plan items', 'list', 'Choose products for the film', '/merchandise', 'merchandise'),
      item('Sizes & pieces', 'ruler', 'Size runs and quantities', '/merchandise', 'merchandise'),
      item('Upload artwork', 'upload', 'PNG, SVG or PDF', '/merchandise/designs', 'merchandise'),
      item('PDF on letterhead', 'file', 'Export a branded sheet', '/merchandise', 'merchandise'),
    ],
  },
  gig: {
    k: 'gig', n: 'Freelance gigs', i: 'brief', c: '#b3123f', cap: 'Post work, or pick it up.', home: '/gigs', openId: 'workspace-gigs',
    items: [
      item('Find work', 'search', 'Open requirements for costume crew', '/gigs', 'gigs'),
      item('Post a requirement', 'plus', 'Hire crew by role', '/gigs?post=1', 'gigs'),
      item('Hire talent', 'users', 'People offering services', '/graphic-designers', 'graphic-designers'),
      item('Offer your services', 'user', 'List your skills and rates', '/graphic-designers', 'graphic-designers'),
      item('My gigs', 'star', 'Posted and applied', '/gigs', 'gigs'),
      item('Leads', 'tag', 'Wish lists and real requirements', '/gigs', 'gigs'),
    ],
  },
  mkt: {
    k: 'mkt', n: 'Marketplace', i: 'store', c: '#9a4a0c', cap: 'Buy, sell and rent costumes and materials.', home: '/marketplace', openId: 'workspace-marketplace',
    items: [
      item('Browse', 'bag', 'Costumes and materials', '/marketplace', 'marketplace'),
      item('Sell', 'tag', 'List a costume or fabric', '/marketplace', 'marketplace'),
      item('Rent', 'refresh', 'Short-term costume hire', '/marketplace', 'marketplace'),
    ],
  },
  com: {
    k: 'com', n: 'Community', i: 'users', c: '#0b7285', cap: 'Designers, tailors and studios together.', home: '/graphic-designers', openId: 'workspace-graphic-designers',
    items: [
      item('Discussion room', 'chat', 'Ask and answer', '/discussion', 'discussion'),
      item('Moodboards', 'image', 'Boards shared by others', '/graphic-designers', 'graphic-designers'),
      item('Designer directory', 'users', 'Find collaborators', '/graphic-designers', 'graphic-designers'),
      item('Size Universe', 'globe', 'Shared size charts', '/size-universe', 'size-universe'),
    ],
  },
  shop: {
    k: 'shop', n: 'Shop', i: 'cart', c: '#c2410c', cap: 'From verified vendors, straight to a purchase order.', home: '/shop', openId: 'workspace-shop',
    items: [
      item('Fabrics', 'layers', 'Cotton, silk, brocade', '/shop', 'shop'),
      item('Trims & laces', 'tag', 'Borders, buttons, ribbons', '/shop', 'shop'),
      item('Embroidery & zari', 'spark', 'Handwork and thread', '/shop', 'shop'),
      item('Accessories', 'bag', 'Belts, bags, hats', '/shop', 'shop'),
      item('Footwear', 'foot', 'Period and modern', '/shop', 'shop'),
      item('Jewellery', 'gem', 'Costume and bridal', '/shop', 'shop'),
      item('Costume rentals', 'refresh', 'Hire by the day', '/marketplace', 'marketplace'),
    ],
  },
  prop: {
    k: 'prop', n: 'Send proposal', i: 'send', c: '#475569', cap: 'Pitch your costume plan to a producer.', home: '/designer/proposal', openId: 'workspace-proposal',
    items: [
      item('Prepare a proposal', 'pen', 'Start from a template', '/designer/proposal', 'designer-proposal'),
      item('Templates', 'file', 'Film, series, ad', '/designer/proposal', 'designer-proposal'),
      item('Sent', 'send', 'Awaiting reply', '/designer/proposal', 'designer-proposal'),
      item('Drafts', 'list', 'Unfinished proposals', '/designer/proposal', 'designer-proposal'),
    ],
  },
};

/** His bar: four menus left of Costume AI Research, four right of it. */
export const STUDIO_LEFT = ['abt', 'des', 'mer', 'gig'] as const;
export const STUDIO_RIGHT = ['shop', 'mkt', 'com', 'con'] as const;
/** His numbering (`ALL`): the bar's eight, then My Library and Send proposal. */
export const STUDIO_ORDER = [...STUDIO_LEFT, ...STUDIO_RIGHT, 'lib', 'prop'] as const;

/** His `PATS[i % 6](colour)` for each bar button's thumbnail, computed from his file. */
export const STUDIO_PATTERN: Readonly<Record<string, string>> = {
  abt: "radial-gradient(circle at 30% 30%,rgba(255,255,255,.4) 0 5px,transparent 6px) 0 0/15px 15px,linear-gradient(135deg,#334155,color-mix(in srgb,#334155 65%,#000))",
  des: "linear-gradient(90deg,rgba(255,255,255,.22) 50%,transparent 50%) 0 0/16px 16px,linear-gradient(0deg,rgba(0,0,0,.14) 50%,transparent 50%) 0 0/16px 16px,#1a14b8",
  mer: "linear-gradient(135deg,color-mix(in srgb,#0a6b4a 55%,#fff),#0a6b4a 55%,color-mix(in srgb,#0a6b4a 60%,#000))",
  gig: "conic-gradient(from 45deg at 50% 50%,#b3123f,color-mix(in srgb,#b3123f 60%,#fff),#b3123f,color-mix(in srgb,#b3123f 60%,#000),#b3123f)",
  shop: "repeating-radial-gradient(circle at 80% 120%,#c2410c 0 6px,color-mix(in srgb,#c2410c 70%,#fff) 6px 12px)",
  mkt: "repeating-linear-gradient(45deg,#9a4a0c,#9a4a0c 7px,color-mix(in srgb,#9a4a0c 72%,#000) 7px,color-mix(in srgb,#9a4a0c 72%,#000) 14px)",
  com: "radial-gradient(circle at 30% 30%,rgba(255,255,255,.4) 0 5px,transparent 6px) 0 0/15px 15px,linear-gradient(135deg,#0b7285,color-mix(in srgb,#0b7285 65%,#000))",
  con: "linear-gradient(90deg,rgba(255,255,255,.22) 50%,transparent 50%) 0 0/16px 16px,linear-gradient(0deg,rgba(0,0,0,.14) 50%,transparent 50%) 0 0/16px 16px,#a21caf",
  lib: "linear-gradient(135deg,color-mix(in srgb,#6a2fd0 55%,#fff),#6a2fd0 55%,color-mix(in srgb,#6a2fd0 60%,#000))",
  prop: "conic-gradient(from 45deg at 50% 50%,#475569,color-mix(in srgb,#475569 60%,#fff),#475569,color-mix(in srgb,#475569 60%,#000),#475569)",
};

/** His side menu, `SIDE`, with `GCAP`'s captions. */
export const STUDIO_SIDE: readonly StudioGroup[] = [
  {
    n: 'My Space', slug: 'my-space', i: 'home', c: '#5f8a00', bg: '#e6f1ab',
    cap: 'Your house, projects, cast and budgets. Everything for the work running right now.',
    items: [
      item('Designer House', 'home', 'Team, projects and alerts', '/designer', 'designer'),
      item('Tailor Requests', 'send', 'Inbox and quotes', '/tailor-requests', 'tailor-requests', 'tailorRequestsOpen'),
      item('Video transcription', 'play', 'Turn video into text', '/transcription', 'transcription'),
      item('Projects', 'film', 'Films and series', '/projects', 'projects', 'projects'),
      item('Scene Studio', 'film', 'Break down scenes', '/scene', 'scene'),
      item('Characters', 'user', 'Cast and looks', '/characters', 'characters', 'characters'),
      item('Sizes & Measurements', 'ruler', 'Per actor', '/measurements', 'sizes'),
      item('Size Universe', 'globe', 'Shared size charts', '/size-universe', 'size-universe'),
      item('Discussion room', 'chat', 'Team threads', '/discussion', 'discussion'),
      item('Budgeting', 'calc', 'Costs and approvals', '/budget/overview', 'budget-overview'),
      item('Schedules', 'cal', 'Fittings and shoots', soon('schedules'), 'schedules'),
      item('Call sheets', 'file', 'Daily sheets', soon('call-sheets'), 'call-sheets'),
      item('Inventory', 'box', 'Garments and stock', '/designer/inventory', 'inventory'),
    ],
  },
  {
    n: 'Design Studio', slug: 'design-studio', i: 'pen', c: '#5b3fd0', bg: '#d6d0f0',
    cap: 'Boards, merch, fit sheets and tech packs. Where every look gets designed.',
    items: [
      item('My Canvas', 'pen', 'Sketch and layout', '/content-studio', 'content-studio', 'scripts'),
      item('Movie Merchandise', 'shirt', 'Designs made by you', '/merchandise', 'merchandise'),
      item('Mood board', 'image', 'Boards you made', '/moodboards', 'moodboard', 'moodboards'),
      item('Pinterest board', 'pinI', 'Pinned inspiration', '/designer/moodboards', 'dh-moodboards'),
      item('Made to measure', 'ruler', 'Fit sheets', '/designer/made-to-measure', 'dh-made-to-measure'),
      item('3D design & styling', 'box', 'Drape looks on a model', '/designer/styling', 'dh-styling'),
      item('Components', 'gem', 'Garments, fabrics, embroidery, prints', soon('components'), 'components'),
      item('Tech pack creator', 'clip', 'Production-ready specs', '/designer/tech-packs', 'dh-tech-packs'),
      item('Measurements library', 'layers', 'Saved body measurements', '/designer/measurements', 'dh-measurements'),
    ],
  },
  {
    n: 'Content Studio', slug: 'content-studio', i: 'film', c: '#0b7285', bg: '#c3e4ec',
    cap: 'Scenes, research and transcripts. Break a script down and plan its costumes.',
    items: [
      item('Content types', 'layers', 'Film, series, ads, events and more', '/content', 'content'),
      item('Scene Analysis', 'search', 'Costume needs per scene', '/scene', 'scene-analysis'),
      item('Scene Research', 'globe', 'Period and place', '/research', 'scene-research'),
      item('Write Your Own Scenes', 'pen', 'Draft scenes', soon('write-scenes'), 'write-scenes'),
      item('Audio transcriptions', 'wave', 'From recordings', soon('audio-transcriptions'), 'audio-transcriptions'),
    ],
  },
  {
    n: 'Operations', slug: 'operations', i: 'clip', c: '#b8541a', bg: '#fbd8bc',
    cap: 'Billing, couriers, patterns and reports. Keeps production moving smoothly.',
    items: [
      item('Billing', 'file', 'Invoices and payments', '/designer/billing', 'billing'),
      item('Courier Partners', 'truck', 'Shipping and tracking', '/designer/couriers', 'couriers'),
      item('Inventory', 'box', 'Garments and stock', '/designer/inventory', 'inventory-ops'),
      item('Patterns', 'scissors', 'Cut and graded patterns', '/designer/patterns', 'patterns'),
      item('Reports', 'chart', 'Spend, stock and fittings', '/reports', 'report-library'),
    ],
  },
  {
    n: 'Components', slug: 'components', i: 'gem', c: '#9a6a00', bg: '#f6e7b4',
    cap: 'The costume encyclopedia. Garments, embroideries, prints, accessories and fabrics.',
    items: [
      item('Types of garments', 'shirt', 'Silhouettes, cuts and categories', soon('components-garments'), 'components-garments'),
      item('Types of embroideries', 'scissors', 'Zari, zardozi, chikan and more', soon('components-embroideries'), 'components-embroideries'),
      item('Types of prints', 'layers', 'Block, screen, digital and florals', soon('components-prints'), 'components-prints'),
      item('Accessories', 'gem', 'Belts, bags, dupattas, stoles', soon('components-accessories'), 'components-accessories'),
      item('Types of fabrics', 'tag', 'Weaves, weights and drape', soon('components-fabrics'), 'components-fabrics'),
      item('Footwear & headwear', 'foot', 'Juttis, boots, turbans, hats', soon('components-footwear'), 'components-footwear'),
      item('Jewellery & ornaments', 'star', 'Period and regional pieces', soon('components-jewellery'), 'components-jewellery'),
      item('Colours & dyes', 'eye', 'Natural dyes and palettes', soon('components-colours'), 'components-colours'),
      item('Trims & closures', 'clip', 'Laces, buttons, hooks, borders', soon('components-trims'), 'components-trims'),
      item('Period & regional dress', 'globe', 'Eras, regions and communities', soon('components-period'), 'components-period'),
    ],
  },
  {
    n: 'Resources', slug: 'resources', i: 'book', c: '#a3274f', bg: '#f6cdd6',
    cap: 'Directories, clients, vendors and images. Everyone you source and work with.',
    items: [
      item('Production House Directory', 'building', 'Studios and producers', '/houses', 'houses', 'houses'),
      item('Tailor Network', 'users', 'Verified tailors', '/vendors', 'vendors', 'vendors'),
      item('Articles & knowledge', 'open', 'Reading and references', '/designer/articles', 'dh-articles'),
      item('Clients', 'users', 'People you work for', '/designer/clients', 'dh-clients'),
      item('Vendors', 'store', 'Suppliers and orders', '/designer/vendors', 'dh-vendors'),
      item('Freelancers', 'brief', 'Hire and shortlist', '/graphic-designers', 'freelancers'),
      item('Image workspace', 'image', 'Images and albums', '/image-workspace', 'image-workspace'),
    ],
  },
];

/** His `ROLES`, for Register. Stylists register as Freelancers here, whose sign-up already names them. */
export const STUDIO_ROLES: readonly { name: string; icon: StudioIconName; c: string; text: string; persona: string }[] = [
  { name: 'Production House', icon: 'building', c: '#b4531f', text: 'Studios & producers — projects, designer hierarchy, approvals.', persona: 'production' },
  { name: 'Costume Designer', icon: 'shirt', c: '#7a3cff', text: 'Lead designers — build projects, characters & your team.', persona: 'designer' },
  { name: 'Tailor', icon: 'scissors', c: '#0f8f57', text: 'Workshops & masters — orders, sizes, fittings.', persona: 'tailor' },
  { name: 'Freelancer', icon: 'brief', c: '#2563eb', text: 'Illustrators, pattern makers, embroidery artists, buyers.', persona: 'freelancer' },
  { name: 'Stylist', icon: 'gem', c: '#a21caf', text: 'Stylists — looks, lookbooks, client wardrobes and shoots.', persona: 'freelancer' },
  { name: 'Cast', icon: 'users', c: '#c2255c', text: 'Actors — your projects, scenes and looks to review.', persona: 'cast' },
  { name: 'Crew', icon: 'clip', c: '#b45309', text: 'Wardrobe, HMU, art, continuity & production crew.', persona: 'crew' },
  { name: 'Director', icon: 'eye', c: '#0e7490', text: 'Review and approve looks, scene by scene.', persona: 'director' },
  { name: 'Student', icon: 'book', c: '#6a2fd0', text: 'Learners — assignments, moodboards & community.', persona: 'student' },
];

/** His six pastel pairs, for a role's own side-menu groups that his file does not draw. */
export const STUDIO_PASTELS: readonly { c: string; bg: string; i: StudioIconName }[] = STUDIO_SIDE.map((g) => ({ c: g.c, bg: g.bg, i: g.i }));

/** Every item a search can find: his side menu, then his menus. */
export function studioSearchable(): { label: string; group: string; c: string; icon: StudioIconName; href: string }[] {
  return [
    ...STUDIO_SIDE.flatMap((g) => g.items.map((i) => ({ label: i.label, group: g.n, c: g.c, icon: i.icon, href: i.href }))),
    ...STUDIO_ORDER.flatMap((k) => {
      const m = STUDIO_TOP[k];
      return m === undefined ? [] : m.items.map((i) => ({ label: i.label, group: m.n, c: m.c, icon: i.icon, href: i.href }));
    }),
  ];
}

/** The side-menu group a slug names, for its hub page. */
export function studioGroup(slug: string): StudioGroup | undefined {
  return STUDIO_SIDE.find((g) => g.slug === slug);
}

/** His three tag words on each group card (`H[name].tg`) — names of what the page holds, not figures. */
export const STUDIO_TAGS: Readonly<Record<string, readonly string[]>> = {
  "Designer House": ["Team", "Budget", "Cast"],
  "Tailor Requests": ["Inbox", "Quotes", "Orders"],
  "Video transcription": ["Paste link", "Transcribe", "Summarise"],
  "Projects": ["Films", "Series", "Ads"],
  "Scene Studio": ["Break down", "Tag costumes", "Notes"],
  "Characters": ["Cast", "Looks", "Continuity"],
  "Sizes & Measurements": ["Per actor", "Body chart", "Fit notes"],
  "Size Universe": ["Charts", "Brands", "Compare"],
  "Discussion room": ["Threads", "Mentions", "Files"],
  "Budgeting": ["Costs", "Approvals", "Reports"],
  "Schedules": ["Fittings", "Shoots", "Reminders"],
  "Call sheets": ["Daily", "Crew", "Export"],
  "Inventory": ["Garments", "Stock", "Returns"],
  "My Canvas": ["Sketch", "Layout", "Export"],
  "Movie Merchandise": ["Plan", "Mockups", "Order"],
  "Mood board": ["Upload", "Arrange", "Share"],
  "Pinterest board": ["Pins", "Collections", "Import"],
  "Made to measure": ["Fit sheet", "Alterations", "Approve"],
  "3D design & styling": ["Models", "Drape", "Render"],
  "Tech pack creator": ["Specs", "Sizes", "Export"],
  "Measurements library": ["Sets", "Actors", "Import"],
  "Content types": ["Film", "Series", "Events"],
  "Scene Analysis": ["Needs", "Changes", "Continuity"],
  "Scene Research": ["Period", "Place", "Sources"],
  "Write Your Own Scenes": ["Draft", "Characters", "Places"],
  "Audio transcriptions": ["Upload", "Transcribe", "Export"],
  "Billing": ["Invoices", "Payments", "Tax"],
  "Courier Partners": ["Partners", "Tracking", "Rates"],
  "Patterns": ["Cut", "Grade", "Library"],
  "Reports": ["Spend", "Stock", "Fittings"],
  "Types of garments": ["Women", "Men", "Kids"],
  "Types of embroideries": ["Zari", "Chikan", "Thread"],
  "Types of prints": ["Block", "Screen", "Digital"],
  "Accessories": ["Bags", "Belts", "Stoles"],
  "Types of fabrics": ["Cotton", "Silk", "Wool"],
  "Footwear & headwear": ["Shoes", "Hats", "Turbans"],
  "Jewellery & ornaments": ["Temple", "Kundan", "Period"],
  "Colours & dyes": ["Natural", "Palettes", "Swatches"],
  "Trims & closures": ["Laces", "Buttons", "Borders"],
  "Period & regional dress": ["Mughal", "Colonial", "Folk"],
  "Production House Directory": ["Studios", "Producers", "Contacts"],
  "Tailor Network": ["Tailors", "Quotes", "Reviews"],
  "Articles & knowledge": ["Reading list", "Saved", "Notes"],
  "Clients": ["Clients", "Invoices", "Notes"],
  "Vendors": ["Vendors", "Orders", "Rates"],
  "Freelancers": ["Hire", "Shortlist", "Rates"],
  "Image workspace": ["Albums", "Tags", "Share"],
};

/**
 * His content-type strip (`CTD`): an emoji and a line for each format. The
 * strip shows the app's own types, each with his emoji and his line where he
 * wrote one for it; his four formats the app has no type for yet are shown
 * after them as Coming soon.
 */
export const STUDIO_CONTENT_TYPES: readonly { label: string; emoji: string; text: string; also?: readonly string[] }[] = [
  { label: 'Feature Film', emoji: '🎬', text: '90–180 min, theatrical. Hero garments + 8–20 scenes per character.' },
  { label: 'Web Series', emoji: '📺', text: 'Episodic, 30–60 min. Wardrobe arcs across 6–12 episodes.', also: ['Series'] },
  { label: 'TV Commercial', emoji: '📣', text: '15s–60s. Brand-aligned looks, fast turnaround, single look per talent.', also: ['Ad Film'] },
  { label: 'OTT Original', emoji: '🍿', text: 'Limited series. Big-budget continuity, prestige look-dev.' },
  { label: 'Music Video', emoji: '🎵', text: '3–5 min, stylized. Multiple looks per artist, fashion-forward.' },
  { label: 'Reality / Talk Show', emoji: '🎤', text: 'Recurring host wardrobe, episodic guests.' },
  { label: 'Theater / Stage', emoji: '🎭', text: 'Quick-change builds, durable construction for live runs.', also: ['Theatre / Stage'] },
  { label: 'Documentary', emoji: '🎞️', text: 'Period reconstructions, archival accuracy.' },
  { label: 'Concert Show', emoji: '🎸', text: 'Live-performance wardrobe. Stage-ready looks and quick changes per artist.' },
  { label: 'Events', emoji: '🎉', text: 'Fashion shows, launches and award nights. One-off looks on tight timelines.' },
  { label: 'Wedding Project', emoji: '💍', text: 'Bridal and family wardrobes. Multi-ceremony outfits, fittings, trousseau.' },
  { label: 'YouTube / Instagram Film', emoji: '📱', text: 'Short-form and creator films. Quick looks, social-first styling.' },
];

export interface StudioTypeCard { key: string | null; label: string; emoji: string; text: string; projects: number | null }

/** The strip's cards: the app's types first (with their real project counts), then his formats not built yet. */
export function studioTypeCards(types: readonly { key: string; label: string; description: string; enabled: boolean }[], counts: Readonly<Record<string, number>> | null): StudioTypeCard[] {
  const his = (label: string) => STUDIO_CONTENT_TYPES.find((c) => c.label === label || (c.also ?? []).includes(label));
  const ours = types.filter((t) => t.enabled).map((t): StudioTypeCard => {
    const h = his(t.label);
    return { key: t.key, label: t.label, emoji: h?.emoji ?? '🎬', text: h?.text ?? t.description, projects: counts === null ? null : counts[t.key] ?? 0 };
  });
  const used = new Set(ours.map((o) => his(o.label)?.label).filter((x): x is string => x !== undefined));
  const soon = STUDIO_CONTENT_TYPES.filter((c) => !used.has(c.label)).map((c): StudioTypeCard => ({ key: null, label: c.label, emoji: c.emoji, text: c.text, projects: null }));
  return [...ours, ...soon];
}

/** The test ids the menu bar before his gave these entries, kept on his dropdown's rows so a page's tests still find them. */
export const STUDIO_ENTRY_IDS: Readonly<Record<string, string>> = {
  'dh-closet': 'designer-entry-closet', 'dh-brands': 'designer-entry-brands', 'dh-shops': 'designer-entry-shops',
  'dh-articles': 'designer-entry-articles', 'dh-glossary': 'menu-entry-glossary',
  'dh-moodboards': 'designer-entry-moodboards', 'dh-made-to-measure': 'designer-entry-made-to-measure',
  'dh-measurements': 'designer-entry-measurements', 'dh-styling': 'designer-entry-styling', 'dh-tech-packs': 'designer-entry-tech-packs',
};

/**
 * His colours that his 30 November stylesheet writes inline in his templates
 * rather than as a variable: the Research mark's violet, the panels' tile tints,
 * WhatsApp's green. Kept here, once, so no component carries a copy
 * (tests/no-hardcoded-colour).
 */
export const SV_COLOUR = {
  research: '#7a3cff', researchDeep: '#1e1b4b', researchPaper: '#ece4ff', researchInk: '#2a2350',
  researchBand: 'linear-gradient(120deg,#ffe4ec,#ece4ff,#d9f4ea)',
  ink: '#1a1a1a', soonFallback: '#1a14b8', readNote: '#6b6a85', unreadNote: '#5b3fd0', settings: '#0b7285', whatsapp: '#0f8f57',
} as const;
