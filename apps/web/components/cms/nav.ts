/**
 * The teacher's CMS sidebar (`NAV`) and page titles (`TTL`), in his order, with
 * the two pages his file splices in later: Login geography after Usage
 * analytics, and Measurements library at the end of Our content.
 *
 * `count` names the figure the sidebar shows beside an item, read from
 * GET /v1/admin/cms/counts; `hot` is his red badge (the approval queue).
 * `perm` is the module of his Roles and permissions table that the page
 * belongs to — an admin whose role lacks it is refused by the server.
 */
export type CmsKey =
  | 'dash' | 'team' | 'teamedit' | 'analytics' | 'geo'
  | 'users' | 'approvals' | 'houses' | 'freelancers' | 'tailors'
  | 'regs' | 'rcd' | 'rph' | 'regfree' | 'rcast' | 'rcrew' | 'rdir' | 'rstu' | 'regbrand' | 'reginsta' | 'reghouse' | 'regtail'
  | 'orderview' | 'invoice'
  | 'projects' | 'scripts' | 'notepad'
  | 'designstudio' | 'merch' | 'cpages' | 'components' | 'catalog' | 'sizes' | 'measure'
  | 'subs' | 'shop' | 'market' | 'orders' | 'payments'
  | 'leads' | 'consult' | 'proposals'
  | 'mkov' | 'mkemail' | 'mkwa' | 'mkaud' | 'mkdesign' | 'mktpl'
  | 'infl' | 'inscr' | 'incp' | 'incv'
  | 'menus' | 'pcards' | 'live' | 'messaging' | 'assistant'
  | 'storage' | 'ai' | 'logs' | 'audit' | 'settings';

export type CmsModule = 'Users' | 'Content' | 'Commerce' | 'Leads' | 'Logs' | 'Settings' | 'Storage' | 'Messaging';

/**
 * One line of an item's drop-down (sir's `rgs2`): the page with `?<param>=<cat>` (`cat` unless it says), the counts
 * key of its figure, and, for his Welcome emails, a drop-down of its own.
 */
export interface NavDrop { l: string; cat: string; count: string; param?: 'cat' | 'type'; sub?: NavDrop[] }
export interface NavItem { k: CmsKey; l: string; i: string; count?: boolean; hot?: boolean; drop?: NavDrop[] }

/** Sir's 14 December drop-downs under Costume designers and Production houses: who each kind of authority registered. */
const regDrop = (k: 'rcd' | 'rph', cats: readonly (readonly [string, string])[]): NavDrop[] =>
  [{ l: 'Everyone registered', cat: 'All', count: `${k}.All` }, ...cats.map(([cat, l]) => ({ l, cat, count: `${k}.${cat}` }))];
export const RCD_CATS = [['Production house', 'Production houses'], ['Tailor', 'Tailors'], ['Freelancer', 'Freelancers'], ['Crew', 'Crew'], ['Cast', 'Cast'], ['Director', 'Directors']] as const;
export const RPH_CATS = [['Costume designer', 'Costume designers'], ['Tailor', 'Tailors'], ['Freelancer', 'Freelancers'], ['Crew', 'Crew'], ['Cast', 'Cast'], ['Director', 'Directors']] as const;

/**
 * Sir's 14 December sub-list under Email marketing (his side(): subMK, and mkxN for the figures): each kind of email
 * campaign, and under Welcome emails the three his sidebar names. Email marketing itself is every kind, as his
 * `data-mkt="all"` is.
 */
const mk = (l: string, type: string, sub?: NavDrop[]): NavDrop => ({ l, cat: type, count: `mkemail.${type}`, param: 'type', ...(sub === undefined ? {} : { sub }) });
export const MK_DROP: NavDrop[] = [
  mk('Newsletters', 'newsletter'),
  mk('Promotional offers', 'promo'),
  mk('Welcome emails', 'welcome', [mk('People joining', 'welcome:joining'), mk('People subscribing', 'welcome:subscribing'), mk('Not subscribing', 'welcome:non')]),
];

export const NAV: [string, NavItem[]][] = [
  ['Overview', [
    { k: 'dash', l: 'Dashboard', i: 'home' },
    // Sir's 14 December Team management: the super admin's alone, so nobody else's sidebar lists it.
    { k: 'team', l: 'Team management', i: 'lock', count: true },
    // His 14 December Overview lists Orders and payments too (it stays in Commerce as well, as in his file).
    { k: 'orders', l: 'Orders and payments', i: 'coin', count: true },
    { k: 'analytics', l: 'Usage analytics', i: 'chart' },
    { k: 'geo', l: 'Login geography', i: 'globe' },
  ]],
  ['People', [
    { k: 'users', l: 'Users', i: 'users', count: true },
    { k: 'approvals', l: 'Approval queue', i: 'shield', count: true, hot: true },
  ]],
  // Sir's 14 December Registrations group, in his order (his line ~1599 and the role pages after it).
  ['Registrations', [
    { k: 'regs', l: 'Overview', i: 'home', count: true },
    { k: 'rcd', l: 'Costume designers', i: 'pen', count: true, drop: regDrop('rcd', RCD_CATS) },
    { k: 'rph', l: 'Production houses', i: 'building', count: true, drop: regDrop('rph', RPH_CATS) },
    { k: 'regfree', l: 'Freelancers by category', i: 'briefcase', count: true },
    { k: 'freelancers', l: 'Freelancers and gigs', i: 'briefcase', count: true },
    { k: 'tailors', l: 'Tailor network', i: 'scissors', count: true },
    { k: 'rcast', l: 'Cast', i: 'users', count: true },
    { k: 'rcrew', l: 'Crew', i: 'film', count: true },
    { k: 'rdir', l: 'Directors', i: 'eye', count: true },
    { k: 'rstu', l: 'Students', i: 'note', count: true },
    { k: 'regbrand', l: 'Brands', i: 'building', count: true },
    { k: 'reginsta', l: 'Instagram brands', i: 'target', count: true },
  ]],
  ['Projects', [
    { k: 'projects', l: 'Projects and characters', i: 'film', count: true },
    { k: 'scripts', l: 'Scripts', i: 'note', count: true },
    { k: 'notepad', l: 'Notepad usage', i: 'note' },
  ]],
  ['Our content', [
    { k: 'designstudio', l: 'Design Studio library', i: 'pen', count: true },
    { k: 'merch', l: 'Movie Merchandise', i: 'shop', count: true },
    { k: 'cpages', l: 'Content pages', i: 'pen', count: true },
    { k: 'components', l: 'Components', i: 'layers', count: true },
    // Sir's 14 December Catalog management, after Components as his file splices it.
    { k: 'catalog', l: 'Catalog management', i: 'box', count: true },
    { k: 'sizes', l: 'Size Universe', i: 'ruler' },
    { k: 'measure', l: 'Measurements library', i: 'ruler', count: true },
  ]],
  ['Commerce', [
    { k: 'subs', l: 'Subscriptions', i: 'coin', count: true, hot: true },
    { k: 'shop', l: 'Shop', i: 'cart', count: true },
    { k: 'market', l: 'Marketplace', i: 'box', count: true },
    { k: 'orders', l: 'Orders and payments', i: 'coin', count: true },
    { k: 'payments', l: 'Payouts and prices', i: 'chart' },
  ]],
  ['Growth', [
    { k: 'leads', l: 'Leads', i: 'target', count: true },
    { k: 'consult', l: 'Consult us requests', i: 'chat', count: true },
    { k: 'proposals', l: 'Proposals', i: 'send', count: true },
  ]],
  // His 14 December Marketing group, after Growth, with the Email designer before Email templates. His file splices
  // Influencers in after Growth first and Marketing after Growth later, so Marketing comes first.
  ['Marketing', [
    { k: 'mkov', l: 'Overview', i: 'chart' },
    { k: 'mkemail', l: 'Email marketing', i: 'mail', count: true, drop: MK_DROP },
    { k: 'mkwa', l: 'WhatsApp campaigns', i: 'chat', count: true },
    { k: 'mkaud', l: 'Audiences and lists', i: 'users', count: true },
    { k: 'mkdesign', l: 'Email designer', i: 'layers' },
    { k: 'mktpl', l: 'Email templates', i: 'layers', count: true },
  ]],
  // Sir's 14 December Influencers group: the full pages his file renders (pages/Influencers.tsx, 0212).
  ['Influencers', [
    { k: 'infl', l: 'Registered influencers', i: 'users', count: true },
    { k: 'inscr', l: 'Influencer scripts', i: 'note', count: true },
    { k: 'incp', l: 'Influencer coupons', i: 'coin', count: true },
    { k: 'incv', l: 'Influencer conversions', i: 'chart', count: true },
  ]],
  ['Site', [
    { k: 'menus', l: 'Menus and pages', i: 'menu' },
    { k: 'pcards', l: 'Profile cards', i: 'layers' },
    { k: 'live', l: 'Live editing', i: 'edit' },
    { k: 'messaging', l: 'Messaging', i: 'mail' },
    // Sir's 19 December assistant, version 1 (design/uploads/assistant-v1-19-dec.html): added after his items.
    { k: 'assistant', l: 'Assistant', i: 'chat' },
  ]],
  ['System', [
    { k: 'storage', l: 'Storage and images', i: 'db' },
    { k: 'ai', l: 'AI usage', i: 'cpu' },
    { k: 'logs', l: 'Activity log', i: 'list' },
    { k: 'audit', l: 'Admin audit log', i: 'lock' },
    { k: 'settings', l: 'Settings', i: 'gear' },
  ]],
];

/**
 * Pages of his that no sidebar item names: the 7 December page editor, and his
 * 14 December Page designer (opened from Menus and pages, or Content pages).
 * Each lights the sidebar item it is opened from.
 */
export type OffNav = 'pageedit' | 'pdesign';
export type CmsPageKey = CmsKey | OffNav;
export const OFF_NAV_HOME: Readonly<Record<OffNav, CmsKey>> = { pageedit: 'menus', pdesign: 'menus' };

export const TTL: Record<CmsPageKey, [string, string, string]> = {
  dash: ['Dashboard', 'Everything happening on CostumeAI Studio, at a glance', 'home'],
  team: ['Team management', 'Logins, access, KYC, timings and salaries for your team', 'lock'],
  teamedit: ['Team member', 'Details, login, access, KYC and pay', 'lock'],
  analytics: ['Usage analytics', 'Who uses which feature, and how often', 'chart'],
  geo: ['Login geography', 'Where people sign in from: country, then state and city for India', 'globe'],
  users: ['Users', 'Every registered account, with usage, storage and logs', 'users'],
  approvals: ['Approval queue', 'Sign-ups, KYC, reports and listings waiting for you', 'shield'],
  houses: ['Production houses', 'Houses, studios and agencies on the platform', 'building'],
  freelancers: ['Freelancers and gigs', 'Profiles, requirements and applications', 'briefcase'],
  tailors: ['Tailor network', 'Workshops and tailor requests', 'scissors'],
  regs: ['Registrations', 'Everyone who has registered, by type', 'users'],
  rcd: ['Costume designers', 'Designers, and the people each one has registered', 'pen'],
  rph: ['Production houses', 'Houses, and the people each one has registered', 'building'],
  regfree: ['Freelancers by category', 'Registered freelancers, category wise', 'briefcase'],
  rcast: ['Cast', 'People who registered as cast, and who registered them', 'users'],
  rcrew: ['Crew', 'People who registered as crew, and who registered them', 'film'],
  rdir: ['Directors', 'People who registered as directors, and who registered them', 'eye'],
  rstu: ['Students', 'People who registered as students, and who registered them', 'note'],
  regbrand: ['Registered brands', 'Brands, designers and makers selling in the Shop', 'building'],
  reginsta: ['Instagram brands', 'Brands we are bringing over from Instagram', 'target'],
  reghouse: ['Registered production houses', 'Studios, houses and agencies', 'building'],
  regtail: ['Registered tailors', 'Tailor and workshop network', 'scissors'],
  orderview: ['Order', 'Details, items and invoice', 'coin'],
  invoice: ['Invoice', 'Tax invoice for this order', 'coin'],
  projects: ['Projects and characters', 'Every project, its scale and its characters', 'film'],
  scripts: ['Scripts', 'Every script uploaded to a project, with its breakdown', 'note'],
  notepad: ['Notepad usage', 'How people use notes. Counts only, never content', 'note'],
  designstudio: ['Design Studio library', 'Designs owned by us, uploaded from the backend', 'pen'],
  merch: ['Movie Merchandise', 'Merchandise catalogue and canvas templates', 'shop'],
  components: ['Components', 'Garments, embroideries, prints, accessories, fabrics', 'layers'],
  catalog: ['Catalog management', 'Add stock to each place we own, and place it live', 'box'],
  sizes: ['Size Universe', 'Size charts used across the platform', 'ruler'],
  measure: ['Measurements library', 'Every body measurement users can record, and how to take it', 'ruler'],
  subs: ['Subscriptions', 'Paid members, what they bought and the teams they added', 'coin'],
  shop: ['Shop', 'Brands and budding designers, curated products', 'cart'],
  market: ['Marketplace', 'Rent and sell listings from houses and individuals', 'box'],
  orders: ['Orders and payments', 'Every order, payment mode and status', 'coin'],
  payments: ['Payouts and prices', 'Marketplace and rental payouts, the commission, plans, add-ons and credit packs', 'chart'],
  leads: ['Leads', 'Post a lead, proposals and consult, as one pipeline', 'target'],
  consult: ['Consult us requests', 'Movie projects, calls, scripts and AI services', 'chat'],
  proposals: ['Proposals', 'Proposals sent between users and houses', 'send'],
  // His subtitles, except Registered influencers: creators do not register themselves yet, the team adds them.
  infl: ['Registered influencers', 'Every creator we work with, and who applied to our campaigns', 'users'],
  inscr: ['Influencer scripts', 'Placeholders you can write, illustrate and send', 'note'],
  incp: ['Influencer coupons', 'Create, time and send coupons', 'coin'],
  incv: ['Influencer conversions', 'Sales and commission per coupon', 'chart'],
  menus: ['Menus and pages', 'Top menu, side menu, pages, banners and notices', 'menu'],
  pcards: ['Profile cards', 'The real card for each page, with live design tools', 'layers'],
  live: ['Live editing', 'Open any page as visitors see it, and edit it in place', 'edit'],
  pdesign: ['Page designer', 'Design the page, then check Desktop, Tablet and Mobile', 'pen'],
  cpages: ['Content pages', 'Lookbooks, articles and guides, designed with the page designer', 'pen'],
  messaging: ['Messaging', 'WhatsApp, email and SMS templates, broadcasts and delivery', 'mail'],
  assistant: ['Assistant', 'The costume assistant: it answers only from the material you add, and shows its source', 'chat'],
  mkov: ['Marketing overview', 'Subscribers, campaigns and results', 'chart'],
  mkemail: ['Email marketing', 'Newsletters, promotional offers and welcome emails', 'mail'],
  mkwa: ['WhatsApp campaigns', 'Messages to people on the WhatsApp number they registered', 'chat'],
  mkaud: ['Audiences and lists', 'Saved filters, imported CSV lists and tags', 'users'],
  mkdesign: ['Email designer', 'Build an email with blocks, like Mailchimp or Brevo', 'layers'],
  mktpl: ['Email templates', 'Ready-made emails you can use or change', 'layers'],
  storage: ['Storage and images', 'Where every image lives, and what can go', 'db'],
  ai: ['AI usage', 'Requests, tokens, cost and limits', 'cpu'],
  logs: ['Activity log', 'Everything users do, as it happens', 'list'],
  audit: ['Admin audit log', 'Every change made from this panel', 'lock'],
  settings: ['Settings', 'Roles, feature flags, plans, integrations, backups, team', 'gear'],
  pageedit: ['Page editor', 'Edit text, images and buttons, with a live preview', 'pen'],
};

export const hrefOf = (k: CmsKey): string => (k === 'dash' ? '/admin' : `/admin/${k}`);

/**
 * Pages that are reached from another page rather than the sidebar, each with the sidebar item it lights: his
 * 14 December file drops Production houses from the sidebar (Registrations' Production houses tab shows that table
 * now), opens the registered-houses and registered-tailors tables from Registrations' tabs, and an order's page and
 * its invoice from Orders and payments, and a team member's page from Team management.
 */
export const HIDDEN_PAGES: Readonly<Partial<Record<CmsKey, CmsKey>>> = {
  houses: 'rph', reghouse: 'regs', regtail: 'regs', orderview: 'orders', invoice: 'orders', teamedit: 'team',
};

/** The sidebar item a page belongs to, which is also the section a team member needs to open it (sir's BASEK). */
export const sectionOf = (k: CmsPageKey): CmsKey => (k === 'pageedit' || k === 'pdesign' ? OFF_NAV_HOME[k] : HIDDEN_PAGES[k] ?? k);

/**
 * Every section that opens a page. One, its own, except the Page designer: Menus and pages opens it, and so does
 * Content pages (0225 lists the designer's routes under both), so a team member with either reaches it.
 */
export const sectionsOpening = (k: CmsPageKey): CmsKey[] => (k === 'pdesign' ? ['menus', 'cpages'] : [sectionOf(k)]);

/** Pages only the super admin opens, whoever else's sections are picked. */
export const SUPER_ADMIN_ONLY: readonly CmsKey[] = ['team'];

/** The page a path shows; the page editor lights Menus and pages, as in his file. */
export function keyOfPath(path: string): CmsPageKey {
  const seg = path.replace(/^\/admin\/?/, '').split('/')[0] ?? '';
  if (seg === '') return 'dash';
  if (seg === 'pages') return 'pageedit';
  if (seg === 'pdesign') return 'pdesign';
  const all = [...NAV.flatMap(([, items]) => items.map((i) => i.k)), ...Object.keys(HIDDEN_PAGES)];
  return (all as string[]).includes(seg) ? (seg as CmsKey) : 'dash';
}
