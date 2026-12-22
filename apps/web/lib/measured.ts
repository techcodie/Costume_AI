/**
 * WHETHER A MEASUREMENT PROFILE RECORDS ANYTHING — the web's copy of the API's
 * `recordedSql` (apps/api/src/body/measurement-columns.ts).
 *
 * A character can have a profile row that holds only a build: choosing "Show a
 * woman" for a character nobody has measured stores that choice, so the
 * stand-in photograph is still there next visit and for a teammate. That row
 * is not a measurement. A screen that read "a profile exists" as "measured"
 * would say a character was taken when nobody has held a tape to anyone.
 *
 * Recorded: any number, the body type, the shoe, shirt or trouser size, the
 * notes, or when and by whom they were taken. Not recorded: the build, the
 * display unit, and the row's own bookkeeping.
 */
const NOT_RECORDED: ReadonlySet<string> = new Set([
  'characterId', 'performerId', 'build', 'preferredUnit', 'updatedAt', 'updatedBy',
  'copiedFromPerformerId', 'copiedAt',
]);

export function recordsMeasurement(profile: object | null | undefined): boolean {
  if (profile === null || profile === undefined) return false;
  for (const [key, value] of Object.entries(profile)) {
    if (NOT_RECORDED.has(key)) continue;
    if (typeof value === 'number' && Number.isFinite(value)) return true;
    if (typeof value === 'string' && value.trim() !== '') return true;
  }
  return false;
}
