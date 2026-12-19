/**
 * DEMO STUDIO — sir's 7 December About us page "Watch the whole studio work,
 * demo by demo" (his `window.__DEMO`: his `G` modules, his `SB` side menus and
 * his `D(...)` demos), with every word checked against the app.
 *
 * His file draws 44 demos in 11 modules. Each keeps his module, his tab and
 * his title. His sentences said a great deal the app does not do (a model
 * reading the story, for one), so each demo's text and steps were checked
 * against the code on 8 December 2026 and reworded to the smallest true
 * sentence. His Leads, Wish list and MOU were built on 9 December (0185–0187)
 * and say his own words; his "MOU with AI" is named "MOU drafter", because
 * templates in code draft it and no model does:
 *
 *   - `built` and `partly`: the feature is there; the words say only what it
 *     does, and the demo has a drawn stage (components/about/demo/stages*.tsx)
 *     and an "Open" link to the page that does it;
 *   - `soon`: the feature is not built. The demo stays in its module, says
 *     "Coming soon" with one honest line, and draws no stage.
 *
 * The parser, never a model, finds scenes, scene numbers and speaking
 * characters; unit/demo-studio.test.ts scans every string here with the
 * no-model-claims patterns, as unit/about-copy.test.ts scans lib/about.ts.
 */
import type { StudioIconName } from './studio-icons';

export type DemoGroupKey = 'my' | 'ss' | 'ds' | 'cs' | 'op' | 'cp' | 'sh' | 'co' | 'gg' | 'ai' | 'pp';

export interface DemoGroup {
  key: DemoGroupKey;
  /** His module name. */
  name: string;
  colour: string;
  icon: StudioIconName;
  /** The drawn side menu on the stage: his `SB`, less the items the app has not built. */
  side: readonly string[];
}

export interface DemoStep { title: string; line: string }
export interface DemoLink { href: string; label: string }

interface DemoBase {
  /** Identity: `data-demo`, and the stage registry's key. */
  id: string;
  group: DemoGroupKey;
  /** His tab label in the module's row. */
  tab: string;
  /** His title. */
  title: string;
  text: string;
  /** Where it lives in the studio. */
  where: string;
}

export interface StagedDemo extends DemoBase {
  status: 'built' | 'partly';
  /** The side-menu item lit on the stage. */
  side: string;
  steps: readonly DemoStep[];
  /** The page that does it. */
  open: DemoLink;
}

export interface SoonDemo extends DemoBase {
  status: 'soon';
  /** The nearest page that is built today, if one is near enough to help. */
  near: DemoLink | null;
}

export type Demo = StagedDemo | SoonDemo;

/** His `G`, in his order, with his colours and icons (his `coin` and `doc` are drawn as this set's `calc` and `notepad`). */
export const DEMO_GROUPS = [
  { key: 'my', name: 'My Space', colour: '#7a3cff', icon: 'layers', side: ['Projects', 'Plan a collection for movie', 'Designer House', 'Scene Studio', 'Discussion room', 'Characters', 'Tailor Requests', 'Video transcription', 'Sizes & Measurements', 'Budgeting', 'Inventory'] },
  /* His Scene Studio menu named parts it does not have ("Reference garments", "Design by scene"); these are its own views. */
  { key: 'ss', name: 'Scene Studio', colour: '#b4271f', icon: 'film', side: ['Upload script', 'Contact sheet', 'Character scripts', 'Costume flow', 'Costume workspace', 'Design requests', 'Budget'] },
  { key: 'ds', name: 'Design Studio', colour: '#c2410c', icon: 'pen', side: ['Design customizations and styling', 'Pinterest mood board', 'Measurements library', 'Made to measure', 'Tech pack creator', 'My Canvas', 'Movie Merchandise', 'Mood board', 'Design Mapping'] },
  /* His order: Video Analysis after Scene Research (built 9 December 2026; it was Coming soon and left out until then). */
  { key: 'cs', name: 'Content Studio', colour: '#b4531f', icon: 'file', side: ['Content types', 'Scene Research', 'Video Analysis', 'Scene Analysis', 'Write Your Own Scenes', 'Audio transcriptions'] },
  { key: 'op', name: 'Operations', colour: '#0b7285', icon: 'calc', side: ['Billing', 'Vouchers', 'Purchase invoices', 'Tax invoices', 'Inventory', 'Courier Partners', 'Reports', 'Production House Directory', 'Clients', 'Vendors'] },
  { key: 'cp', name: 'Components', colour: '#b3123f', icon: 'shirt', side: ['Types of garments', 'Types of embroideries', 'Types of prints', 'Accessories', 'Types of fabrics', 'Footwear & headwear', 'Jewellery & ornaments', 'Colours & dyes'] },
  { key: 'sh', name: 'Shop and Marketplace', colour: '#0f8f57', icon: 'cart', side: ['Instagram sellers', 'Brands', 'Browse', 'Sell', 'Rent'] },
  { key: 'co', name: 'Community', colour: '#2563eb', icon: 'users', side: ['Discussion room', 'Moodboards', 'Designer directory', 'Size Universe'] },
  { key: 'gg', name: 'Freelance gigs', colour: '#a21caf', icon: 'send', side: ['Find work', 'Leads', 'Hire talent', 'My gigs', 'Post a requirement', 'Offer your services', 'Wish list'] },
  { key: 'ai', name: 'Costume AI research', colour: '#b3123f', icon: 'spark', side: ['Costume AI research', 'Image output', 'Library', 'Closet', 'Articles & knowledge'] },
  /* His team inbox is not built. His "MOU with AI" is the MOU drafter: templates, not a model, draft it. */
  { key: 'pp', name: 'Notepad and proposals', colour: '#0e7490', icon: 'notepad', side: ['Notepad', 'Send proposal', 'Proposal templates', 'MOU drafter'] },
] as const satisfies readonly DemoGroup[];

const step = (title: string, line: string): DemoStep => ({ title, line });

/* His three Components demos share one set of steps (his `COMP`). */
const COMPONENT_STEPS: readonly DemoStep[] = [
  step('The catalogue', 'Every type by name, with the pictures your studio adds and their captions.'),
  step('Pick one', 'Choose a type to see your studio’s pictures of it, and who saved it.'),
  step('Save it', 'Save a type or a picture for a production, a scene or a character.'),
  step('Put it on a mood board', 'Pin a saved picture to a production’s mood board.'),
];

/* Kept literal so the stage registry's keys are checked against the ids (`StagedDemoId`); read through `DEMOS`. */
const DEMO_LIST = [
  /* ---- My Space ---- */
  {
    id: 'my-projects', group: 'my', tab: 'Projects', title: 'Projects', status: 'partly', side: 'Projects', where: 'My Space → Projects',
    text: 'All your films, series and ads in one list. Open one and its scenes, cast, looks and budget are in its tabs.',
    steps: [
      step('Every project at a glance', 'Films, series and ads you are dressing, with their status, scenes and characters.'),
      step('Open a project', 'Scenes, characters, looks and budget live inside it.'),
      step('Scenes and looks, linked', 'In Scene Studio’s Costume flow, each scene shows its speaking characters and the costume each wears.'),
      step('Team and approvals', 'Designer, director and producer review each look and see one status.'),
      step('Budget adds up', 'Priced costumes add up per character against the wardrobe target.'),
    ],
    open: { href: '/projects', label: 'Projects' },
  },
  {
    id: 'my-plan', group: 'my', tab: 'Plan a collection for movie', title: 'Plan a collection for movie', status: 'partly', side: 'Plan a collection for movie', where: 'My Space → Plan a collection for movie',
    text: 'Pick a production. Its scenes and characters come in from Scene Studio; plan each character’s looks against a budget you set.',
    steps: [
      step('Name the project', 'Type a title in New project, then upload its script in Scene Studio.'),
      step('Pick the content type', 'Feature, series, commercial, theatre, concert, wedding and more.'),
      step('Scenes and characters found', 'The parser finds the script’s scenes and speaking characters, and the plan counts them.'),
      step('Looks planned per character', 'Plan each character’s looks by hand: name, scenes, garments, cost and status.'),
      step('Budget against the plan', 'Set a budget; each look’s cost adds up to planned and left.'),
    ],
    open: { href: '/collection-plan', label: 'Plan a collection' },
  },
  {
    id: 'my-video', group: 'my', tab: 'Video transcription', title: 'Video transcription', status: 'partly', side: 'Video transcription', where: 'My Space → Video transcription',
    text: 'Upload a video and a speech service writes it out in timed lines; a YouTube link plays beside a transcript you paste or type.',
    steps: [
      step('Add a video', 'Upload a clip, or paste a YouTube link to play beside its transcript.'),
      step('Transcribed with timestamps', 'An uploaded video is written out line by line, each with its time.'),
      step('Edit the lines', 'Correct any line, or add one at the player’s time.'),
      step('Filed and printed', 'Transcripts are kept in folders and print as a PDF.'),
    ],
    open: { href: '/transcription', label: 'Video transcription' },
  },
  {
    id: 'my-characters', group: 'my', tab: 'Characters', title: 'Characters', status: 'partly', side: 'Characters', where: 'My Space → Characters',
    text: 'Every speaking character in the script, with their costumes across scenes, and a question where one costume runs across story days.',
    steps: [
      step('Characters from the script', 'The parser lists everyone who speaks; cast and notes are added after.'),
      step('Describe the person', 'Age, gender, a casting note, a bio and tags.'),
      step('Looks across the story', 'Their costumes in one strip, each with the scenes it is worn in.'),
      step('Continuity questions', 'Where one costume runs across story days, the studio asks whether it should change.'),
    ],
    open: { href: '/characters', label: 'Characters' },
  },
  {
    id: 'my-sizes', group: 'my', tab: 'Size universe', title: 'Size universe', status: 'partly', side: 'Sizes & Measurements', where: 'Design Studio → Measurements library',
    text: 'Every character’s and actor’s measurements in one library, with a size read off the studio’s chart in Indian, EU, UK and US names.',
    steps: [
      step('One measurement language', 'Every point on the body is named the same way.'),
      step('Sizes side by side', 'Indian, EU, UK and US size names in one table, on a chart you can edit.'),
      step('Fit by character', 'Open a character or actor and their measurements and size are there.'),
      step('A sheet for the tailor', 'Export the measurement sheet as a PDF, or share the size profile with a tailor.'),
    ],
    open: { href: '/designer/measurements', label: 'Measurements library' },
  },

  /* ---- Scene Studio ---- */
  {
    id: 'ss-script', group: 'ss', tab: 'Script to scenes', title: 'Script to scenes', status: 'partly', side: 'Upload script', where: 'Scene Studio → Upload script',
    text: 'Upload a script. The parser splits it into scenes and picks out each scene’s place, time of day and speaking characters.',
    steps: [
      step('Upload the script', 'Attach a Final Draft, Word (.docx), PDF, Fountain or plain text file.'),
      step('The script is read', 'The parser finds the scenes and keeps their printed numbers.'),
      step('Scenes appear', 'Each one with its place, time of day and speaking cast.'),
      step('Characters counted', 'Speaking characters are counted here; places on the Production summary.'),
      step('Ready to dress', 'Open any scene to read it, with its cast and, once a model has analysed it, a costume brief.'),
    ],
    open: { href: '/scene', label: 'Scene Studio' },
  },
  {
    id: 'ss-reference', group: 'ss', tab: 'Reference garments and palettes', title: 'Reference garments and colour palettes', status: 'partly', side: 'Costume workspace', where: 'Content Studio → Scene Research · Scene Studio → Costume workspace',
    text: 'For each scene, Scene Research suggests a palette from the emotion and set colour you give it; a model lists each costume’s garments.',
    steps: [
      step('Open a scene', 'Pick it from the scene rail.'),
      step('A model reads the scene', 'Mood, setting and a costume brief; place, time and speaking cast are the parser’s.'),
      step('A colour palette', 'Built from the emotion and set colour you give the scene, and checked against the set.'),
      step('Garments for the costume', 'A model lists each costume’s garments.'),
      step('Apply to the costume', 'Apply a suggested colour to the costume worn in this scene.'),
    ],
    open: { href: '/scene-research?tab=garment', label: 'Scene Research' },
  },
  {
    id: 'ss-design', group: 'ss', tab: 'Design garments for each scene', title: 'Design garments for the scene', status: 'partly', side: 'Design requests', where: 'Design Studio → Mood board → Design request',
    text: 'Take a mood-board picture, pin the changes you want, and aim the request at a character’s costume; a concept image can be generated from it.',
    steps: [
      step('Pick a reference', 'Start from a picture on your mood board.'),
      step('Change the colour', 'Pin the colour you want on the picture.'),
      step('Fabric and details', 'Pin the fabric, print, embroidery or detail.'),
      step('Target the costume', 'The request names the character’s costume, worn across its scenes.'),
      step('Every scene, in order', 'Costume flow shows each character’s costume, scene by scene.'),
    ],
    open: { href: '/design-requests', label: 'Design requests' },
  },
  {
    id: 'ss-by', group: 'ss', tab: 'By character and by location', title: 'Design by character and by location', status: 'partly', side: 'Character scripts', where: 'Scene Studio → Character scripts · Production → Locations',
    text: 'See one character’s scenes, or every scene at one place; a costume covers every scene it is worn in.',
    steps: [
      step('View by scene', 'The contact sheet shows every scene in order.'),
      step('Switch to character', 'Every scene one person speaks in, in order.'),
      step('Continuity questions', 'Where one costume spans story days, the studio asks whether that is right.'),
      step('By location', 'The production’s Locations tab groups every scene at one place.'),
      step('One costume, many scenes', 'What you set on a costume holds for every scene it is worn in.'),
    ],
    open: { href: '/scene/character', label: 'Character scripts' },
  },
  {
    id: 'ss-budget', group: 'ss', tab: 'Budgeting', title: 'Budget for every scene', status: 'partly', side: 'Budget', where: 'Scene Studio → Budget',
    text: 'Each costume carries its cost in materials, tailoring, sourcing and overhead; each scene shows its share, and the projected total updates as you plan.',
    steps: [
      step('Cost per scene', 'Every scene has a line: its share of the costumes worn in it.'),
      step('Cost by type', 'Materials, tailoring, sourcing and rental, and overhead.'),
      step('Over target', 'The budget is flagged when the projected total passes the target.'),
      step('Change a line', 'Edit a costume’s lines; renting instead of stitching is offered as advice.'),
      step('A live total', 'The projected total updates with each change.'),
    ],
    open: { href: '/budget', label: 'Budgeting' },
  },

  /* ---- Design Studio ---- */
  {
    id: 'ds-styling', group: 'ds', tab: 'Design customization and styling', title: 'Design customizations and styling', status: 'partly', side: 'Design customizations and styling', where: 'My Space → Characters → a costume',
    text: 'Open a costume and set its colours, fabric, garments and embroidery. Every change is saved on the costume.',
    steps: [
      step('Open a costume', 'Open a character’s costume, or start one from scratch or a preset.'),
      step('Colour', 'Pick from swatches; the preview updates at once.'),
      step('Fabric and garments', 'Choose the cloth and name each garment: top, bottom, outerwear, footwear.'),
      step('Embroidery', 'Work a motif in thread in the Embroidery Studio and save it onto the costume.'),
      step('For the tailor', 'Print the costume’s sheet, or send a tailor request with your note.'),
    ],
    open: { href: '/characters', label: 'Characters' },
  },
  {
    id: 'ds-pinterest', group: 'ds', tab: 'Pinterest mood board', title: 'Pinterest mood board', status: 'partly', side: 'Pinterest mood board', where: 'Design Studio → Pinterest mood board',
    text: 'Collect pictures and Pinterest pins into boards, add a remark to each, and push your picks into your mood-board plan.',
    steps: [
      step('Make a board', 'Name it after a film, scene or look, and tag its project.'),
      step('Add pictures and pins', 'Upload images, or keep a Pinterest pin’s link with its picture.'),
      step('The board fills up', 'References, fabrics and prints sit together on one board.'),
      step('Tagged to a scene', 'Tag the board and each pin to a project, a film and a scene.'),
    ],
    open: { href: '/designer/moodboards', label: 'Pinterest mood board' },
  },
  {
    id: 'ds-moodmerch', group: 'ds', tab: 'Mood board to movie merchandise', title: 'Mood board to movie merchandise', status: 'partly', side: 'Mood board', where: 'Design Studio → Mood board → Movie Merchandise',
    text: 'Open a picture on a mood board and use it as the print on a piece of movie merchandise.',
    steps: [
      step('Open a mood board', 'Every reference for the story in one view.'),
      step('Pick a picture', 'Open one reference and choose Use as print on Movie Merch.'),
      step('Push to merchandise', 'The picture arrives in Movie Merchandise as the print, labelled with its board.'),
      step('Place it on a product', 'Choose a tee, hoodie, tote, cap, mug or poster and place the print.'),
      step('Cost it', 'Type the printer’s cost per piece and the pieces; the total is worked out.'),
    ],
    open: { href: '/moodboards', label: 'Mood board' },
  },
  {
    id: 'ds-merch', group: 'ds', tab: 'Movie merchandise', title: 'Movie merchandise', status: 'partly', side: 'Movie Merchandise', where: 'Movie Merchandise → Plan your movie merchandise',
    text: 'Design tees, hoodies, totes, caps, mugs and posters for your film: colours, a print and embroidery front and back, then cost it per piece.',
    steps: [
      step('Pick a product', 'Tees, hoodies, totes, caps and posters.'),
      step('Design on the canvas', 'Colours and layers, with a live preview.'),
      step('Add a print and embroidery', 'Place a print or embroidery where it goes, front or back.'),
      step('Cost it', 'Type the printer’s cost per piece and the pieces; the total is worked out.'),
      step('Save and plan', 'Keep it in your merchandise library, add it to the production’s plan, or print a mockup sheet.'),
    ],
    open: { href: '/merchandise', label: 'Movie Merchandise' },
  },
  {
    id: 'ds-mapping', group: 'ds', tab: 'Design mapping', title: 'Design mapping', status: 'partly', side: 'Design Mapping', where: 'Content Studio → Scene Research → Concept map',
    text: 'For each scene, a concept map links its intent, story beat, light, focal character and the garment’s colour, silhouette and fabric, as you set them.',
    steps: [
      step('Start from the script', 'Each scene of the uploaded script, with questions to answer before designing.'),
      step('Who is wearing it', 'Character, intent and emotion shape the choice.'),
      step('Mood, colour and light', 'Set the scene’s emotion, light and set colour; the garment’s contrast against the set is worked out.'),
      step('Silhouette and fabric', 'Shape tells the story before the face does.'),
      step('Read the map', 'Click any node to see what it connects to in this scene.'),
    ],
    open: { href: '/scene-research?tab=map', label: 'the Concept map' },
  },

  /* ---- Content Studio ---- */
  {
    id: 'cs-research', group: 'cs', tab: 'Scene research', title: 'Scene Research', status: 'partly', side: 'Scene Research', where: 'Content Studio → Scene Research',
    text: 'On your production’s script: its scenes, a tension curve from the tension you set, a brain map, and a palette and garment strategy, across seven tabs.',
    steps: [
      step('Your script’s scenes', 'From the script uploaded in Scene Studio; the parser finds the scenes.'),
      step('Scene list and tension', 'Set each scene’s tension; the story shows as a curve.'),
      step('What the viewer feels', 'Attention, memory and emotion loads for a scene, as planning heuristics.'),
      step('Colour and costume strategy', 'Palette and silhouette, checked against the set.'),
      step('Share the page', 'The tab and scene are in the address, so a link opens the same place.'),
    ],
    open: { href: '/scene-research', label: 'Scene Research' },
  },
  {
    id: 'cs-write', group: 'cs', tab: 'Write your own scenes', title: 'Write Your Own Scenes', status: 'partly', side: 'Write Your Own Scenes', where: 'Content Studio → Write Your Own Scenes',
    text: 'No script yet? Write scenes here in screenplay form, then send them to Scene Studio, where the parser reads them like any script.',
    steps: [
      step('Write a scene', 'A heading, then action, character and dialogue lines, saved as you write.'),
      step('Send to Scene Studio', 'The parser reads the scenes and finds the speaking characters.'),
      step('Costume brief', 'In Scene Studio, each scene can get a costume brief from a model.'),
      step('Describe the costumes', 'In the Costume workspace, a model lists each costume’s garments.'),
    ],
    open: { href: '/write-scenes', label: 'Write Your Own Scenes' },
  },
  {
    id: 'cs-audio', group: 'cs', tab: 'Audio transcriptions', title: 'Audio transcriptions', status: 'partly', side: 'Audio transcriptions', where: 'Content Studio → Audio transcriptions',
    text: 'Upload a recording of a fitting or a meeting, and a speech service writes it out in timed lines.',
    steps: [
      step('Upload a recording', 'A fitting, a director call or a voice note.'),
      step('Written out with timestamps', 'Every line with its time; you can also type, stamp or paste lines.'),
      step('Print or save as PDF', 'The transcript prints, or saves as a PDF.'),
      step('Filed in a folder', 'Saved for your team in the folder you choose.'),
    ],
    open: { href: '/transcription/audio', label: 'Audio transcriptions' },
  },

  /* ---- Operations ---- */
  {
    id: 'op-billing', group: 'op', tab: 'Billing and expenses', title: 'Billing and expense management', status: 'partly', side: 'Billing', where: 'Operations → Billing',
    text: 'Record what you spend, tag an expense to a production, scene and character, and see spending by category.',
    steps: [
      step('Spending by category', 'Fabric, tailoring, embroidery and travel at a glance.'),
      step('Add an expense', 'Amount, who was paid and a category picked from the list.'),
      step('Tagged to the project and scene', 'Tag an expense to a production, a scene and a character.'),
      step('Budget against what is paid', 'A production is marked Over budget when its plan or its paid invoices pass its allocation.'),
    ],
    open: { href: '/designer/billing', label: 'Billing' },
  },
  {
    id: 'op-vouchers', group: 'op', tab: 'Vouchers and invoices', title: 'Vouchers, purchase invoices and sales invoices', status: 'partly', side: 'Vouchers', where: 'Operations → Billing',
    text: 'Create a payment voucher, a purchase invoice or a tax invoice. Type each line’s GST rate and the tax and total are worked out.',
    steps: [
      step('Payment voucher', 'Record a payment to a tailor or vendor, tagged to a production.'),
      step('Purchase invoice', 'Fabric and trims bought, with GST worked out from the rate you enter.'),
      step('Tax invoice', 'Bill a production house or a client.'),
      step('Everything adds up', 'Sales, purchases and expenses add up on the Billing overview.'),
    ],
    open: { href: '/designer/billing', label: 'Billing' },
  },
  {
    id: 'op-inventory', group: 'op', tab: 'Inventory', title: 'Inventory', status: 'partly', side: 'Inventory', where: 'Operations → Inventory',
    text: 'Keep a sheet of the cloth, trims and garments you hold, with quantities, and a flag when one falls below its minimum.',
    steps: [
      step('Stock at a glance', 'Cloth, trims and finished garments.'),
      step('Send to a workshop', 'Earmark stock you hold and send it to a tailor.'),
      step('A low-stock flag', 'A product below its minimum quantity is flagged and counted.'),
      step('Reorder from a vendor', 'Restock needed links to Vendors, where you raise a purchase order.'),
    ],
    open: { href: '/designer/inventory', label: 'Inventory' },
  },
  {
    id: 'op-directory', group: 'op', tab: 'Directory', title: 'Production houses, clients and vendors', status: 'partly', side: 'Production House Directory', where: 'Resources → Production House Directory · Clients · Vendors',
    text: 'Directories of the people you work with: production houses, clients, tailors and vendors, with what was paid and how they deliver.',
    steps: [
      step('Four directories', 'Production houses, clients, tailors and vendors.'),
      step('Search and filter', 'By name, city, speciality or tag; sort houses by rating.'),
      step('Open a profile', 'Contacts, projects and payments for a house; orders and reviews for a tailor.'),
      step('Start a project with a house', 'A house with no project yet has Add project, with the house filled in.'),
    ],
    open: { href: '/houses', label: 'Production House Directory' },
  },

  /* ---- Components ---- */
  {
    id: 'cp-garments', group: 'cp', tab: 'Garments', title: 'Types of garments', status: 'partly', side: 'Types of garments', where: 'Components → Types of garments',
    text: 'Sherwani, anarkali, bandhgala and more, by category, with the pictures your studio adds.',
    steps: COMPONENT_STEPS,
    open: { href: '/components/garments', label: 'Types of garments' },
  },
  {
    id: 'cp-embroideries', group: 'cp', tab: 'Embroideries', title: 'Types of embroideries', status: 'partly', side: 'Types of embroideries', where: 'Components → Types of embroideries',
    text: 'Zardozi, aari, mirror work and more, by metal, thread and regional work, with the pictures your studio adds.',
    steps: COMPONENT_STEPS,
    open: { href: '/components/embroideries', label: 'Types of embroideries' },
  },
  {
    id: 'cp-prints', group: 'cp', tab: 'Prints', title: 'Types of prints', status: 'partly', side: 'Types of prints', where: 'Components → Types of prints',
    text: 'Block prints, tie and dye, ikat, polka dot and checks, with the pictures your studio adds.',
    steps: COMPONENT_STEPS,
    open: { href: '/components/prints', label: 'Types of prints' },
  },

  /* ---- Shop and Marketplace ---- */
  {
    id: 'sh-shop', group: 'sh', tab: 'Shop', title: 'Shop', status: 'built', side: 'Instagram sellers', where: 'Shop → Instagram sellers and Brands',
    text: 'A shop of Instagram sellers and brands. See what is new, and save what you like to My Library.',
    steps: [
      step('Sellers and brands', 'Switch between Instagram sellers and brands.'),
      step('See what is new', 'New products are marked; sort by newest.'),
      step('Open a product', 'See the seller, the price and a clear note on who sells it.'),
      step('Save to My Library', 'File it in a folder, such as Wishlist, to find it again.'),
    ],
    open: { href: '/shop?tab=instagram', label: 'Shop' },
  },
  {
    id: 'sh-browse', group: 'sh', tab: 'Marketplace browse', title: 'Marketplace', status: 'partly', side: 'Browse', where: 'Marketplace → Browse',
    text: 'Browse costumes and props that production houses, rental houses and private owners rent out or sell, and ask the owner directly.',
    steps: [
      step('Browse the marketplace', 'Costumes and props from production houses, rental houses and private sellers.'),
      step('Narrow it down', 'Rent or buy, category and city; search by era; sort by price.'),
      step('Open a listing', 'Photos, size, condition and price.'),
      step('Message the owner', 'Your question goes to the seller’s enquiries.'),
    ],
    open: { href: '/marketplace?view=browse', label: 'Marketplace' },
  },
  {
    /* His title said "costume or fabric": the marketplace has no fabric category, so it names what it has. */
    id: 'sh-sell', group: 'sh', tab: 'Sell your costumes', title: 'Sell your costume or prop', status: 'built', side: 'Sell', where: 'Marketplace → Sell',
    text: 'Leftovers from a past project can earn again. List a costume or prop to rent out or sell to other studios on CostumeAI.',
    steps: [
      step('Start a listing', 'Add photos of the piece.'),
      step('Describe it', 'Title, size, condition and price.'),
      step('Publish', 'Your listing goes live to buyers.'),
      step('Replies come to you', 'Questions and offers arrive in your enquiries.'),
    ],
    open: { href: '/marketplace?sell=1', label: 'Sell' },
  },
  {
    id: 'sh-rent', group: 'sh', tab: 'Hire what your project needs', title: 'Rent and hire for your project', status: 'built', side: 'Rent', where: 'Marketplace → Rent',
    text: 'Rent costumes and props by the day: pick free dates, see the day rate, damage cover and refundable deposit, and send a request to the owner.',
    steps: [
      step('Pick what you need', 'A costume or prop listed for rent.'),
      step('Choose the dates', 'Booked days are struck through; a request over them is refused.'),
      step('See the quote', 'Day rate, optional damage cover and the refundable deposit; no payment is taken here.'),
      step('Request sent', 'The owner accepts or declines it.'),
    ],
    open: { href: '/marketplace?mode=rent', label: 'Rent' },
  },

  /* ---- Community ---- */
  {
    id: 'co-rooms', group: 'co', tab: 'Discussion rooms', title: 'Discussion rooms, country by country', status: 'partly', side: 'Discussion room', where: 'Community → Discussion room → Global forum',
    text: 'A Global forum by country, open to every studio on CostumeAI, to ask and answer about costume work.',
    steps: [
      step('Pick a country', 'Each listed country has its own discussions.'),
      step('Questions get answered', 'Members of any studio reply.'),
      step('Share a picture with your team', 'In your studio’s own rooms, attach a photo.'),
      step('Mark what matters', 'In a team room, mark a query important or answered.'),
    ],
    open: { href: '/discussion', label: 'Discussion room' },
  },
  {
    id: 'co-directory', group: 'co', tab: 'Designer directory', title: 'Designer directory', status: 'partly', side: 'Designer directory', where: 'Community → Designer directory',
    text: 'Find freelancers who have published their portfolio, by name, skill, city and craft, and send them a hire request.',
    steps: [
      step('A directory of designers', 'Freelancers who have published their portfolio.'),
      step('Search and filter', 'By name, skill or city, by craft, and who is available now.'),
      step('Open a profile', 'Work, jobs and availability.'),
      step('Send a hire request', 'It reaches them by email and in their requests, to accept or decline.'),
    ],
    open: { href: '/graphic-designers', label: 'Designer directory' },
  },

  /* ---- Freelance gigs ---- */
  {
    id: 'gg-hire', group: 'gg', tab: 'Hire talent', title: 'Hire talent: post a requirement', status: 'built', side: 'Post a requirement', where: 'Freelance gigs → Post a requirement',
    text: 'Need a tailor, an assistant or an embroiderer? Post a requirement and every studio on CostumeAI sees it.',
    steps: [
      step('Write the requirement', 'What you need and for how long.'),
      step('Set the pay and start', 'Pay, start, duration and city.'),
      step('Applications arrive', 'Each applicant’s name and message, counted on your requirement.'),
      step('Pick and hire', 'Shortlist, hire or decline each applicant.'),
    ],
    open: { href: '/gigs?post=1', label: 'Post a requirement' },
  },
  {
    id: 'gg-find', group: 'gg', tab: 'Find work and offer services', title: 'Find work and offer your services', status: 'partly', side: 'Find work', where: 'Freelance gigs → Find work · Offer your services',
    text: 'Freelancers show what they can do, and production teams find them.',
    steps: [
      step('Offer your services', 'From a freelancer account: role, day rate, availability, city and skills.'),
      step('Find work', 'Browse open requirements by role, city and engagement.'),
      step('Apply with a message', 'Send it to the poster’s dashboard, or on WhatsApp where they gave a number.'),
      step('See where it stands', 'Your application shows its status: shortlisted, declined or hired.'),
    ],
    open: { href: '/gigs', label: 'Find work' },
  },
  {
    id: 'gg-leads', group: 'gg', tab: 'Leads', title: 'Leads', status: 'built', side: 'Leads', where: 'Freelance gigs → Leads',
    text: 'Every enquiry and opportunity on one board, from first contact to a signed job.',
    steps: [
      step('Every lead, one board', 'New, contacted, quoted and won, with the leads that went nowhere kept below as lost.'),
      step('A new lead arrives', 'A production house asks for a quote: add it with its value, or leave the value until there is one.'),
      step('Move it forward', 'Drag it to the next column as things progress, or use its Back and Next buttons.'),
      step('See what is won', 'Each column’s total and Won this month are added up from your leads as you close work.'),
    ],
    open: { href: '/leads', label: 'Leads' },
  },
  {
    id: 'gg-wishlist', group: 'gg', tab: 'Wish list', title: 'Wish list', status: 'built', side: 'Wish list', where: 'Freelance gigs → Wish list',
    text: 'Heart anything in the shop, marketplace or gigs. Your wish list gathers it with a running total.',
    steps: [
      step('Heart what you like', 'A piece in the Shop or the Marketplace, a design customization, or a gig on Find work.'),
      step('One list for everything', 'Everything hearted, newest first, each with its price as the seller set it now.'),
      step('A running total', 'Added up from what can be bought; a gig’s pay or a day’s rent is shown and counted aside, never as nought.'),
      step('Move it to the project', 'Pick items and a production: each lands once in its budget, and you are told how many were added.'),
    ],
    open: { href: '/wishlist', label: 'Wish list' },
  },

  /* ---- Costume AI research ---- */
  {
    id: 'ai-research', group: 'ai', tab: 'Costume AI research', title: 'Costume AI Research', status: 'partly', side: 'Costume AI research', where: 'Costume AI research',
    text: 'Ask a question. It searches what your studio keeps, a model can write an answer citing it, and you take it away as a PDF or a Word file.',
    steps: [
      step('Describe the look', 'Type it or dictate it. A link or a file works too.'),
      step('Choose the output', 'PDF report, Word document, or an image made in the Image workspace.'),
      step('Sources and an answer', 'Matches from your library, and a model’s answer citing them.'),
      step('Open the report', 'The question, the answer with its citations, and the sources, in one file.'),
    ],
    open: { href: '/research', label: 'Costume AI Research' },
  },
  {
    id: 'ai-image', group: 'ai', tab: 'Image output research', title: 'Image output research', status: 'partly', side: 'Image output', where: 'Costume AI research → Image output',
    text: 'Turn a research question into a picture brief: a reference with numbered markers, your words, and the whole prompt built from them.',
    steps: [
      step('Describe the image', 'In your own words, typed or said.'),
      step('Add a reference picture', 'One picture, with numbered markers saying what should change.'),
      step('The prompt is compiled', 'You can read it and change it.'),
      step('An image is generated', 'With an image service connected, each Generate makes one picture, kept in your Library.'),
      step('Your allowance is shown', 'The generations left on your plan, before you start.'),
    ],
    open: { href: '/image-workspace', label: 'Image workspace' },
  },
  {
    id: 'ai-library', group: 'ai', tab: 'Library', title: 'Library', status: 'partly', side: 'Library', where: 'Costume AI research → Library',
    text: 'Your books, glossary, knowledge base and saved links, searched by their words, and tagged to the productions they inform.',
    steps: [
      step('Search the library', 'Ask in plain words.'),
      step('Book passages found', 'Each match names its book and page.'),
      step('Open the book', 'The file opens at the cited page.'),
      step('Save and tag it', 'Saved to the knowledge base, tagged to a production.'),
    ],
    open: { href: '/research', label: 'Costume AI Research' },
  },
  {
    id: 'ai-closet', group: 'ai', tab: 'Closet', title: 'Closet', status: 'partly', side: 'Closet', where: 'My Library → Closet',
    text: 'Your own reference pieces, with photo, brand, year and category, searchable and exportable.',
    steps: [
      step('Your closet', 'Every piece you keep for reference, in one place.'),
      step('Find a piece', 'Search, or filter by category: tops, bottoms, accessories and more.'),
      step('Export', 'The closet as a CSV file.'),
    ],
    open: { href: '/designer/closet', label: 'Closet' },
  },
  {
    id: 'ai-articles', group: 'ai', tab: 'Articles and knowledge', title: 'Articles and knowledge', status: 'partly', side: 'Articles & knowledge', where: 'Resources → Articles & knowledge',
    text: 'Articles your team writes and links it saves, with your notes, plus a glossary, videos and references.',
    steps: [
      step('Browse the knowledge', 'Your folders, and the glossary’s fabrics, silhouettes, embroidery and period wear.'),
      step('Read an article', 'Articles your team writes, and links it has saved.'),
      step('Save with a note', 'Save a link with your own note.'),
      step('Attach to a project', 'Tag it to a production.'),
    ],
    open: { href: '/designer/articles', label: 'Articles & knowledge' },
  },

  /* ---- Notepad and proposals ---- */
  {
    id: 'pp-notepad', group: 'pp', tab: 'Notepad', title: 'Notepad', status: 'partly', side: 'Notepad', where: 'Notepad',
    text: 'A quick notepad: bullet points, checklists or a document, tagged to a production, a character or a mood board.',
    steps: [
      step('Open the notepad', 'One tap from the top bar starts a new note.'),
      step('Bullet points', 'Write as fast as you think.'),
      step('Checklists', 'Show any note as a checklist.'),
      step('Tag a production and a character', 'Tag productions, characters and mood boards, and filter your notes by production.'),
      step('Kept in the studio', 'Saved to the studio, so your notes are there in any browser you sign in from.'),
    ],
    open: { href: '/notes', label: 'Notepad' },
  },
  {
    id: 'pp-proposal', group: 'pp', tab: 'Send proposal', title: 'Send proposal', status: 'partly', side: 'Send proposal', where: 'Send proposal',
    text: 'A proposal on paper-sized pages, started from one production’s records and edited page by page. A panel checks it for the fourteen clauses a costume contract needs, then it goes to the production house.',
    steps: [
      step('Pick the production', 'The first draft starts from its records: the cast, the timeline and the budget plan where it has one.'),
      step('Write on the pages', 'Type straight onto the pages; a page that runs over moves its last block to the next.'),
      step('Check the clauses', 'The panel finds each clause by its heading, scores the document, and adds a missing one as starting text with blanks.'),
      step('Save draft', 'The pages are stored; the printed proposal is that document.'),
      step('Send to the production house', 'Emailed to the house’s contact with a link to the printed proposal; after that it is read-only.'),
    ],
    open: { href: '/designer/proposal', label: 'Send proposal' },
  },
  {
    id: 'pp-templates', group: 'pp', tab: 'Proposal templates', title: 'Proposal templates', status: 'built', side: 'Proposal templates', where: 'Send proposal → Templates',
    text: 'Twelve starting structures, from a feature film to a director’s intro letter. Pick one and it opens in the editor, filled from the chosen production’s records.',
    steps: [
      step('Open Templates', 'Twelve, each with what it is for: feature film, web series, ad film, period drama, a rental quote and more.'),
      step('Pick one', 'Its introduction, scope of work and phases become the first pages.'),
      step('Filled from the production', 'The production’s name, cast and budget plan go in where it has them.'),
      step('Edit, then save', 'It opens in the editor; nothing is stored until Save draft.'),
    ],
    open: { href: '/designer/proposal?tab=tpl', label: 'Proposal templates' },
  },
  {
    /* His tab said "MOU with AI". No model drafts it — the studio's templates do — so it is named for what it is. */
    id: 'pp-mou', group: 'pp', tab: 'MOU drafter', title: 'MOU drafter', status: 'built', side: 'MOU drafter', where: 'Send proposal → MOU drafter',
    text: 'Describe the deal in your own words. The studio drafts the MOU clause by clause for you to review.',
    steps: [
      step('Pick the agreement', 'Designer and production house, tailor and designer, or a vendor’s supply.'),
      step('Tell the studio the terms', 'The parties, the work, the fee and the advance, the dates, the delivery, and what happens if it slips.'),
      step('Clauses are drafted', 'Parties, scope of work, fee and payment, timeline and delivery, confidentiality: from the studio’s templates, with a term left out marked to be agreed.'),
      step('Review and edit', 'Change a clause in your own words; it is marked edited, new terms leave it as you wrote it, and the rest stay in order.'),
      step('Share within the team', 'Pick teammates: each is notified with a link to read the draft. Have a lawyer check it before anyone signs.'),
    ],
    open: { href: '/designer/mou', label: 'MOU drafter' },
  },
] as const satisfies readonly Demo[];

/** His demos, module by module, in his order within each. */
export const DEMOS: readonly Demo[] = DEMO_LIST;
export type DemoId = (typeof DEMO_LIST)[number]['id'];
/** A demo with a drawn stage: the stage registry must have exactly these keys. */
export type StagedDemoId = Extract<(typeof DEMO_LIST)[number], { status: 'built' | 'partly' }>['id'];

/** The demos of one module, in his order. */
export function demosOf(group: DemoGroupKey): readonly Demo[] {
  return DEMOS.filter((d) => d.group === group);
}

export const isStaged = (d: Demo): d is StagedDemo => d.status !== 'soon';

/** His page's banner: the words over the player. Its three figures are counted from the lists above. */
export const DEMO_BANNER = {
  eyebrow: 'Demo Studio',
  lead: 'Every demo plays on its own, step by step, on a drawn sample of the screen it shows, with a caption for each step, and then moves on to the next. Each one says only what the studio does today, and opens the real page.',
  still: 'Your device asks for less motion, so nothing plays on its own: every step is listed, and you move through the demos with the arrows.',
  flow: ['Script', 'Scenes', 'Looks', 'Budget', 'Approvals'],
  stats: { staged: 'demos to watch', groups: 'modules', soon: 'coming soon' },
  sample: 'Demo · sample project',
} as const;

export const DEMO_COUNTS = {
  staged: DEMOS.filter((d) => d.status !== 'soon').length,
  soon: DEMOS.filter((d) => d.status === 'soon').length,
  groups: DEMO_GROUPS.length,
} as const;

/**
 * His step ranges (`inR`): "2" and "2-" are step 2 onwards, "1-3" steps one to three, and a list joins them
 * ("0-1,4"). An element marked with a range is shown while the step is in it, and stays once shown.
 */
export function inRange(range: string, k: number): boolean {
  return range.split(',').some((r) => {
    const [loText, hiText] = r.split('-');
    const lo = Number(loText);
    const hi = hiText === undefined || hiText === '' ? Number.POSITIVE_INFINITY : Number(hiText);
    return k >= lo && k <= hi;
  });
}

/** His `hit`: an exact list of steps ("1,3"). */
export function hitsStep(list: string, k: number): boolean {
  return list.split(',').includes(String(k));
}

/** His pace: a step every 3.3 seconds; 1.8 seconds on the last before the next demo. */
export const DEMO_STEP_MS = 3300;
export const DEMO_END_MS = 1800;
/** A Coming soon demo, which has no steps, is shown this long before the next one. */
export const DEMO_SOON_MS = 4500;
