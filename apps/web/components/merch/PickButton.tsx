'use client';

/**
 * Pick a design for the film, or put it back (the teacher's 4 December "My
 * selected movie merchandise"; POST and DELETE /v1/merchandise/picks). It says
 * what is true only once the server has said so: a refused pick stays unpicked
 * and says why.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function PickButton({ designId, name, initial, refresh = false }: {
  designId: string; name: string; initial: boolean;
  /** Re-read the page after a change (the Selected page, whose list is the picks). */
  refresh?: boolean;
}): React.ReactElement {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const toggle = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const r = await fetch(on ? `/api/merch-picks/${encodeURIComponent(designId)}` : '/api/merch-picks', {
      method: on ? 'DELETE' : 'POST', headers: { 'content-type': 'application/json' },
      ...(on ? {} : { body: JSON.stringify({ designId }) }),
    }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) {
      const body = r === null ? null : await r.json().catch(() => null) as { error?: string } | null;
      setProblem(body?.error ?? 'The studio could not be reached.');
      return;
    }
    setOn(!on);
    if (refresh) router.refresh();
  };
  return (
    <span className="merch-pick">
      <button type="button" className={`merch-pick__btn${on ? ' merch-pick__btn--on' : ''}`} onClick={() => { void toggle(); }} disabled={busy}
        aria-pressed={on} aria-label={on ? `Selected for the film: ${name}. Press to take it off` : `Select ${name} for the film`}
        title={on ? 'Selected for the film' : 'Select for the film'} data-testid="merch-pick" data-design={designId} data-picked={on ? 'yes' : 'no'}>
        <span aria-hidden="true">{on ? '★' : '☆'}</span>{on ? ' Selected' : ' Select'}
      </button>
      {problem === null ? null : <small role="alert" className="merch-pick__problem" data-testid="merch-pick-problem">{problem}</small>}
    </span>
  );
}
