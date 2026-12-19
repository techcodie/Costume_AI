/**
 * THE TOURS THE RECORDER KNOWS, by id. A new promo is a new file here with a
 * `defineTour(...)` in it, added to this list; promo-tour.test.ts validates
 * every one and promo-testids.test.ts checks every test id it names still
 * exists in the app.
 *
 * Listed in the order they should first be recorded: the mood board needs the
 * character the Scene Studio tour brings in.
 */
import type { Tour } from '../tour';

import { moodboard } from './moodboard';
import { researchBooks } from './research-books';
import { sceneStudio } from './scene-studio';

export const TOURS: readonly Tour[] = [sceneStudio, researchBooks, moodboard];

export function tourById(id: string): Tour | undefined {
  return TOURS.find((t) => t.id === id);
}
