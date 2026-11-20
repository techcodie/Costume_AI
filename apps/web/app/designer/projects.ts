/** The productions in this org, for pickers on Designer Home's screens. Empty on a failed read. */
import { loadProjectTitles } from '../../lib/project-profile';
import { readSession } from '../../lib/proxy';

export async function productionsForPickers(): Promise<{ id: string; title: string }[]> {
  const session = await readSession();
  if (session === null) return [];
  const r = await loadProjectTitles(session);
  return r.ok ? r.value : [];
}
