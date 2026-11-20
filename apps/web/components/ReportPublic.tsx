'use client';

/**
 * REPORT on every public card (Update 5, Prompt 9): a reason and a note, to the
 * platform's moderators (`/admin/moderation`). Your own items have no Report.
 */
import { useState } from 'react';

const REASONS = [['spam', 'Spam'], ['misleading', 'Misleading'], ['offensive', 'Offensive'], ['other', 'Something else']] as const;

export function ReportPublic({ kind, id }: { kind: 'lead' | 'profile' | 'listing' | 'catalogue'; id: string }): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>('spam');
  const [note, setNote] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const send = async (): Promise<void> => {
    try {
      const r = await fetch('/api/reports', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, id, reason, note }) });
      const b = await r.json().catch(() => ({})) as { error?: string };
      setSaid(r.ok ? 'Reported. The platform’s moderators will look at it.' : b.error ?? `The studio answered ${r.status}.`);
      if (r.ok) setOpen(false);
    } catch { setSaid('The studio could not be reached; nothing was reported.'); }
  };
  return (
    <span className="pub__report" data-testid="report">
      {open ? (
        <span className="pub__report-form">
          <select className="phx__input" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Why report it" data-testid="report-reason">
            {REASONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <input className="phx__input" placeholder="What is wrong with it (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="A note for the moderators" data-testid="report-note" />
          <button type="button" className="button button--ghost button--sm" onClick={() => { void send(); }} data-testid="report-send">Send report</button>
        </span>
      ) : <button type="button" className="room__link" onClick={() => setOpen(true)} data-testid="report-open">Report</button>}
      {said === null ? null : <small role="status" data-testid="report-said">{said}</small>}
    </span>
  );
}
