/**
 * THE HTML'S SECTION BANNERS (preview36 `SB`; D42; Update 5, Prompt 13g) —
 * data, with no React in it.
 *
 * A page's guide band shows the HTML's own banner — its title, its sentence
 * and its three tiles — WHEREVER THAT TEXT IS NOW TRUE of the page. Each
 * entry below is the HTML's, word for word, keyed by the page it describes
 * (the HTML's section keys mapped to this app's: designer-house → designer,
 * vendors-page → vendors, ops-patterns → patterns, knowledge → dh-articles,
 * discuss → discussion). The HTML's portal banners (`cast-portal`,
 * `ph-portal`) have no band to go in: the portals carry no page guide.
 *
 * A page whose HTML banner still claims something the app does not do keeps
 * `lib/help.ts`'s three steps (D42): My Canvas ("lookbooks, posters and
 * social content"), Content Types ("Generate"), Mood boards ("Lock & send"),
 * Budgeting ("by scene"), Reports ("approvals you can share"), Billing
 * ("Send"), Courier Partners ("Book pickup"), Inventory ("what to reorder"),
 * Movie Merchandise (the letterhead PDF is the production's merchandise plan,
 * not this page), Tailor Requests (the HTML's is the workshop's inbox), the
 * production house portal ("Budgets"), Sizes & Measurements ("Share with
 * tailors": what a workshop receives is Prompt 14's) and Size Universe ("this
 * page is reserved"). The build log lists them with the same reasons.
 */

export interface SectionBanner {
  title: string;
  line: string;
  /** The HTML's three tiles: an icon and its caption. */
  tiles: readonly (readonly [string, string])[];
}

export const SECTION_BANNERS: Readonly<Record<string, SectionBanner>> = {
  designer: { title: 'Designer House', line: 'Your command centre — projects, team hierarchy, scripts, budgets and proposals in one place.', tiles: [['🎬', 'Start a project'], ['👥', 'Build the team'], ['📜', 'Attach the script']] },
  projects: { title: 'Projects', line: 'Every film, series and commercial you are dressing, with its looks and approvals.', tiles: [['🎞️', 'Scenes & looks'], ['✅', 'Approvals'], ['📊', 'Budgets']] },
  characters: { title: 'Characters', line: 'Profiles for every character — measurements, looks and continuity.', tiles: [['🎭', 'Character profiles'], ['📏', 'Measurements'], ['🧵', 'Continuity']] },
  houses: { title: 'Production House Directory', line: 'Browse production houses, see their projects, or add your own.', tiles: [['🏢', 'Directory'], ['📁', 'Their projects'], ['➕', 'Add manually']] },
  vendors: { title: 'Tailor Network', line: 'Find tailors, see catalogues and send them designs and measurements.', tiles: [['🧵', 'Catalogues'], ['📥', 'Send requests'], ['🚚', 'Track orders']] },
  patterns: { title: 'Patterns', line: 'Your pattern library with codes you can download and share.', tiles: [['✂️', 'Library'], ['🔢', 'Codes'], ['⬇️', 'Download']] },
  'dh-articles': { title: 'Articles & knowledge', line: 'Write down how things are done and keep links, brands, videos and glossary in one library.', tiles: [['📖', 'Knowledge base'], ['🔖', 'Glossary'], ['🎬', 'Videos']] },
  shop: { title: 'Shop', line: 'Source fabrics, trims, embroidery, accessories and costume rentals.', tiles: [['🧶', 'Fabrics'], ['🛒', 'Cart'], ['🧾', 'Purchase orders']] },
  discussion: { title: 'Discussion room', line: 'Group chats with team, director and cast — share images and approve or reject them.', tiles: [['💬', 'Groups'], ['🖼️', 'Share images'], ['👍', 'Approve / reject']] },
  'graphic-designers': { title: 'Freelancers', line: 'Hire graphic designers, stylists, pattern makers and editors — see portfolios and message in-app.', tiles: [['🎨', 'Portfolios'], ['💬', 'Message'], ['🤝', 'Hire']] },
  marketplace: { title: 'Costume Marketplace', line: 'Buy, sell and rent costumes and materials.', tiles: [['🛍️', 'Browse'], ['🏷️', 'Sell'], ['🔁', 'Rent']] },
};
