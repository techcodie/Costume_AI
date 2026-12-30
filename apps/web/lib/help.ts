/**
 * WHAT EACH PAGE IS FOR, IN PLAIN WORDS — the page header's one line and the
 * Help panel's contents, keyed by the same nav key the page passes as
 * `active`.
 *
 * Data with no React in it, for the same reason `lib/nav.ts` is: a spec can
 * import it.
 *
 * ── WHAT THIS TEXT MAY CLAIM ──
 *
 * Only what the page does today. The parser finds scenes and speaking
 * characters; a model writes moods and costume briefs, and only where somebody
 * ran it. Nothing here says a breakdown, a count or a budget is AI-made,
 * because none of them is.
 */
import { term, type Term } from './glossary';

export interface PageHelp {
  /** One line under the title: what the page is for. */
  purpose: string;
  /** Two or three sentences for the Help panel. */
  about: string;
  /** How to do the page's main task, in three steps. */
  steps: readonly [string, string, string];
  /** Glossary keys (`lib/glossary.ts`) for words this page uses. */
  terms: readonly string[];
}

export const HELP: Record<string, PageHelp> = {
  dashboard: {
    purpose: 'Where this production stands, and what to do next.',
    about: 'Home shows the steps of a breakdown and which of them this production has done. Every figure on it is read from the script and the records you keep; nothing is estimated for you.',
    steps: [
      'Upload a script, or try the sample script if you just want to look around.',
      'Follow the checklist: each item links to the page where that step is done.',
      'Come back here to see what is left. “Continue where you left off” takes you back to your last page.',
    ],
    terms: ['draft', 'scene-number', 'story-day'],
  },
  scene: {
    purpose: 'Upload a script and check every scene the parser found.',
    about: 'Scene Studio reads a screenplay and lists every scene and every speaking character, by fixed rules — no model decides where a scene starts. Check the scenes here before planning costumes; you can merge or add scenes, and every change is logged. Select words in a scene to tag them as props, vehicles, music or another of the thirteen breakdown elements; nothing is tagged for you, and the master breakdown prints a column for each category you tag.',
    steps: [
      'Upload a script: Final Draft, Word (.docx), PDF, Fountain or plain text.',
      'Read through the scene cards. Click one to read the scene and see who speaks in it.',
      'Fix anything the parser got wrong with merge or add, then move on to Characters.',
    ],
    terms: ['slugline', 'secondary-slugline', 'eighths', 'cue', 'scene-number', 'spec-script', 'story-day', 'open-transition'],
  },
  characters: {
    purpose: 'Everyone who speaks in the script, with their measurements and costumes.',
    about: 'The roster comes from the parser: every character with at least one line. Open a character to record their measurements and the costumes they wear. On Hair & Makeup a hairstyle can be generated as a picture once image generation is set up; on Co-stars, style pairing sets two characters’ palettes side by side, with the colours they share and whether their main colours stand apart.',
    steps: [
      'Pick a character from the roster.',
      'Enter their measurements, or note who plays them.',
      'Add or check their costumes, then go on to Sizes & Measurements to see the whole cast at once.',
    ],
    terms: ['cue', 'extension', 'costume-span'],
  },
  cast: {
    purpose: 'Read the cues behind each name, and each scene’s mood.',
    about: 'This page shows the exact cues the parser joined into each character, so you can see why two spellings became one person. It also lists scene moods; a mood is model-written, only appears where a model was run, and says so.',
    steps: [
      'Check each character’s cues for names that should not have been joined.',
      'Read the mood counts: declined and not analysed are different answers.',
      'Report a wrong join — this page is for reading, not editing.',
    ],
    terms: ['cue', 'extension', 'declined-mood', 'provenance'],
  },
  costume: {
    purpose: 'Plan each character’s costumes across their scenes.',
    about: 'Costumes are worked out from where each character appears, split where the story day changes. Open a costume to choose garments, colours and images, and see what it would cost at your rates.',
    steps: [
      'Pick a costume from the list.',
      'Choose its garments and look; split or join spans where the script needs it.',
      'Check the estimate, then go on to Budgeting.',
    ],
    terms: ['costume-span', 'costume-change', 'story-day', 'open-transition', 'provenance'],
  },
  sizes: {
    purpose: 'The whole cast’s measurements in one place.',
    about: 'Characters lists who has been measured and their key sizes. Analytics groups the sizes you have recorded. Garment specifications hold the measurements a maker needs for one garment.',
    steps: [
      'Open Characters and find who is not measured yet.',
      'Measure them on their character page.',
      'Use Analytics to see the spread of sizes, and Export CSV to share them.',
    ],
    terms: [],
  },
  moodboard: {
    purpose: 'Collect reference images for each character and costume.',
    about: 'A moodboard holds images you upload, grouped around a character or a look. Images here are references you chose; nothing is generated.',
    steps: [
      'Create a board and name what it is for.',
      'Upload reference images and note what each one is for.',
      'Turn a reference into a design request when it needs work from a designer.',
    ],
    terms: [],
  },
  embroidery: {
    purpose: 'Place embroidery and motifs on a garment.',
    about: 'Lay out a motif on a garment view, choose stitch and colour, and keep it with the costume it belongs to.',
    steps: [
      'Pick the character and costume.',
      'Choose a garment view and place the motif.',
      'Save it so it travels with the costume.',
    ],
    terms: [],
  },
  'design-requests': {
    purpose: 'Every request for design work, in one list.',
    about: 'A design request starts from a reference image and asks for a sketch or concept. This page lists them all so nothing is lost between boards.',
    steps: [
      'Open a request to see its reference and notes.',
      'Add concepts or annotations.',
      'Mark it done when the design is settled.',
    ],
    terms: [],
  },
  budget: {
    purpose: 'What the wardrobe is estimated to cost, and what has been invoiced.',
    about: 'Estimates come from your own rate card applied to the costumes; nothing is priced by a model. Enter invoices as they arrive to see estimate against actual.',
    steps: [
      'Enter your rates on the Costume Workspace rate card, if you have not yet.',
      'Read the estimate against what has been invoiced, costume by costume.',
      'Record invoices as they come in and watch the variance.',
    ],
    terms: ['costume-span'],
  },
  vendors: {
    purpose: 'The tailors and suppliers this production works with.',
    about: 'A directory you keep yourself: who you work with, and which costumes each of them is making. The app does not rate or vouch for anyone here.',
    steps: [
      'Add a tailor or supplier.',
      'Assign them the costumes they are making.',
      'Use the list to see who is making what.',
    ],
    terms: [],
  },
  'tailor-requests': {
    purpose: 'Everything your team has sent to workshops, with their replies.',
    about: 'Every guide, glossary, moodboard pick, pattern, raw-material list, inventory dispatch, budget and shipment sent from a workshop’s profile is a request here, with its conversation. A tailor who keeps their workshop’s desk on their own account sees what designers sent that workshop first. Counts are of the requests listed; nothing is estimated.',
    steps: [
      'Open a workshop in the Tailor Network and send from one of its tabs, or start a new request here.',
      'Open a request to read the conversation and reply, with images or PDFs attached.',
      'Move its status along as the workshop works, or use the orders board.',
    ],
    terms: [],
  },
  breakdown: {
    purpose: 'Print the master breakdown and each character’s costume plot.',
    about: 'Printable sheets built from the parsed script and your costume records. Scene numbers are the script’s own; where the script has none, the sheet says the number is a position.',
    steps: [
      'Choose the master breakdown or a character’s plot.',
      'Check it on screen.',
      'Print it, or save it as a PDF from the print dialog.',
    ],
    terms: ['scene-number', 'eighths', 'spec-script', 'story-day'],
  },
  reports: {
    purpose: 'A summary of this draft: scenes, pages, cast and story days.',
    about: 'Totals read straight from the parsed script. Where a figure cannot be worked out — a shooting-day estimate with no pace set, say — the page says so instead of guessing.',
    steps: [
      'Pick the draft.',
      'Read the totals and what each one is counted from.',
      'Set a pace if you want shooting days estimated.',
    ],
    terms: ['eighths', 'story-day', 'open-transition'],
  },
  history: {
    purpose: 'Every change made to the breakdown, and who made it.',
    about: 'Merges, added scenes, costume splits and story-day answers are all logged here. The log is what keeps your edits attached to the right scenes when the script is re-parsed.',
    steps: [
      'Pick the draft.',
      'Read changes newest first.',
      'Open a change to see which scenes it touched.',
    ],
    terms: ['scene-key', 'draft'],
  },
  projects: {
    purpose: 'Create, rename and switch productions.',
    about: 'Each production has its own scripts, cast and costumes. The production you are in is shown at the top of the sidebar.',
    steps: [
      'Create a production, or pick one from the list.',
      'Switch to it.',
      'Rename it — the name heads every printed sheet.',
    ],
    terms: [],
  },
  houses: {
    purpose: 'The production houses your productions belong to.',
    about: 'A list of production houses. A production picks its house from here, so the same house is never entered twice.',
    steps: [
      'Add a production house.',
      'Pick it on the Productions page.',
      'Retire a house you no longer work with.',
    ],
    terms: [],
  },
  content: {
    purpose: 'The kinds of production, and an inspiration board of videos and links.',
    about: 'Content types: the kinds of production, from feature film and series to OTT originals, music videos, reality and talk shows, and theatre, each a tile with the productions that use it; press one to list them. Inspiration board: YouTube, Instagram, LinkedIn, Facebook or any link, saved for your team with a caption and a category; YouTube plays on the page.',
    steps: [
      'Press a type to see the productions that use it.',
      'On the Inspiration board, paste a link with a caption and a category.',
      'Filter by site or category, and play a YouTube video in place.',
    ],
    terms: [],
  },
  settings: {
    purpose: 'The studio’s control room.',
    about: 'Owners and admins see the studio’s members and roles, invitations, productions to archive or restore, exporting everything, connected services, the printed name, activity, and closing the studio. Everyone else sees their own preferences.',
    steps: [
      'Open the tab for what you need.',
      'Invite people, change a role, or archive a production.',
      'Export everything before you close a studio.',
    ],
    terms: ['provenance'],
  },
  merchandise: {
    purpose: 'Design merchandise from the production’s own artwork.',
    about: 'The studio opens on a template for each product, from T-shirts and hoodies to caps, mugs and posters, with its newest saved designs and the lowest cost per piece recorded on one. Upload artwork to a mood board, place designs from this production’s references on a product, and group products into collections and bundles.',
    steps: [
      'Pick a category, then start from a template or upload artwork.',
      'Place designs from your references on a product.',
      'Group products into collections and bundles.',
    ],
    terms: [],
  },
  students: {
    purpose: 'Study a real breakdown workflow, using the same tools.',
    about: 'The Students workspace is the same product arranged for learning: the library, study boards and glossary, plus the designer pages to practise on.',
    steps: [
      'Start in the Library to see real material.',
      'Make a study board around a question.',
      'Look up any word in the Glossary.',
    ],
    terms: ['slugline', 'cue', 'eighths'],
  },
  'student-library': {
    purpose: 'Reference images, cast and costumes, collected for study.',
    about: 'Everything here is read from the production — the same records the designer pages use.',
    steps: [
      'Pick a category.',
      'Open an item to read it.',
      'Pin what you want to a study board.',
    ],
    terms: [],
  },
  'student-moodboards': {
    purpose: 'Study boards: a question, a brief, a palette and sources.',
    about: 'A study board is your own, built around a question you are investigating. It is separate from the production’s moodboards.',
    steps: [
      'Create a board and write its question.',
      'Add keywords, a palette and sources.',
      'Present it when it is ready.',
    ],
    terms: [],
  },
  'student-glossary': {
    purpose: 'The words used in screenplays and costume breakdowns.',
    about: 'The same vocabulary the parser and the rest of the app use.',
    steps: [
      'Find the word.',
      'Read its definition.',
      'Hover a dotted-underlined word anywhere in the app for the same definition.',
    ],
    terms: [],
  },

  /* ── preview36: one production's profile and its setup (Phase 2) ── */
  project: {
    purpose: 'One production: its people, places, plans and the work sent out.',
    about: 'The banner holds the production’s details. Each tab is one part of it: its team, cast, look reviews, locations, songs, scenes, budget, proposal, vendors, tailors, brand deals, merchandise, glossary, production house and activity. Everything here is saved for your team.',
    steps: [
      'Read the banner for the production’s details.',
      'Open a tab for its team, cast, places or plans.',
      'Change anything from Edit project details.',
    ],
    terms: [],
  },
  'project-setup': {
    purpose: 'Set up a production: its details, script, people, places and plans.',
    about: 'Only the name is needed to start. Everything you fill in — the details, the team, locations, songs, merchandise plan, brand deals and fees — is saved for your team.',
    steps: [
      'Fill in the overview; only the name is needed.',
      'Go through the tabs in order with Next.',
      'Save, then open the production from its profile.',
    ],
    terms: [],
  },

  /* ── preview36: the Shop (Phase 6) ── */
  shop: {
    purpose: 'Order from your workshops’ and suppliers’ catalogues.',
    about: 'Every piece in the catalogues of your Tailor Network, at the charge its workshop recorded. Save pieces, put them in a cart, and raise the cart as draft purchase orders on a production, one for each vendor. A piece with no price recorded is asked about, not ordered. Saved pieces, the cart and the orders are all saved for your team.',
    steps: [
      'Search a piece, a vendor or a city.',
      'Add pieces to the cart, and set how many.',
      'Choose the production and raise the purchase orders.',
    ],
    terms: [],
  },

  /* ── preview36: the eight roles (Phase 8) ── */
  roles: {
    purpose: 'The eight kinds of people who use Costume AI, and where each starts.',
    about: 'Each role has its home: the pages it uses most, one click away. Everyone signs up as one of these roles, and their sidebar offers what that role uses.',
    steps: [
      'Choose a role to see where it starts.',
      'Open the pages it uses.',
      'Signed out, create an account for the role that is yours.',
    ],
    terms: [],
  },

  /* ── preview36: Plans & pricing and Customer care (Phase 8) ── */
  plans: {
    purpose: 'Your plan, what the studio holds against its limits, and the plans to choose from.',
    about: 'Every plan includes every feature; they differ in team seats, image credits a month (5 credits an image), space and projects. Starter is free; Studio and Production House are paid monthly or yearly, plus 18% GST, through Razorpay, with a GST invoice for each payment in Account › Billing. A new studio starts with a 14-day Studio trial and, if it chooses no plan, goes on Starter: nothing it holds is hidden, and only making more than Starter allows is refused. Extra seats, space and credits are on Payments. The meters count what the studio holds now.',
    steps: [
      'See what the studio holds against your plan.',
      'Choose a plan and pay through Razorpay; an upgrade applies at once, a downgrade at the end of the period.',
      'Talk to us about Enterprise, with limits set for you.',
    ],
    terms: [],
  },
  'account-billing': {
    purpose: 'The studio’s billing details, its plan, and the GST invoice for each payment.',
    about: 'Invoices are made out to the billing details here; the state decides the tax (CGST and SGST inside the company’s state, IGST outside it). Each payment through Razorpay gets one invoice, kept here with its PDF and mailed to the studio’s owner. Only the owner or an admin can change billing.',
    steps: [
      'Fill in the billing details: a legal name, the address, and a GSTIN if the business has one.',
      'Download an invoice as a PDF.',
      'Cancel at the end of this period, if you need to: nothing is deleted.',
    ],
    terms: [],
  },
  care: {
    purpose: 'Help from the team: write to them, book a call, or watch a training video.',
    about: 'The team’s help addresses and hours, as the platform’s team sets them, and their phone once one is set. A message or a call request goes to the team by email, and the page says when it has gone. The training videos are short walkthroughs of the app; the care button under the menu and the Library open them too.',
    steps: [
      'Write what you need, or choose a day and time for a call.',
      'Send it: the page says when the email has gone.',
      'Or watch a training video.',
    ],
    terms: [],
  },

  /* ── preview36: Video transcription (Phase 7) ── */
  transcription: {
    purpose: 'Turn a video into a transcript, filed in a folder and printed on your letterhead.',
    about: 'Add a YouTube link or upload a video, then write its transcript in lines, each with when it is said: type beside the player, add a line at an uploaded video’s time, or paste a transcript, times and all. An uploaded video can be transcribed automatically once transcription is set up for the studio; a YouTube video cannot be downloaded, so paste its transcript instead. Transcripts are saved for your team, filed in folders, and print on your letterhead.',
    steps: [
      'Add a YouTube link or upload a video.',
      'Write the transcript: type, stamp the time, or paste one.',
      'Choose its folder, then print it or save it as a PDF.',
    ],
    terms: [],
  },

  /* ── preview36: the Image workspace (Phase 7) ── */
  'image-workspace': {
    purpose: 'Brief an image: a reference picture, markers on it, and the words of what you want.',
    about: 'Pick one of your pictures, upload one, or find one on Pexels or Freepik once they are set up, with its licence kept beside it. Click it to drop numbered markers and say what should change at each, then describe the image, typed or said; the whole prompt is put together for you. Generate the image within your plan’s monthly allowance once image generation is set up, or download the marked picture for an illustrator. Briefs are saved for your team.',
    steps: [
      'Pick, upload or find a reference picture.',
      'Click it to drop markers, and write what should change at each.',
      'Describe the image, then generate it, save the brief or download the marked picture.',
    ],
    terms: [],
  },

  /* ── preview36: Size Universe (Update 5, Prompt 13f; D21) ── */
  'size-universe': {
    purpose: 'Size guides · Body types · Conversions',
    about: 'Size systems are conversion tables between India, the UK, the US, the EU and Japan; each is shown with the published standard it comes from, and only once it has been checked against it. Body shapes are the body types and kinds of measurement the fitting tools use. Your cast’s sizes are every character’s recorded measurements, across your productions.',
    steps: [
      'Read a size system and the standard named under it.',
      'See the body types and the kinds of measurement the fitting tools use.',
      'Filter your cast’s sizes by production, and open a character to measure them.',
    ],
    terms: [],
  },

  /* ── preview36: Costume AI Research (Phase 7) ── */
  'ai-research': {
    purpose: 'Ask a question of everything you keep, and save what it finds where it belongs.',
    about: 'Your question is matched, word by word, against your glossary, knowledge base, saved links, research notes and inspiration board, and what it finds is shown with where it lives. An answer can then be written from those sources by the studio’s AI model, citing each one, and every answer names the model that wrote it. Save & tag puts it in your Costume AI Research folder, tagged to the pages and productions it is about. The same panel opens from the Menu bar on every page.',
    steps: [
      'Ask a question: the words of four letters or more are what it matches.',
      'Open what was found, write an answer from it, or search the web for more.',
      'Tag it to a page or a production, then Save & tag — or output it as a PDF, a web page or a Word file.',
    ],
    terms: [],
  },

  /* ── preview36: Ask Costume AI (Phase 7) ── */
  ask: {
    purpose: 'Ask how to do something, or write to our team.',
    about: 'Costume AI answers from these same page guides and the app’s What is new page, and from nothing else: each answer says which model wrote it and links the page it names, and a question the guides do not cover is said to be uncovered rather than guessed. Emailing our team and asking for a call send to the care team, and the screen says where each message is.',
    steps: [
      'Type a question, or tap Speak and say it.',
      'Open the page an answer names.',
      'Still stuck? Write an email to our team or a call request.',
    ],
    terms: [],
  },

  /* ── preview36: Freelance gigs (Phase 6) ── */
  gigs: {
    purpose: 'Post work you need: a poster, a pattern, a stylist for two days.',
    about: 'A gig says what you need, by when, where and for what budget, with reference pictures. Every studio sees the board: a gig you post appears at once under your studio’s name, without your contact details. Others apply with a message and a portfolio link; you see who applied and can shortlist them.',
    steps: [
      'Post a gig with its brief, budget and date.',
      'Read who applied, and shortlist the ones you want.',
      'Withdraw it once it is filled.',
    ],
    terms: [],
  },

  /* ── preview36: the Library (Phase 4) ── */
  'my-library': {
    purpose: 'Everything you save, in folders.',
    about: 'One folder for each kind of thing you keep: the knowledge base, saved links, the inspiration board, videos, references, your glossary terms, image briefs, transcripts, research notes, bookmarks, brands and the closet. Each opens the page that holds it, where it is saved for your team; research notes stay private to you.',
    steps: [
      'Find the folder.',
      'Open it to see and change what is in it.',
      'Come back here to see everything at once.',
    ],
    terms: [],
  },

  /* ── preview36: the Discussion room (Phase 3) ── */
  discussion: {
    purpose: 'Groups for a production: messages, and pictures to approve or reject.',
    about: 'The room opens on Create New Group: name the group, choose its type — Project / Scene, Department, Star Cast, Costume Team or Other — and pick its people, one by one, with a search, with Select All, or with Quick add for the costume team, the director, the producer, the cast or your tailors. The groups are listed newest activity first, each with how long since anybody wrote there and how many messages you have not read. Share a picture and anyone can approve, reject or comment on it; each decision keeps who made it and when. Members see new messages as they arrive, and people known only by email get them by email. A guest sees the groups of the productions they are on.',
    steps: [
      'Name the group, choose its type and pick its people, then Create Group.',
      'Open a group on the left; a number beside it is how many messages you have not read.',
      'Write a message, or attach a picture with a caption; approve, reject or comment on a picture.',
    ],
    terms: [],
  },

  /* ── preview36: the pages that had no help, so they get their guide too ── */
  designer: {
    purpose: 'Your work across productions, in one place.',
    about: 'Designer House counts what your team has recorded — productions, characters, orders and spend — and links each figure to its list. A count of zero says so; a figure that could not be read says that instead.',
    steps: [
      'Read the line of counts; each one opens its list.',
      'Jot a research note while it is in your head.',
      'Jump to the page you need from the cards below.',
    ],
    terms: [],
  },
  'designer-projects': {
    purpose: 'Every production, as a card that opens its profile.',
    about: 'Each card shows the production’s type, status, house and how many scenes the parser found in its script. Open one for its team, cast, places, plans and proposal.',
    steps: [
      'Find the production.',
      'Open its card for the profile.',
      'Start a new one from + New project.',
    ],
    terms: [],
  },
  'designer-hierarchy': {
    purpose: 'Each production’s team, by who reports to whom.',
    about: 'Each production’s team by who reports to whom, with how many looks wait for review. Open a production’s card for its workspace: team, scenes and characters, looks, review, script and chat in one place.',
    steps: [
      'Find the production.',
      'Read who leads, who reports to them, and what waits for review.',
      'Open its card for that production’s workspace.',
    ],
    terms: [],
  },
  'designer-proposal': {
    purpose: 'Prepare a costume design proposal for a production.',
    about: 'Pick the production and its Proposal tab opens: its house, characters, scenes, budget, tailors and mood boards, read as they stand, with your own note, the team, references and a timeline. Print it or save it as a PDF to send.',
    steps: [
      'Pick the production.',
      'Choose the sections and add your note, references and timeline.',
      'Print it, save it as a PDF or PowerPoint, or send it to the house from the Proposal tab.',
    ],
    terms: [],
  },
  'designer-research': {
    purpose: 'Research notes, private to you.',
    about: 'Notes on a period, a fabric or a reference, seen only by the person who wrote them. Ask Costume AI Research opens the same research as the Menu bar.',
    steps: [
      'Write the note.',
      'Tag it to a production if it belongs to one.',
      'Find it again here, newest first.',
    ],
    terms: [],
  },
  billing: {
    purpose: 'The bills your productions recorded, and what is paid.',
    about: 'Purchase bills are recorded on each production’s budget and listed here with paid, pending and overdue, beside sales bills, purchase orders, vouchers and expenses. Log a cash expense with its receipt, write a voucher for a payment with no bill, raise a purchase order to a tailor, freelancer, vendor or a category you name, and email a sales bill. Every amount is one somebody entered, and all of it is saved for your team. The summary counts bills recorded on budgets; a paper bill counts once it is recorded on one.',
    steps: [
      'Open the tab for the kind of bill.',
      'Log an expense or a voucher, or mark a bill paid when it is settled.',
      'Print or email a bill, or print a purchase order in the look you want.',
    ],
    terms: [],
  },
  couriers: {
    purpose: 'Couriers you use, and the shipments sent with them.',
    about: 'Courier partners and this production’s shipments, then shipments across productions. Once the studio connects its Shiprocket account, a shipment can be booked, its pickup requested, its label opened and its tracking followed from here; until then, a tracking reference shows only once the courier gave you one.',
    steps: [
      'Add a courier you use, or connect the studio’s Shiprocket account.',
      'Record a shipment, and book it through Shiprocket if connected.',
      'Follow its tracking, or update its status as it moves.',
    ],
    terms: [],
  },
  inventory: {
    purpose: 'What the organisation holds in stock.',
    about: 'Fabric, trims and accessories you hold, across productions, and where each one is. Restocking raises a purchase order with a vendor.',
    steps: [
      'Add an item and how much of it you hold.',
      'Check which items are low or out.',
      'Raise a purchase order with a vendor to restock.',
    ],
    terms: [],
  },
  patterns: {
    purpose: 'The organisation’s pattern library.',
    about: 'Patterns across workshops, each for a character and a workshop, with its file. A workshop’s own Patterns tab gives each one a reference code when it is sent.',
    steps: [
      'Upload a pattern for a character and a workshop.',
      'Filter by character or by workshop.',
      'Download its PDF when it has to go out.',
    ],
    terms: [],
  },
  'report-library': {
    purpose: 'Every printable document, and how many of each exist.',
    about: 'Each report says what it contains and what it reads. The count beside it is counted from the rows it would print.',
    steps: [
      'Pick a report.',
      'Read what it contains.',
      'Open it to print or save as PDF.',
    ],
    terms: [],
  },
  'budget-overview': {
    purpose: 'Every production’s budget, projection and spend.',
    about: 'Totals across your productions, what has been paid against the allocated budget, each plan split by category, and a card for each production saying whether it is over budget. Read from each script’s own budget plan: where a plan cannot make a projection, none is shown, and amounts in different currencies are never added together.',
    steps: [
      'Read the totals and the two charts.',
      'Find a production marked over budget.',
      'Open its plan to change rates or allocations.',
    ],
    terms: [],
  },
  'content-studio': {
    purpose: 'Your scripts, read page by page.',
    about: 'My Canvas lists every script in the organisation with the parser’s scene and page counts. A logline is one your team writes; nothing here is written by a model.',
    steps: [
      'Pick a script.',
      'Read it as a book, or print it.',
      'Send the current production’s script to Scene Studio.',
    ],
    terms: ['draft'],
  },
  'dh-moodboards': {
    purpose: 'Own boards and Pinterest references, tagged to project, movie and scene.',
    about: 'Your own reference boards, each tagged to a project, a movie, a scene and a client. Upload pictures or add a Pinterest pin by its link — you add the pin’s picture yourself, by pasting, dropping or choosing it, and say it is its creator’s and kept as an internal reference. Customize a picture to number the details on it, adjust its brightness, contrast and colour, and retag it. A production’s character and costume boards are made on Mood board.',
    steps: [
      'Make a board with + New board: name it and tag it.',
      'Upload images or add a Pinterest pin.',
      'Open a picture, or Customize it to point out details.',
    ],
    terms: [],
  },
  'dh-made-to-measure': {
    purpose: 'Your work across productions.',
    about: 'The Made to Measure Board: your personal clients, each with a photo, gender, role and a small note. Open a client and take them through seven steps — the top and the bottom (the garments, then the measurements, in centimetres or inches), reference images (uploaded, or picked from your moodboards), a timeline planned back from delivery, a budget in rupees with the advance and the balance, a design brief, and a review you can copy as a measurement sheet. Everything saves as you go. The production’s characters and actors keep their measurements on the Measurement Library.',
    steps: [
      'Pick a client, or add one with + Add client.',
      'Go through the steps: Top, Bottom, References, Timeline, Budget, Design brief.',
      'Check the Review and copy the measurement sheet for the tailor.',
    ],
    terms: [],
  },
  'dh-styling': {
    purpose: 'Try a design or a print on a garment, on a figure, in 2D.',
    about: 'The garment, its colour, how see-through it is and a print from this production’s references or an image you upload, drawn on a figure of the build you choose. It is a flat 2D drawing, not a 3D render.',
    steps: [
      'Pick a reference image, upload one, or drag one onto the figure.',
      'Choose the garment, its colour and the figure’s build.',
      'Check the try-on, then save it or send it to a tech pack.',
    ],
    terms: [],
  },
  'dh-tech-packs': {
    purpose: 'Specifications to send to a workshop.',
    about: 'A tech pack gathers the chosen designs and their specification, with who it is for and how urgent it is. Sending it tells the person it is assigned to, on their bell and under Needs you; with nobody assigned, it tells the studio’s owners and admins.',
    steps: [
      'Choose the designs.',
      'Write the specification and set its priority.',
      'Send it, or save it as a draft.',
    ],
    terms: [],
  },
  'dh-measurements': {
    purpose: 'Every character in one place, with size guidance for the workroom.',
    about: 'The Measurement Library: a size card for every character of the production, every actor and every personal client. Open a card for the full page. Its top is a folder with four tabs: Profile — the size in Indian, EU, UK and US terms, read off your size chart once the person is measured and set to Women or Men, with WhatsApp, city, height, Export PDF, Share with tailor and New measurement set — then Front & back, Tops and Bottoms, each a short list of measurements drawn on guide photographs, every one with its code (FB1, T3, B4…). Below the folder: guidance by garment; where each measurement sits on the chart; the chart itself, which you can edit to your own tailor’s; a training video; project sets with their own measurements; and all thirty-four measurements in four groups, with the same codes and notes. Everything saves as you type. The size chart is generic until you save your own.',
    steps: [
      'Open a card, or add someone with + Add character.',
      'Choose Women or Men, then measure on the Front & back, Tops and Bottoms tabs; New measurement set names a project on its Profile tab and measures it on the same tabs before you save it.',
      'Export the sheet as a PDF or share it with a tailor.',
    ],
    terms: [],
  },
  'dh-articles': {
    purpose: 'How your team does things, and the links, terms, videos and pictures it relies on.',
    about: 'Seven tabs: a knowledge base of articles you write, in folders; saved links, tagged by production; e-commerce bookmarks; favourite brands; a costume glossary with your own notes and pictures; videos in folders; and reference pictures. All of it is saved for your team.',
    steps: [
      'Make a folder, and write down how a thing is done.',
      'Look a term up in the glossary, and add what you know.',
      'Keep the videos and pictures worth coming back to.',
    ],
    terms: [],
  },
  'dh-clients': {
    purpose: 'The production houses and private clients you work for.',
    about: 'Production houses come from the directory, each with what you billed them this financial year, from 1 April; private clients are people you dress outside a production.',
    steps: [
      'Switch between production houses and personal clients.',
      'Open a house’s profile to see its productions.',
      'Add a personal client on their tab.',
    ],
    terms: [],
  },
  'dh-vendors': {
    purpose: 'Every vendor by category, and what each was paid.',
    about: 'Workshops and suppliers with what was paid to each. Raise a purchase order in one click, or import a list from a CSV after previewing it.',
    steps: [
      'Find the vendor by category.',
      'Check what they were paid.',
      'Raise a purchase order.',
    ],
    terms: [],
  },
  'dh-closet': {
    purpose: 'Your garments, planned and composed into looks.',
    about: 'A wardrobe by category, a work canvas for the week and occasions, a board to arrange a look and a Lookbook.',
    steps: [
      'Add a garment, with a photo if you have one.',
      'Push garments to a day or an occasion.',
      'Arrange them on the board and save the look.',
    ],
    terms: [],
  },
  'dh-brands': {
    purpose: 'Brands you return to.',
    about: 'Brands you work with, and the productions each one was used on.',
    steps: [
      'Add a brand.',
      'Note where it is based.',
      'See the productions it worked with.',
    ],
    terms: [],
  },
  'dh-shops': {
    purpose: 'Shops you buy from, saved as links.',
    about: 'Bookmarks your team saved. Each opens the shop in a new tab; nothing is read from the shop.',
    steps: [
      'Save a shop’s link.',
      'Say what you buy there.',
      'Open it when you need it.',
    ],
    terms: [],
  },
  'graphic-designers': {
    purpose: 'Costume illustrators, tailors, embroiderers and stylists to hire for your next production.',
    about: 'Freelancers who published a portfolio, as cards: their work, craft, city, rate and reviews. Search, filter by craft, show only those available now or the ones you saved. Open a card for the full portfolio, as a desktop page, a phone, or both; click a picture to see it large. Hire sends a request with the production, dates, budget and scope; Message sends a note; the freelancer reads both by email and here. Once a freelancer accepts your hire request you can review them, and a rating is the average of those reviews. A freelancer’s own account edits, previews, publishes and withdraws its portfolio and answers requests at the top. Below the Community is the talent your team keeps. When another studio wants to hire one of your freelancers, the request is listed above the talent your team keeps.',
    steps: [
      'Search, or pick a craft.',
      'Open a portfolio, then Hire or Message.',
      'Freelancers: Create your portfolio, then Publish to every studio.',
    ],
    terms: [],
  },
  marketplace: {
    purpose: 'Pieces listed by members of this organisation.',
    about: 'Costumes and materials listed to sell or rent within the organisation. Enquiries come to your inbox; there is no online payment.',
    steps: [
      'Browse the listings.',
      'Send an enquiry about a piece.',
      'List a piece of your own.',
    ],
    terms: [],
  },
};

export function helpFor(key: string): PageHelp | undefined {
  return HELP[key];
}

/**
 * What the Help panel shows for one page: its words already looked up. Read on the server (PageShell) and handed to
 * the panel, so a page's browser receives its own help and nothing of the other pages'.
 */
export interface PanelHelp {
  about: string;
  steps: readonly string[];
  terms: readonly Term[];
}

export function panelHelpFor(key: string): PanelHelp | undefined {
  const help = HELP[key];
  if (help === undefined) return undefined;
  return { about: help.about, steps: help.steps, terms: help.terms.map((k) => term(k)).filter((t) => t !== undefined) };
}
