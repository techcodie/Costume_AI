'use client';

/**
 * The hero's actions (design 9795–9800, and Workshop access from Prompt 4b).
 *
 *   Message   — opens the conversation on this workshop's latest open request
 *               at /tailor-requests, or the New request form when there is none
 *               (Update 3, Prompt 3b). The team-only thread is a fold on the
 *               Raw Material tab.
 *   Shortlist — sets the standing to preferred, attributed to you.
 *   New Order — opens the order form on the Profile tab.
 *   Workshop access — the links that open this workshop's own desk (Prompt 4b).
 *   Suspend   — sets the standing to do-not-use, with a required reason, after
 *               a confirmation.
 *
 * Nothing here is a "verification"; a standing is your team's opinion with your
 * name on it, and the profile says whose.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { ConfirmAction } from './ConfirmAction';
import { WorkshopAccess } from './WorkshopAccess';
import { hrefFor } from '../lib/entities';

export function TailorHeroActions({ vendorId, vendorName, standing, messageHref }: {
  vendorId: string;
  vendorName: string;
  standing: string;
  /** Where Message opens: the latest open request, or the New request form. Worked out by the frame. */
  messageHref: string;
}): React.ReactElement {
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const setStanding = async (next: string, note: string | null): Promise<void> => {
    setError(null);
    const r = await fetch(`/api/vendors/${vendorId}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ standing: next, standingNote: note }),
    });
    if (!r.ok) {
      const body = await r.json().catch(() => ({})) as { error?: string };
      setError(body.error ?? `The standing was not changed (${r.status}).`);
      return;
    }
    router.refresh();
  };

  return (
    <div className="tprof__actions" data-testid="tprof-actions">
      <Link href={messageHref} className="button button--ghost button--sm" data-testid="tprof-message">
        Message
      </Link>
      {standing === 'preferred' ? (
        <button type="button" className="button button--ghost button--sm" data-testid="tprof-unshortlist"
          onClick={() => { void setStanding('none', null); }}>
          Remove from shortlist
        </button>
      ) : (
        <button type="button" className="button button--ghost button--sm" data-testid="tprof-shortlist"
          onClick={() => { void setStanding('preferred', null); }}>
          Shortlist
        </button>
      )}
      <Link href={hrefFor('vendor', vendorId, { query: { order: 'new' }, hash: 'orders' })} className="button button--sm" data-testid="tprof-new-order">
        New Order
      </Link>
      <WorkshopAccess vendorId={vendorId} vendorName={vendorName} />
      {standing === 'do_not_use' ? (
        <button type="button" className="button button--ghost button--sm" data-testid="tprof-unsuspend"
          onClick={() => { void setStanding('none', null); }}>
          Lift suspension
        </button>
      ) : (
        <div className="tprof__suspend">
          <label className="visually-hidden" htmlFor="tprof-suspend-reason">Reason for suspending {vendorName}</label>
          {/* Short enough for the hero's column; Suspend stays disabled until a reason is typed. */}
          <input id="tprof-suspend-reason" className="phx__input" placeholder="Reason to suspend"
            value={reason} maxLength={300} data-testid="tprof-suspend-reason" onChange={(e) => setReason(e.target.value)} />
          <ConfirmAction
            label="Suspend" confirmLabel="Suspend this workshop"
            consequence={`${vendorName} will be marked “Do not use”, with your name and this reason against it.`}
            disabled={reason.trim() === ''}
            onConfirm={() => { void setStanding('do_not_use', reason.trim()); }}
            testid="tprof-suspend"
          />
        </div>
      )}
      {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
    </div>
  );
}
