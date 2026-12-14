'use client';

/**
 * The designer's proposal, as the production house decides it (D36; Update 5,
 * Prompt 8). Moved here from the production page when that page became the
 * house's workspace: the same words, the same two buttons, the same test ids.
 * The design draws no decision for a house; D36 asked for one, so it sits
 * above the tabs, where every tab shows it. Once one is sent, "Open the
 * proposal" opens it as it was sent — the same page the mail's link opens.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { hrefFor } from '../lib/entities';

export function HouseProposal({ projectId, status }: { projectId: string; status: string | null }): React.ReactElement {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const decide = async (decision: 'accepted' | 'declined'): Promise<void> => {
    setBusy(true);
    try {
      const r = await fetch(`/api/portal/house/proposals/${encodeURIComponent(projectId)}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }),
      }).catch(() => null);
      const b = await r?.json().catch(() => ({})) as { error?: string } | undefined;
      setProblem(r?.ok === true ? null : (b?.error ?? 'The studio could not be reached.'));
      router.refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="phw__proposal" aria-label="Proposal">
      <span className="hws__kicker">The designer&rsquo;s proposal</span>
      {status === null ? <p className="know__hint" data-testid="portal-proposal">No proposal has been sent yet.</p>
        : status === 'sent' ? (
          <div className="iws__tools" data-testid="portal-proposal" data-status="sent">
            <span>Sent, waiting for your decision.</span>
            <button type="button" className="button button--primary button--sm" disabled={busy} onClick={() => { void decide('accepted'); }} data-testid="portal-accept">Accept</button>
            <button type="button" className="button button--ghost button--sm" disabled={busy} onClick={() => { void decide('declined'); }} data-testid="portal-decline">Decline</button>
          </div>
        ) : <p className="know__hint" data-testid="portal-proposal" data-status={status}>You {status} the proposal.</p>}
      {status === null ? null : (
        <a className="button button--ghost button--sm" href={hrefFor('production', projectId, { view: 'proposal/print' })} target="_blank" rel="noopener noreferrer" data-testid="portal-proposal-open">
          Open the proposal
        </a>
      )}
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
    </section>
  );
}
