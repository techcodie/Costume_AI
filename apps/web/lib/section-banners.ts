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
 * social content"), Mood boards ("Lock & send"),
 * Budgeting ("by scene"), Reports ("approvals you can share"), Billing
 * ("Send"), Courier Partners ("Book pickup"), Inventory ("what to reorder"),
 * Movie Merchandise (the letterhead PDF is the production's merchandise plan,
 * not this page), Tailor Requests (the HTML's is the workshop's inbox), the
 * production house portal ("Budgets"), Sizes & Measurements ("Share with
 * tailors": what a workshop receives is Prompt 14's) and Size Universe ("this
 * page is reserved"). The build log lists them with the same reasons.
 *
 * Content Types left that list on 24 November 2026: preview36's last layer
 * turned it into the Inspiration board, which the page now opens on, and that
 * banner ("Save videos and links by category — watch YouTube here, open the
 * rest in one click") is true of it.
 */

import type { FluentName } from '../components/FluentIcon';

/*
 * THE TILES' ICONS (23 November 2026). The HTML draws each tile with an emoji,
 * which every computer paints in its own style. The look ships 43 Fluent colour
 * icons (public/icons/fluent), and each tile now names the one nearest its
 * emoji: 🎬 clapper-board, 👥 busts-in-silhouette, 📜 scroll, 🎞️ film-frames,
 * ✅ and 👍 page-facing-up (no tick or thumb is shipped), 📊 bar-chart,
 * 🎭 performing-arts, 📏 straight-ruler, 🧵 thread (Continuity) and
 * sewing-needle (Catalogues), 🏢 office-building, 📁 file-folder, ➕ plus,
 * 📥 inbox-tray, 🚚 delivery-truck, ✂️ scissors, 🔢 card-index-dividers,
 * ⬇️ package, 📖 open-book, 🔖 books, 🎬 movie-camera (Videos), 🧶 yarn,
 * 🛒 shopping-cart, 🧾 receipt, 💬 speech-balloon, 🖼️ framed-picture,
 * 🎨 artist-palette, 🤝 busts-in-silhouette, 🛍️ shopping-bags, 🏷️ money-bag
 * (Sell) and 🔁 t-shirt (Rent). The captions are unchanged.
 */

export interface SectionBanner {
  title: string;
  line: string;
  /** The HTML's three tiles: its caption word for word, and the look's colour icon nearest the HTML's emoji. */
  tiles: readonly (readonly [FluentName, string])[];
}

export const SECTION_BANNERS: Readonly<Record<string, SectionBanner>> = {
  designer: { title: 'Designer House', line: 'Your command centre — projects, team hierarchy, scripts, budgets and proposals in one place.', tiles: [['clapper-board', 'Start a project'], ['busts-in-silhouette', 'Build the team'], ['scroll', 'Attach the script']] },
  projects: { title: 'Projects', line: 'Every film, series and commercial you are dressing, with its looks and approvals.', tiles: [['film-frames', 'Scenes & looks'], ['page-facing-up', 'Approvals'], ['bar-chart', 'Budgets']] },
  characters: { title: 'Characters', line: 'Profiles for every character — measurements, looks and continuity.', tiles: [['performing-arts', 'Character profiles'], ['straight-ruler', 'Measurements'], ['thread', 'Continuity']] },
  houses: { title: 'Production House Directory', line: 'Browse production houses, see their projects, or add your own.', tiles: [['office-building', 'Directory'], ['file-folder', 'Their projects'], ['plus', 'Add manually']] },
  vendors: { title: 'Tailor Network', line: 'Find tailors, see catalogues and send them designs and measurements.', tiles: [['sewing-needle', 'Catalogues'], ['inbox-tray', 'Send requests'], ['delivery-truck', 'Track orders']] },
  patterns: { title: 'Patterns', line: 'Your pattern library with codes you can download and share.', tiles: [['scissors', 'Library'], ['card-index-dividers', 'Codes'], ['package', 'Download']] },
  'dh-articles': { title: 'Articles & knowledge', line: 'Write down how things are done and keep links, brands, videos and glossary in one library.', tiles: [['open-book', 'Knowledge base'], ['books', 'Glossary'], ['movie-camera', 'Videos']] },
  shop: { title: 'Shop', line: 'Source fabrics, trims, embroidery, accessories and costume rentals.', tiles: [['yarn', 'Fabrics'], ['shopping-cart', 'Cart'], ['receipt', 'Purchase orders']] },
  discussion: { title: 'Discussion room', line: 'Group chats with team, director and cast — share images and approve or reject them.', tiles: [['speech-balloon', 'Groups'], ['framed-picture', 'Share images'], ['page-facing-up', 'Approve / reject']] },
  'graphic-designers': { title: 'Freelancers', line: 'Hire graphic designers, stylists, pattern makers and editors — see portfolios and message in-app.', tiles: [['artist-palette', 'Portfolios'], ['speech-balloon', 'Message'], ['busts-in-silhouette', 'Hire']] },
  /* preview36's final `SB.content` (layer 36): ▶ YouTube, ◎ Instagram, ⬆ Upload. */
  content: { title: 'Inspiration board', line: 'Save videos and links by category — watch YouTube here, open the rest in one click.', tiles: [['movie-camera', 'YouTube'], ['framed-picture', 'Instagram'], ['inbox-tray', 'Upload']] },
  marketplace: { title: 'Costume Marketplace', line: 'Buy, sell and rent costumes and materials.', tiles: [['shopping-bags', 'Browse'], ['money-bag', 'Sell'], ['t-shirt', 'Rent']] },
};
