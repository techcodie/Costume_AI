/**
 * `projects.status` as the screens name it (`STATUSES` in apps/api/src/routes/sections.ts).
 * Its own module so a browser component can read it: lib/project-profile.ts, which
 * re-exports it, also reads the API through the server-only proxy.
 */
export const PROJECT_STATUS_LABEL: Record<string, string> = {
  development: 'Development', pre_production: 'Pre-production', shooting: 'Shooting', post: 'Post', wrapped: 'Wrapped',
};
