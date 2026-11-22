/**
 * THE WEB SERVER'S OWN LOG LINES — Update 5, Prompt 19.3.
 *
 * One JSON object per line, the shape the API's logger (pino) writes: `level`,
 * `time` in milliseconds, `msg`, and `reqId` — the request id both tiers log
 * under (lib/request-id.ts) — plus whatever the line is about. Never a token,
 * a cookie, a password, a key or a query string: callers pass a path and a
 * status, nothing a person typed.
 */

type Level = 'info' | 'warn' | 'error';

export function logLine(level: Level, msg: string, fields: Record<string, string | number | null>): void {
  const line = JSON.stringify({ level, time: Date.now(), msg, ...fields });
  if (level === 'info') console.log(line);
  else console.error(line);
}
