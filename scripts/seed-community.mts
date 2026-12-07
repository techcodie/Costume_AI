/**
 * TIER S OF THE DEMO SEED — the teacher's Measurement Library and Community (27 November 2026).
 *
 * THE LIBRARY. The demo studio's three measured characters (tier B) get size
 * profiles — Women or Men read from their character profiles (tier L), never
 * guessed; groups; and the library's eight more measurements — and one of them
 * a project set. The measurements stay the sample ones tier B wrote, whose
 * note says they are not a real fitting.
 *
 * THE COMMUNITY. Eight sample freelancers, one or two per craft, each in a
 * sample studio of their own (`orgs.source = 'demo'`) with an account nobody
 * can sign in to (no password, an address at `.invalid`, which no mail can
 * reach), and a published portfolio marked `is_sample`, which every screen
 * labels "Sample". Their pictures are drawn here (scripts/demo-art.mts): flat
 * illustrations, never photographs; tier T (seed-demo.mts) later adds a face
 * and a workroom photograph from sir's own design file, on the demo account
 * only, where one fits the craft. Deliberately absent: reviews, references,
 * contact details and Instagram handles — a sample must not invent a
 * stranger's praise, a number somebody might call, or a handle that may belong
 * to a real account.
 *
 * Idempotent: a second run finds every row by its fixed id or address and
 * adds nothing.
 */
import { createHash } from 'node:crypto';

import type postgres from 'postgres';

import { fabricCard, formCard, garmentCard, hex, moodTile, patternSheet, railCover, swatchTile, type Look } from './demo-art.mts';
import { DEV } from './seed.mts';

type Log = (s: string) => void;
interface Storage { put(key: string, bytes: Uint8Array, type: string): Promise<void> }
interface Core { storageKeyFor(orgId: string, projectId: string, sha256: string): string }
interface Lead { name: string; id: string }

const sid = (n: number): string => `dec0de01-0000-4000-8000-${String(n).padStart(12, '0')}`;
const C = (h: string) => hex(h);

type Category = 'illustration' | 'tailoring' | 'embroidery' | 'textile' | 'styling' | 'accessories';
interface Sample {
  slug: string; name: string; role: string; category: Category; city: string; caption: string; bio: string; years: number;
  rate: [string, string]; tags: string[]; tools: string[]; skills: [string, number][]; jobs: [string, string, string][];
  education: [string, string][]; services: [string, string][]; available: boolean; reply: string; languages: string;
  works: [string, string, () => Buffer][];
}

const look = (garment: Look['garment'], cloth: string, trim?: string, weave?: Look['weave']): Look =>
  ({ garment, cloth: C(cloth), ...(trim === undefined ? {} : { trim: C(trim) }), ...(weave === undefined ? {} : { weave }) });

/** Invented people and invented productions; every one is labelled Sample on screen. */
const SAMPLES: readonly Sample[] = [
  {
    slug: 'meher-joshi', name: 'Meher Joshi', role: 'Costume Illustrator', category: 'illustration', city: 'Mumbai, IN',
    caption: 'Period croquis and colour keys a whole department can build from.',
    bio: 'Starts from the script breakdown, then thumbnails, full-figure croquis and colour keys for the workroom.',
    years: 9, rate: ['₹3,500', '/ design'], tags: ['Period drama', 'Croquis', 'Colour keys'], tools: ['Gouache', 'Procreate'],
    skills: [['Gouache', 86], ['Procreate', 78], ['Croquis', 90]], jobs: [['A period feature', 'Feature · 2025', 'Croquis and colour keys for the principal cast.'], ['An OTT drama series', 'Series · 2024', 'Silhouette studies for eight episodes.']],
    education: [['Fashion design diploma', 'Design school · 2013']], services: [['Croquis', '₹3,500 / design'], ['Package of five', '10% off'], ['Revisions', '2 rounds included']],
    available: true, reply: 'about 2 hrs', languages: 'English, Hindi, Marathi',
    works: [['Ball gown, colour key', 'Croquis', () => formCard(look('gown', '#8a2d4a', '#c8a14a', 'silk'))], ['Winter coat study', 'Silhouette', () => formCard(look('greatcoat', '#2f4f6a', '#c8a14a', 'twill'))], ['Courtier jacket', 'Colour key', () => formCard(look('sherwani', '#6b2d2a', '#c8a14a', 'zari'))], ['Moodboard, act two', 'Moodboard', () => moodTile([C('#8a2d4a'), C('#d9cbb3'), C('#2f4f6a')], look('dress', '#8a2d4a'))]],
  },
  {
    slug: 'imtiaz-qureshi', name: 'Imtiaz Qureshi', role: 'Master Tailor and Pattern Cutter', category: 'tailoring', city: 'Kalyan, IN',
    caption: 'Hand-padded jackets and period suits, cut to the actor.',
    bio: 'Cuts from your measurement card, makes a toile first, and keeps two fittings in every quote.',
    years: 18, rate: ['₹6,500', '/ garment'], tags: ['Bespoke suits', 'Pattern cutting'], tools: ['Hand padding', 'Drafting'],
    skills: [['Pattern drafting', 92], ['Hand padding', 88], ['Fitting', 84]], jobs: [['A stage revival', 'Theatre · 2025', 'Twelve period suits, two fittings each.'], ['A crime series', 'Series · 2023', 'Uniform jackets in multiples.']],
    education: [['Apprenticeship under a master cutter', 'Hands-on · 2004 to 2009']], services: [['Garment', '₹6,500'], ['Toile first', 'Included'], ['Rush delivery', '+25%']],
    available: true, reply: 'same day', languages: 'Hindi, Marathi, English',
    works: [['Single breasted, hand padded', 'Tailoring', () => garmentCard(look('suit', '#1f2a37', '#c8a14a', 'twill'))], ['Bodice and sleeve block', 'Pattern', () => patternSheet(6)], ['Wool herringbone', 'Swatch', () => fabricCard(C('#5a5048'), 'twill')], ['Waistcoat, double breasted', 'Tailoring', () => garmentCard(look('waistcoat', '#6b5a3a', '#c8a14a', 'check'))]],
  },
  {
    slug: 'lata-deshmukh', name: 'Lata Deshmukh', role: 'Zardozi and Aari Embroiderer', category: 'embroidery', city: 'Lucknow, IN',
    caption: 'Gold-thread work with a team of artisans, photographed at every stage.',
    bio: 'Runs a karkhana for heavy embroidery on royal and bridal costume. Sends photographs at every stage for approval.',
    years: 14, rate: ['₹1,800', '/ sq. ft.'], tags: ['Zardozi', 'Aari work', 'Bridal'], tools: ['Adda frame', 'Zari thread'],
    skills: [['Zardozi', 94], ['Aari', 88], ['Sequin work', 76]], jobs: [['A historical feature', 'Feature · 2025', 'The hero lehenga and two dupattas.'], ['A wedding special', 'Special · 2023', 'Borders for a full cast.']],
    education: [['Family karkhana apprenticeship', 'Hands-on · 2008 to 2012']], services: [['Per sq. ft.', '₹1,800'], ['Stage photographs', 'Included']],
    available: true, reply: 'about 4 hrs', languages: 'Hindi, Urdu, English',
    works: [['Gold on velvet, macro', 'Zardozi', () => fabricCard(C('#5a1e2e'), 'zari')], ['Border on silk', 'Motif', () => swatchTile(C('#2f4f3a'), 'silk')], ['Velvet panel', 'Motif', () => fabricCard(C('#3a1e4a'), 'velvet')]],
  },
  {
    slug: 'kabir-sethi', name: 'Kabir Sethi', role: 'Block Print and Textile Artist', category: 'textile', city: 'Jaipur, IN',
    caption: 'Hand-carved block repeats in your colourway, any yardage.',
    bio: 'Carves custom blocks from a designer’s motif and prints sample yardage within a week, so a look is tested before the bolt is made.',
    years: 8, rate: ['₹250', '/ metre'], tags: ['Block print', 'Indigo', 'Custom repeats'], tools: ['Teak blocks', 'Natural dyes'],
    skills: [['Block carving', 85], ['Natural dyes', 80], ['Repeats', 88]], jobs: [['A family drama', 'Series · 2025', 'Three colourways in six days.']],
    education: [['Textile design degree', 'Design college · 2018']], services: [['Printed metre', '₹250'], ['Sample yardage', 'Within a week']],
    available: true, reply: 'about 3 hrs', languages: 'Hindi, English',
    works: [['Indigo leaf repeat', 'Block print', () => fabricCard(C('#2a3f6a'), 'linen')], ['Madder rosette', 'Colourway', () => swatchTile(C('#8a3a2a'), 'linen')], ['Moss leaf', 'Colourway', () => swatchTile(C('#4a5a3a'), 'linen')]],
  },
  {
    slug: 'tara-menon', name: 'Tara Menon', role: 'Wardrobe Stylist', category: 'styling', city: 'Bandra, Mumbai',
    caption: 'Full character wardrobes, from script breakdown to the rack on set.',
    bio: 'Breaks down the script, builds a look per character and runs the rack on set, with continuity photographs every day.',
    years: 10, rate: ['₹12,000', '/ day'], tags: ['Contemporary', 'Character looks', 'Continuity'], tools: ['Shot tracker', 'Steamer'],
    skills: [['Character looks', 90], ['Continuity', 92], ['Sourcing', 82]], jobs: [['A city drama series', 'Series · 2025', 'Looks for eleven characters.'], ['A short film', 'Short · 2023', 'The rack, start to wrap.']],
    education: [['Fashion styling diploma', 'Design school · 2014']], services: [['Styling day', '₹12,000'], ['Continuity log', 'Included']],
    available: false, reply: 'about 1 day', languages: 'English, Hindi, Malayalam',
    works: [['Station master, day look', 'Lookbook', () => railCover(C('#e9e2d3'), [look('coat', '#4a4f4a'), look('kurta', '#d9cbb3'), look('trousers', '#2f3a4a')])], ['Evening look', 'Lookbook', () => garmentCard(look('dress', '#2f2a4a', '#c8a14a', 'silk'))], ['Era moodboard', 'Moodboard', () => moodTile([C('#4a4f4a'), C('#d9cbb3'), C('#8a5a2e')], look('raincoat', '#6b5a3a'))]],
  },
  {
    slug: 'neel-bhatt', name: 'Neel Bhatt', role: 'Jewellery and Props Maker', category: 'accessories', city: 'Delhi, IN',
    caption: 'Period pieces that read well on camera and stay light to wear.',
    bio: 'Models, casts and finishes jewellery and props from references or your own sketch.',
    years: 12, rate: ['₹2,200', '/ piece'], tags: ['Period jewellery', 'Headpieces', 'Metalwork'], tools: ['Wax carving', 'Casting'],
    skills: [['Casting', 84], ['Wax carving', 80], ['Finishing', 86]], jobs: [['A historical feature', 'Feature · 2025', 'Headpieces for the court scenes.']],
    education: [['Jewellery design diploma', 'Design institute · 2013']], services: [['Piece', '₹2,200'], ['Set of five', '10% off']],
    available: true, reply: 'about 5 hrs', languages: 'Hindi, Punjabi, English',
    works: [['Brass and lac on velvet', 'Necklace', () => fabricCard(C('#2a1e3a'), 'zari', C('#d8b45a'))], ['Cape clasp study', 'Headpiece', () => garmentCard(look('cape', '#3a2a1e', '#d8b45a', 'velvet'))], ['Gold palette', 'Moodboard', () => moodTile([C('#d8b45a'), C('#6b2d2a'), C('#2a1e3a')], look('cape', '#2a1e3a'))]],
  },
  {
    slug: 'ira-fernandes', name: 'Ira Fernandes', role: 'Costume Illustrator', category: 'illustration', city: 'Goa, IN',
    caption: 'Watercolour plates with the pattern notes in the margin.',
    bio: 'Paints period plates and exports clean colour keys for workrooms in any country.',
    years: 12, rate: ['₹4,000', '/ plate'], tags: ['Watercolour', 'Fashion plates'], tools: ['Watercolour', 'Ink'],
    skills: [['Watercolour', 92], ['Ink', 84]], jobs: [['A stage musical', 'Theatre · 2024', 'Plates for the ensemble.']],
    education: [['Fine arts degree', 'Art college · 2012']], services: [['Plate', '₹4,000']],
    available: true, reply: 'about 6 hrs', languages: 'English, Konkani, Hindi',
    works: [['Spencer jacket plate', 'Fashion plate', () => formCard(look('spencer', '#2f5a4a', '#c8a14a'))], ['Blouse and skirt', 'Fashion plate', () => formCard(look('blouse', '#d9cbb3', '#8a2d4a'))]],
  },
  {
    slug: 'sameer-pawar', name: 'Sameer Pawar', role: 'Uniform and Leather Specialist', category: 'tailoring', city: 'Pune, IN',
    caption: 'Uniforms in multiples, aged to the story.',
    bio: 'Builds uniforms and leather pieces in multiples, then ages each one to match the scene.',
    years: 11, rate: ['₹4,800', '/ garment'], tags: ['Uniforms', 'Distressing'], tools: ['Industrial machine', 'Dye'],
    skills: [['Uniforms', 90], ['Ageing', 86]], jobs: [['A war feature', 'Feature · 2025', 'Twelve uniforms, each aged differently.']],
    education: [['Tailoring course', 'Trade institute · 2012']], services: [['Garment', '₹4,800'], ['Ageing', 'Included']],
    available: false, reply: 'about 1 day', languages: 'Marathi, Hindi, English',
    works: [['Service tunic, aged', 'Uniform', () => garmentCard(look('tunic', '#4a5a3a', '#c8a14a', 'twill'))], ['Greatcoat', 'Uniform', () => garmentCard(look('greatcoat', '#3a3f3a', '#c8a14a', 'twill'))]],
  },
];

export async function tierS(sql: postgres.Sql, storage: Storage, core: Core, leads: readonly Lead[], log: Log): Promise<void> {
  const [alexei, maria, dubrov] = leads;
  let library = 0;
  let made = 0;

  /* ── the Measurement Library on the demo studio ── */
  await sql.begin(async (tx) => {
    const profiles: [Lead | undefined, string, string[], Record<string, string>][] = [
      [alexei, 'Lead', ['Principal cast', 'Uniforms'], { 'Upper body': 'Broad back: add 2 cm across the shoulder blades.' }],
      [maria, 'Lead', ['Principal cast'], { Arms: 'Prefers a high, close armhole.' }],
      [dubrov, 'Supporting', ['Supporting cast', 'Coat'], {}],
    ];
    for (const [who, role, groups, notes] of profiles) {
      if (who === undefined) continue;
      // Women or Men only from what the character profile already says; anything else stays unset.
      const [p] = await tx<{ gender: string | null }[]>`select gender from character_profiles where character_id = ${who.id}::uuid`;
      const gender = p?.gender === 'female' || p?.gender === 'male' ? p.gender : null;
      const r = await tx`insert into size_profiles (org_id, character_id, role, gender, groups, group_notes, created_by)
        values (${DEV.orgId}::uuid, ${who.id}::uuid, ${role}, ${gender}, ${tx.array(groups)}, ${tx.json(notes)}, ${DEV.userId}::uuid)
        on conflict do nothing returning id`;
      library += r.length;
    }
    // The eight more, only on the sample rows tier B wrote, and only where nobody has measured them since.
    const more: [Lead | undefined, number, number, number, number, number, number, number, number][] = [
      [alexei, 160, 45, 47, 49, 31, 61, 29, 108], [maria, 148, 40, 41, 42, 26, 51, 26, 101], [dubrov, 152, 46, 48, 52, 33, 64, 30, 104],
    ];
    for (const [who, body, nape, front, armhole, elbow, lowerThigh, crotch, trouser] of more) {
      if (who === undefined) continue;
      const r = await tx`update character_measurements set body_length_cm = ${body}, nape_to_waist_cm = ${nape}, front_waist_length_cm = ${front},
          armhole_cm = ${armhole}, elbow_cm = ${elbow}, lower_thigh_cm = ${lowerThigh}, crotch_depth_cm = ${crotch}, trouser_length_cm = ${trouser}
        where character_id = ${who.id}::uuid and notes like 'Sample measurements%' and body_length_cm is null returning character_id`;
      library += r.length;
    }
    // The folder card's five (0144), the same way: sample rows only, and only where nobody has measured them since.
    const folder: [Lead | undefined, number, number, number, number, number][] = [
      [alexei, 142, 84, 92, 8, 36], [maria, 134, 70, 80, 9, 33], [dubrov, 138, 90, 98, 8, 37],
    ];
    for (const [who, toAnkle, highWaist, lowWaist, neckDepth, halfCrotch] of folder) {
      if (who === undefined) continue;
      const r = await tx`update character_measurements set shoulder_to_ankle_cm = ${toAnkle}, high_waist_cm = ${highWaist}, low_waist_cm = ${lowWaist},
          neck_depth_cm = ${neckDepth}, half_crotch_cm = ${halfCrotch}
        where character_id = ${who.id}::uuid and notes like 'Sample measurements%' and shoulder_to_ankle_cm is null returning character_id`;
      library += r.length;
    }
    if (maria !== undefined) {
      const r = await tx`insert into measurement_sets (org_id, character_id, project_label, movie, scene, measurements, group_notes, note, created_by)
        select ${DEV.orgId}::uuid, ${maria.id}::uuid, 'Winter unit', null, 'Scene 14, the station', ${tx.json({ chestCm: 89, waistCm: 69, hipsCm: 95, heightCm: 168 })},
          ${tx.json({})}, 'Sample set — seeded demo data, not a real fitting.', ${DEV.userId}::uuid
        where not exists (select 1 from measurement_sets where character_id = ${maria.id}::uuid and project_label = 'Winter unit')
        returning id`;
      library += r.length;
    }
  });

  /* ── the Community's sample freelancers ── */
  for (const [i, s] of SAMPLES.entries()) {
    const orgId = sid(1101 + i);
    const email = `sample-${s.slug}@samples.costumeai.invalid`;
    const pictures: { sha: string; key: string; size: number; title: string; tag: string }[] = [];
    for (const [title, tag, draw] of s.works) {
      const bytes = draw();
      const sha = createHash('sha256').update(bytes).digest('hex');
      const key = core.storageKeyFor(orgId, 'org', sha);
      await storage.put(key, new Uint8Array(bytes), 'image/png');
      pictures.push({ sha, key, size: bytes.length, title, tag });
    }
    await sql.begin(async (tx) => {
      await tx`insert into orgs (id, org_id, name, source) values (${orgId}::uuid, ${orgId}::uuid, ${`${s.name} (sample freelancer)`}, 'demo') on conflict do nothing`;
      await tx`insert into users (email, display_name, persona) values (${email}, ${s.name}, 'freelancer') on conflict do nothing`;
      const [u] = await tx<{ id: string }[]>`select id::text from users where lower(email) = ${email}`;
      if (u === undefined) throw new Error(`the sample freelancer ${s.slug} could not be made`);
      await tx`insert into memberships (org_id, user_id, role) values (${orgId}::uuid, ${u.id}::uuid, 'owner') on conflict (org_id, user_id) do nothing`;
      const [p] = await tx<{ id: string }[]>`
        insert into freelancer_portfolios (org_id, user_id, name, role, category, city, caption, bio, years, rate_text, rate_per, tags, tools,
          skills, jobs, education, services, available, reply_time, languages, is_sample, updated_by)
        values (${orgId}::uuid, ${u.id}::uuid, ${s.name}, ${s.role}, ${s.category}, ${s.city}, ${s.caption}, ${s.bio}, ${s.years}, ${s.rate[0]}, ${s.rate[1]},
          ${tx.array(s.tags)}, ${tx.array(s.tools)}, ${tx.json(s.skills.map(([name, level]) => ({ name, level })))},
          ${tx.json(s.jobs.map(([title, detail, note]) => ({ title, detail, note })))}, ${tx.json(s.education.map(([title, detail]) => ({ title, detail })))},
          ${tx.json(s.services.map(([label, value]) => ({ label, value })))}, ${s.available}, ${s.reply}, ${s.languages}, true, ${u.id}::uuid)
        on conflict (user_id) do nothing returning id`;
      if (p === undefined) return; // already seeded
      for (const [k, pic] of pictures.entries()) {
        const [f] = await tx<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
          values (${orgId}::uuid, 'picture', ${pic.key}, ${pic.sha}, ${pic.size}, 'image/png', ${`${s.slug}-${k + 1}.png`}, ${u.id}::uuid) returning id`;
        await tx`insert into portfolio_works (org_id, portfolio_id, file_id, title, tag, position, created_by)
          values (${orgId}::uuid, ${p.id}::uuid, ${f?.id ?? ''}::uuid, ${pic.title}, ${pic.tag}, ${k}, ${u.id}::uuid)`;
      }
      // Published as that freelancer, through the same function the app calls.
      await tx`select set_config('app.current_org', ${orgId}, true)`;
      await tx`select set_config('app.current_user', ${u.id}, true)`;
      await tx`select app.publish_portfolio(${p.id}::uuid)`;
      made += 1;
    });
  }

  if (library + made === 0) { log('  tier S  already in place — nothing changed'); return; }
  log(`  tier S  ${library} Measurement Library rows (size profiles, the eight more, the folder card's five, a project set) · ${made} sample freelancer portfolios published, marked Sample`);
}
