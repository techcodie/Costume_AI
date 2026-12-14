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
  | 'dash' | 'analytics' | 'geo'
  | 'users' | 'approvals' | 'houses' | 'freelancers' | 'tailors'
  | 'projects' | 'notepad'
  | 'designstudio' | 'merch' | 'cpages' | 'components' | 'sizes' | 'measure'
  | 'shop' | 'market' | 'orders' | 'payments'
  | 'leads' | 'consult' | 'proposals'
  | 'menus' | 'pcards' | 'live' | 'messaging'
  | 'mkov' | 'mkemail' | 'mkwa' | 'mkaud' | 'mkdesign' | 'mktpl'
  | 'storage' | 'ai' | 'logs' | 'audit' | 'settings';

export type CmsModule = 'Users' | 'Content' | 'Commerce' | 'Leads' | 'Logs' | 'Settings' | 'Storage' | 'Messaging';

export interface NavItem { k: CmsKey; l: string; i: string; count?: boolean; hot?: boolean }

export const NAV: [string, NavItem[]][] = [
  ['Overview', [
    { k: 'dash', l: 'Dashboard', i: 'home' },
    { k: 'analytics', l: 'Usage analytics', i: 'chart' },
    { k: 'geo', l: 'Login geography', i: 'globe' },
  ]],
  ['People', [
    { k: 'users', l: 'Users', i: 'users', count: true },
    { k: 'approvals', l: 'Approval queue', i: 'shield', count: true, hot: true },
    { k: 'houses', l: 'Production houses', i: 'building', count: true },
    { k: 'freelancers', l: 'Freelancers and gigs', i: 'briefcase', count: true },
    { k: 'tailors', l: 'Tailor network', i: 'scissors', count: true },
  ]],
  ['Projects', [
    { k: 'projects', l: 'Projects and characters', i: 'film', count: true },
    { k: 'notepad', l: 'Notepad usage', i: 'note' },
  ]],
  ['Our content', [
    { k: 'designstudio', l: 'Design Studio library', i: 'pen', count: true },
    { k: 'merch', l: 'Movie Merchandise', i: 'shop', count: true },
    { k: 'cpages', l: 'Content pages', i: 'pen', count: true },
    { k: 'components', l: 'Components', i: 'layers', count: true },
    { k: 'sizes', l: 'Size Universe', i: 'ruler' },
    { k: 'measure', l: 'Measurements library', i: 'ruler', count: true },
  ]],
  ['Commerce', [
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
  // His 14 December Marketing group, after Growth, with the Email designer before Email templates.
  ['Marketing', [
    { k: 'mkov', l: 'Overview', i: 'chart' },
    { k: 'mkemail', l: 'Email marketing', i: 'mail', count: true },
    { k: 'mkwa', l: 'WhatsApp campaigns', i: 'chat', count: true },
    { k: 'mkaud', l: 'Audiences and lists', i: 'users', count: true },
    { k: 'mkdesign', l: 'Email designer', i: 'layers' },
    { k: 'mktpl', l: 'Email templates', i: 'layers', count: true },
  ]],
  ['Site', [
    { k: 'menus', l: 'Menus and pages', i: 'menu' },
    { k: 'pcards', l: 'Profile cards', i: 'layers' },
    { k: 'live', l: 'Live editing', i: 'edit' },
    { k: 'messaging', l: 'Messaging', i: 'mail' },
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
  analytics: ['Usage analytics', 'Who uses which feature, and how often', 'chart'],
  geo: ['Login geography', 'Where people sign in from: country, then state and city for India', 'globe'],
  users: ['Users', 'Every registered account, with usage, storage and logs', 'users'],
  approvals: ['Approval queue', 'Sign-ups, KYC, reports and listings waiting for you', 'shield'],
  houses: ['Production houses', 'Houses, studios and agencies on the platform', 'building'],
  freelancers: ['Freelancers and gigs', 'Profiles, requirements and applications', 'briefcase'],
  tailors: ['Tailor network', 'Workshops and tailor requests', 'scissors'],
  projects: ['Projects and characters', 'Every project, its scale and its characters', 'film'],
  notepad: ['Notepad usage', 'How people use notes. Counts only, never content', 'note'],
  designstudio: ['Design Studio library', 'Designs owned by us, uploaded from the backend', 'pen'],
  merch: ['Movie Merchandise', 'Merchandise catalogue and canvas templates', 'shop'],
  components: ['Components', 'Garments, embroideries, prints, accessories, fabrics', 'layers'],
  sizes: ['Size Universe', 'Size charts used across the platform', 'ruler'],
  measure: ['Measurements library', 'Every body measurement users can record, and how to take it', 'ruler'],
  shop: ['Shop', 'Brands and budding designers, curated products', 'cart'],
  market: ['Marketplace', 'Rent and sell listings from houses and individuals', 'box'],
  orders: ['Orders and payments', 'Every order, payment mode and status', 'coin'],
  payments: ['Payouts and prices', 'Marketplace and rental payouts, the commission, plans, add-ons and credit packs', 'chart'],
  leads: ['Leads', 'Post a lead, proposals and consult, as one pipeline', 'target'],
  consult: ['Consult us requests', 'Movie projects, calls, scripts and AI services', 'chat'],
  proposals: ['Proposals', 'Proposals sent between users and houses', 'send'],
  menus: ['Menus and pages', 'Top menu, side menu, pages, banners and notices', 'menu'],
  pcards: ['Profile cards', 'The real card for each page, with live design tools', 'layers'],
  live: ['Live editing', 'Open any page as visitors see it, and edit it in place', 'edit'],
  pdesign: ['Page designer', 'Design the page, then check Desktop, Tablet and Mobile', 'pen'],
  cpages: ['Content pages', 'Lookbooks, articles and guides, designed with the page designer', 'pen'],
  messaging: ['Messaging', 'WhatsApp, email and SMS templates, broadcasts and delivery', 'mail'],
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

/** The page a path shows; the page editor lights Menus and pages, as in his file. */
export function keyOfPath(path: string): CmsPageKey {
  const seg = path.replace(/^\/admin\/?/, '').split('/')[0] ?? '';
  if (seg === '') return 'dash';
  if (seg === 'pages') return 'pageedit';
  if (seg === 'pdesign') return 'pdesign';
  const all = NAV.flatMap(([, items]) => items.map((i) => i.k));
  return (all as string[]).includes(seg) ? (seg as CmsKey) : 'dash';
}
