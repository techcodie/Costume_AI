import type { Session } from './api';
import { apiFetch } from './proxy';
import type { Directory } from './sizes';
import type { SizesCounts } from '../components/SizesTabs';

/**
 * The two counts the Sizes & Measurements tab bar shows: characters in this
 * production, families in this production house. Read from the API on every
 * page that shows the bar; a count that could not be read is null and its chip
 * is left off, never shown as a zero.
 */
export async function sizesCounts(session: Session): Promise<SizesCounts> {
  try {
    const [roster, directory] = await Promise.all([
      apiFetch<{ characters: unknown[] }>(session, `/v1/projects/${session.projectId}/characters`),
      apiFetch<Directory>(session, '/v1/performers'),
    ]);
    return {
      characters: roster.ok ? roster.body.characters.length : null,
      families: directory.ok ? directory.body.families.length : null,
    };
  } catch {
    return { characters: null, families: null };
  }
}
