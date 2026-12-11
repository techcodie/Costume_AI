/**
 * The sign-in identity the API's AUTH_* names (playwright.config.ts): an org,
 * a user, their owner membership, a production, and — since Update 5, Prompt
 * 6 — that user's own password (the configured hash) and role.
 *
 * Seeded TWICE, deliberately: by `prepare-db.mts` before the API boots (its
 * boot check needs the rows), and again by `global-setup.ts` after it resets
 * the schema — Playwright runs the web servers BEFORE global setup, so the
 * first seed is wiped. A sign-in did not need these rows until accounts.
 */
import postgres from 'postgres';

export const AUTH_USER_ID = 'a11ce000-0000-4000-8000-000000000001';
export const AUTH_ORG_ID = 'a11ce000-0000-4000-8000-000000000002';
export const AUTH_PROJECT_ID = 'a11ce000-0000-4000-8000-000000000003';
/** The argon2id hash of `e2e-sign-in-password` the API is configured with (playwright.config.ts), for any account a spec signs in with. */
export const E2E_PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$AQIDBAUGBwgJCgsMDQ4PEA$2eOC/DNmQ2eGMS2Ba1bjXA6oCyaUWcH0yQfkrso8D+I';

export async function seedSignInIdentity(ownerUrl: string): Promise<void> {
  const owner = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
  await owner`
    insert into orgs (id, org_id, name)
    values (${AUTH_ORG_ID}, ${AUTH_ORG_ID}, 'Sign-in E2E')
    on conflict (id) do nothing`;
  await owner`
    insert into users (id, email, display_name)
    values (${AUTH_USER_ID}, 'e2e@costume.test', 'E2E Operator')
    on conflict (email) do nothing`;
  await owner`
    insert into memberships (org_id, user_id, role)
    values (${AUTH_ORG_ID}, ${AUTH_USER_ID}, 'owner')
    on conflict (org_id, user_id) do nothing`;
  await owner`
    insert into projects (id, org_id, title)
    values (${AUTH_PROJECT_ID}, ${AUTH_ORG_ID}, 'Sign-in E2E Feature')
    on conflict (id) do nothing`;
  /*
   * ITS OWN PASSWORD (Update 5, Prompt 6). The configured credential only
   * bootstraps while no account has one; sign-up specs make accounts, so the
   * operator is given the same hash as a credential up front and signs in the
   * way every account does, whatever ran first.
   */
  await owner`
    insert into user_credentials (user_id, password_hash)
    values (${AUTH_USER_ID}, ${E2E_PASSWORD_HASH})
    on conflict (user_id) do nothing`;
  await owner`update users set persona = coalesce(persona, 'designer'), email_verified_at = coalesce(email_verified_at, now()) where id = ${AUTH_USER_ID}`;
  } finally {
    await owner.end({ timeout: 5 });
  }
}
