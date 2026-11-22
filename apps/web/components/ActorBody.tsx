/**
 * AN ACTOR'S BODY, READ-ONLY (Update 5, Prompt 15b — the actor's page).
 *
 * Prompt 14's Body view, given the actor's saved sizes (`performer_measurements`,
 * the same columns as a character's). Nothing is edited here: the saved sizes
 * are edited on Sizes & Measurements → Families, and this figure redraws from
 * what was saved. No build is guessed (D48): with none stored, the view asks
 * for one and draws nothing — and here, where it cannot be chosen, it says so.
 */
'use client';

import type { FigureBuild } from '../lib/body-figure';
import { numbersOf } from '../lib/body-view';
import { BodyView } from './body/BodyView';

export interface ActorSizes {
  build?: FigureBuild | null;
  measuredOn?: string | null;
  measuredBy?: string | null;
  shirtSize?: string | null;
  trouserSize?: string | null;
  shoeSize?: string | null;
  preferredUnit?: 'cm' | 'in';
  [field: string]: unknown;
}

export function ActorBody({ sizes }: { sizes: ActorSizes | null }): React.ReactElement {
  const record = sizes === null ? null : Object.fromEntries(
    Object.entries(sizes).filter(([, v]) => typeof v === 'number'),
  ) as Record<string, number>;
  return (
    <BodyView
      whose="actor"
      numbers={numbersOf(record)}
      storedBuild={sizes?.build ?? null}
      gender={null}
      unit={sizes?.preferredUnit ?? 'cm'}
      provenance={{ measuredOn: sizes?.measuredOn ?? null, measuredBy: sizes?.measuredBy ?? null }}
      sizes={{ shirt: sizes?.shirtSize ?? null, trouser: sizes?.trouserSize ?? null, shoe: sizes?.shoeSize ?? null }}
    />
  );
}
