/**
 * THE BOOTSTRAP OWNER'S ROWS, MADE ONCE BY THE DEPLOY'S MIGRATION STEP.
 *
 * Under production the API refuses to start unless the five AUTH_* variables
 * are set AND name rows that exist: the user, the organisation, the user's
 * membership of it, and a project in it (`verifyIdentity`, apps/api/src/auth/
 * boot.ts). Nothing made those rows on a fresh database, so a first deploy with
 * docker-compose.prod.yml — which brings its own empty Postgres — could never
 * start the API without somebody writing SQL by hand. This makes them, from the
 * same variables, before the API is started.
 *
 * ── IDEMPOTENT, AND IT NEVER TAKES OVER SOMETHING THAT IS ALREADY THERE ──
 *
 * Every insert is `on conflict do nothing`, so it runs on every deploy and does
 * nothing once the rows exist. What it refuses, with a sentence naming the
 * variable, is a configuration that would make it attach the owner to someone
 * else's rows: the email already belonging to a different user id, the user id
 * already carrying a different email, the project id belonging to another
 * organisation. A membership that already exists keeps its role: this never
 * promotes anyone.
 *
 * The password and the platform-admin flag are NOT set here: the first sign-in
 * with the configured credential does that (`app.auth_bootstrap`, 0123), as it
 * always has. Nothing here is printed; the caller says only what was created.
 */
import postgres from 'postgres';

export interface BootstrapIdentity {
  email: string;
  userId: string;
  orgId: string;
  projectId: string;
  /** The organisation's name when it is created. Ignored when it exists. */
  studioName: string;
  /** The project's title when it is created. Ignored when it exists. */
  productionTitle: string;
}

export class BootstrapRefused extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Which of the four rows this call made. Empty when everything already existed. */
export type BootstrapCreated = ('organisation' | 'user' | 'membership' | 'project')[];

export async function ensureBootstrapIdentity(ownerUrl: string, id: BootstrapIdentity): Promise<BootstrapCreated> {
  for (const [name, value] of [['AUTH_USER_ID', id.userId], ['AUTH_ORG_ID', id.orgId], ['AUTH_PROJECT_ID', id.projectId]] as const) {
    if (!UUID.test(value)) throw new BootstrapRefused(`${name} is not a UUID.`);
  }
  const email = id.email.trim();
  if (!email.includes('@')) throw new BootstrapRefused('AUTH_EMAIL is not an email address.');
  const studioName = id.studioName.trim() === '' ? 'My studio' : id.studioName.trim();
  const productionTitle = id.productionTitle.trim() === '' ? 'First production' : id.productionTitle.trim();

  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    return await sql.begin(async (tx) => {
      // The owner role, inside the organisation's context, as everything else is written.
      await tx`select set_config('app.current_org', ${id.orgId}, true)`;
      const created: BootstrapCreated = [];

      const [byEmail] = await tx<{ id: string }[]>`select id::text from users where lower(email) = lower(${email}) limit 1`;
      if (byEmail !== undefined && byEmail.id !== id.userId.toLowerCase()) {
        throw new BootstrapRefused(`AUTH_EMAIL already belongs to a different user (${byEmail.id}); set AUTH_USER_ID to that id, or use another email.`);
      }
      const [byId] = await tx<{ email: string }[]>`select email from users where id = ${id.userId}::uuid`;
      if (byId !== undefined && byId.email.toLowerCase() !== email.toLowerCase()) {
        throw new BootstrapRefused('AUTH_USER_ID already names a user with a different email; set AUTH_EMAIL to that user’s email, or use another id.');
      }
      const [project] = await tx<{ org_id: string }[]>`select org_id::text from projects where id = ${id.projectId}::uuid`;
      if (project !== undefined && project.org_id !== id.orgId.toLowerCase()) {
        throw new BootstrapRefused('AUTH_PROJECT_ID already names a project in another organisation.');
      }

      const org = await tx`insert into orgs (id, org_id, name) values (${id.orgId}::uuid, ${id.orgId}::uuid, ${studioName})
        on conflict (id) do nothing returning id`;
      if (org.length > 0) created.push('organisation');
      const user = await tx`insert into users (id, email, display_name) values (${id.userId}::uuid, ${email}, ${email.split('@')[0] ?? email})
        on conflict do nothing returning id`;
      if (user.length > 0) created.push('user');
      const member = await tx`insert into memberships (org_id, user_id, role) values (${id.orgId}::uuid, ${id.userId}::uuid, 'owner')
        on conflict (org_id, user_id) do nothing returning user_id`;
      if (member.length > 0) created.push('membership');
      const made = await tx`insert into projects (id, org_id, title) values (${id.projectId}::uuid, ${id.orgId}::uuid, ${productionTitle})
        on conflict (id) do nothing returning id`;
      if (made.length > 0) created.push('project');
      return created;
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}
