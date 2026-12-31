/**
 * THE TEACHER'S ABOUT US ("CostumeAI Studio 30th november.html": his
 * `aboutOpen` pages, `__HOME`, `__INN` and `__FAQ`; redrawn in his 7 December
 * file with the icons model, the problems strip, the "16 ideas" banner and
 * Services moved onto Innovations) — his words and his colours as data, once,
 * for /about, /about/innovations and /about/us.
 *
 * Every claim here was checked against the app on 8 December 2026 and worded
 * to what it does where his went further (see INNOVATIONS). A quotation he
 * credited to a job title is not drawn as one: nobody said it (see GAPS and
 * CHANGES).
 *
 * Copied from his file by script, then corrected where his words state a
 * number this app cannot stand behind (CLAUDE.md: never render an invented
 * number). Each correction is marked where it is made:
 *   - a count is the app's own: content types from lib/pc.ts, role logins from
 *     lib/roles.ts, research outputs from the research panel's own buttons;
 *   - a saving, a match or a credit price he wrote as an illustration is left
 *     out (he labels those "illustrative" or "sample" himself);
 *   - an FAQ answer about plans, credits, seats or a wallet says what this
 *     app's plans really do (apps/api/src/billing/plans.ts: storage, image
 *     generations, scripts and productions — no seats, no credits, no wallet).
 * No React here, so a spec can import the counts it asserts.
 */
import { MERCH_PRODUCT_TYPES } from './merch-garments';
import { PC_TYPES } from './pc';
import { ROLES as APP_ROLES, ROLE_KEYS } from './roles';

/** How many kinds of work the new-project wizard offers (his "12 content types"; the app has his later sixteen). */
export const CONTENT_TYPE_COUNT = PC_TYPES.length;
/** How many roles sign in to a view of their own (his "8 role logins"; lib/roles.ts). */
export const ROLE_LOGIN_COUNT = ROLE_KEYS.length;
/**
 * What a research answer exports to — the research panel's own buttons
 * (components/ResearchPanel.tsx: research-pdf, research-html, research-doc,
 * research-ppt). His file says three (PDF, Word, images); the app has these four.
 */
export const RESEARCH_OUTPUTS: readonly string[] = ['PDF', 'Web page', 'Word', 'PowerPoint'];

const WORDS_TO_TWENTY = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
/** A small count in words, capitalised when it opens a sentence ("Eight roles"). */
export function countWord(n: number, capital = false): string {
  const word = WORDS_TO_TWENTY[n] ?? String(n);
  return capital ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/** His colours that his templates write inline and his canvases paint with. */
export const ABOUT_COLOUR = {
  ink: '#1a1a1a', paper: '#fbfaf7', muted: '#8a8576', line: '#e4e1d6', cream: '#f4f0e6', vision: '#d8d3c4',
  /* The Home's hook globe (his 7 December blue sky, with icons floating over the land) and the industries globe (his paper). */
  hookGlobe: { s0: '#3b72b8', s1: '#143266', glow: 'rgba(255,214,150,.07)', rim: 'rgba(245,217,160,.55)', grat: 'rgba(255,255,255,.12)', dot: '#ffdf9a', arc: '#f5d9a0', arcDot: '#ffffff', hub: '#ffffff', pulse: '#f5d9a0' },
  hookIcons: { disc: 'rgba(10,24,60,.72)', inkA: '#ffffff', inkB: '#f5d9a0' },
  indGlobe: { s0: '#fdfbf4', s1: '#e6dfca', glow: '', rim: '#1a1a1a', grat: 'rgba(0,0,0,.09)', dot: '#1a1a1a', arc: '#c2410c', arcDot: '#c2410c', hub: '#1a1a1a', pulse: '#c2410c' },
  /* The icons model: the grey of "Today", the ring between hubs, the centre and its halo, the labels, the dashed "next film" ring. */
  dotIdle: '#9a9484', dotRing: 'rgba(20,66,61,.22)', dotLabel: '#14423d', dotSub: '#8a8576', dotHalo: 'rgba(20,66,61,.12)', dotNext: '#b3123f',
  /* The Home's glyph strokes: the craft wall's ink, a move card's white, the growth shapes' green. */
  wallInk: '#2b2a26', white: '#ffffff', growInk: '#14423d',
  /* Pills whose fill is light take dark text (his DARK). */
  darkText: '#1a1a1a', lightText: '#ffffff',
  /* His Consult us card's violet. */
  consult: '#7a3cff',
} as const;

/** The rotating word in "One studio for every look in …". */

export const ABOUT_WORDS: readonly string[] = ["films", "series", "ads", "theatre", "concerts", "weddings"];

/**
 * His sixteen innovations, in the order his file builds them (the two studios
 * first, the star-cast panel and approvals last). His titles, leads and
 * points, each checked against the app on 8 December 2026 and worded to what
 * it does where his went further: a content type is chosen when a project is
 * made; a script is uploaded and the parser divides it; research searches the
 * studio's own books, notes and links (the web when switched on) and exports
 * to the four formats the panel has; a YouTube video's transcript is typed or
 * pasted (YouTube's terms forbid downloading it), with no speakers and no
 * scene boundaries found in it; books are cited by page, not chapter; the
 * customiser's tools are the studio's own; budget lines are per costume;
 * there is no accountant and no fixed approval chain — a look
 * is approved by its designer, director or producer, and every round is kept.
 */
export interface Innovation { id: string; no: string; title: string; colour: string; lead: string; bullets: readonly string[] }
export const INNOVATIONS: readonly Innovation[] = [
  { id: "cs", no: "01", title: "Content Studio", colour: "#b4531f", lead: "Every costume job starts with the content. Start there.", bullets: ["Choose the content type when you make a project: feature, web series, TV ad, concert, wedding and more", "Upload a screenplay as Final Draft, Word (.docx), PDF, Fountain or text, and the parser divides it into scenes", "Scenes, looks and budgets downstream all start from the script you upload"] },
  { id: "ss", no: "02", title: "Scene Studio", colour: "#c2410c", lead: "Every scene, with its characters, looks and continuity.", bullets: ["See each scene with who is in it, where, and on which story day", "Link each character’s costume to the scenes they are in, with reference photos", "Costume changes across scenes on one chart instead of ten chat groups"] },
  { id: "ai", no: "03", title: "AI intelligence & research", colour: "#7a3cff", lead: "Describe a look in a sentence. Get research back, with its sources.", bullets: ["Type or dictate a brief in the research bar", "Attach files, and search your own costume books, notes and links — and the web, when it is switched on", `Export as ${RESEARCH_OUTPUTS.slice(0, -1).join(', ')} or ${RESEARCH_OUTPUTS[RESEARCH_OUTPUTS.length - 1] ?? ''} in one click`] },
  { id: "mb", no: "04", title: "Pinterest mood boards", colour: "#c0152f", lead: "Most of the industry works from Pinterest. So do we.", bullets: ["Add pins from your Pinterest boards, paste or drop a pin’s link, or upload a picture", "Pin a remark on the exact part of the garment — every pin becomes a line of the AI prompt", "Generate the desired look, then keep it on the character’s or the costume’s board, labelled with its scene"] },
  { id: "cu", no: "05", title: "Pin-point look customiser", colour: "#c48a2c", lead: "Pick a tool, click the image, say what should change.", bullets: ["Tools: Colour, Pattern, Fabric, Embroidery, Shape and Note", "Your production’s own palette, one tap per colour", "Fabric words from your production; stitch styles and thread colours for embroidery", "Reach the look in your head, then move on to size charts"] },
  { id: "ms", no: "06", title: "Merchandise design studio", colour: "#2563eb", lead: "Design the merchandise for the film — garment by garment.", bullets: [`Choose from ${countWord(MERCH_PRODUCT_TYPES.length)} product templates, tee to poster`, "Recolour the body and the trims; add a print or embroidery", "Set sizes and quantities per design, for a character or a scene", "Roll up pieces and cost for the whole movie"] },
  { id: "tr", no: "07", title: "Transcription suite", colour: "#0b7285", lead: "Video and audio — turned into editable text.", bullets: ["Upload a video or a recording; it is transcribed with timestamps once automatic transcription is switched on", "Every transcript can be read and edited line by line", "A YouTube video’s transcript, typed or pasted, kept beside its player"] },
  { id: "sp", no: "08", title: "Scene parsing & analytics", colour: "#c2410c", lead: "The whole script, divided the way a costume department thinks.", bullets: ["The parser splits the script into scenes, with their characters, location and time of day", "Read it as a contact sheet, as each character’s script, or as the costume flow", "Every scene prints as a costume sheet"] },
  { id: "yt", no: "09", title: "Transcripts for YouTube links", colour: "#b3123f", lead: "Paste a link. Keep its transcript beside the video.", bullets: ["Works on interviews, short films and reference videos", "The transcript is typed or pasted: YouTube’s terms do not allow downloading a video to transcribe it", "Research can search the transcripts you keep"] },
  { id: "bk", no: "10", title: "Costume-book memory", colour: "#0f8f57", lead: "Your own costume books, searchable by keyword.", bullets: ["Upload the costume books your studio owns", "Ask about a garment, period or technique", "Each passage found is cited by its page, or by its part where a book has no page numbers", "Search your books alongside your notes, links and glossary"] },
  { id: "im", no: "11", title: "Image research pipeline", colour: "#5b3fd0", lead: "Start from a reference. Get the image you mean.", bullets: ["A reference picture, numbered markers with notes, and your own words", "Everything compiles into one precise prompt"] },
  { id: "bd", no: "12", title: "Precision budgeting", colour: "#b45309", lead: "Plan per costume. Watch per scene.", bullets: ["Line items per costume, read by character, by scene or by location", "A live roll-up against the budget, with an over-budget warning while you plan", "Vouchers raised by hand and tagged to a production, a scene or a character", "Shiprocket booking and tracking, and your own couriers with their usual cost", "Orders tracked from draft to delivered", "Inventory: what is on hand, what is running low, and what went to which workshop"] },
  { id: "tm", no: "13", title: "Team management & hierarchy", colour: "#0e7490", lead: "The right person sees, edits and approves the right thing.", bullets: ["A team for each project, with who reports to whom; tailors’ workshops in the Tailor Network", "Members per project, and each cast member linked to the character they play", "Each look shows its review status"] },
  { id: "ct", no: "14", title: "Content types & production houses", colour: "#b4531f", lead: "Every kind of project has its own shape.", bullets: [`${CONTENT_TYPE_COUNT} content types — feature films to weddings — and the setup questions adapt to each`, "Add a production house once and link it to each of its projects", "Its looks go to review, and approvals are counted per production"] },
  { id: "ca", no: "15", title: "Star-cast panel", colour: "#d6336c", lead: "Stop sending look books on WhatsApp. Every actor gets their own panel.", bullets: ["Each cast member logs in and sees their productions, scenes and looks", "Looks arrive per production and per scene, each with its picture", "They leave notes pinned on the look’s picture, sent to the people they choose", "An actor on several productions with the studio sees them all in one place"] },
  { id: "ap", no: "16", title: "Approvals and sign-off", colour: "#0e7490", lead: "From draft to approval, everyone in the loop.", bullets: ["A costume starts as a draft, and its look goes up for review with a picture", "The designer, the director or the producer approves it, and the actor is told", "Notes come back pinned on the picture, and each look shows its status", "The production house accepts or declines the costume proposal, and every round is kept"] },
];

/** "Put together": his closing flow on the Innovations page. */
export const INNOVATION_FLOW: readonly string[] = ['Script', 'Scenes', 'Mood board', 'Look', 'Merch', 'Budget', 'Approve'];

/** How the sixteen ideas connect (his idea map `IM`): each idea and the ideas it feeds. His "time saved" figures are left out; each line says what the app does, as INNOVATIONS does. */
export interface IdeaNode { id: string; title: string; colour: string; icon: string; text: string; feeds: readonly string[] }
export const IDEA_MAP: readonly IdeaNode[] = [
  { id: "cs", title: "Content Studio", colour: "#b4531f", icon: "🎞️", text: "Pick the content type and bring in the script. Everything else starts here.", feeds: ["ss", "ct", "tr", "yt"] },
  { id: "ss", title: "Scene Studio", colour: "#c2410c", icon: "🎬", text: "Scenes with their characters and looks, and the costume changes across them on one chart.", feeds: ["sp", "mb", "bd", "ca"] },
  { id: "ai", title: "AI research", colour: "#7a3cff", icon: "✨", text: "Describe a look in a sentence and get research back, with its sources.", feeds: ["bk", "mb", "im"] },
  { id: "mb", title: "Pinterest boards", colour: "#c0152f", icon: "📌", text: "Add pins from Pinterest, pin remarks on the garment and send them to the AI.", feeds: ["cu", "im"] },
  { id: "cu", title: "Look customiser", colour: "#c48a2c", icon: "🎨", text: "Change colour, pattern, fabric and embroidery by pinning the image.", feeds: ["ms", "im"] },
  { id: "ms", title: "Merch studio", colour: "#2563eb", icon: "👕", text: "Design merchandise garment by garment, with quantities and cost.", feeds: ["bd"] },
  { id: "tr", title: "Transcription", colour: "#0b7285", icon: "🎙️", text: "Video and audio turned into timestamped text; YouTube transcripts kept beside the video.", feeds: ["sp"] },
  { id: "sp", title: "Scene parsing", colour: "#d9480f", icon: "🧩", text: "The script divided the way a costume department thinks.", feeds: ["bd", "im"] },
  { id: "yt", title: "YouTube transcripts", colour: "#b3123f", icon: "▶️", text: "Paste a link and keep the video’s transcript beside it.", feeds: ["tr"] },
  { id: "bk", title: "Costume books", colour: "#0f8f57", icon: "📚", text: "Your own costume books, searchable by keyword.", feeds: ["im"] },
  { id: "im", title: "Image research", colour: "#5b3fd0", icon: "🖼️", text: "A reference picture, markers with notes and your words, composed into one prompt.", feeds: ["cu"] },
  { id: "bd", title: "Budgeting", colour: "#b45309", icon: "🧾", text: "Plan costs per costume and read them by scene, location and character. Vouchers, couriers and inventory included.", feeds: ["tm"] },
  { id: "tm", title: "Team and hierarchy", colour: "#0e7490", icon: "👥", text: "The right person sees, edits and approves the right thing.", feeds: ["ct", "ap"] },
  { id: "ct", title: "Content types", colour: "#8a5a14", icon: "🏷️", text: `${countWord(CONTENT_TYPE_COUNT, true)} kinds of project; the setup questions adapt to each.`, feeds: [] },
  { id: "ca", title: "Star-cast panel", colour: "#d6336c", icon: "📱", text: "Every actor logs in, sees their looks scene by scene, and leaves notes on them.", feeds: [] },
  { id: "ap", title: "Approvals and sign-off", colour: "#0e7490", icon: "✅", text: "Notes and approvals on each look, by its designer, director or producer, with every round kept.", feeds: ["ca", "bd"] },
];

/** "Who we are": the story, in four slides (his `J`). */
export interface StorySlide { no: string; label: string; colour: string; title: string; body: string }
export const STORY: readonly StorySlide[] = [
  { no: "01", label: "The problem", colour: "#c2410c", title: "Costume work lives in scattered chats, sheets and sketchbooks.", body: "Looks, measurements, budgets and approvals sit in different places. Designers lose hours re-finding what they already made." },
  { no: "02", label: "The idea", colour: "#7a3cff", title: "One studio where a look travels from script to screen.", body: "Break a script into scenes and characters, research references with AI, price it, fit it, and get it approved without leaving the workspace." },
  { no: "03", label: "The studio", colour: "#0b7285", title: "Built for the whole costume department, not just one role.", body: `${countWord(ROLE_LOGIN_COUNT, true)} roles — production house to student — each see their own view of the same project.` },
  { no: "04", label: "The network", colour: "#0f8f57", title: "A marketplace and community around the work.", body: "Freelance gigs, shop, marketplace and community connect designers with tailors, crew and buyers." },
];

/** What we believe (his `BEL`), each with his icon and colour. */
export const BELIEFS: readonly { title: string; body: string; icon: string; colour: string }[] = [
  { title: "Looks come from the script", body: "Every garment is traced to a scene and a character, so nothing is made without a reason.", icon: "🎯", colour: "#7a3cff" },
  { title: "Research should not be a chore", body: `Describe a look in a sentence; get references back as ${RESEARCH_OUTPUTS.slice(0, -1).join(', ')} or ${RESEARCH_OUTPUTS[RESEARCH_OUTPUTS.length - 1] ?? ''}.`, icon: "🔎", colour: "#b3123f" },
  { title: "Budgets are part of design", body: "Costs are tracked per costume, and read by scene and character, while you design — not after.", icon: "💰", colour: "#0f8f57" },
  { title: "Everyone sees the same truth", body: "Production house, designer, tailor, cast and director work from one project.", icon: "🤝", colour: "#0b7285" },
];

/** The team (his `TEAM`). Customer success's third line is the care phone, drawn from the platform's settings — never his number. */
export const TEAM: readonly { name: string; role: string; colour: string; owns: readonly string[] }[] = [
  { name: "Mohit", role: "Founder & product", colour: "#7a3cff", owns: ["Product vision", "Costume-industry network", "Roadmap"] },
  { name: "Costume advisory", role: "Senior designers", colour: "#c2410c", owns: ["Real-world workflow review", "Film, OTT and stage", "Quality bar"] },
  { name: "Design", role: "Experience & brand", colour: "#0b7285", owns: ["Interface and interaction", "Design system", "Accessibility"] },
  { name: "Engineering", role: "Platform", colour: "#0f8f57", owns: ["Web app and data", "Performance", "Security"] },
  { name: "AI & research", role: "Intelligence", colour: "#b3123f", owns: ["Prompting and references", "Image research", "Script analysis"] },
  { name: "Community", role: "Partners & creators", colour: "#5b3fd0", owns: ["Designers and tailors", "Student programmes", "Events"] },
  { name: "Merchandise", role: "Production", colour: "#b45309", owns: ["Merch studio", "Vendor network", "Fulfilment"] },
  { name: "Customer success", role: "Support", colour: "#0a6b4a", owns: ["Onboarding", "Consult us requests"] },
];

/** Vision's three horizons (his `HZ`). His progress percentages (72, 45, 18) are not drawn: nothing measures them. */
export const HORIZONS: readonly { tag: string; colour: string; title: string; body: string; points: readonly string[] }[] = [
  { tag: "Now", colour: "#e0eca0", title: "Shipping the studio", body: "Core workspace live; the foundations are in place.", points: ["Role-based workspace and menus", `Costume AI Research with ${RESEARCH_OUTPUTS.slice(0, -1).join(', ')} and ${RESEARCH_OUTPUTS[RESEARCH_OUTPUTS.length - 1] ?? ''} output`, "Budget calculator, merchandise studio and closet", `Content types for ${CONTENT_TYPE_COUNT} formats`] },
  { tag: "Next", colour: "#cfc6f2", title: "One login per role", body: "Each role gets a tailored view of the same project.", points: ["Production house, designer, tailor, freelancer, cast, crew, director, student", "Made to Measure profiles and measurement library", "Moodboards and community spaces"] },
  { tag: "Later", colour: "#fbd0ad", title: "An open costume network", body: "Connect projects, people and production.", points: ["Cross-studio marketplace and gigs", "Search across books and references", "Deeper AI services for scripts and sourcing"] },
];

/**
 * Services (his `SV`): what each covers. On his 7 December file they moved from
 * the overview to Innovations (his `in-svc`). His "(5 credits per image)" is
 * left out: the app counts image generations per plan, not credits.
 */
export const SERVICES: readonly { title: string; icon: string; colour: string; lead: string; points: readonly string[] }[] = [
  { title: "Project workspace", icon: "🎬", colour: "#7a3cff", lead: "Run a whole costume department from one place.", points: ["Scenes, characters and looks linked together", "Designer hierarchy and approvals", "Tailor requests and fitting schedules"] },
  { title: "Costume AI Research", icon: "✨", colour: "#b3123f", lead: "Turn a sentence into references.", points: ["Type or dictate a brief; attach files", "Search your own books, notes and links, and the web when it is switched on", `Output as ${RESEARCH_OUTPUTS.slice(0, -1).join(', ')} or ${RESEARCH_OUTPUTS[RESEARCH_OUTPUTS.length - 1] ?? ''}`] },
  { title: "Budget & sourcing", icon: "🧾", colour: "#0f8f57", lead: "Know the cost while you design.", points: ["Line items per costume, by scene and character", "Live roll-up and payment modes", "Vouchers and vendor tagging"] },
  { title: "Design & merchandise", icon: "🧵", colour: "#c2410c", lead: "From canvas to product.", points: ["Merchandise canvas with prints, embroidery and export", "A closet of reference pieces", "Made to Measure client profiles"] },
  { title: "Content studio", icon: "📝", colour: "#0b7285", lead: "Understand the script.", points: ["Scene studio and scene analysis", "Write your own scenes", "Video and audio transcriptions"] },
  { title: "Marketplace & community", icon: "🤝", colour: "#5b3fd0", lead: "Find work, people and materials.", points: ["Freelance gigs and lead posting", "Shop and marketplace", "Community and student groups"] },
];

/** His Consult us desk (his `CONS`); each opens its own Consult us page (his 10 December file). */
export const CONSULT: readonly { title: string; icon: string; colour: string; href: string }[] = [
  { title: "Design a movie project", icon: "🎞️", colour: "#7a3cff", href: "/consult/design" },
  { title: "Manufacture movie merchandise", icon: "👕", colour: "#c2410c", href: "/consult/merchandise" },
  { title: "Prepare multiple scripts", icon: "📜", colour: "#0b7285", href: "/consult/scripts" },
  { title: "Implement AI services", icon: "🤖", colour: "#b3123f", href: "/consult/ai" },
  { title: "Ask us more", icon: "💬", colour: "#0f8f57", href: "/consult/ask" },
];

/**
 * "Built for every role": the app's own roles (lib/roles.ts), each in his
 * colour for it. His list also names Stylist, which has no login of its own
 * here — a stylist signs in as a Freelancer — so it is not drawn as a role.
 */
const ROLE_COLOUR: Readonly<Record<string, string>> = {"Production House": "#b4531f", "Costume Designer": "#7a3cff", "Tailor": "#0f8f57", "Freelancer": "#2563eb", "Stylist": "#a21caf", "Cast": "#c2255c", "Crew": "#b45309", "Director": "#0e7490", "Student": "#6a2fd0"};
export const ROLE_CHIPS: readonly { label: string; colour: string }[] = APP_ROLES.map((r) => ({ label: r.label, colour: ROLE_COLOUR[r.label] ?? ABOUT_COLOUR.ink }));

/** The content types his marquee runs ("Feature films … Weddings"), all of them kinds the wizard offers. */
export const MARQUEE: readonly string[] = ['Feature films', 'Web series', 'TV commercials', 'OTT originals', 'Music videos', 'Theatre', 'Concerts', 'Events', 'Weddings'];

/** The ten countries of his Home hook: flag code, name, what is made there, and where the globe turns to. */
export interface HookCountry { code: string; name: string; what: string; lon: number; lat: number }
export const HOOK_COUNTRIES: readonly HookCountry[] = [
  { code: "US", name: "United States", what: "Hollywood", lon: -118.2, lat: 34 },
  { code: "GB", name: "United Kingdom", what: "Pinewood and London", lon: -0.5, lat: 51.5 },
  { code: "IN", name: "India", what: "Bollywood and beyond", lon: 72.9, lat: 19.1 },
  { code: "CN", name: "China", what: "Chinese cinema", lon: 121.5, lat: 31.2 },
  { code: "FR", name: "France", what: "Cannes and Paris", lon: 2.35, lat: 48.85 },
  { code: "DE", name: "Germany", what: "Babelsberg", lon: 13.4, lat: 52.5 },
  { code: "JP", name: "Japan", what: "Live action and anime", lon: 139.7, lat: 35.7 },
  { code: "KR", name: "South Korea", what: "K-cinema", lon: 127, lat: 37.5 },
  { code: "BR", name: "Brazil", what: "Brazilian cinema", lon: -46.6, lat: -23.5 },
  { code: "AE", name: "UAE", what: "Gulf productions", lon: 55.3, lat: 25.2 },
];

/** His sixteen film hubs on the industries globe (his `IND`): a pill per hub, its card, and how far its label sits off the point. */
export interface FilmHub { id: string; name: string; city: string; code: string; lon: number; lat: number; colour: string; region: string; about: string; crafts: readonly string[]; dx: number; dy: number }
/* A hub's pill prints its name in white on its colour. His Nollywood green (#0f8f57) was 4.1:1 under white; it is his
   hue darkened only as far as 4.5:1 (#0e8651, the picture tour's recheck, 21 December). Every other hub passes as he drew it. */
export const FILM_HUBS: readonly FilmHub[] = [
  { id: "hol", name: "Hollywood", city: "Los Angeles", code: "US", lon: -118.2, lat: 34, colour: "#8c2c63", region: "USA", about: "The US film and television capital, from studio features to streaming.", crafts: ["Sci-fi and fantasy", "Continuity and supervision", "Large crews"], dx: 0, dy: 0 },
  { id: "bol", name: "Bollywood", city: "Mumbai", code: "IN", lon: 72.9, lat: 19.1, colour: "#c2410c", region: "India", about: "Hindi cinema on a huge scale, rich in period dress and bridal craft.", crafts: ["Period and bridal", "Zardozi and chikankari", "Dance costumes"], dx: -6, dy: -30 },
  { id: "sou", name: "South India", city: "Hyderabad", code: "IN", lon: 78.5, lat: 17.4, colour: "#0b6b60", region: "India", about: "Telugu, Tamil, Kannada and Malayalam cinema, each with its own dress traditions.", crafts: ["Silk and kasavu", "Temple jewellery", "Folk dress"], dx: 44, dy: 24 },
  { id: "nol", name: "Nollywood", city: "Lagos", code: "NG", lon: 3.4, lat: 6.5, colour: "#0e8651", region: "Nigeria", about: "One of the world’s most prolific film industries, quick in turnaround.", crafts: ["Ankara and aso-oke", "Fast turnaround", "Contemporary drama"], dx: 0, dy: 0 },
  { id: "kor", name: "K-cinema", city: "Seoul", code: "KR", lon: 127, lat: 37.5, colour: "#1f3b73", region: "South Korea", about: "Film and drama with a strong, modern visual identity.", crafts: ["Hanbok and period", "Contemporary styling", "Detailed props"], dx: -14, dy: -24 },
  { id: "jpn", name: "Tokyo", city: "Tokyo", code: "JP", lon: 139.7, lat: 35.7, colour: "#b3123f", region: "Japan", about: "Live action, anime and period drama.", crafts: ["Kimono and layers", "Period armour", "Anime adaptation"], dx: 38, dy: 26 },
  { id: "chn", name: "Shanghai", city: "Shanghai", code: "CN", lon: 121.5, lat: 31.2, colour: "#a16207", region: "China", about: "Historical epics and fast-growing contemporary production.", crafts: ["Hanfu and dynasties", "Crowd scenes", "Embroidery"], dx: -34, dy: 14 },
  { id: "uk", name: "London", city: "London", code: "GB", lon: -0.5, lat: 51.5, colour: "#5b3fd0", region: "United Kingdom", about: "Studio base for period drama and big international productions.", crafts: ["Period drama", "Tailoring", "Archive research"], dx: -44, dy: -18 },
  { id: "fra", name: "Paris", city: "Paris", code: "FR", lon: 2.35, lat: 48.85, colour: "#2563eb", region: "France", about: "Cinema, couture and the festival circuit.", crafts: ["Couture", "Historical dress", "Festival looks"], dx: -36, dy: 22 },
  { id: "ger", name: "Berlin", city: "Berlin", code: "DE", lon: 13.4, lat: 52.5, colour: "#0e7490", region: "Germany", about: "Studio production and a strong theatre wardrobe tradition.", crafts: ["Theatre wardrobe", "Period", "Repair and recycling"], dx: 44, dy: -22 },
  { id: "ita", name: "Rome", city: "Rome", code: "IT", lon: 12.5, lat: 41.9, colour: "#15803d", region: "Italy", about: "Historic studios, with deep tailoring and costume workshops.", crafts: ["Tailoring", "Historical epics", "Workshops"], dx: 34, dy: 24 },
  { id: "uae", name: "Dubai", city: "Dubai", code: "AE", lon: 55.3, lat: 25.2, colour: "#b45309", region: "UAE and MENA", about: "A production hub linking South Asia, the Arab world and Europe.", crafts: ["Modest fashion", "Luxury", "Co-productions"], dx: -50, dy: -12 },
  { id: "egy", name: "Cairo", city: "Cairo", code: "EG", lon: 31.2, lat: 30, colour: "#7c3aed", region: "Egypt", about: "The long-running centre of Arabic-language cinema.", crafts: ["Period and folk", "Arabic drama", "Heritage dress"], dx: 0, dy: -6 },
  { id: "bra", name: "São Paulo", city: "São Paulo", code: "BR", lon: -46.6, lat: -23.5, colour: "#0f766e", region: "Brazil", about: "A vivid film and TV culture, from carnival to street style.", crafts: ["Carnival", "Colour and texture", "Telenovela"], dx: 0, dy: 0 },
  { id: "mex", name: "Mexico City", city: "Mexico City", code: "MX", lon: -99.1, lat: 19.4, colour: "#be123c", region: "Mexico", about: "Rich folk dress and a strong film heritage.", crafts: ["Folk dress", "Day of the Dead", "Period"], dx: 0, dy: 0 },
  { id: "aus", name: "Sydney", city: "Sydney", code: "AU", lon: 151.2, lat: -33.9, colour: "#0369a1", region: "Australia", about: "Productions drawn by locations, studios and a strong wardrobe trade.", crafts: ["Outdoor wear", "Fantasy", "Wardrobe departments"], dx: 0, dy: 0 },
];

/** Hubs whose pill colour is light enough to take dark text (his `DARK`). */
export const LIGHT_PILLS: readonly string[] = ["#f2b632", "#ef9f84"];

/** The arcs drawn between hubs (his `ARCS`). */
export const HUB_ARCS: readonly (readonly [string, string])[] = [["bol", "hol"], ["bol", "uk"], ["hol", "uk"], ["bol", "kor"], ["kor", "jpn"], ["uae", "nol"], ["uk", "bra"], ["hol", "mex"], ["bol", "aus"], ["egy", "ita"]];

/** "Built by the makers": the craft wall's roles and tile colours (his `ROLE`, `ACC`). */
export const WALL_ROLES: readonly string[] = ["Costume designer", "Tailor", "Embroiderer", "Pattern cutter", "Dyer", "Milliner", "Stylist", "Supervisor", "Illustrator", "Researcher", "Cobbler", "Student"];
export const WALL_TINTS: readonly string[] = ["#d9c79e", "#cfd8c3", "#e3c5b5", "#c9cfe3", "#e6d79c", "#d6c2d8"];

/** "Three moves to organise a global craft" (his `MV`): number, name, colour, glyph, headline, points. */
export const MOVES: readonly { no: string; name: string; colour: string; glyph: number; head: string; points: readonly string[] }[] = [
  { no: "01", name: "Organise", colour: "#7a3cff", glyph: 0, head: "One home for the craft", points: ["Designer profiles with portfolio pages", "Projects broken into scenes, characters and looks", "Shared libraries of measurements, references and books"] },
  { no: "02", name: "Support", colour: "#c2410c", glyph: 2, head: "Access that does not depend on budget", points: ["Affordable plans for students and independent designers (to be defined)", "Rooms and queries answered by peers", "Gigs and leads posted where designers can see them"] },
  { no: "03", name: "Grow", colour: "#0f8f57", glyph: 5, head: "A network that compounds", points: ["Cross-industry marketplace for fabric and services", "Size Universe and Made to Measure across countries", "Learning with student groups and partner studios"] },
];

/** "Questions we are working through" (his `IDEAS`). A reply is sent to the care team as a message. */
export const OPEN_QUESTIONS: readonly { question: string; body: string; icon: string }[] = [
  { question: "Can costume knowledge travel?", body: "A shared library of references, books and archives that works across industries and languages.", icon: "🧭" },
  { question: "What does a fair price look like?", body: "Rate guides and sample contracts so independent designers know what to ask for.", icon: "⚖️" },
  { question: "How do sizes work across countries?", body: "Size Universe is being built to convert between sizing systems, so a garment made in one country fits in another.", icon: "📏" },
  { question: "Can portfolios follow the person?", body: "One portfolio page that every production house, tailor and client can open and trust.", icon: "🗂️" },
  { question: "Who helps when you are stuck?", body: "Open rooms and query threads where peers and mentors answer, across time zones.", icon: "💬" },
  { question: "How do students get in?", body: "Student groups, affordable access and real projects, so the next generation starts with a network.", icon: "🎓" },
];

/**
 * His 7 December model (`Dots`, `DCAP`, `HUB1`, `HUB2`): costume items
 * scattered today, then gathered round one movie, then round one platform
 * with the film industries about it. An illustration he labels as one; it
 * shows no count. Its tabs, its captions, and the seven nodes of each view,
 * each with its line, its colour and the icon (lib/about-globe.ts
 * `DOT_ICONS`) its items are drawn as.
 *
 * His second caption and four of his node lines are worded to what the app
 * has: an inventory of stock on
 * hand and low stock but no rentals or returns, budget lines kept per
 * costume, no character arcs, and what is kept for the next film is the
 * studio's own (its actors' sizes, its library, its inventory). His third
 * says what the platform lets the industries do, not what they have done.
 */
export const DOT_TABS: readonly string[] = ['Today’s costume world', 'Organised with CostumeAI', 'Growing with CostumeAI'];
export const DOT_CAPTIONS: readonly string[] = [
  'Today’s costume world: buttons, threads, shoes, lights and cameras live in scattered chats, sheets and shops. Nothing is shared and little is found.',
  'Organised with CostumeAI: one movie at the centre, with its scenes, looks, budget, measurements and characters all connected, and the studio’s inventory and measurement library kept for the next project.',
  'Growing with CostumeAI: Hollywood, Bollywood, Kollywood and every other industry can connect to one centre, so the whole craft can be managed on one platform.',
];
export const DOT_NOTE = 'Illustrative model. Each icon stands for a costume item, tool or set piece.';
export interface DotNode { name: string; line: string; colour: string; icon: number }
/** "Organised": round one movie. His last node, the next film, is drawn with a dashed spoke and a dashed ring. */
export const DOT_ORGANISED: readonly DotNode[] = [
  { name: 'Scenes', line: 'break the script down', colour: '#c2410c', icon: 10 },
  { name: 'Looks', line: 'each with its review', colour: '#8c2c63', icon: 12 },
  { name: 'Budgeting', line: 'per costume, by scene', colour: '#0f8f57', icon: 13 },
  { name: 'Inventory', line: 'stock on hand', colour: '#1f3b73', icon: 14 },
  { name: 'Measurement library', line: 'every cast member', colour: '#5b3fd0', icon: 11 },
  { name: 'Characters', line: 'looks, scenes, continuity', colour: '#b45309', icon: 15 },
  { name: 'Future projects', line: 'kept for the next film', colour: '#b3123f', icon: 16 },
];
/** "Growing": round one platform, the film industries about it. */
export const DOT_GROWING: readonly DotNode[] = [
  { name: 'Hollywood', line: 'Los Angeles', colour: '#c2410c', icon: 10 },
  { name: 'Bollywood', line: 'Mumbai', colour: '#8c2c63', icon: 6 },
  { name: 'Kollywood', line: 'Chennai', colour: '#0f8f57', icon: 0 },
  { name: 'Nollywood', line: 'Lagos', colour: '#1f3b73', icon: 17 },
  { name: 'K-cinema', line: 'Seoul', colour: '#5b3fd0', icon: 4 },
  { name: 'European film', line: 'Paris, London, Rome', colour: '#b45309', icon: 1 },
  { name: 'Gulf and Asia', line: 'Dubai, Tokyo', colour: '#b3123f', icon: 5 },
];
/** The words in the centre: "One movie" when organised, "Costume AI" when growing. */
export const DOT_CENTRE: readonly (readonly [string, string])[] = [['One', 'movie'], ['Costume', 'AI']];

/**
 * "The gaps behind every costume call sheet" (his `QT`, Home). He wrote
 * these as quotations credited to job titles ("Director, feature film"); on a
 * public page a quotation credited to a role reads as a real testimonial, and
 * nobody said these. So each is the same statement as the problem the studio
 * is built for — no quotation marks, no credit — with his glyph and the
 * people it is a gap for.
 */
export interface Gap { id: string; text: string; glyph: 'dir' | 'prod' | 'des' | 'act' | 'ad'; forWhom: string }
export const GAPS_EYEBROW = 'The problems we are building for';
export const GAPS_NOTE = 'The problems the studio is built to solve, in our own words. These are not quotations.';
export const GAPS: readonly Gap[] = [
  { id: 'finding-people', text: 'Costume people are found through phone calls and old contacts. There is no place to see who is free and who has done period work.', glyph: 'dir', forWhom: 'For directors' },
  { id: 'continuity', text: 'Continuity falls apart when every look lives in a different chat group.', glyph: 'dir', forWhom: 'For directors' },
  { id: 'real-cost', text: 'What the costumes really cost is found out after the shoot, not scene by scene while there is still time to decide.', glyph: 'prod', forWhom: 'For producers' },
  { id: 'references-rebuilt', text: 'References are rebuilt from scratch on every project. Nothing researched last year is waiting.', glyph: 'des', forWhom: 'For costume designers' },
  { id: 'fitting-sheet', text: 'Actors turn up for fittings without knowing which scene or which day the look is for. A clear sheet would save everyone time.', glyph: 'act', forWhom: 'For actors' },
  { id: 'scattered-research', text: 'References are scattered across books, Pinterest and WhatsApp. Nobody owns the research.', glyph: 'dir', forWhom: 'For directors' },
  { id: 'background-fittings', text: 'A fitting day with dozens of background artists needs a system, not heroics.', glyph: 'ad', forWhom: 'For assistant directors' },
  { id: 'sizes', text: 'Sizes differ in every country. Wrong fits eat the schedule and the budget.', glyph: 'des', forWhom: 'For costume designers' },
  { id: 'first-cut', text: 'Costumes are the first thing to be cut when a budget tightens, because nobody can show what each look costs.', glyph: 'prod', forWhom: 'For producers' },
];

/**
 * "One script in, one connected studio out" (his `QB`, Innovations): his
 * carousel of "what working teams say", quotations credited to job titles
 * ("Costume designer, feature film"). Nobody said them, so each is restated
 * as what the studio is built to change — no quotation marks, no credit —
 * worded to what the app does (a pin becomes a line of the prompt; a costume
 * is estimated as it is planned; a director on the production approves; a
 * tailor request carries the character's measurements), and his figures of
 * time saved ("used to take a week", "in minutes") are left out: nothing has
 * measured them. Each names the part of the studio it is about, in his
 * coloured circle where his credit was.
 */
export interface Change { id: string; text: string; area: string; colour: string }
export const CHANGES_LEAD = 'Scenes, looks, budgets and approvals all start from the same script and stay linked. Here is what it is built to change.';
export const CHANGES_NOTE = 'What the studio is built to change, in our own words. These are not quotations.';
export const CHANGES: readonly Change[] = [
  { id: 'continuity', text: 'No continuity sheet rebuilt three times a film: costumes belong to the script’s characters and scenes, so the script and the looks stay linked.', area: 'Scene Studio', colour: '#7a3cff' },
  { id: 'pins', text: 'Every pin placed on a mood-board picture becomes a line of the prompt, so the whole team works from the same brief.', area: 'Pinterest mood boards', colour: '#b3123f' },
  { id: 'budget', text: 'Each costume is estimated as it is planned, and the budget reads by scene, so nobody finds out in week six that scene nine ate the cloth money.', area: 'Precision budgeting', colour: '#0f8f57' },
  { id: 'one-project', text: 'Fittings, measurements and look approvals live in the same project, not in a WhatsApp thread.', area: 'Team management', colour: '#c2410c' },
  { id: 'approval', text: 'A director on the production sees a look and approves it, and the approval is on record with every round of notes.', area: 'Approvals and sign-off', colour: '#0b7285' },
  { id: 'tailor', text: 'A tailor request carries the costume’s brief with the character’s measurements attached.', area: 'Tailor requests', colour: '#a21caf' },
  { id: 'research', text: 'Research starts from a sentence: passages from your own books, notes and links come back with their sources, ready to export.', area: 'AI intelligence & research', colour: '#2563eb' },
  { id: 'one-script', text: 'One script goes in, and the whole department works from the same scenes, characters and costumes.', area: 'Scene parsing', colour: '#b45309' },
];

/**
 * THE "16 IDEAS" BANNER (his "CostumeAI Studio — 16 Ideas Hero Banner", 7
 * December): a tag per idea, and a stage that plays each idea in turn — a
 * small moving picture, a drawn tile where his photograph was, what it does,
 * a figure and its chips, and a button into the studio.
 *
 * What is his and what is changed:
 *   - the layout, the controls and the moving pictures are his;
 *   - his figures ("6 modules", "4 views per scene", "24/7", "9 roles", "4
 *     content types", "3 sign-offs", the source counts, the ₹ totals, the
 *     actors' measurements) are replaced: a figure is either the app's own
 *     count, read from the module that defines it, or words;
 *   - each idea's sentence, chips and picture say what the app does — no
 *     speaker tags or scene links on a transcript, no transcript fetched from
 *     a YouTube link, no "AI runs through every look", no auto-tagging;
 *   - his Impact view (hours saved per film, admin hours per designer) is
 *     every figure illustrative, so it says that nothing has been measured
 *     yet and draws no number;
 *   - his photographs are not copied: each is a drawn tile, the idea's colour
 *     and icon.
 */
export type BannerTone = 'ok' | 'fit' | 'arch' | 'rev' | 'bad';
export type BannerVisual =
  | { kind: 'lines'; query?: string; rows: readonly { text: string; tag: string; tone?: BannerTone }[] }
  | { kind: 'search'; query: string; sources: readonly string[]; results: readonly { colour: string; text: string; tag: string; tone: BannerTone }[] }
  | { kind: 'board'; items: readonly { shape: 'kurta' | 'dress' | 'sherwani' | 'tee'; colour: string; label: string; pin?: string }[] }
  | { kind: 'garment'; shape: 'kurta' | 'dress' | 'sherwani' | 'tee'; colours: readonly string[]; spots: readonly (readonly [number, number])[]; print?: string; list: readonly string[] }
  | { kind: 'transcript'; steps: readonly string[]; rows: readonly { at: string; text: string }[]; last: string; lastTag: string }
  | { kind: 'tree'; root: string; kids: readonly string[] }
  | { kind: 'swatches'; tiles: readonly { colour: string; tag: string }[] }
  | { kind: 'cast'; people: readonly { initials: string; name: string; billing: string; colour: string; line: string }[] }
  | { kind: 'stamp'; look: string; chain: readonly { role: string; initial: string; done: string }[] };
export interface BannerIdea {
  id: string;
  /** What it does, in one sentence. */
  text: string;
  /** The figure: a count the app defines, or words. */
  stat: { count: number; label: string } | { words: string; label: string };
  chips: readonly string[];
  visual: BannerVisual;
  /** Where "Open …" goes in the app. */
  href: string;
  /** How long the stage holds it, in milliseconds (his `dur`, 5,200 when he gave none). */
  ms: number;
}
/** The stage's two colours (his `SPOT`, `IMPC`), the tags' three and the chips' four (his `HUES`). */
export const BANNER_COLOUR = { spot: '#14285f', impact: '#b3123f', tags: ['#b3123f', '#14285f', '#111111'], chips: ['#b3123f', '#14285f', '#111111', '#b3123f'] } as const;
export const BANNER_LEAD = 'From script to screen, the studio does the slow parts for you — research, transcription, scene breakdown, budgets and approvals — so designers can spend their time designing.';
export const BANNER_HINT = 'The stage plays on its own and pauses when you hover.';
export const BANNER_NOTE = 'Sample names, to show each idea: no figures.';
/** The Content Studio's own parts, and whether each is open yet (lib/studio.ts: Video Analysis opens since 9 December 2026). */
const CONTENT_STUDIO_PARTS: readonly { text: string; ready: boolean }[] = [
  { text: 'Scene Studio', ready: true }, { text: 'Write your own scenes', ready: true }, { text: 'Scene analysis', ready: true },
  { text: 'Scene research', ready: true }, { text: 'Video and audio transcription', ready: true }, { text: 'Video analysis', ready: true },
];
export const BANNER_IDEAS: readonly BannerIdea[] = [
  { id: 'cs', ms: 5200, href: '/content-studio', text: 'Scenes, scripts, research and transcripts in one workspace, not five separate apps.',
    stat: { count: CONTENT_STUDIO_PARTS.filter((x) => x.ready).length, label: 'parts open under one roof' }, chips: ['scenes', 'scripts', 'research', 'transcripts'],
    visual: { kind: 'lines', rows: CONTENT_STUDIO_PARTS.map((x) => ({ text: x.text, tag: x.ready ? 'ready' : 'coming soon', tone: x.ready ? 'ok' : 'arch' })) } },
  { id: 'ss', ms: 5200, href: '/scene', text: 'Upload a screenplay and the parser lays out a card for every scene, with its characters, location and time of day.',
    stat: { words: 'By rule', label: 'scenes and speaking cast, never guessed' }, chips: ['cast', 'look', 'mood', 'cost'],
    visual: { kind: 'lines', rows: [{ text: 'INT. HAVELI · NIGHT', tag: 'Priya · bridal red' }, { text: 'EXT. GHAT · DAWN', tag: 'Raghav · cotton kurta' }, { text: 'INT. MEHENDI · DAY', tag: 'Ensemble' }, { text: 'EXT. ROOFTOP · DUSK', tag: 'Meera · denim jacket' }] } },
  { id: 'ai', ms: 7400, href: '/research', text: 'Type or dictate a question. The research bar searches your own books, notes and links, and the web when it is switched on, and shows each source.',
    stat: { count: RESEARCH_OUTPUTS.length, label: 'ways to export every answer' }, chips: RESEARCH_OUTPUTS,
    visual: { kind: 'search', query: '1940s Punjabi bridal, monsoon wedding', sources: ['Books', 'Notes', 'Links', 'Glossary'],
      results: [{ colour: '#8b2e2e', text: 'Phulkari dupatta, madder red', tag: 'book', tone: 'ok' }, { colour: '#c9a24b', text: 'Zari borders, matte gold', tag: 'note', tone: 'fit' }, { colour: '#5b3a29', text: 'Raw silk lehenga, umber', tag: 'link', tone: 'rev' }] } },
  { id: 'mb', ms: 5200, href: '/moodboards', text: 'Add pins from Pinterest or upload a picture, pin remarks on garment parts, and every pin becomes a line of the prompt.',
    stat: { words: 'Pin → Prompt', label: 'every pin is a line of the AI prompt' }, chips: ['Pinterest', 'upload', 'pins'],
    visual: { kind: 'board', items: [{ shape: 'dress', colour: '#b34a5a', label: 'wine' }, { shape: 'kurta', colour: '#c9a24b', label: 'gold', pin: 'Cut sleeve' }, { shape: 'sherwani', colour: '#5e6b5a', label: 'moss', pin: 'Zari edge' }] } },
  { id: 'cu', ms: 5200, href: '/moodboards', text: 'Pin a garment part, say what should change, then apply: the picture is redrawn as a new version, the rest kept.',
    stat: { words: 'Pin · Say · Apply', label: 'one part changed, the rest kept' }, chips: ['sleeve', 'neckline', 'hem'],
    visual: { kind: 'garment', shape: 'kurta', colours: ['#c2851f', '#8b2e2e', '#2f4a3a', '#3b3f6b'], spots: [[17, 52], [60, 20], [60, 138]], list: ['Sleeve: shorter', 'Neckline: deeper', 'Hem: zari border'] } },
  { id: 'ms', ms: 5200, href: '/merchandise', text: 'Turn a film’s look into tees, posters and mugs: recolour, add a print or embroidery, and export a product sheet.',
    stat: { count: MERCH_PRODUCT_TYPES.length, label: 'product templates, tee to poster' }, chips: ['tee', 'poster', 'mug'],
    visual: { kind: 'garment', shape: 'tee', print: 'LOOK 07', colours: ['#2563eb', '#111827', '#be123c', '#0f8a5f'], spots: [], list: ['Print: from a mood board', 'Colour: body and trims', 'Export: PNG and product sheet'] } },
  { id: 'tr', ms: 7400, href: '/transcription', text: 'Upload a video or a recording and it comes back as text with timestamps, once automatic transcription is switched on for the studio.',
    stat: { words: 'Timestamped', label: 'text from video and audio' }, chips: ['video', 'audio', 'YouTube'],
    visual: { kind: 'transcript', steps: ['Upload', 'Speech → text', 'Timestamps', 'Saved'], rows: [{ at: '00:12', text: '“Red bandhani for the sangeet”' }, { at: '00:19', text: '“Keep it earthy, no sequins”' }], last: '↳ Saved with its timestamps, ready to read and edit', lastTag: 'saved' } },
  { id: 'sp', ms: 5200, href: '/scene', text: 'The parser divides the script into scenes with their characters, location and time of day; then read it by scene, by character or as the costume flow.',
    stat: { words: 'By rule', label: 'one script, read in every view' }, chips: ['characters', 'locations', 'time of day', 'costume changes'],
    visual: { kind: 'lines', rows: [{ text: 'Contact sheet', tag: 'every scene', tone: 'rev' }, { text: 'Character scripts', tag: 'each character', tone: 'rev' }, { text: 'Costume flow', tag: 'changes by scene', tone: 'rev' }, { text: 'Costume workspace', tag: 'each costume', tone: 'rev' }] } },
  { id: 'yt', ms: 5200, href: '/transcription', text: 'Paste a YouTube link and keep the video’s transcript beside its player, typed or pasted: YouTube’s terms do not allow downloading it.',
    stat: { words: 'Link + text', label: 'the video and its transcript side by side' }, chips: ['player', 'transcript', 'research'],
    visual: { kind: 'lines', query: 'youtube.com/watch?v=…', rows: [{ text: '00:42  “Wear the old brocade”', tag: 'typed' }, { text: '01:15  “Not red, maroon”', tag: 'typed' }, { text: '02:03  “Add a dupatta”', tag: 'pasted' }] } },
  { id: 'bk', ms: 7400, href: '/research', text: 'Upload the costume books your studio owns, ask about a garment, period or technique, and each passage found is cited by its page, or its part.',
    stat: { words: 'Your shelf', label: 'search your own costume books by' }, chips: ['garment', 'period', 'technique'],
    visual: { kind: 'search', query: 'red bridal lehenga', sources: ['Your books', 'Passages', 'Pages'],
      results: [{ colour: '#a3342f', text: 'Costume history', tag: 'page cited', tone: 'ok' }, { colour: '#c2410c', text: 'Textile traditions', tag: 'page cited', tone: 'ok' }, { colour: '#8d5a4b', text: 'Period tailoring', tag: 'page cited', tone: 'ok' }] } },
  { id: 'im', ms: 5200, href: '/image-workspace', text: 'Start from a reference picture, drop numbered markers with notes, add your words, and they are composed into one prompt.',
    stat: { words: 'One prompt', label: 'composed from markers, notes and words' }, chips: ['reference', 'markers', 'notes'],
    visual: { kind: 'swatches', tiles: [
      { colour: '#b9a37e', tag: '1 · collar' }, { colour: '#8d5a4b', tag: '2 · sleeve' }, { colour: '#d6b98c', tag: '3 · zari' }, { colour: '#a3342f', tag: '4 · hem' },
      { colour: '#5e6b5a', tag: '5 · colour' }, { colour: '#c9b9a0', tag: '6 · drape' }, { colour: '#7d8fa3', tag: '7 · fabric' }, { colour: '#e0a95a', tag: '8 · trim' }] } },
  { id: 'bd', ms: 5200, href: '/budget', text: 'Line items per costume that roll up as you plan, read by character, scene or location, with vouchers and payment modes.',
    stat: { words: 'Live roll-up', label: 'the budget read by' }, chips: ['costume', 'character', 'scene', 'location'],
    visual: { kind: 'lines', rows: [{ text: 'Costume line items', tag: 'live', tone: 'ok' }, { text: 'By character', tag: 'view', tone: 'rev' }, { text: 'By scene', tag: 'view', tone: 'rev' }, { text: 'By location', tag: 'view', tone: 'rev' }, { text: 'Over budget', tag: 'warning', tone: 'bad' }] } },
  { id: 'tm', ms: 5200, href: '/designer/hierarchy', text: 'Everyone on a project has a role, from designer and assistant to director, cast and crew, and a team list says who reports to whom.',
    stat: { count: ROLE_LOGIN_COUNT, label: 'roles, each with its own login' }, chips: ['designer', 'tailor', 'freelancer', 'director'],
    visual: { kind: 'tree', root: 'Costume designer', kids: ['Assistants', 'Wardrobe crew', 'Workshops', 'Cast'] } },
  { id: 'ct', ms: 5200, href: '/content', text: 'Feature, OTT, ad film or music video: pick the kind of work when the project is made, and link its production house once.',
    stat: { count: CONTENT_TYPE_COUNT, label: 'content types, one studio' }, chips: PC_TYPES.slice(0, 4).map((t) => t.label),
    visual: { kind: 'tree', root: 'Production house', kids: PC_TYPES.slice(0, 4).map((t) => t.label) } },
  { id: 'ca', ms: 5200, href: '/portal/cast', text: 'Each actor signs in to their productions, sees their looks scene by scene, and leaves notes pinned on the picture.',
    stat: { words: 'One sign-in', label: 'every production with the studio' }, chips: ['productions', 'scenes', 'looks', 'notes'],
    visual: { kind: 'cast', people: [
      { initials: 'PS', name: 'Priya S.', billing: 'Lead', colour: '#c2410c', line: 'looks · notes' }, { initials: 'RK', name: 'Raghav K.', billing: 'Lead', colour: '#2563eb', line: 'looks · notes' },
      { initials: 'MD', name: 'Meera D.', billing: 'Supporting', colour: '#0f8a5f', line: 'looks · notes' }, { initials: 'AJ', name: 'Aarav J.', billing: 'Cameo', colour: '#14285f', line: 'looks · notes' }] } },
  { id: 'ap', ms: 6400, href: '/portal/reviews', text: 'Put a look up for review, see who sent notes and who approved, and keep every round on record.',
    stat: { words: 'On record', label: 'every round of notes and approval kept' }, chips: ['designer', 'director', 'producer'],
    visual: { kind: 'stamp', look: 'Look 07 · Sangeet', chain: [{ role: 'Designer', initial: 'D', done: 'Notes ✓' }, { role: 'Director', initial: 'D', done: 'Notes ✓' }, { role: 'Producer', initial: 'P', done: 'Approved ✓' }] } },
];
/** His Impact view's two modes and the stages he measured hours for: here, what would be measured, and that nothing has been yet. */
export const IMPACT_MODES: readonly { key: 'film' | 'designer'; label: string; title: string; rows: readonly string[] }[] = [
  { key: 'film', label: 'Per movie', title: 'Hours of team effort saved per film', rows: ['Research', 'Transcription', 'Scene breakdown', 'Budgeting', 'Approvals'] },
  { key: 'designer', label: 'One designer, many projects', title: 'Admin hours handed back every week', rows: ['A designer’s week without the studio', 'A designer’s week with the studio'] },
];
export const IMPACT_EMPTY = 'Not measured yet. These figures will come from productions that use the studio, measured, not estimated: until then no number is shown.';

/**
 * The FAQ's six themes (his `__FAQ` `T`): his titles, colours and questions.
 * An answer is his word for word where it is true of this app. Where his
 * answer describes something this app does not have — a free Starter plan
 * with seats and credits, a wallet, a Lookbook, an archive export — the
 * question is answered with what the app does have, or left out when there is
 * nothing to say. `phone` marks the answer that quotes the care phone, drawn
 * at render time from the platform's settings.
 */
export interface FaqTheme { title: string; lead: string; colour: string; questions: readonly { q: string; a: string; phone?: true }[] }
export const FAQ: readonly FaqTheme[] = [
  { title: 'Getting started', lead: 'Who it is for, which formats it covers, and how you sign in with the right role.', colour: '#1b3a5c', questions: [
    { q: 'Who is Costume AI Studio for?', a: 'Production houses, costume designers, tailors, freelancers, cast, crew, directors and students. Each role gets its own sign-in and its own view of the studio.' },
    { q: 'Does it work for more than films?', a: 'Yes. Feature films, web series, TV commercials, OTT, music videos, theatre, concerts, events and weddings are all supported content types.' },
    /* His answer names a free Starter plan with 1 seat, 20 credits and 2 projects; the app's plans are Plus, Gold and Platinum, after a trial. */
    { q: 'Is there a free plan?', a: 'Every new studio starts on a trial, before any payment. Plans & pricing lists each plan, what it includes and its price.' },
    { q: 'Do I need to install anything?', a: 'No. Costume AI Studio runs in your browser, so a laptop, tablet or phone works.' },
  ] },
  { title: 'Research & AI images', lead: 'What the research does, how AI images are counted, and what you can export.', colour: '#b3123f', questions: [
    /* His three outputs were PDF, Word and images; the research panel exports these four. */
    { q: 'What can the AI research do?', a: `Describe a look in a sentence. It returns research with its sources, which you can export as ${RESEARCH_OUTPUTS.slice(0, -1).join(', ')} or ${RESEARCH_OUTPUTS[RESEARCH_OUTPUTS.length - 1] ?? ''}.` },
    /* His answer prices an image at 5 credits; the app has no credits — a plan includes a number of image generations a month. */
    { q: 'How do image credits work?', a: 'There are no credits to buy. Each plan includes a number of AI image generations a month, shown on Plans & pricing.' },
    /* A YouTube transcript is kept beside the player, typed or pasted: YouTube's terms do not allow downloading the video (apps/api/src/routes/transcription.ts). */
    { q: 'Can I use a YouTube link or a script?', a: 'Yes. Paste a YouTube link in Video transcription and keep its transcript, typed or pasted, beside the player; or upload a script to Scene Studio and the parser divides it into scenes and characters.' },
    /* Some Library folders are kept in the browser (app/library/page.tsx), so the answer says where things appear, not that all of it is stored. */
    { q: 'Who owns what I generate?', a: 'The images you generate and the material you save appear in your Library, in its folders.' },
  ] },
  { title: 'Closet & looks', lead: 'Your own garments, planned by day or occasion, and composed into a Lookbook.', colour: '#7a3cff', questions: [
    { q: 'What is the Closet?', a: 'The garments you keep for your work, each with a photo or a drawing, sorted by the same categories as Design Studio, with search and a CSV export.' },
    { q: 'How do I plan a look for a day or an occasion?', a: 'Select garments in the Wardrobe and push them to a weekday or an occasion on the work canvas, or drag them there.' },
    { q: 'What is the Lookbook?', a: 'Every look you save from the workspace is kept there with its garments, mood and notes. Open one again to keep refining it.' },
  ] },
  { title: 'Team, roles & sharing', lead: 'Who can do what, and how a plan is counted.', colour: '#0f8f57', questions: [
    /* Owners and Admins both manage billing and members (apps/api/src/routes/plans.ts, org-console.ts); read-only is enforced route by route, so it is not promised here. */
    { q: 'Which roles are there?', a: 'Owner, Admin, Designer, Viewer and Guest. Owners and Admins manage billing and members; Designers create looks, boards and budgets.' },
    /* His answer counts seats per plan; the app's plans set storage, image generations, scripts and productions, not seats. */
    { q: 'How are team seats charged?', a: 'Plans are not charged per seat. Each plan sets the storage, image generations, scripts and productions it includes, shown on Plans & pricing.' },
  ] },
  { title: 'Plans & storage', lead: 'Monthly plans, what each includes, and the tax on them.', colour: '#c2410c', questions: [
    { q: 'How much space do I get?', a: 'Space depends on the plan, shown on Plans & pricing, and you can move to a larger plan when you need more.' },
    { q: 'Are prices inclusive of tax?', a: 'Prices are shown before GST (18%). The invoice carries the tax line and your GSTIN if you add it.' },
  ] },
  { title: 'Support, privacy & custom work', lead: 'Where to reach us, and building something bespoke.', colour: '#0b7285', questions: [
    { q: 'How do I get in touch?', a: '', phone: true },
    { q: 'Can you build something custom for my project?', a: 'Write to the team from Customer care. We help design a movie project, manufacture merchandise, prepare multiple scripts and implement AI services.' },
  ] },
];

/** The answer that quotes the care phone, from the platform's settings — never his number. */
export function getInTouch(phone: string | null): string {
  return phone === null
    ? 'Write to the team or book a call from Customer care, or open the assistant at the bottom right.'
    : `Call or WhatsApp ${phone}, write to the team or book a call from Customer care, or open the assistant at the bottom right.`;
}

/** WhatsApp for a phone number as stored (`+91 22 4000 1234` → wa.me/912240001234). */
export function whatsAppHref(phone: string): string {
  return `https://wa.me/${phone.replace(/[^0-9]/g, '')}`;
}

/** His About sub-nav, as addresses: the two pages of their own and the overview's sections. */
export const ABOUT_NAV: readonly { key: string; label: string; href: string }[] = [
  { key: 'home', label: 'Home', href: '/about' },
  { key: 'inn', label: 'Innovations', href: '/about/innovations' },
  { key: 'who', label: 'Who we are', href: '/about/us#who' },
  { key: 'team', label: 'Team', href: '/about/us#team' },
  { key: 'vision', label: 'Vision', href: '/about/us#vision' },
  // His 7 December About nav: Demo Studio in the place of Services.
  { key: 'demo', label: 'Demo Studio', href: '/about/demo' },
  { key: 'faq', label: 'FAQ', href: '/about/us#faq' },
  { key: 'contact', label: 'Contact us', href: '/about/us#contact' },
];

/**
 * The colours his Innovations visuals paint with (his `VIZ`): the research
 * cards, the scene-lens chips, the image tiles, the org chart, the
 * customiser's swatches (his named presets are not drawn: the studio uses the
 * production's own palette), and the merchandise tee's four looks.
 */
export const VIZ_COLOUR = {
  researchCards: ['#7a3cff', '#c2410c', '#0f8f57'],
  bookRows: ['#0f8f57', '#7a3cff', '#c2410c'],
  lenses: {
    Characters: ['#7a3cff', '#c2410c', '#0f8f57', '#0b7285', '#b3123f'],
    Locations: ['#b45309', '#5b3fd0', '#0f8f57', '#2563eb', '#c2255c'],
    Days: ['#0e7490', '#c2410c', '#7a3cff', '#0f8f57', '#b3123f'],
  },
  tiles: [['#efe1f7', '#b896dc'], ['#f6e3c9', '#d9a35e'], ['#cfeee3', '#4fa58a'], ['#f4cfd6', '#c0546b'], ['#e0eca0', '#9ab13a'], ['#cfe3f6', '#5b8fc4']],
  org: [['Production house', '#b4531f'], ['Costume designer', '#7a3cff'], ['Assistant designers', '#2563eb'], ['Tailors', '#0f8f57'], ['Wardrobe crew', '#b45309']],
  orgLine: '#c9c3b0', planned: '#d9d3c0', actual: '#b45309', over: '#c0152f',
  swatches: ['#fffdf8', '#1c2b4a', '#6b7a5e', '#8a5a1a', '#d8c4a4', '#8a1c2b', '#1f4274', '#e8b84a', '#3a2d1e', '#9c7a52', '#c9a97a', '#262c3a'],
  tee: [['#7a3cff', '#e0eca0', '#fbd0ad'], ['#c2410c', '#1a1a1a', '#e8b84a'], ['#0f8f57', '#ffffff', '#1a1a1a'], ['#1f4274', '#e8b84a', '#ffffff']],
  teeOff: '#e4e1d6', patch: '#c48a2c', ink: '#1a1a1a', white: '#ffffff',
} as const;

/** The scene-lens sample: which of five names each of 24 sample scenes falls under, per lens (his `D`). Names only — his counts are not drawn. */
export const LENS_SAMPLE: Readonly<Record<'Characters' | 'Locations' | 'Days', { names: readonly string[]; scenes: readonly number[] }>> = {
  Characters: { names: ['Raj', 'Meera', 'Dadi', 'Tailor', 'Villain'], scenes: [0, 1, 0, 2, 0, 1, 3, 0, 1, 4, 0, 2, 1, 0, 3, 1, 0, 4, 2, 0, 1, 3, 0, 1] },
  Locations: { names: ['Tailor shop', 'Wedding hall', 'Haveli', 'Street', 'Studio'], scenes: [0, 0, 1, 1, 2, 0, 0, 3, 1, 2, 0, 4, 1, 0, 2, 0, 3, 1, 0, 2, 4, 1, 0, 1] },
  Days: { names: ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5'], scenes: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4] },
};

/** The three floating cards of his overview hero: where each sits, its gradient, its tilt and its picture. */
export const HERO_FLOATS: readonly { style: Readonly<Record<string, string>>; icon: string }[] = [
  { style: { right: '210px', top: '10px', width: '150px', height: '190px', background: 'linear-gradient(150deg,#cfc6f2,#8d79e8)', '--sv-r': '-6deg' }, icon: '👗' },
  { style: { right: '20px', top: '60px', width: '170px', height: '150px', background: 'linear-gradient(150deg,#fbd0ad,#e98a4f)', '--sv-r': '5deg', animationDelay: '-2s' }, icon: '🎬' },
  { style: { right: '150px', top: '210px', width: '140px', height: '120px', background: 'linear-gradient(150deg,#bfe6d8,#4fa58a)', '--sv-r': '3deg', animationDelay: '-4s' }, icon: '🧵' },
];
