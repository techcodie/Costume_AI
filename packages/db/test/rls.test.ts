/**
 * RLS ACTUALLY ISOLATES — proved against a live Postgres, not asserted.
 *
 * An unenforced policy is a comment. `\d` showing "Policies: ..." proves the
 * policy EXISTS, not that it APPLIES, and the gap between those two is where
 * every RLS bug lives:
 *
 *   - The table owner bypasses its own policies unless FORCE is set. Migrations
 *     run as the owner, so an app connecting as the owner sees everything while
 *     every inspection says it is protected.
 *   - A policy with USING and no WITH CHECK isolates reads and lets one org
 *     INSERT a row stamped with another org's id.
 *   - Isolation that holds for `select * from scenes` can still leak through a
 *     JOIN or an aggregate, which is what the application actually issues.
 *
 * So this suite connects AS costume_app — the non-owner application role — and
 * every assertion goes through that connection. Running it as the owner would
 * pass and prove nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';

import { connect, withOrg, type Database } from '../src/client.js';
import { migrate, resetSchema } from '../src/migrate.js';
import { initialOrderKeys } from '../src/order-key.js';

/** APP_URL is the application role: owns nothing, and therefore bypasses nothing. */
import { APP_URL, OWNER_URL } from './db-url.js';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';

let app: { db: Database; close: () => Promise<void> };

/**
 * Assert a write was refused BY THE POLICY, checking the whole cause chain.
 *
 * Drizzle wraps the driver error, so `toThrow(/row-level security/)` matches
 * against "Failed query: insert into ..." and fails even when the policy did
 * exactly its job. Matching the wrapper instead would be a test that passes on
 * ANY error — including a syntax error, a missing column, or a dropped table —
 * which is a green test for a schema that no longer isolates anything.
 */
async function expectPolicyRejection(run: () => Promise<unknown>): Promise<void> {
  let caught: unknown;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  expect(caught, 'the write was ALLOWED — the policy did not refuse it').toBeDefined();
  const chain: string[] = [];
  for (let e: unknown = caught; e instanceof Error; e = (e as { cause?: unknown }).cause) {
    chain.push(e.message);
  }
  expect(
    chain.some((m) => /row-level security/i.test(m)),
    `refused, but not by RLS. Cause chain: ${chain.join(' <- ')}`,
  ).toBe(true);
}

/** Seed as the OWNER, read as the APP. Seeding through RLS would beg the question. */
async function seed(): Promise<void> {
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    for (const [orgId, name, title] of [
      [ORG_A, 'Alpha Pictures', 'The Winter Palace'],
      [ORG_B, 'Beta Films', 'Harbour Road'],
    ] as const) {
      await owner`insert into orgs (id, org_id, name) values (${orgId}, ${orgId}, ${name})`;
      const [project] = await owner<{ id: string }[]>`
        insert into projects (org_id, title) values (${orgId}, ${title}) returning id`;
      const [script] = await owner<{ id: string }[]>`
        insert into scripts (org_id, project_id, sha256, source_format, parser_version, page_count)
        values (${orgId}, ${project?.id ?? ''}, ${`sha-${orgId}`}, 'text', '1.0.0', 10)
        returning id`;
      const keys = initialOrderKeys(3);
      for (let i = 0; i < 3; i += 1) {
        const [scene] = await owner<{ id: string }[]>`
          insert into scenes (
            org_id, project_id, script_id, scene_index, order_key, fingerprint,
            slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id,
            eighths, eighths_source
          ) values (
            ${orgId}, ${project?.id ?? ''}, ${script?.id ?? ''}, ${i}, ${keys[i] ?? '1'},
            ${`fp-${orgId}-${i}`}, ${`sfp-${orgId}`}, ${i},
            ${`INT. ${name.toUpperCase()} ${i} - NIGHT`},
            ${owner.array([name.toUpperCase()])}, ${`body ${i}`}, 'slug.intext.v1', 8, 'measured'
          ) returning id`;
        await owner`
          insert into scene_analyses (
            org_id, script_id, breakdown_key,
            provider, model, prompt_version, input_hash, mood_tag, cost_usd)
          values (${orgId}, ${script?.id ?? ''},
                  ${`p:${i.toString(16).padStart(32, '0')}`},
                  'fake', 'fake-1', 'v3', ${`h-${orgId}-${i}`}, 'tense', ${i === 0 ? null : 0.01})`;
      }
      const [user] = await owner<{ id: string }[]>`
        insert into users (email) values (${`person@${name.replace(/\W/g, '').toLowerCase()}.test`})
        returning id`;
      await owner`
        insert into memberships (org_id, user_id, role) values (${orgId}, ${user?.id ?? ''}, 'owner')`;
    }
  } finally {
    await owner.end({ timeout: 5 });
  }
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await seed();
  // max: 1. A pooled connection could hand back a session mid-test; the org GUC
  // is transaction-local so it would still be correct, but a single connection
  // makes a failure mean what it says.
  app = connect({ url: APP_URL, max: 1 });
}, 60_000);

afterAll(async () => {
  await app?.close();
});

describe('the enforcement flags themselves', () => {
  it('every table has RLS ENABLED and FORCED', async () => {
    const rows = await app.db.execute<{ relname: string; enabled: boolean; forced: boolean }>(sql`
      select relname, relrowsecurity as enabled, relforcerowsecurity as forced
      from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace
      order by relname`);
    // Not a fixed count. A hardcoded 12 goes stale the moment a table is added
    // and has to be bumped by hand — and the person bumping it is not
    // necessarily the person who thought about whether the new table needs a
    // policy. The property is "EVERY table", so that is what is asserted, with
    // a floor so an empty result cannot pass.
    expect(rows.length).toBeGreaterThanOrEqual(12);
    for (const row of rows) {
      // FORCE is the one that matters. Without it the owner — which is what
      // migrations and most one-off scripts connect as — sees everything.
      expect(row.enabled, `${row.relname} has RLS disabled`).toBe(true);
      expect(row.forced, `${row.relname} does not FORCE RLS`).toBe(true);
    }
  });

  it('the app role is not a superuser and does not bypass RLS', async () => {
    // Either attribute would void every policy in the file, silently.
    const [row] = await app.db.execute<{ rolsuper: boolean; rolbypassrls: boolean }>(
      sql`select rolsuper, rolbypassrls from pg_roles where rolname = current_user`,
    );
    expect(row?.rolsuper).toBe(false);
    expect(row?.rolbypassrls).toBe(false);
  });

  it('is not connected as the table owner — or this whole suite is vacuous', async () => {
    const [row] = await app.db.execute<{ current_user: string; owner: string }>(sql`
      select current_user, (select tableowner from pg_tables where tablename = 'scenes') as owner`);
    expect(row?.current_user).toBe('costume_app');
    expect(row?.current_user).not.toBe(row?.owner);
  });

  it('every WRITEABLE table carries WITH CHECK, not just USING', async () => {
    // USING alone isolates reads and lets one org INSERT a row stamped with
    // another org's id, or UPDATE its own row to hand it away.
    //
    // TWO TABLES ARE READ-ONLY, and both exemptions are ASSERTED rather than
    // skipped, so a future FOR ALL policy on either fails here:
    //
    //   users               no write policy at all — 0004_users_read_only.sql
    //   element_categories  a shared vocabulary with no org_id. Scoping it
    //                       would mean thirteen identical rows per production,
    //                       and a new category arrives by migration, which is
    //                       the right friction for changing everyone's terms.
    //   content_types       0074. The same argument, and it is the same KIND
    //                       of thing: five content types, no org_id, and
    //                       scoping them would mean five identical rows per
    //                       production. A sixth type arrives by migration.
    //                       The app role has SELECT and nothing else.
    //   platform_settings   0128. The company's GST details and the policies
    //                       every invoice and every visitor reads: one value
    //                       for the platform, not one per organisation. The
    //                       app role has SELECT; writes go through
    //                       app.set_platform_setting, which requires a
    //                       platform administrator.
    //
    // None is on an allow-list. An allow-list gets appended to by whoever is
    // unblocking themselves; an assertion has to be argued with — and these
    // are ASSERTIONS: each exempt table must be SELECT-only, so adding a write
    // policy to any of the three fails HERE rather than passing quietly.
    const rows = await app.db.execute<{
      tablename: string; cmd: string; withcheck: string | null;
    }>(sql`select tablename, cmd, with_check as withcheck
           from pg_policies where schemaname = 'public'`);
    const tables = await app.db.execute<{ relname: string }>(sql`
      select relname from pg_class
      where relkind = 'r' and relnamespace = 'public'::regnamespace`);
    // Every table has exactly one policy. A table with none is unreachable to
    // the app role; a table with two is a set nobody can audit at a glance.
    expect(rows.map((r) => r.tablename).sort()).toEqual(tables.map((t) => t.relname).sort());
    /*
     * 0126 · SHARED ACROSS STUDIOS (D15). Two more SELECT-only shapes, each
     * asserted by its policy's own text, not by a name on a list:
     *
     *   published copies   `hidden_at IS NULL` — every signed-in studio reads
     *                      them; nothing writes them but the SECURITY DEFINER
     *                      functions in 0126, which check the private row's org.
     *   conversations      either party's org — an application, a hire request,
     *                      an enquiry — written only through those functions.
     *   moderation reports the reporter's org.
     *
     * A write policy on any of them, or a widened read, fails HERE.
     */
    const PUBLISHED = ['public_leads', 'public_profiles', 'public_listings', 'public_catalogue_items', 'public_portfolios',
      // 0177 · the Global forum: a discussion and its replies, by every studio, written only by app.forum_post / app.forum_reply.
      'forum_posts', 'forum_replies'];
    /*
     * 0143 · the Community's portfolios. A published portfolio's works and its reviews
     * have no hidden_at of their own: they are read only while their portfolio is
     * readable, which its own policy decides. SELECT-only, written by 0143's functions.
     */
    const UNDER_PUBLISHED = ['public_portfolio_works', 'portfolio_reviews'];
    /** Table → the column its policy compares with app.current_org() (one whose CHECK forbids an org id). */
    const CMS_FUNCTIONS_ONLY: Record<string, string> = {
      // 0235 · a library note's pictures: read by app.assistant_pictures and the app.cms_assistant_item_pictures functions only.
      assistant_item_images: 'image_sha',
      cms_admin_invites: 'email', cms_role_permissions: 'role',
      user_kyc_documents: 'kind', login_events: 'device', user_events: 'level',
      cms_message_templates: 'key', cms_messages: 'channel',
      cms_images: 'purpose', cms_designs: 'status', cms_merch_products: 'status', cms_components: 'status',
      cms_size_charts: 'unit', cms_measurements: 'status', cms_content_events: 'kind', cms_card_styles: 'kind',
      cms_brands: 'kind', cms_shop_products: 'category', cms_orders: 'source', cms_leads: 'source',
      // 0202 · a shop product's pictures.
      cms_shop_product_images: 'image_sha',
      // 0206 · Instagram brands, before they register.
      cms_instagram_brands: 'handle',
      // 0207 · an order's tax invoice.
      cms_order_invoices: 'number',
      // 0209 · Team management: the sections, their routes, a team member's details.
      cms_sections: 'key', cms_section_routes: 'route', cms_team_profiles: 'email',
      // 0211 · Catalog management: the team's cost price.
      cms_catalog_costs: 'place',
      // 0212 · his Influencers group.
      cms_influencers: 'email', cms_influencer_channels: 'platform', cms_influencer_scripts: 'format', cms_influencer_briefs: 'subject',
      cms_influencer_brief_recipients: 'email', cms_coupons: 'code', cms_coupon_influencers: 'code', cms_coupon_orders: 'code',
      cms_influencer_payouts: 'method',
      // 0169 · the site: menus, pages, Consult us banners, announcements.
      cms_menu_items: 'menu', cms_pages: 'status', cms_banners: 'page', cms_notices: 'kind',
      // 0228 · the words of sir's designed pages.
      site_words: 'page',
      // 0215 · sir's Marketing: contacts, imported lists, tags, saved audiences, email templates, campaigns.
      marketing_contacts: 'email', marketing_lists: 'source', marketing_tags: 'applies_to',
      marketing_audiences: 'kind', marketing_templates: 'kind', marketing_campaigns: 'channel',
      cms_page_card_designs: 'page',
      // 0227 · the reference-only register: written and read only by 0227's triggers, never by the app role.
      reference_only_pictures: 'sha256',
      // 0232 · sir's assistant: read by app.assistant_snapshot and the app.cms_assistant_* functions only.
      // 0242: the settings row is one per website and its `key` column is gone, so its policy reads `contact_href`.
      assistant_settings: 'contact_href', assistant_projects: 'name', assistant_menus: 'href', assistant_lanes: 'name',
      assistant_pages: 'match', assistant_items: 'kind',
      // 0243 · the human assistant, one row per website: read by app.human_assistant and app.cms_human_assistant*,
      // written by the save and by the trigger that gives each new website its row. Its policy reads `lang`.
      human_assistant: 'lang',
      // 0242 · the websites the assistant serves, and their published versions: functions only.
      assistant_websites: 'public_id', assistant_website_versions: 'digest',
      // 0245 · a website's answers and letterhead: functions only.
      assistant_outputs: 'long_as',
      // 0244 · saved chats, a visitor's files and their passages, and a website's choices for them: functions only.
      assistant_chat_settings: 'chats_per', assistant_chats: 'page_key', assistant_chat_messages: 'role',
      assistant_chat_files: 'storage_key', assistant_chat_chunks: 'text',
      // 0247 · menu links and a website's answer options and rules: functions only.
      assistant_menu_links: 'name', assistant_rules: 'rules_text',
      // 0248 · share settings and the demo page, its tutorials, its requests (each also a lead), and pages pasted in a chat.
      assistant_share: 'layout', assistant_tutorials: 'url', assistant_demo_requests: 'phone', assistant_chat_links: 'url',
      // 0246 · a website's voice-note limits: functions only. It has no text column, so its policy reads a number as
      // text, which can never be an organisation's id.
      assistant_voice_notes: '(max_mb)::text',
    };
    const TWO_PARTY: Record<string, [string, string]> = {
      lead_applications: ['poster_org_id', 'applicant_org_id'],
      hire_requests: ['poster_org_id', 'requester_org_id'],
      portfolio_requests: ['poster_org_id', 'requester_org_id'],
      listing_enquiries: ['poster_org_id', 'enquirer_org_id'],
      // 0178 · a rental request: the listing's studio and the studio that asked.
      listing_bookings: ['poster_org_id', 'booker_org_id'],
    };
    const quals = await app.db.execute<{ tablename: string; qual: string }>(sql`
      select tablename, qual from pg_policies where schemaname = 'public'`);
    const qualOf = (t: string): string => quals.find((q) => q.tablename === t)?.qual ?? '';
    for (const row of rows) {
      if (row.tablename === 'users' || row.tablename === 'element_categories'
        || row.tablename === 'content_types' || row.tablename === 'platform_settings') {
        expect(row.cmd, `${row.tablename} has a policy that is not SELECT-only`).toBe('SELECT');
        // 0128: readable by any member of any organisation, and only with a context.
        if (row.tablename === 'platform_settings') expect(qualOf(row.tablename)).toBe('(app.current_org() IS NOT NULL)');
        continue;
      }
      /*
       * 0129 · THE PLATFORM'S TRAINING VIDEOS. No org_id: a platform
       * administrator uploads them and every member watches them. Any member
       * reads a PUBLISHED one, only with a context; an unpublished one and
       * every write go through the SECURITY DEFINER functions in 0129, which
       * require a platform administrator. The comparison with position_key is
       * always true and makes a contextless read raise on an empty table (see
       * the migration). A write policy, or a read that drops `published`,
       * fails HERE.
       */
      if (row.tablename === 'training_videos') {
        expect(row.cmd, 'training_videos has a policy that is not SELECT-only').toBe('SELECT');
        expect(qualOf(row.tablename)).toBe('(published AND (position_key <> (app.current_org())::text))');
        continue;
      }
      if (PUBLISHED.includes(row.tablename)) {
        expect(row.cmd, `${row.tablename} (published) has a policy that is not SELECT-only`).toBe('SELECT');
        expect(qualOf(row.tablename), `${row.tablename} must read hidden_at IS NULL`).toContain('hidden_at IS NULL');
        continue;
      }
      if (UNDER_PUBLISHED.includes(row.tablename)) {
        expect(row.cmd, `${row.tablename} (under a published copy) has a policy that is not SELECT-only`).toBe('SELECT');
        expect(qualOf(row.tablename), `${row.tablename} must read through public_portfolios`).toContain('FROM public_portfolios');
        continue;
      }
      const parties = TWO_PARTY[row.tablename];
      if (parties !== undefined) {
        expect(row.cmd, `${row.tablename} (two studios) has a policy that is not SELECT-only`).toBe('SELECT');
        for (const col of parties) expect(qualOf(row.tablename), `${row.tablename} must scope by ${col}`).toContain(`${col} = app.current_org()`);
        continue;
      }
      /*
       * 0164 onwards · SIR'S CMS: tables only its SECURITY DEFINER functions read or write (the admin team's
       * invitations, the role × module permissions). Their one policy is SELECT, comparing a column that can
       * never hold an organisation's id with app.current_org(): FALSE whenever a context exists, so the
       * application role never sees a row, and — because it names a column — the planner evaluates
       * app.current_org() and a contextless read raises even on an empty table. A write policy, or any other
       * read, fails HERE.
       */
      const fnOnly = CMS_FUNCTIONS_ONLY[row.tablename];
      if (fnOnly !== undefined) {
        expect(row.cmd, `${row.tablename} (CMS, functions only) has a policy that is not SELECT-only`).toBe('SELECT');
        expect(qualOf(row.tablename), `${row.tablename} must be invisible to the application role`).toBe(`(${fnOnly} = (app.current_org())::text)`);
        continue;
      }
      if (row.tablename === 'moderation_reports') {
        expect(row.cmd, 'moderation_reports has a policy that is not SELECT-only').toBe('SELECT');
        expect(qualOf(row.tablename)).toBe('(reporter_org_id = app.current_org())');
        continue;
      }
      expect(row.cmd, `${row.tablename} policy is not FOR ALL`).toBe('ALL');
      expect(row.withcheck, `${row.tablename} has no WITH CHECK`).not.toBeNull();
    }
  });
});

describe('with no org context set', () => {
  it('RAISES — it does not return an empty result', async () => {
    // Zero rows would also be safe: nothing leaks. It is still the wrong
    // failure, because it is indistinguishable from "this org genuinely has no
    // scenes". A handler that forgot the org-scoped transaction would return
    // 200 and an empty list, and the bug would be diagnosed as missing data.
    // See migrations/0003_org_context_required.sql.
    let caught: unknown;
    try {
      await app.db.execute(sql`select count(*) from scenes`);
    } catch (error) {
      caught = error;
    }
    const chain: string[] = [];
    for (let e: unknown = caught; e instanceof Error; e = (e as { cause?: unknown }).cause) {
      chain.push(e.message);
    }
    expect(caught, 'a contextless query SUCCEEDED').toBeDefined();
    expect(chain.some((m) => /no organisation context is set/.test(m)), chain.join(' <- '))
      .toBe(true);
  });

  it('raises on every org-scoped table, not just the one that was checked', async () => {
    // A policy set is only as good as its least-audited member.
    // Enumerated from the DATABASE, not from a list here. A list would omit
    // the next table added, which is exactly the one nobody checked.
    const discovered = await app.db.execute<{ relname: string }>(sql`
      select relname from pg_class
      where relkind = 'r' and relnamespace = 'public'::regnamespace
      order by relname`);
    const tables = discovered.map((r) => r.relname);
    expect(tables.length).toBeGreaterThanOrEqual(12);
    for (const table of tables) {
      let caught: unknown;
      try {
        await app.db.execute(sql.raw(`select 1 from "${table}" limit 1`));
      } catch (error) {
        caught = error;
      }
      const chain: string[] = [];
      for (let e: unknown = caught; e instanceof Error; e = (e as { cause?: unknown }).cause) {
        chain.push(e.message);
      }
      expect(caught, `${table} allowed a contextless read`).toBeDefined();
      expect(
        chain.some((m) => /no organisation context is set/.test(m)),
        `${table}: ${chain.join(' <- ')}`,
      ).toBe(true);
    }
  });
});

describe('each org sees only its own rows', () => {
  it('on a plain select', async () => {
    for (const [org, expected] of [[ORG_A, 'Alpha Pictures'], [ORG_B, 'Beta Films']] as const) {
      const names = await withOrg(app.db, org, async (tx) => {
        const rows = await tx.execute<{ name: string }>(sql`select name from orgs`);
        return rows.map((r) => r.name);
      });
      expect(names).toEqual([expected]);
    }
  });

  it('THROUGH A JOIN — three tables deep', async () => {
    // Where leaks actually happen. A join can pull rows from a table whose
    // policy the planner applied to a different relation than you assumed.
    const titles = await withOrg(app.db, ORG_A, async (tx) => {
      const rows = await tx.execute<{ title: string; slug: string }>(sql`
        select p.title, s.slug
        from projects p
        join scripts sc on sc.project_id = p.id
        join scenes s on s.script_id = sc.id
        order by s.scene_index`);
      return rows;
    });
    expect(titles.length).toBe(3);
    for (const row of titles) {
      expect(row.title).toBe('The Winter Palace');
      expect(row.slug).toContain('ALPHA PICTURES');
    }
  });

  it('through a join that names the OTHER org explicitly', async () => {
    // An attacker does not select *; they select the id they want. The
    // predicate must hold even when the query asks for the row by name.
    const rows = await withOrg(app.db, ORG_A, async (tx) =>
      tx.execute<{ n: string }>(sql`
        select count(*)::text as n
        from scenes s join scripts sc on sc.id = s.script_id
        where s.org_id = ${ORG_B}::uuid`));
    expect(rows[0]?.n).toBe('0');
  });

  it('IN AN AGGREGATE — a count cannot see what a select cannot', async () => {
    // An aggregate returns one row and can hide a leak inside a number: no row
    // from the other org is ever displayed, but its data is in the total.
    const totals = await withOrg(app.db, ORG_A, async (tx) =>
      tx.execute<{ scenes: string; analyses: string; cost: string | null }>(sql`
        select
          (select count(*)::text from scenes) as scenes,
          (select count(*)::text from scene_analyses) as analyses,
          (select coalesce(sum(cost_usd), 0)::text from scene_analyses) as cost`));
    // 3 of 6 scenes, 3 of 6 analyses, and 0.02 of the 0.04 total.
    expect(totals[0]?.scenes).toBe('3');
    expect(totals[0]?.analyses).toBe('3');
    expect(Number(totals[0]?.cost)).toBeCloseTo(0.02, 8);
  });

  it('in an aggregate with a GROUP BY across the join', async () => {
    const rows = await withOrg(app.db, ORG_B, async (tx) =>
      tx.execute<{ title: string; n: string }>(sql`
        select p.title, count(s.id)::text as n
        from projects p
        join scripts sc on sc.project_id = p.id
        join scenes s on s.script_id = sc.id
        group by p.title`));
    expect(rows.length).toBe(1);
    expect(rows[0]?.title).toBe('Harbour Road');
    expect(rows[0]?.n).toBe('3');
  });

  it('through the users table, which has no org_id and is the ONE exception', async () => {
    // Its policy goes through memberships instead of a column comparison. That
    // makes it the most likely policy to be wrong, so it gets its own test.
    const emails = await withOrg(app.db, ORG_A, async (tx) => {
      const rows = await tx.execute<{ email: string }>(sql`select email from users order by email`);
      return rows.map((r) => r.email);
    });
    expect(emails).toEqual(['person@alphapictures.test']);
  });
});

describe('users is READ-ONLY to the application role', () => {
  // A member of an org can SEE colleagues. Being able to see them must not
  // imply being able to rewrite them: USING says which rows you may target,
  // WITH CHECK says what they may become, and `WITH CHECK (true)` left the
  // second unrestricted. On a table that will grow an auth identity, that is
  // account takeover inside an org from an ordinary designer login.

  it('can still read colleagues in its own org', async () => {
    const emails = await withOrg(app.db, ORG_A, async (tx) => {
      const rows = await tx.execute<{ email: string }>(sql`select email from users`);
      return rows.map((r) => r.email);
    });
    expect(emails).toEqual(['person@alphapictures.test']);
  });

  it('cannot UPDATE a colleague it can see', async () => {
    const before = await withOrg(app.db, ORG_A, async (tx) =>
      tx.execute<{ id: string; email: string }>(sql`select id, email from users`));
    const target = before[0];
    expect(target).toBeDefined();

    let caught: unknown;
    try {
      await withOrg(app.db, ORG_A, async (tx) => {
        await tx.execute(sql`update users set email = 'attacker@evil.test'
                             where id = ${target?.id ?? ''}::uuid`);
      });
    } catch (error) {
      caught = error;
    }
    expect(caught, 'the UPDATE was ALLOWED').toBeDefined();

    // And the value is untouched, which is the claim that actually matters.
    const after = await withOrg(app.db, ORG_A, async (tx) =>
      tx.execute<{ email: string }>(sql`select email from users`));
    expect(after[0]?.email).toBe(target?.email);
  });

  it('cannot INSERT a user', async () => {
    let caught: unknown;
    try {
      await withOrg(app.db, ORG_A, async (tx) => {
        await tx.execute(sql`insert into users (email) values ('planted@evil.test')`);
      });
    } catch (error) {
      caught = error;
    }
    expect(caught, 'the INSERT was ALLOWED').toBeDefined();

    const count = await withOrg(app.db, ORG_A, async (tx) =>
      tx.execute<{ n: string }>(sql`select count(*)::text as n from users`));
    expect(count[0]?.n).toBe('1');
  });

  it('cannot DELETE a user', async () => {
    let caught: unknown;
    try {
      await withOrg(app.db, ORG_A, async (tx) => {
        await tx.execute(sql`delete from users`);
      });
    } catch (error) {
      caught = error;
    }
    expect(caught, 'the DELETE was ALLOWED').toBeDefined();
  });

  it('has the write privileges revoked outright, not only the policy', async () => {
    // Defence in depth, and the two fail differently: a missing policy is an
    // RLS refusal, a missing grant is a privilege error. Re-adding a FOR ALL
    // policy by accident would restore the first; it cannot restore this.
    const rows = await app.db.execute<{ priv: string }>(sql`
      select privilege_type as priv from information_schema.role_table_grants
      where table_name = 'users' and grantee = 'costume_app'`);
    const granted = rows.map((r) => r.priv).sort();
    expect(granted).toEqual(['SELECT']);
  });
});

describe('writes are constrained too, not only reads', () => {
  it('refuses an INSERT stamped with another org id', async () => {
    // The WITH CHECK half. Without it, isolation is read-only and one org can
    // plant rows inside another.
    await expectPolicyRejection(() =>
      withOrg(app.db, ORG_A, async (tx) =>
        tx.execute(sql`insert into orgs (id, org_id, name) values (${ORG_B}::uuid, ${ORG_B}::uuid, 'stolen')`)));
  });

  it('refuses to give one of its own rows away by UPDATE', async () => {
    await expectPolicyRejection(() =>
      withOrg(app.db, ORG_A, async (tx) =>
        tx.execute(sql`update projects set org_id = ${ORG_B}::uuid`)));
  });

  it('cannot UPDATE or DELETE another org rows — they are invisible to the predicate', async () => {
    const before = await withOrg(app.db, ORG_B, async (tx) =>
      tx.execute<{ n: string }>(sql`select count(*)::text as n from scenes`));
    expect(before[0]?.n).toBe('3');

    await withOrg(app.db, ORG_A, async (tx) => {
      // No error: the rows simply are not there to match. Silence here is
      // correct, and it is why the count below is the actual assertion.
      await tx.execute(sql`update scenes set body = 'tampered' where org_id = ${ORG_B}::uuid`);
      await tx.execute(sql`delete from scenes where org_id = ${ORG_B}::uuid`);
    });

    const after = await withOrg(app.db, ORG_B, async (tx) =>
      tx.execute<{ n: string; tampered: string }>(sql`
        select count(*)::text as n,
               count(*) filter (where body = 'tampered')::text as tampered
        from scenes`));
    expect(after[0]?.n).toBe('3');
    expect(after[0]?.tampered).toBe('0');
  });
});

describe('the org context does not leak between transactions', () => {
  it('is transaction-local, so a reused connection carries nothing over', async () => {
    // set_config(..., true) is the difference between a working policy and a
    // cross-tenant leak with a connection pool in front of it.
    await withOrg(app.db, ORG_A, async (tx) => {
      const inside = await tx.execute<{ n: string }>(sql`select count(*)::text as n from scenes`);
      expect(inside[0]?.n).toBe('3');
    });
    await expect(
      app.db.execute(sql`select count(*) from scenes`),
    ).rejects.toThrow();
  });

  it('a rolled-back context is EMPTY STRING, not unset — and still sees nothing', async () => {
    // The defect this suite found on its first run. current_setting(x, true)
    // returns NULL only while x has never been set; after a transaction-local
    // set_config it reverts to '', and a bare ''::uuid RAISES rather than
    // matching nothing. Every policy therefore wraps it in nullif(..., '').
    await withOrg(app.db, ORG_A, async (tx) => {
      await tx.execute(sql`select 1`);
    });
    const [setting] = await app.db.execute<{ v: string | null }>(
      sql`select current_setting('app.current_org', true) as v`,
    );
    expect(setting?.v, 'expected the rolled-back value to be the empty string').toBe('');
    // And the empty string must be treated as "no context" — raising the named
    // error, not the confusing 22P02 that ''::uuid produces.
    let caught: unknown;
    try {
      await app.db.execute(sql`select count(*) from scenes`);
    } catch (error) {
      caught = error;
    }
    const chain: string[] = [];
    for (let e: unknown = caught; e instanceof Error; e = (e as { cause?: unknown }).cause) {
      chain.push(e.message);
    }
    expect(chain.some((m) => /no organisation context is set/.test(m)), chain.join(' <- '))
      .toBe(true);
    expect(chain.some((m) => /invalid input syntax for type uuid/.test(m))).toBe(false);
  });
});

describe('the authentication tables are not the application role’s to read or write (0123)', () => {
  // Credentials, sessions, email tokens and profile answers carry no org_id:
  // signing in happens before there is an organisation. The app role reaches
  // them only through the auth functions; directly, inside an organisation, it
  // sees no row and may write none — even rows it seeds with its own user.
  const TABLES = ['user_credentials', 'sessions', 'email_tokens', 'user_profile_answers'] as const;

  beforeAll(async () => {
    // Real rows in every one, made the only way the app role can: through the functions.
    await withOrg(app.db, ORG_A, async (tx) => {
      const [u] = await tx.execute<{ id: string }>(sql`select app.auth_signup('seeded@auth.test', 'Seeded', 'designer',
        '$argon2id$v=19$m=19456,t=2,p=1$seed$seed', '{"studio": "Seeded"}'::jsonb) as id`);
      const id = u?.id ?? '';
      await tx.execute(sql`select app.auth_session_start(${id}::uuid, ${ORG_A}::uuid, ${'c'.repeat(64)}, 'test')`);
      await tx.execute(sql`select app.auth_token_create(${id}::uuid, 'verify', ${'d'.repeat(64)})`);
    });
  });

  it('the rows exist — the function that may read a credential finds this one', async () => {
    const rows = await withOrg(app.db, ORG_A, async (tx) => tx.execute<{ n: string }>(sql`select count(*)::text as n from app.auth_credential('SEEDED@auth.test')`));
    expect(rows[0]?.n).toBe('1');
  });

  it.each(TABLES)('%s: a member of an organisation reads no row of it', async (table) => {
    const rows = await withOrg(app.db, ORG_A, async (tx) => tx.execute<{ n: string }>(sql.raw(`select count(*)::text as n from "${table}"`)));
    expect(rows[0]?.n).toBe('0');
  });

  it('a member cannot plant a credential for a colleague', async () => {
    let caught: unknown;
    try {
      await withOrg(app.db, ORG_A, async (tx) => {
        await tx.execute(sql`insert into user_credentials (user_id, password_hash)
          select id, '$argon2id$v=19$m=19456,t=2,p=1$planted$planted' from users limit 1`);
      });
    } catch (error) {
      caught = error;
    }
    expect(caught, 'the INSERT was ALLOWED').toBeDefined();
  });
});

describe('the platform’s training videos: every member reads a published one, nobody writes one directly (0129)', () => {
  const ids = { published: '', draft: '' };

  beforeAll(async () => {
    // Seeded as the OWNER: the app role writes training videos only through 0129's functions.
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [u] = await owner<{ id: string }[]>`insert into users (email) values ('trainer@alpha.test') returning id`;
      const by = u?.id ?? '';
      for (const [n, title, published] of [[1, 'Getting started', true], [2, 'Not ready yet', false]] as const) {
        const sha = `${'e'.repeat(63)}${n}`;
        const [f] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
          values (${ORG_A}, 'video', ${`orgs/${ORG_A}/projects/org/${sha}`}, ${sha}, 1000, 'video/mp4', 'walkthrough.mp4', ${by}) returning id`;
        const [t] = await owner<{ id: string }[]>`insert into training_videos (file_id, title, duration_seconds, position_key, published, created_by, updated_by)
          values (${f?.id ?? ''}, ${title}, 260.04, ${`p00000${n}`}, ${published}, ${by}, ${by}) returning id`;
        if (published) ids.published = t?.id ?? ''; else ids.draft = t?.id ?? '';
      }
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  it('a member of ANOTHER organisation reads the published video — and only that one', async () => {
    for (const org of [ORG_A, ORG_B]) {
      const rows = await withOrg(app.db, org, async (tx) => tx.execute<{ id: string; title: string }>(sql`select id, title from training_videos order by position_key`));
      expect(rows.map((r) => r.id), `as ${org}`).toEqual([ids.published]);
    }
  });

  it('nobody inserts, updates or deletes one directly — the role has no write grant', async () => {
    for (const statement of [
      sql`update training_videos set title = 'Renamed' where id = ${ids.published}::uuid`,
      sql`delete from training_videos where id = ${ids.published}::uuid`,
      sql`insert into training_videos (file_id, title, duration_seconds, position_key, created_by, updated_by)
          select file_id, 'Copy', 1, 'p000009', created_by, updated_by from training_videos limit 1`,
    ]) {
      let caught: unknown;
      try {
        await withOrg(app.db, ORG_B, async (tx) => { await tx.execute(statement); });
      } catch (error) {
        caught = error;
      }
      const chain: string[] = [];
      for (let e: unknown = caught; e instanceof Error; e = (e as { cause?: unknown }).cause) chain.push(e.message);
      expect(caught, 'the write was ALLOWED').toBeDefined();
      expect(chain.some((m) => /permission denied/i.test(m)), chain.join(' <- ')).toBe(true);
    }
  });

  it('the file behind it stays its own organisation’s: a member of another one cannot read the org_files row', async () => {
    const rows = await withOrg(app.db, ORG_B, async (tx) => tx.execute<{ n: string }>(sql`
      select count(*)::text as n from org_files f join training_videos t on t.file_id = f.id`));
    expect(rows[0]?.n).toBe('0');
  });
});

describe('the platform’s own tables are not the application role’s to read or write (0133)', () => {
  // The audit log, health checks and incidents, and backup runs carry no
  // org_id: they are the platform's, not a studio's. The app role reaches
  // them only through 0133's SECURITY DEFINER functions, which require a
  // platform administrator (or are the health worker's). Directly, inside an
  // organisation, it sees no row and may write none — even with rows there.
  const TABLES = ['admin_audit', 'health_checks', 'health_incidents', 'backup_runs'] as const;

  beforeAll(async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [u] = await owner<{ id: string }[]>`insert into users (email, is_platform_admin) values ('platform@ops.test', true) returning id`;
      await owner`insert into admin_audit (actor_user_id, action, target_kind, target_id, reason)
        values (${u?.id ?? ''}, 'feature.set', 'feature', 'feature.aiText', 'Provider outage')`;
      await owner`insert into health_checks (check_key, ok, state, latency_ms) values ('database', true, 'ok', 3)`;
      await owner`insert into health_incidents (check_key, opened_at, last_detail) values ('redis', now(), 'connection refused')`;
      await owner`insert into backup_runs (started_at, finished_at, ok, byte_size, storage_key) values (now(), now(), true, 10, 'backups/x.dump')`;
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  it.each(TABLES)('%s: a member of an organisation reads no row of it', async (table) => {
    const rows = await withOrg(app.db, ORG_A, async (tx) => tx.execute<{ n: string }>(sql.raw(`select count(*)::text as n from "${table}"`)));
    expect(rows[0]?.n).toBe('0');
  });

  it.each(TABLES)('%s: a member cannot write a row — the role has no write grant', async (table) => {
    const statement = table === 'admin_audit'
      ? sql`insert into admin_audit (actor_user_id, action, target_kind, target_id, reason) select id, 'user.enable', 'user', id::text, 'Planted by a studio' from users limit 1`
      : table === 'health_checks' ? sql`insert into health_checks (check_key, ok, state) values ('redis', true, 'ok')`
        : table === 'health_incidents' ? sql`insert into health_incidents (check_key, opened_at) values ('jobs', now())`
          : sql`insert into backup_runs (started_at) values (now())`;
    let caught: unknown;
    try {
      await withOrg(app.db, ORG_A, async (tx) => { await tx.execute(statement); });
    } catch (error) {
      caught = error;
    }
    const chain: string[] = [];
    for (let e: unknown = caught; e instanceof Error; e = (e as { cause?: unknown }).cause) chain.push(e.message);
    expect(caught, 'the write was ALLOWED').toBeDefined();
    expect(chain.some((m) => /permission denied/i.test(m)), chain.join(' <- ')).toBe(true);
  });

  it('the policies are the impossible, context-naming kind, not a forgotten FOR ALL', async () => {
    const rows = await app.db.execute<{ tablename: string; qual: string }>(sql`
      select tablename, qual from pg_policies where schemaname = 'public'
        and tablename in ('admin_audit', 'health_checks', 'health_incidents', 'backup_runs') order by tablename`);
    expect(rows.map((r) => r.tablename)).toEqual([...TABLES].sort());
    for (const r of rows) expect(r.qual, r.tablename).toBe("((id = app.current_org()) AND (id = '00000000-0000-0000-0000-000000000000'::uuid))");
  });
});

describe('an archived production is read-only in every table that names one (0133)', () => {
  // Enumerated from the database, so a table added later without the trigger
  // fails here. Two are left out on purpose, and asserted: Prompt 15's
  // activity log records the archive itself, and deletion_audit is a log.
  const EXEMPT = ['activity_events', 'deletion_audit'];
  // A project_id that names something other than a production: no archive
  // reaches it. Each is asserted below to reference exactly that table, so this
  // list cannot hide a production's table. assistant_items.project_id is an
  // assistant library's project (0232), not a production.
  const NOT_A_PRODUCTION: Record<string, string> = { assistant_items: 'assistant_projects' };

  it('every table with a project_id carries the archived-production trigger, and the exemptions are exactly the logs', async () => {
    const tables = await app.db.execute<{ table_name: string }>(sql`
      select c.table_name from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.column_name = 'project_id'
      order by 1`);
    expect(tables.length).toBeGreaterThanOrEqual(50);
    const triggers = await app.db.execute<{ relname: string }>(sql`
      select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid
      where not t.tgisinternal and p.proname = 'archived_production_refuses'`);
    const guarded = new Set(triggers.map((r) => r.relname));
    const missing = tables
      .map((r) => r.table_name)
      .filter((t) => !guarded.has(t) && !EXEMPT.includes(t) && !(t in NOT_A_PRODUCTION));
    expect(missing, 'tables with a project_id that an archived production could still be written through').toEqual([]);
    for (const t of EXEMPT) expect(guarded.has(t), `${t} was meant to be exempt`).toBe(false);
    const others = Object.entries(NOT_A_PRODUCTION);
    expect(others.length).toBeGreaterThan(0);
    for (const [t, target] of others) {
      // pg_catalog, not information_schema: the latter shows a constraint only to its table's owner.
      const fks = await app.db.execute<{ target: string }>(sql`
        select f.relname as target from pg_constraint con
        join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        join pg_class f on f.oid = con.confrelid
        join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
        where con.contype = 'f' and n.nspname = 'public' and c.relname = ${t} and a.attname = 'project_id'`);
      expect(fks.map((r) => r.target), `${t}.project_id must reference ${target}, not a production`).toEqual([target]);
    }
  });
});

describe('a student’s registration is read by the student, their named teacher and the studio’s owners — nobody else (0191)', () => {
  /*
   * The ID file's key lives only on this row, so this policy IS the file's
   * privacy. Seeded as the OWNER, read as the APP with both the organisation
   * and the acting user set, the way the API's withOrgContext sets them.
   */
  const people = { student: '', teacher: '', classmate: '', owner: '' };
  let registrationId = '';

  beforeAll(async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      for (const key of ['student', 'teacher', 'classmate'] as const) {
        const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${key}@registration.test`}) returning id`;
        people[key] = u?.id ?? '';
        await owner`insert into memberships (org_id, user_id, role) values (${ORG_A}, ${people[key]}, ${key === 'student' ? 'admin' : 'designer'})`;
      }
      const [o] = await owner<{ user_id: string }[]>`select user_id from memberships where org_id = ${ORG_A} and role = 'owner'`;
      people.owner = o?.user_id ?? '';
      const sha = 'f'.repeat(64);
      const [r] = await owner<{ id: string }[]>`insert into student_registrations (org_id, student_id, institute, course, year_of_study, mentor_id,
          interests, goals, id_file_storage_key, id_file_sha256, id_file_media_type, id_file_byte_size, id_file_name, adult, status, submitted_at)
        values (${ORG_A}, ${people.student}, 'Institute of Design', 'BDes', '2nd', ${people.teacher}, ${owner.array(['Film'])}, ${owner.array(['Learn'])},
          ${`student-ids/${ORG_A}/${people.student}/${sha}`}, ${sha}, 'application/pdf', 100, 'id.pdf', true, 'pending', now()) returning id`;
      registrationId = r?.id ?? '';
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  /** As one person: the organisation and the acting user, both transaction-local. */
  const asPerson = async <T>(org: string, user: string, run: (tx: Parameters<Parameters<Database['transaction']>[0]>[0]) => Promise<T>): Promise<T> =>
    app.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.current_org', ${org}, true)`);
      await tx.execute(sql`select set_config('app.current_user', ${user}, true)`);
      return run(tx);
    });
  const visible = async (org: string, user: string): Promise<string[]> =>
    (await asPerson(org, user, (tx) => tx.execute<{ id: string; key: string }>(sql`select id, id_file_storage_key as key from student_registrations`))).map((r) => r.id);

  it('the student, the teacher they named and the studio’s owner read it', async () => {
    expect(registrationId).not.toBe('');
    for (const who of ['student', 'teacher', 'owner'] as const) {
      expect(await visible(ORG_A, people[who]), `${who} cannot read it`).toEqual([registrationId]);
    }
  });

  it('a classmate in the same studio reads nothing — not the row, not its file key — and cannot write one for the student', async () => {
    expect(await visible(ORG_A, people.classmate)).toEqual([]);
    await expectPolicyRejection(() => asPerson(ORG_A, people.classmate, (tx) => tx.execute(sql`
      insert into student_registrations (org_id, student_id, institute, course, year_of_study, interests, goals,
        id_file_storage_key, id_file_sha256, id_file_media_type, id_file_byte_size, id_file_name, adult, status, submitted_at)
      values (${ORG_A}, ${people.student}, 'X', 'Y', '1st', array['Film'], array['Learn'],
        ${`student-ids/${ORG_A}/${people.student}/${'a'.repeat(64)}`}, ${'a'.repeat(64)}, 'application/pdf', 1, 'x.pdf', true, 'pending', now())`)));
  });

  it('a classmate cannot approve it either: the row is invisible to the UPDATE', async () => {
    await asPerson(ORG_A, people.classmate, (tx) => tx.execute(sql`
      update student_registrations set status = 'approved', decided_by = ${people.classmate}::uuid, decided_at = now()`));
    expect(await asPerson(ORG_A, people.student, (tx) => tx.execute<{ status: string }>(sql`select status from student_registrations`)))
      .toEqual([{ status: 'pending' }]);
  });

  it('another studio’s owner reads nothing', async () => {
    const [b] = await app.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.current_org', ${ORG_B}, true)`);
      return tx.execute<{ user_id: string }>(sql`select user_id from memberships where role = 'owner'`);
    });
    expect(b?.user_id).toBeDefined();
    expect(await visible(ORG_B, b?.user_id ?? '')).toEqual([]);
  });

  it('with no acting user the read raises rather than returning nothing', async () => {
    let caught: unknown;
    try {
      await withOrg(app.db, ORG_A, async (tx) => tx.execute(sql`select id from student_registrations`));
    } catch (error) {
      caught = error;
    }
    const chain: string[] = [];
    for (let e: unknown = caught; e instanceof Error; e = (e as { cause?: unknown }).cause) chain.push(e.message);
    expect(chain.some((m) => /no acting user is set/.test(m)), chain.join(' <- ')).toBe(true);
  });
});

describe('a class join link is the studio team’s: owners, admins and designers read and make it; a student and a guest do not (0191)', () => {
  /* Its token hash admits a person into the studio, so only the people who teach there may read or make one. */
  const people = { teacher: '', student: '', guest: '', owner: '' };
  let linkId = '';

  beforeAll(async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      for (const [key, role] of [['teacher', 'designer'], ['student', 'viewer'], ['guest', 'guest']] as const) {
        const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${key}@join-link.test`}) returning id`;
        people[key] = u?.id ?? '';
        await owner`insert into memberships (org_id, user_id, role) values (${ORG_A}, ${people[key]}, ${role})`;
      }
      const [o] = await owner<{ user_id: string }[]>`select user_id from memberships where org_id = ${ORG_A} and role = 'owner'`;
      people.owner = o?.user_id ?? '';
      const [l] = await owner<{ id: string }[]>`insert into student_join_links (org_id, token_hash, created_by, expires_at)
        values (${ORG_A}, ${'b'.repeat(64)}, ${people.teacher}, now() + interval '30 days') returning id`;
      linkId = l?.id ?? '';
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  const asPerson = async <T>(org: string, user: string, run: (tx: Parameters<Parameters<Database['transaction']>[0]>[0]) => Promise<T>): Promise<T> =>
    app.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.current_org', ${org}, true)`);
      await tx.execute(sql`select set_config('app.current_user', ${user}, true)`);
      return run(tx);
    });
  const visible = async (org: string, user: string): Promise<string[]> =>
    (await asPerson(org, user, (tx) => tx.execute<{ id: string }>(sql`select id from student_join_links`))).map((r) => r.id);

  it('the teacher who made it and the studio’s owner read it', async () => {
    expect(linkId).not.toBe('');
    expect(await visible(ORG_A, people.teacher)).toEqual([linkId]);
    expect(await visible(ORG_A, people.owner)).toEqual([linkId]);
  });

  it('a student (a viewer) and a guest read nothing, and cannot make one', async () => {
    for (const who of ['student', 'guest'] as const) {
      expect(await visible(ORG_A, people[who]), `${who} can read the link`).toEqual([]);
      await expectPolicyRejection(() => asPerson(ORG_A, people[who], (tx) => tx.execute(sql`
        insert into student_join_links (org_id, token_hash, created_by, expires_at, revoked_at, revoked_by)
        values (${ORG_A}, ${'c'.repeat(64)}, ${people[who]}, now() + interval '1 day', now(), ${people[who]})`)));
    }
  });

  it('a student cannot revoke it either: the row is invisible to the UPDATE', async () => {
    await asPerson(ORG_A, people.student, (tx) => tx.execute(sql`update student_join_links set revoked_at = now(), revoked_by = ${people.student}::uuid`));
    expect(await asPerson(ORG_A, people.owner, (tx) => tx.execute<{ revoked: boolean }>(sql`select revoked_at is not null as revoked from student_join_links`)))
      .toEqual([{ revoked: false }]);
  });

  it('another studio’s owner reads nothing', async () => {
    const [b] = await app.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.current_org', ${ORG_B}, true)`);
      return tx.execute<{ user_id: string }>(sql`select user_id from memberships where role = 'owner'`);
    });
    expect(b?.user_id).toBeDefined();
    expect(await visible(ORG_B, b?.user_id ?? '')).toEqual([]);
  });

  it('with no acting user the read raises rather than returning nothing', async () => {
    let caught: unknown;
    try {
      await withOrg(app.db, ORG_A, async (tx) => tx.execute(sql`select id from student_join_links`));
    } catch (error) {
      caught = error;
    }
    const chain: string[] = [];
    for (let e: unknown = caught; e instanceof Error; e = (e as { cause?: unknown }).cause) chain.push(e.message);
    expect(chain.some((m) => /no acting user is set/.test(m)), chain.join(' <- ')).toBe(true);
  });
});
