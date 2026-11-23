'use client';

/** Where a switched-off feature lives: the one sentence, in place of its button (Update 5, Prompt 16e). */
import { FEATURE_OFF, type FeatureKey } from '../lib/features';

export function FeatureOff({ feature }: { feature: FeatureKey }): React.ReactElement {
  return <p className="ops__off" role="status" data-testid="feature-off" data-feature={feature}>{FEATURE_OFF}</p>;
}
