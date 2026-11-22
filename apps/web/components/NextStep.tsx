/**
 * ONE QUIET BAR AT THE FOOT OF A PAGE: "Next: Measure VESNA →" (Update 5,
 * Prompt 15f; D56).
 *
 * Two kinds of next step share it:
 *   - on a hub page, the record's own next step, computed by the server from
 *     the record as it is now (`GET /v1/next-step`) and never stored — no bar
 *     when nothing is left to do;
 *   - on a page of the main path (Scene Studio's breakdown onwards), the next
 *     page of that path, which is what the specification page's "NEXT STEP"
 *     bar always was; it is drawn by this component now.
 *
 * A failed read shows no bar rather than a guessed step.
 */
import Link from 'next/link';

import { hrefFor, type EntityKey } from '../lib/entities';
import { apiFetch, readSession } from '../lib/proxy';
import { NavIcon } from './NavIcon';

interface Step {
  key: string; label: string; kind: EntityKey; id: string; parent: string | null;
  view: string | null; query: Record<string, string> | null; href: string | null;
}

/** The bar itself: a label and where it goes. */
export function NextStepBar({ href, label, stepKey }: { href: string; label: string; stepKey?: string }): React.ReactElement {
  return (
    <Link className="pageshell__next" href={href} data-testid="next-step" data-step={stepKey}>
      <span className="pageshell__next-label">Next</span>
      <span className="pageshell__next-name">{label}</span>
      <NavIcon name="arrow" />
    </Link>
  );
}

/** A hub page's next step, read from its record. */
export async function NextStep({ kind, id }: { kind: 'production' | 'character' | 'costume'; id: string }): Promise<React.ReactElement | null> {
  const session = await readSession();
  if (session === null) return null;
  let step: Step | null = null;
  try {
    const r = await apiFetch<{ step: Step | null }>(session, `/v1/next-step/${kind}/${encodeURIComponent(id)}`);
    step = r.ok ? r.body.step : null;
  } catch {
    step = null;
  }
  if (step === null) return null;
  let href: string;
  try {
    href = step.href ?? hrefFor(step.kind, step.id, {
      ...(step.parent === null ? {} : { parent: step.parent }),
      ...(step.view === null ? {} : { view: step.view }),
      ...(step.query === null ? {} : { query: step.query }),
    });
  } catch {
    return null;
  }
  return <NextStepBar href={href} label={step.label} stepKey={step.key} />;
}
