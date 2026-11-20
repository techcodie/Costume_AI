/**
 * MAIL CONFIGURATION — Update 5, Prompt 2b. Read from the environment in
 * server.ts and passed to buildServer; nothing else reads SMTP settings.
 *
 * No SMTP_HOST means mail is not set up: rows stay queued and every screen
 * says "Not sent — email is not set up yet", never "Sending…" forever and
 * never "Sent".
 */
export interface MailConfig {
  host: string;
  port: number;
  /** Absent for Mailpit, which takes no login. */
  user?: string | undefined;
  pass?: string | undefined;
  from: string;
  /** How often the worker looks for due mail. 5 s in production. */
  intervalMs: number;
}

export const DEFAULT_FROM = 'CostumeAI Studio <no-reply@costumedesigner.live>';

export class MailConfigError extends Error {}

export function readMailConfig(env: NodeJS.ProcessEnv): MailConfig | null {
  const host = env['SMTP_HOST'];
  if (host === undefined || host === '') return null;
  const port = Number(env['SMTP_PORT'] ?? '587');
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new MailConfigError(`SMTP_PORT must be a port number; got ${env['SMTP_PORT'] ?? ''}`);
  }
  const user = env['SMTP_USER'] || undefined;
  const pass = env['SMTP_PASS'] || undefined;
  if ((user === undefined) !== (pass === undefined)) {
    throw new MailConfigError('SMTP_USER and SMTP_PASS are set together or not at all.');
  }
  return { host, port, user, pass, from: env['MAIL_FROM'] || DEFAULT_FROM, intervalMs: 5000 };
}
