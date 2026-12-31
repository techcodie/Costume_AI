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
  /** False for a group an admin added in the CMS (lib/site-menus.ts): it has no page of its own at /studio/<slug>. */
  hub?: false;
}

export interface SoonPage { title: string; where: string; caption: string }

/**
 * Every page the teacher drew that the app has not built. Each link to one says "Coming soon" rather than going
 * nowhere. Empty from 3 December 2026 until his 4 December file drew these; empty again from 9 December 2026,
 * when his Video Analysis, the last of them, was built.
 */
export const SOON: Readonly<Record<string, SoonPage>> = {};

/**
 * The Coming soon addresses that are built now, and the page each became: an old link or bookmark to
 * /soon/<slug> opens the real page rather than a 404.
 */
export const SOON_BUILT: Readonly<Record<string, string>> = {
  'about-us': '/about', 'about-home': '/about', 'about-innovations': '/about/innovations', 'about-who-we-are': '/about/us#who',
  'about-team': '/about/us#team', 'about-vision': '/about/us#vision', 'about-services': '/about/innovations',
  'about-faq': '/about/us#faq', 'about-contact': '/about/us#contact',
  'consult-us': '/consult', 'consult-design': '/consult/design', 'consult-merchandise': '/consult/merchandise',
  'consult-scripts': '/consult/scripts', 'consult-ai': '/consult/ai', 'consult-ask': '/consult/ask',
  schedules: '/schedules', 'call-sheets': '/call-sheets', 'write-scenes': '/write-scenes', 'audio-transcriptions': '/transcription/audio',
  components: '/components', 'components-garments': '/components/garments', 'components-embroideries': '/components/embroideries',
  'components-prints': '/components/prints', 'components-accessories': '/components/accessories', 'components-fabrics': '/components/fabrics',
  'components-footwear': '/components/footwear', 'components-jewellery': '/components/jewellery', 'components-colours': '/components/colours',
  'components-trims': '/components/trims', 'components-period': '/components/period',
  // His 4 December tabs, built.
  'merchandise-selected': '/merchandise/selected',
  // His Shop designs: the catalogue sir's CMS publishes (Movie Merchandise).
  'merchandise-shop': '/merchandise/shop',
  // His Design Mapping, a module of his Scene Research, its design map included (0184).
  'design-mapping': '/scene-research?mod=design',
  // His 7 December Demo Studio, built 8 December 2026 with every demo's words checked against the app.
  'demo-studio': '/about/demo',
  // His Video Analysis (his 4 and 7 December files), built 9 December 2026.
  'video-analysis': '/video-analysis',
};


const item = (label: string, icon: StudioIconName, caption: string, href: string, key: string, count?: NavCountKey): StudioItem =>
  count === undefined ? { label, icon, caption, href, key } : { label, icon, caption, href, key, count };

/** His top menu, `TOP` — the eight in the bar plus My Library and Send proposal, which open from the top bar's utilities. */
export const STUDIO_TOP: Readonly<Record<string, StudioMenu>> = {
  abt: {
    k: 'abt', n: 'About us', i: 'users', c: '#334155', cap: 'Who we are, and why we build for costume designers.', home: '/about',
    items: [
      item('Home', 'globe', 'One global platform, in one page', '/about', 'about-home'),
      item('Innovations', 'spark', 'What makes CostumeAI Studio different', '/about/innovations', 'about-innovations'),
      item('Who are we', 'user', 'Our story and studio', '/about/us#who', 'about-who-we-are'),
      item('Team', 'users', 'The people behind CostumeAI', '/about/us#team', 'about-team'),
      item('Vision', 'eye', 'Where we are taking this', '/about/us#vision', 'about-vision'),
      // His 7 December menu: Demo Studio in the place of Services.
      item('Demo Studio', 'film', 'Watch the whole studio work, demo by demo', '/about/demo', 'about-demo'),
      item('FAQ', 'chat', 'Quick answers', '/about/us#faq', 'about-faq'),
      item('Contact us', 'chat', 'Call, WhatsApp or email', '/about/us#contact', 'about-contact'),
    ],
  },
  con: {
    k: 'con', n: 'Consult us', i: 'chat', c: '#a21caf', cap: 'Talk to our team about your film or series.', home: '/consult',
    items: [
      item('Design a movie project', 'pen', 'Consult on costume design', '/consult/design', 'consult-design'),
      item('Manufacture movie merchandise', 'shirt', 'From idea to made product', '/consult/merchandise', 'consult-merchandise'),
      item('Prepare multiple scripts', 'file', 'Scene and script breakdowns', '/consult/scripts', 'consult-scripts'),
      item('Implement AI services', 'spark', 'AI inside your movie project', '/consult/ai', 'consult-ai'),
      item('Ask us more', 'chat', 'Anything else, just ask', '/consult/ask', 'consult-ask'),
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
      // His 7 December Design customizations and styling: the shop of customisable products (the older workspace at ?tab=workspace).
      item('Design customizations and styling', 'box', 'Customise and style your looks', '/designer/styling', 'dh-styling'),
      item('Pinterest mood board', 'image', 'Write on the sheet, get a prompt', '/designer/moodboards', 'dh-moodboards'),
      item('Measurements library', 'layers', 'Saved body measurements', '/designer/measurements', 'dh-measurements'),
      item('Made to measure', 'ruler', 'Fit sheets per character', '/designer/made-to-measure', 'dh-made-to-measure'),
      item('Tech pack creator', 'clip', 'Production-ready specs', '/designer/tech-packs', 'dh-tech-packs'),
      // Sir's CMS, 7 December: the designs CostumeAI Studio owns and publishes to the Design Studio.
      item('Design Studio library', 'image', 'Designs by CostumeAI Studio', '/design-library', 'design-library'),
    ],
  },
  mer: {
    k: 'mer', n: 'Movie Merchandise', i: 'shirt', c: '#0a6b4a', cap: 'Shop designs, keep your picks and plan your movie merchandise.', home: '/merchandise', openId: 'workspace-merchandise',
    items: [
      item('Shop designs', 'tag', 'Designs by CostumeAI Studio', '/merchandise/shop', 'merchandise-shop'),
      item('My selected movie merchandise', 'star', 'Your picks for the film', '/merchandise/selected', 'merchandise-selected'),
      item('My movie merchandise library', 'folder', 'Made, saved and uploaded', '/merchandise/designs', 'merchandise-designs'),
      item('Plan your movie merchandise', 'list', 'Choose products for the film', '/merchandise', 'merchandise'),
    ],
  },
  gig: {
    k: 'gig', n: 'Freelance gigs', i: 'brief', c: '#b3123f', cap: 'Post work, or pick it up.', home: '/gigs', openId: 'workspace-gigs',
    items: [
      item('Find work', 'search', 'Open requirements for costume crew', '/gigs', 'gigs'),
      // His 7 December menu puts Leads second: his pipeline, from first contact to a signed job (0185). The shared
      // board where studios post requirements stays at /gigs?tab=leads, linked from Find work and from Leads.
      item('Leads', 'tag', 'Enquiries, from first contact to a signed job', '/leads', 'leads'),
      item('Post a requirement', 'plus', 'Hire crew by role', '/gigs?post=1', 'gigs'),
      item('Hire talent', 'users', 'People offering services', '/gigs?tab=services', 'gigs'),
      item('Offer your services', 'user', 'List your skills and rates', '/gigs?tab=services&offer=1', 'gigs'),
      item('My gigs', 'star', 'Posted and applied', '/gigs?tab=mine', 'gigs'),
      // His Wish list (0186): what was hearted in the shop, the marketplace and gigs, with a running total.
      item('Wish list', 'heart', 'Everything hearted, with a running total', '/wishlist', 'wishlist'),
    ],
  },
  mkt: {
    k: 'mkt', n: 'Marketplace', i: 'store', c: '#9a4a0c', cap: 'Buy, sell and rent costumes and materials.', home: '/marketplace', openId: 'workspace-marketplace',
    items: [
      item('Browse', 'bag', 'Costumes and materials', '/marketplace?view=browse', 'marketplace'),
      item('Sell', 'tag', 'List a costume or fabric', '/marketplace?sell=1', 'marketplace'),
      item('Rent', 'refresh', 'Short-term costume hire', '/marketplace?mode=rent', 'marketplace'),
    ],
  },
  com: {
    k: 'com', n: 'Community', i: 'users', c: '#0b7285', cap: 'Designers, tailors and studios together.', home: '/graphic-designers', openId: 'workspace-graphic-designers',
    items: [
      item('Discussion room', 'chat', 'Ask and answer', '/discussion', 'discussion'),
      item('Moodboards', 'image', 'Boards shared by others', '/moodboards', 'moodboards'),
      item('Designer directory', 'users', 'Find collaborators', '/graphic-designers', 'graphic-designers'),
      item('Size Universe', 'globe', 'Shared size charts', '/size-universe', 'size-universe'),
    ],
  },
  shop: {
    k: 'shop', n: 'Shop', i: 'cart', c: '#c2410c', cap: 'From verified vendors, straight to a purchase order.', home: '/shop', openId: 'workspace-shop',
    items: [
      // His 7 December Shop: two kinds of seller in the place of the material categories.
      item('Instagram sellers', 'spark', 'Independent makers who sell on Instagram', '/shop?tab=instagram', 'shop'),
      item('Brands', 'tag', 'Labels and ateliers with their own storefronts', '/shop?tab=brands', 'shop'),
    ],
  },
  prop: {
    k: 'prop', n: 'Send proposal', i: 'send', c: '#475569', cap: 'Pitch your costume plan to a producer.', home: '/designer/proposal', openId: 'workspace-proposal',
    items: [
      item('Prepare a proposal', 'pen', 'Start from a template', '/designer/proposal?tab=prep', 'designer-proposal'),
      item('Templates', 'file', 'Film, series, ad', '/designer/proposal?tab=tpl', 'designer-proposal'),
      item('Sent', 'send', 'Awaiting reply', '/designer/proposal?tab=send', 'designer-proposal'),
      item('Drafts', 'list', 'Unfinished proposals', '/designer/proposal?tab=drf', 'designer-proposal'),
      // His "MOU with AI" (0187): drafted clause by clause from the studio's templates, so named for what does it.
      item('MOU drafter', 'notepad', 'An agreement, clause by clause, to review', '/designer/mou', 'mou'),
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
      item('Projects', 'film', 'Films and series', '/projects', 'projects', 'projects'),
      item('Plan a collection for movie', 'layers', 'Looks, cast and cost per film', '/collection-plan', 'collection-plan'),
      item('Designer House', 'home', 'Team, projects and alerts', '/designer', 'designer'),
      item('Scene Studio', 'film', 'Break down scenes', '/scene', 'scene'),
      item('Discussion room', 'chat', 'Team threads', '/discussion', 'discussion'),
      // The production's people, as the Characters list counts them apart from a name only an earlier reading printed.
      item('Characters', 'user', 'Cast and looks', '/characters', 'characters', 'charactersCurrent'),
      item('Tailor Requests', 'send', 'Inbox and quotes', '/tailor-requests', 'tailor-requests', 'tailorRequestsOpen'),
      // His 10 December file opens Video analysis from here; the transcription desk stays at /transcription, reached from
      // Video analysis's step 1 and from the Library's Transcripts folder.
      item('Video transcription', 'play', 'Turn video into text', '/video-analysis', 'transcription'),
      item('Sizes & Measurements', 'ruler', 'Per actor', '/measurements', 'sizes'),
      // His Budgeting opens one production's budget (target, projection, allocation by head): our /budget, built from his design.
      item('Budgeting', 'calc', 'Costs and approvals', '/budget', 'budget'),
      item('Schedules', 'cal', 'Fittings and shoots', '/schedules', 'schedules'),
      item('Call sheets', 'file', 'Daily sheets', '/call-sheets', 'call-sheets'),
      item('Inventory', 'box', 'Garments and stock', '/designer/inventory', 'inventory'),
      item('My Canvas', 'pen', 'Everything you saved', '/my-canvas', 'my-canvas'),
      item('Send emails', 'send', 'Write, design and send', '/directory/send', 'send-emails'),
    ],
  },
  {
    n: 'Design Studio', slug: 'design-studio', i: 'pen', c: '#5b3fd0', bg: '#d6d0f0',
    cap: 'Boards, merch, fit sheets and tech packs. Where every look gets designed.',
    items: [
      item('Design customizations and styling', 'box', 'Customise and style looks', '/designer/styling', 'dh-styling'),
      item('Pinterest mood board', 'pinI', 'Pinned inspiration', '/designer/moodboards', 'dh-moodboards'),
      item('Measurements library', 'layers', 'Saved body measurements', '/designer/measurements', 'dh-measurements'),
      item('Made to measure', 'ruler', 'Fit sheets', '/designer/made-to-measure', 'dh-made-to-measure'),
      item('Tech pack creator', 'clip', 'Production-ready specs', '/designer/tech-packs', 'dh-tech-packs'),
      item('Sketch canvas', 'pen', 'Sketch and layout', '/content-studio', 'content-studio', 'scripts'),
      item('Movie Merchandise', 'shirt', 'Designs made by you', '/merchandise', 'merchandise'),
      item('Mood board', 'image', 'Boards you made', '/moodboards', 'moodboard', 'moodboards'),
      item('Design Mapping', 'pen', 'Idea maps, process and psychology', '/scene-research?mod=design', 'design-mapping'),
      item('Components', 'gem', 'Garments, fabrics, embroidery, prints', '/components', 'components'),
      // Sir's CMS, 7 December: the designs CostumeAI Studio owns and publishes to the Design Studio.
      item('Design Studio library', 'image', 'Designs by CostumeAI Studio', '/design-library', 'design-library'),
    ],
  },
  {
    n: 'Content Studio', slug: 'content-studio', i: 'film', c: '#0b7285', bg: '#c3e4ec',
    cap: 'Scenes, research and transcripts. Break a script down and plan its costumes.',
    items: [
      item('Content types', 'layers', 'Film, series, ads, events and more', '/content', 'content'),
      /* His Scene Research tool (3 December 2026; his 4 December line). Costume AI Research stays in the top menu. */
      item('Scene Research', 'globe', 'Story, brain and garments', '/scene-research', 'scene-research'),
      /* His Video analysis (10 December): a video and its transcript, names, frames and looks, scene boards, a mood board and a wish list. */
      item('Video Analysis', 'play', 'Transcribe, analyse, script', '/video-analysis', 'video-analysis'),
      item('Scene Analysis', 'search', 'Costume needs per scene', '/scene', 'scene-analysis'),
      item('Write Your Own Scenes', 'pen', 'Draft scenes', '/write-scenes', 'write-scenes'),
      item('Audio transcriptions', 'wave', 'From recordings', '/transcription/audio', 'audio-transcriptions'),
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
      item('Types of garments', 'shirt', 'Silhouettes, cuts and categories', '/components/garments', 'components-garments'),
      item('Types of embroideries', 'scissors', 'Zari, zardozi, chikan and more', '/components/embroideries', 'components-embroideries'),
      item('Types of prints', 'layers', 'Block, screen, digital and florals', '/components/prints', 'components-prints'),
      item('Accessories', 'gem', 'Belts, bags, dupattas, stoles', '/components/accessories', 'components-accessories'),
      item('Types of fabrics', 'tag', 'Weaves, weights and drape', '/components/fabrics', 'components-fabrics'),
      item('Footwear & headwear', 'foot', 'Juttis, boots, turbans, hats', '/components/footwear', 'components-footwear'),
      item('Jewellery & ornaments', 'star', 'Period and regional pieces', '/components/jewellery', 'components-jewellery'),
      item('Colours & dyes', 'eye', 'Natural dyes and palettes', '/components/colours', 'components-colours'),
      item('Trims & closures', 'clip', 'Laces, buttons, hooks, borders', '/components/trims', 'components-trims'),
      item('Period & regional dress', 'globe', 'Eras, regions and communities', '/components/period', 'components-period'),
    ],
  },
  {
    n: 'Resources', slug: 'resources', i: 'book', c: '#a3274f', bg: '#f6cdd6',
    cap: 'Directories, clients, vendors and images. Everyone you source and work with.',
    items: [
      item('Production House Directory', 'building', 'Studios and producers', '/houses', 'houses', 'houses'),
      item('Vendor Network', 'users', 'Tailors, fabric, print, embroidery', '/vendor-network', 'vendors', 'vendors'),
      // His 7 December side menu moves Size Universe here from My Space.
      item('Size Universe', 'globe', 'Shared size charts', '/size-universe', 'size-universe'),
      item('Articles & knowledge', 'open', 'Reading and references', '/designer/articles', 'dh-articles'),
      // Sir's Fashion Law Library (16 December 2026): his law books, the filing dossier and how to act when copied.
      item('Fashion Law Library', 'book', 'Designs, copyright and brand law for makers', '/fashion-law', 'fashion-law'),
      item('Clients', 'users', 'People you work for', '/designer/clients', 'dh-clients'),
      item('Client Directory', 'users', 'Buyers and production houses', '/directory/clients', 'directory-clients'),
      item('Vendors', 'store', 'Suppliers and orders', '/designer/vendors', 'dh-vendors'),
      item('Vendor Directory', 'store', 'Manufacturers and suppliers', '/directory/vendors', 'directory-vendors'),
      item('My Contacts', 'book', 'Imported phone book', '/directory/contacts', 'directory-contacts'),
      item('Available freelancers', 'brief', 'People offering services', '/gigs?tab=services', 'freelancers'),
      item('Image workspace', 'image', 'Images and albums', '/image-workspace', 'image-workspace'),
      item('Website fonts', 'pen', 'Fonts used on every page', '/website-fonts', 'website-fonts'),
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
  "Plan a collection for movie": ["Looks", "Budget", "Progress"],
  "Scene Studio": ["Break down", "Tag costumes", "Notes"],
  "Characters": ["Cast", "Looks", "Continuity"],
  "Sizes & Measurements": ["Per actor", "Body chart", "Fit notes"],
  "Size Universe": ["Charts", "Brands", "Compare"],
  "Discussion room": ["Threads", "Mentions", "Files"],
  "Budgeting": ["Costs", "Approvals", "Reports"],
  "Schedules": ["Fittings", "Shoots", "Reminders"],
  "Call sheets": ["Daily", "Crew", "Export"],
  "Inventory": ["Garments", "Stock", "Returns"],
  "Sketch canvas": ["Sketch", "Layout", "Export"],
  "My Canvas": ["Saved", "Collections"],
  "Movie Merchandise": ["Plan", "Mockups", "Order"],
  "Mood board": ["Upload", "Arrange", "Share"],
  "Pinterest mood board": ["Pins", "Collections", "Import"],
  "Made to measure": ["Fit sheet", "Alterations", "Approve"],
  "Design customizations and styling": ["Models", "Drape", "Render"],
  "Tech pack creator": ["Specs", "Sizes", "Export"],
  "Measurements library": ["Sets", "Actors", "Import"],
  "Content types": ["Film", "Series", "Events"],
  "Scene Analysis": ["Needs", "Changes", "Continuity"],
  "Video Analysis": ["Video", "Transcript", "Script"],
  "Design Mapping": ["Map", "Process", "Psychology"],
  "Scene Research": ["Frameworks", "Brain", "Garments"],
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
  "Vendor Network": ["Tailors", "Fabric", "Printing"],
  "Articles & knowledge": ["Reading list", "Saved", "Notes"],
  "Clients": ["Clients", "Invoices", "Notes"],
  "Vendors": ["Vendors", "Orders", "Rates"],
  "Client Directory": ["Clients", "Add", "Search"],
  "Vendor Directory": ["Vendors", "Add", "Search"],
  "My Contacts": ["Import", "Sort", "Link"],
  "Available freelancers": ["Hire", "Shortlist", "Rates"],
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
  { label: 'Web Series', emoji: '📺', text: 'Episodic, 30–60 min. Wardrobe arcs across 6–12 episodes.', also: ['Series', 'Web series'] },
  { label: 'TV Commercial', emoji: '📣', text: '15s–60s. Brand-aligned looks, fast turnaround, single look per talent.', also: ['Ad Film', 'TV commercial'] },
  { label: 'OTT Original', emoji: '🍿', text: 'Limited series. Big-budget continuity, prestige look-dev.' },
  { label: 'Music Video', emoji: '🎵', text: '3–5 min, stylized. Multiple looks per artist, fashion-forward.' },
  { label: 'Reality / Talk Show', emoji: '🎤', text: 'Recurring host wardrobe, episodic guests.' },
  { label: 'Theater / Stage', emoji: '🎭', text: 'Quick-change builds, durable construction for live runs.', also: ['Theatre / Stage'] },
  { label: 'Documentary', emoji: '🎞️', text: 'Period reconstructions, archival accuracy.' },
  /* His last four exist since 0148 (2 December 2026), under the names his 2 December wizard gives them. */
  { label: 'Concert Show', emoji: '🎸', text: 'Live-performance wardrobe. Stage-ready looks and quick changes per artist.', also: ['Live concert'] },
  { label: 'Events', emoji: '🎉', text: 'Fashion shows, launches and award nights. One-off looks on tight timelines.', also: ['Events & exhibitions'] },
  { label: 'Wedding Project', emoji: '💍', text: 'Bridal and family wardrobes. Multi-ceremony outfits, fittings, trousseau.', also: ['Wedding'] },
  { label: 'YouTube / Instagram Film', emoji: '📱', text: 'Short-form and creator films. Quick looks, social-first styling.', also: ['YouTube / Instagram film'] },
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
 * (unit/no-hardcoded-colour.test.ts).
 */
export const SV_COLOUR = {
  research: '#7a3cff', researchDeep: '#1e1b4b', researchPaper: '#ece4ff', researchInk: '#2a2350',
  researchBand: 'linear-gradient(120deg,#ffe4ec,#ece4ff,#d9f4ea)',
  ink: '#1a1a1a', soonFallback: '#1a14b8', readNote: '#6b6a85', unreadNote: '#5b3fd0', settings: '#0b7285', whatsapp: '#0f8f57',
} as const;
