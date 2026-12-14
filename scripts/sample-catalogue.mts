/**
 * SAMPLE CARDS FOR SIR'S PROFILE CARDS — so /admin ▸ Site ▸ Profile cards has
 * cards to style on every tab.
 *
 *     DATABASE_URL=… S3_…=… pnpm demo:catalogue            add them, once
 *     DATABASE_URL=… S3_…=… pnpm demo:catalogue --remove   take away exactly what this added
 *
 * Profile cards draws each page's real records (apps/web/app/admin/pcards).
 * Three of those pages read the platform's own catalogues, which only an admin
 * fills: the Shop (verified brands' live products), Movie merchandise (live
 * products) and Design Studio (published designs). On a new site all three are
 * empty, so the tabs have no card to show. The fourth, Marketplace, shows a
 * studio's own listings and those other studios publish; the demo studio's
 * listings stay inside it (scripts/seed-studio-pages.mts says why), so an admin
 * in another studio sees none.
 *
 * This adds, all of it marked as a sample where a person reads it:
 *   - SHOP: three verified brands, each named "(sample)", with six live
 *     products and a drawn picture each. Their descriptions say they are not
 *     for sale, and their stock is 0 so that is true: the Shop takes a cash on
 *     delivery order with no payments set up, and app.shop_place_order (0192)
 *     refuses only a product that is not live or out of stock. A sample with
 *     stock would take a real person's order for a garment nobody makes. No
 *     Instagram seller: a sample handle could be somebody's real account.
 *   - MOVIE MERCHANDISE: six live products, each named "(sample)", each with a
 *     drawn picture.
 *   - DESIGN STUDIO: six published designs, each named "(sample)", free, each
 *     with a drawn picture (which is also its download).
 *   - MARKETPLACE: the demo studio's listed pieces, published to every
 *     studio's marketplace through app.publish_listing, as the demo studio —
 *     their makers already read "Studio sample", "Workshop sample" or
 *     "(demo)". Only when the demo studio exists.
 *
 * It is NOT part of the demo seed: a sample an admin deletes must stay
 * deleted, and the demo seed is run again on every deploy that refreshes it.
 * Run it once; a second run adds nothing.
 *
 * REMOVE THEM BEFORE THE SHOP OPENS FOR REAL. A sample product is live in the
 * Shop, out of stock; an admin who raises its stock makes it orderable by cash
 * on delivery at once, payments or not. `--remove` deletes the brands, products,
 * merchandise and designs by their fixed ids, and takes the demo studio's listings
 * it publishes off the other studios' marketplaces (app.unpublish_listing),
 * found by their titles. Their pictures stay in the
 * picture store, as every CMS picture does once stored.
 *
 * Pictures are drawn (scripts/demo-art.mts) in colours no other tier uses, so
 * none can share a sha with a picture that has been on a mood board — 0227
 * refuses those everywhere on the portal, and would refuse these too.
 */
import { createHash } from 'node:crypto';
import process from 'node:process';

import postgres from 'postgres';

import { createS3Storage } from '@costume/api';

import {
  bagCard, fabricCard, footwearCard, formCard, garmentCard, hex, jewelleryCard, moodTile, patternCard, patternSheet, railCover,
} from './demo-art.mts';
import { DEV } from './seed.mts';

/** Fixed ids, `5a3b1e…` ("sample"), so a second run finds them and `--remove` takes exactly these. */
const id = (n: number): string => `5a3b1e00-0000-4000-8000-${n.toString().padStart(12, '0')}`;

const BRANDS = [
  { id: id(1), name: 'Kesar Threads (sample)', city: 'Jaipur', kind: 'brand' },
  { id: id(2), name: 'Noor Tailoring House (sample)', city: 'Lucknow', kind: 'made_to_measure' },
  { id: id(3), name: 'Indigo Loom (sample)', city: 'Kolkata', kind: 'budding_designer' },
] as const;

const NOT_FOR_SALE = 'A sample, added so the Shop page and its card design can be tried. It is not for sale.';

const SHOP: readonly { id: string; brand: string; name: string; category: string; rupees: number; made: 'made_to_measure' | 'ready_to_ship'; picture: () => Buffer }[] = [
  { id: id(11), brand: id(1), name: 'Saffron silk sherwani (sample)', category: 'Ethnic', rupees: 18499, made: 'ready_to_ship',
    picture: () => garmentCard({ garment: 'sherwani', cloth: hex('#d9922b'), trim: hex('#6e1d2f'), weave: 'silk' }) },
  { id: id(12), brand: id(1), name: 'Rani pink evening gown (sample)', category: 'Womenswear', rupees: 12999, made: 'ready_to_ship',
    picture: () => garmentCard({ garment: 'gown', cloth: hex('#cf3f7c'), trim: hex('#e9c46a'), weave: 'zari' }) },
  { id: id(13), brand: id(2), name: 'Tailored bandhgala jacket (sample)', category: 'Menswear', rupees: 15500, made: 'made_to_measure',
    picture: () => garmentCard({ garment: 'jacket', cloth: hex('#24324f'), trim: hex('#b89b5e'), weave: 'twill' }) },
  { id: id(14), brand: id(2), name: 'Chikankari kurta, made to measure (sample)', category: 'Ethnic', rupees: 4800, made: 'made_to_measure',
    picture: () => garmentCard({ garment: 'kurta', cloth: hex('#f3efe2'), trim: hex('#9db4a0'), weave: 'linen' }) },
  { id: id(15), brand: id(3), name: 'Embroidered potli bag (sample)', category: 'Accessories', rupees: 1950, made: 'ready_to_ship',
    picture: () => bagCard('potli', hex('#5d2b63'), hex('#e0b84f')) },
  { id: id(16), brand: id(3), name: 'Hand-stitched juttis (sample)', category: 'Footwear', rupees: 2400, made: 'ready_to_ship',
    picture: () => footwearCard('jutti', hex('#9a4a26'), hex('#d8b25a')) },
];

const MERCH: readonly { id: string; name: string; type: string; rupees: number; moq: number; stock: number; picture: () => Buffer }[] = [
  { id: id(21), name: 'Clapboard crew tee (sample)', type: 'T-shirt', rupees: 2200, moq: 25, stock: 120,
    picture: () => garmentCard({ garment: 'tee', cloth: hex('#2c2c34'), trim: hex('#f2c14e') }) },
  { id: id(22), name: 'Wrap-day hoodie (sample)', type: 'Hoodie', rupees: 3400, moq: 20, stock: 60,
    picture: () => garmentCard({ garment: 'sweater', cloth: hex('#5b6b3a'), trim: hex('#efe6cf'), weave: 'knit' }) },
  { id: id(23), name: 'Costume department jacket (sample)', type: 'Jacket', rupees: 5200, moq: 10, stock: 30,
    picture: () => garmentCard({ garment: 'jacket', cloth: hex('#3b2a4d'), trim: hex('#e7a95b'), weave: 'twill' }) },
  { id: id(24), name: 'Script-to-screen tote (sample)', type: 'Tote bag', rupees: 2000, moq: 50, stock: 200,
    picture: () => bagCard('tote', hex('#d8cdb4'), hex('#8a3b2e')) },
  { id: id(25), name: 'Block-print poster (sample)', type: 'Poster', rupees: 2500, moq: 30, stock: 80,
    picture: () => patternCard(hex('#f4ead5'), hex('#b4452f'), 'butti') },
  { id: id(26), name: 'Silk premiere scarf (sample)', type: 'Scarf', rupees: 2800, moq: 20, stock: 45,
    picture: () => fabricCard(hex('#1f5f6b'), 'silk', hex('#f0c75e')) },
];

const DESIGNS: readonly { id: string; title: string; category: string; picture: () => Buffer }[] = [
  { id: id(31), title: 'Kurta block, five sizes (sample)', category: 'Pattern', picture: () => patternSheet(7) },
  { id: id(32), title: 'Period drama mood board (sample)', category: 'Mood board template',
    picture: () => moodTile([hex('#6d4c3d'), hex('#c9a66b'), hex('#2f3e46'), hex('#e8dcc4')], { garment: 'greatcoat', cloth: hex('#4a3b31'), weave: 'twill' }) },
  { id: id(33), title: 'Fit sheet for a fitted blouse (sample)', category: 'Fit sheet',
    picture: () => formCard({ garment: 'blouse', cloth: hex('#b83b5e'), trim: hex('#f6d186') }) },
  { id: id(34), title: 'Festival look style board (sample)', category: 'Style board',
    picture: () => railCover(hex('#f1e4d0'), [
      { garment: 'kurta', cloth: hex('#e07a5f'), weave: 'linen' },
      { garment: 'dress', cloth: hex('#3d405b'), trim: hex('#f2cc8f') },
      { garment: 'waistcoat', cloth: hex('#81b29a'), weave: 'zari' },
    ]) },
  { id: id(35), title: 'Sherwani tech pack (sample)', category: 'Tech pack',
    picture: () => garmentCard({ garment: 'sherwani', cloth: hex('#efe3c8'), trim: hex('#8c6d3f'), weave: 'zari' }) },
  { id: id(36), title: 'Temple necklace customisation (sample)', category: 'Design customization', picture: () => jewelleryCard('temple') },
];

const PURPOSE = 'sample_catalogue';

class Refused extends Error {}

async function main(): Promise<void> {
  const remove = process.argv.includes('--remove');
  const pgPort = process.env['POSTGRES_PORT'] ?? '5432';
  const ownerUrl = (process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${pgPort}/costume`).trim();
  const log = (line: string): void => { process.stdout.write(`${line}\n`); };
  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    if (remove) await removeAll(sql, log);
    else await addAll(sql, log);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function addAll(sql: postgres.Sql, log: (s: string) => void): Promise<void> {
  // The demo user wrote the demo; on a site without one, the platform's admin.
  const [author] = await sql<{ id: string }[]>`
    select id::text from users where id = ${DEV.userId}::uuid or is_platform_admin order by (id = ${DEV.userId}::uuid) desc, created_at, id limit 1`;
  if (author === undefined) throw new Refused('There is no demo user and no platform admin to record as the author. Sign in once as the owner first.');

  // Pictures are stored before the transaction: a PUT is not something a rollback undoes. Same bytes, same key.
  const minioPort = process.env['MINIO_PORT'] ?? '9000';
  const storage = createS3Storage({
    endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${minioPort}`,
    region: process.env['S3_REGION'] ?? 'us-east-1',
    bucket: process.env['S3_BUCKET'] ?? 'costume-dev',
    accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
    secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
  });
  const shaOf = new Map<string, { sha: string; size: number }>();
  for (const x of [...SHOP, ...MERCH, ...DESIGNS]) {
    const bytes = x.picture();
    const sha = createHash('sha256').update(bytes).digest('hex');
    if ([...shaOf.values()].some((p) => p.sha === sha)) throw new Error(`impossible: two samples drew the same picture (${x.id})`);
    await storage.put(`cms/${sha}`, new Uint8Array(bytes), 'image/png');
    shaOf.set(x.id, { sha, size: bytes.length });
  }
  const pic = (itemId: string): { sha: string; size: number } => {
    const p = shaOf.get(itemId);
    if (p === undefined) throw new Error(`impossible: no picture was drawn for ${itemId}`);
    return p;
  };

  const made: Record<string, number> = {};
  const add = (what: string, n: number): void => { made[what] = (made[what] ?? 0) + n; };
  let published = 0;
  let pending = 0;
  let demo = false;
  await sql.begin(async (tx) => {
    for (const p of shaOf.values()) {
      add('pictures', (await tx`insert into cms_images (sha256, content_type, byte_size, purpose, created_by)
        values (${p.sha}, 'image/png', ${p.size}, ${PURPOSE}, ${author.id}::uuid) on conflict do nothing returning sha256`).length);
    }
    for (const b of BRANDS) {
      add('brands', (await tx`insert into cms_brands (id, name, city, kind, status, channel, created_by)
        values (${b.id}::uuid, ${b.name}, ${b.city}, ${b.kind}, 'verified', 'brand', ${author.id}::uuid) on conflict (id) do nothing returning id`).length);
    }
    for (const s of SHOP) {
      // Stock 0: a sample must not take a cash on delivery order (the header says why).
      const row = await tx`insert into cms_shop_products (id, brand_id, name, category, price_minor, stock, fulfilment, status, description, created_by)
        values (${s.id}::uuid, ${s.brand}::uuid, ${s.name}, ${s.category}, ${s.rupees * 100}, 0, ${s.made}, 'live', ${NOT_FOR_SALE}, ${author.id}::uuid)
        on conflict (id) do nothing returning id`;
      add('shop products', row.length);
      // Its picture only with the product it was drawn for: one an admin has since changed is theirs.
      if (row.length > 0) await tx`insert into cms_shop_product_images (product_id, image_sha, position, added_by) values (${s.id}::uuid, ${pic(s.id).sha}, 0, ${author.id}::uuid)`;
    }
    for (const m of MERCH) {
      add('merchandise', (await tx`insert into cms_merch_products (id, name, product_type, price_rupees, moq, stock, template, status, image_sha, created_by, updated_by)
        values (${m.id}::uuid, ${m.name}, ${m.type}, ${m.rupees}, ${m.moq}, ${m.stock}, 'Flat mockup', 'Live', ${pic(m.id).sha}, ${author.id}::uuid, ${author.id}::uuid)
        on conflict (id) do nothing returning id`).length);
    }
    for (const d of DESIGNS) {
      add('designs', (await tx`insert into cms_designs (id, title, category, price_rupees, status, image_sha, created_by, updated_by)
        values (${d.id}::uuid, ${d.title}, ${d.category}, 0, 'Published', ${pic(d.id).sha}, ${author.id}::uuid, ${author.id}::uuid)
        on conflict (id) do nothing returning id`).length);
    }

    // The demo studio's listed pieces, published as that studio, through the function the app calls.
    const [studio] = await tx<{ source: string }[]>`select source from orgs where id = ${DEV.orgId}::uuid`;
    demo = studio?.source === 'demo';
    if (demo) {
      await tx`select set_config('app.current_org', ${DEV.orgId}, true)`;
      await tx`select set_config('app.current_user', ${DEV.userId}, true)`;
      const listed = await tx<{ id: string }[]>`
        select l.id::text from market_listings l
        where l.org_id = ${DEV.orgId}::uuid and l.status = 'listed' and l.title = any(${LISTING_TITLES as unknown as string[]})
          and not exists (select 1 from public_listings p where p.listing_id = l.id)
        order by l.created_at, l.id`;
      for (const l of listed) {
        await tx`select app.publish_listing(${l.id}::uuid)`;
        published += 1;
      }
      const [w] = await tx<{ n: string }[]>`select count(*)::text as n from public_listings where poster_org_id = ${DEV.orgId}::uuid and review <> 'approved'`;
      pending = Number(w?.n ?? '0');
    }
  });

  const line = Object.entries(made).map(([k, n]) => `${n} ${k}`).join(' · ');
  log(`sample catalogue: ${line}`);
  log(demo
    ? `sample catalogue: ${published} of the demo studio's listed pieces published to every studio's marketplace${pending > 0 ? ` (${pending} waiting for review in Moderation)` : ''}`
    : 'sample catalogue: no demo studio here, so no marketplace pieces were published');
  if (Object.values(made).every((n) => n === 0) && published === 0) log('sample catalogue: already present — nothing was added');
}

/** Tier N's listed pieces (scripts/seed-demo.mts), by title: the only ones this publishes or takes back. */
const LISTING_TITLES = ['Brocade waistcoat', 'Linen day tunic', 'Zardozi lehenga', 'Ikat jacket', 'Chikankari kurta'] as const;

async function removeAll(sql: postgres.Sql, log: (s: string) => void): Promise<void> {
  const removed: Record<string, number> = {};
  await sql.begin(async (tx) => {
    const ids = (xs: readonly { id: string }[]): string[] => xs.map((x) => x.id);
    // Pictures go with their product (on delete cascade); the products before their brands, which they reference.
    removed['shop products'] = (await tx`delete from cms_shop_products where id = any(${ids(SHOP)}::uuid[]) returning id`).length;
    removed['brands'] = (await tx`delete from cms_brands where id = any(${ids(BRANDS)}::uuid[]) and not exists (
      select 1 from cms_shop_products p where p.brand_id = cms_brands.id) returning id`).length;
    removed['merchandise'] = (await tx`delete from cms_merch_products where id = any(${ids(MERCH)}::uuid[]) returning id`).length;
    removed['designs'] = (await tx`delete from cms_designs where id = any(${ids(DESIGNS)}::uuid[]) returning id`).length;
    // Taken back as the demo studio, through the function the app calls.
    await tx`select set_config('app.current_org', ${DEV.orgId}, true)`;
    await tx`select set_config('app.current_user', ${DEV.userId}, true)`;
    const shared = await tx<{ id: string }[]>`select l.id::text from market_listings l join public_listings p on p.listing_id = l.id
      where l.org_id = ${DEV.orgId}::uuid and l.title = any(${LISTING_TITLES as unknown as string[]})`;
    for (const l of shared) await tx`select app.unpublish_listing(${l.id}::uuid)`;
    removed['published marketplace pieces'] = shared.length;
  });
  log(`sample catalogue removed: ${Object.entries(removed).map(([k, n]) => `${n} ${k}`).join(' · ')}`);
  const kept = await sql<{ n: string }[]>`select count(*)::text as n from cms_brands where id = any(${BRANDS.map((b) => b.id)}::uuid[])`;
  if (Number(kept[0]?.n ?? '0') > 0) log('sample catalogue: a sample brand was kept, because an admin has given it a product of their own');
}

main().catch((e: unknown) => {
  process.stderr.write(`${e instanceof Refused ? 'refused' : 'failed'}: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
