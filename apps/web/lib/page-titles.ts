/**
 * EVERY PAGE'S TITLE IN PREVIEW36'S FORM (the look as preview36 draws it,
 * 23–24 November 2026) — data, with no React in it.
 *
 * preview36 titles a section "<name> · <descriptor>", the name upright in the
 * serif and the descriptor its gold italic: "Designer House · Overview ·
 * projects · team hierarchy". Its words come from its `SECTION_META`, as each
 * screen renders them once every script layer has run (read from the rendered
 * page for every role, `.page-title`). This table is that wording for every
 * page preview36 has, and the same form, in its style, for the app's own pages.
 *
 * KEYED BY ROUTE, NOT BY PAGE KEY. A page that shows one record (a character,
 * a collection, a request) is not listed, so it keeps the title it gives
 * itself — usually the record's own name; and two routes that share a page key
 * (`/home`, `/account`) can be titled apart. A section's tabs that are routes
 * of their own carry the section's title, as preview36's tabs do. Scene Studio
 * is not listed: those screens are Ritik's.
 *
 * WHERE PREVIEW36'S WORDS ARE NOT TRUE OF THE APP, the descriptor is the
 * nearest true one and the comment beside it says what preview36 says and why
 * it is not used ("Verified workshops": nothing verifies a workshop; "Coming
 * soon" for a page that is built; "Marketplace of prints" for a page of your
 * own prints). Labels the app decided on are kept ("Design & Styling", D45).
 */

export interface PageTitle {
  name: string;
  descriptor: string;
  /** The descriptor for one kind of account where it differs (a role's Home names the role). */
  byPersona?: Readonly<Record<string, string>>;
}

const t = (name: string, descriptor: string, byPersona?: Readonly<Record<string, string>>): PageTitle => (
  byPersona === undefined ? { name, descriptor } : { name, descriptor, byPersona }
);

const DESIGNER_HOUSE = t('Designer House', 'Overview · projects · team hierarchy');
const CHARACTERS = t('Characters', 'Cast & character library');
const SIZES = t('Sizes & Measurements', 'Master size database');
const BILLING = t('Billing', 'Invoices & payments');
const REPORTS = t('Reports', 'Exports & summaries');
const MERCHANDISE = t('Movie Merchandise', 'Merch design studio');
const MARKETPLACE = t('Costume Marketplace', 'Buy · sell · rent');
const ARTICLES = t('Articles & knowledge', 'Knowledge base · glossary · videos');
const CONSOLE = (name: string): PageTitle => t(name, 'Platform console');

export const PAGE_TITLES: Readonly<Record<string, PageTitle>> = {
  /* ── My Space ── preview36's words */
  '/designer': DESIGNER_HOUSE,
  '/designer/projects': DESIGNER_HOUSE,
  '/designer/hierarchy': DESIGNER_HOUSE,
  '/designer/research': DESIGNER_HOUSE,
  /* Production Home is one of Designer House's tabs in the app. */
  '/dashboard': DESIGNER_HOUSE,
  '/tailor-requests': t('Tailor Requests', 'Requests sent to tailors & their replies'),
  '/transcription': t('Video transcription', 'Transcribe videos to PDF'),
  '/projects': t('Projects', 'All productions'),
  '/characters': CHARACTERS,
  /* Cast & Mood is a page under Characters. */
  '/cast': CHARACTERS,
  '/measurements': SIZES,
  '/measurements/families': SIZES,
  '/measurements/analytics': SIZES,
  '/measurements/specs': SIZES,
  '/size-universe': t('Size Universe', 'Understanding sizes for everyone'),
  '/discussion': t('Discussion room', 'Groups · image approvals'),
  '/budget/overview': t('Budgeting', 'Analytics across projects'),
  /* One production's plan: preview36's per-production budget says "Per-scene & project budgets", and a per-scene budget is parked. */
  '/budget': t('Budgeting', 'This production’s plan & actuals'),
  '/budget/actuals': t('Budgeting', 'This production’s plan & actuals'),

  /* ── Design Studio / Create ── preview36's words; its Create screens read "<name> · Create" */
  '/content-studio': t('Content Studio', 'Scripts & e-books'),
  '/merchandise': MERCHANDISE,
  '/merchandise/designs': MERCHANDISE,
  '/moodboards': t('Moodboards', 'Reference boards'),
  '/designer/moodboards': t('Moodboards', 'Reference boards'),
  '/designer/made-to-measure': t('Made to Measure', 'Create'),
  /* Sir's 7 December "Design customizations and styling": his shop and design studio. (The flat try-on, preview36's
     "3D Design & Styling" (D45), is the same address's ?tab=workspace.) */
  '/designer/styling': t('Design customizations and styling', 'Design Studio'),
  '/designer/tech-packs': t('Tech Pack Creator', 'Create'),
  '/designer/measurements': t('Measurement Library', 'Sizes and fit'),
  '/embroidery': t('Embroidery Studio', 'Create'),
  '/design-requests': t('Design Requests', 'Every request, in one list'),
  '/costume': t('Costume Workspace', 'Each character’s costumes, scene by scene'),

  /* ── Operations ── preview36's words */
  '/designer/billing': BILLING,
  '/designer/billing/sales': BILLING,
  '/designer/billing/vouchers': BILLING,
  '/designer/billing/expenses': BILLING,
  '/designer/billing/statements': BILLING,
  '/designer/billing/orders': BILLING,
  '/designer/billing/upload': BILLING,
  '/designer/billing/purchase': BILLING,
  '/designer/couriers': t('Courier Partners', 'Shipping & pickups'),
  '/designer/inventory': t('Inventory', 'Stock across projects'),
  '/designer/inventory/master': t('Inventory', 'Stock across projects'),
  '/designer/patterns': t('Patterns', 'Pattern library'),
  '/reports': REPORTS,
  /* The production's summary and its revision history open from Reports. */
  '/summary': REPORTS,
  '/history': REPORTS,

  /* ── Resources ── preview36's words */
  '/houses': t('Production Houses', 'Studios you work with'),
  /* preview36: "Verified workshops". Nothing in the app verifies a workshop (the design's "Verified" badges are parked). */
  '/vendors': t('Tailor Network', 'Workshops you work with'),
  '/my-canvas': t('My Canvas', 'Everything you saved'),
  '/directory/clients': t('Client Directory', 'Buyers and production houses'),
  '/directory/vendors': t('Vendor Directory', 'Manufacturers and suppliers'),
  '/directory/contacts': t('My Contacts', 'Imported phone book'),
  '/directory/send': t('Send email', 'Write, design and send'),
  '/vendor-network': t('Vendor Network', 'Tailors, fabric, printing and embroidery'),
  '/designer/articles': ARTICLES,
  '/designer/clients': t('Clients', 'People'),
  '/designer/vendors': t('Vendors', 'People'),
  '/image-workspace': t('Image workspace', 'Reference · prompt · generate'),

  /* ── Inspiration ── */
  '/content': t('Content types', 'Videos & links you bookmark'),
  /* preview36's Settings opens over the page and keeps Designer House's title; the page is the app's. */
  '/settings': t('Settings', 'The studio’s control room'),

  /* ── The Menu bar ── preview36's words; My Library's screens read "<name> · My Library" */
  '/graphic-designers': t('Community', 'Freelancers'),
  '/marketplace': MARKETPLACE,
  '/marketplace/inbox': MARKETPLACE,
  '/shop': t('Shop', 'Source materials & rentals'),
  '/gigs': t('Freelance gigs', 'Post & find freelance work'),
  '/library': t('Library', 'Your folders'),
  '/designer/closet': t('Closet', 'My Library'),
  '/designer/brands': t('Brands', 'My Library'),
  '/designer/shops': t('E-Commerce', 'My Library'),
  /* preview36's research is a panel under the bar; its own words for it: private research, never shared. */
  '/research': t('Costume AI Research', 'Private research · never shared'),
  '/designer/proposal': t('Prepare a proposal', 'Pick a production'),
  '/plans': t('Plans & pricing', 'Storage and limits'),

  /* ── Each role's own space ── preview36's words */
  '/portal/house': t('Productions', 'Projects & hierarchy'),
  '/portal/cast': t('My Projects', 'Scenes & looks'),
  '/portal/reviews': t('Look Reviews', 'Scenes & looks awaiting notes'),
  '/me/gallery': t('My Gallery', 'Favourite looks & past roles', { student: 'Your work & inspiration' }),
  '/me/measurements': t('My Measurements', 'Master sizes & per-project charts'),
  '/me/moodboards': t('My Moodboards', 'Your own reference boards'),
  '/home': t('Home', 'Your workspace', {
    production: 'Production house', designer: 'Designer', tailor: 'Tailor', freelancer: 'Freelancer',
    cast: 'Cast', crew: 'Crew', director: 'Director', student: 'Student',
  }),
  '/tailor/open': t('Tailor Desk', 'Jobs · gallery · clients · vendors'),

  /* ── The Students workspace ── preview36's words for a student */
  '/students': t('Students Workspace', 'Learning space'),
  '/students/register': t('Register as Student', 'Your enrolment, for approval'),
  '/students/registrations': t('Student Registrations', 'Approve or decline enrolments'),
  '/students/assignments': t('Assignments', 'Draft · parse scenes · plan costumes'),
  '/students/budgeting': t('Budgeting', 'Student budget tools'),
  /* preview36: "Coming soon". The page is built: the pattern library, with upload and download. */
  '/students/patterns': t('Patterns', 'Your pattern library'),
  /* preview36: "Marketplace of prints". The page holds your own prints, with technique and era; nothing is sold there. */
  '/students/prints': t('Prints', 'Your prints · technique & era'),
  /* preview36: "Styling AI · References → markers → generated look". No model makes anything on that page ("Styles"). */
  '/students/styles': t('Styles', 'Your styles · era & region'),
  '/students/closet': t('Closet', 'Your garments, tagged'),
  '/students/moodboards': t('Moodboard', 'Reference boards'),
  '/students/community': t('Community', 'Students across institutes'),
  '/students/chat': t('Chat', 'Classmates & mentors'),
  // Sir's Fashion Law Library (16 December 2026), in his own words; the class's official sources moved to their own address.
  '/students/laws': t('Fashion Laws', 'Designs, copyright and brand law for makers'),
  '/students/laws/sources': t('Fashion Laws', 'Official sources your class keeps'),
  '/students/feedback': t('Instructor Feedback', 'Grades & comments'),
  '/students/library': t('Library', 'References for study'),
  '/students/glossary': t('Glossary', 'Costume & production terms'),

  /* ── Help, account and the studio's own pages ── the app's, in preview36's form */
  '/ask': t('Ask Costume AI', 'How-tos · write to our team'),
  '/care': t('Customer care', 'Write · book a call · training'),
  '/roles': t('Who uses Costume AI', 'Eight roles, and where each starts'),
  '/account': t('Your account', 'Name, password & sessions'),
  '/account/notifications': t('Notifications', 'What is emailed to you'),
  '/account/billing': t('Billing & invoices', 'Your plan · GST invoices'),
  '/projects/new': t('New project', 'Step by step · the brief'),
  '/projects/new/setup': t('New project', 'Details · script · people · places'),

  /* ── The platform console ── */
  '/admin': CONSOLE('Platform console'),
  '/admin/orgs': CONSOLE('Organisations'),
  '/admin/people': CONSOLE('People'),
  '/admin/care': CONSOLE('Care messages'),
  '/admin/announcements': CONSOLE('Announcements'),
  '/admin/features': CONSOLE('Feature switches'),
  '/admin/health': CONSOLE('Health'),
  '/admin/backups': CONSOLE('Backups'),
  '/admin/audit': CONSOLE('Audit log'),
  '/admin/settings': CONSOLE('Platform settings'),
  '/admin/training': CONSOLE('Training videos'),
  '/admin/moderation': CONSOLE('Moderation'),
  '/admin/ai-budgets': CONSOLE('AI budgets'),
};

/** The title for the page at `pathname`, as the given kind of account reads it; null where the page titles itself. */
export function titleFor(pathname: string, persona?: string | null): { name: string; descriptor: string } | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const entry = PAGE_TITLES[path];
  if (entry === undefined) return null;
  const own = persona == null ? undefined : entry.byPersona?.[persona];
  return { name: entry.name, descriptor: own ?? entry.descriptor };
}
