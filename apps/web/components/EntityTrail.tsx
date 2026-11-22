/**
 * BREADCRUMBS FROM THE REGISTRY: Production › Character › Costume (Update 5,
 * Prompt 15g). Each step is a record, linked by identity through `hrefFor`;
 * the last is where you are, unlinked.
 */
import { EntityChip } from './EntityChip';
import type { EntityKey } from '../lib/entities';

export interface TrailStep { kind: EntityKey; id: string; label: string; parent?: string }

export function EntityTrail({ steps, here }: { steps: readonly TrailStep[]; here: string }): React.ReactElement {
  return (
    <nav className="etrail no-print" aria-label="Where this is" data-testid="entity-trail">
      <ol className="etrail__list">
        {steps.map((s) => (
          <li key={`${s.kind}:${s.id}`} className="etrail__step">
            <EntityChip kind={s.kind} identity={s.id} label={s.label} parent={s.parent} testid="entity-trail-step" />
            <span aria-hidden="true" className="etrail__sep">›</span>
          </li>
        ))}
        <li className="etrail__step etrail__here" aria-current="page">{here}</li>
      </ol>
    </nav>
  );
}
