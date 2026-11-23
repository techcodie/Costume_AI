'use client';

/**
 * THE REASON EVERY PLATFORM ACTION CARRIES — Update 5, Prompt 16b (D58). It
 * is kept in the audit log with what changed; the server refuses an action
 * without one ("Give a reason — it is kept in the audit log.").
 */
export function AdminReason({ value, onChange, id = 'admin-reason' }: { value: string; onChange: (v: string) => void; id?: string }): React.ReactElement {
  return (
    <label className="ops__reason">
      Reason (kept in the audit log)
      <input className="phx__input" value={value} maxLength={1000} onChange={(e) => onChange(e.target.value)} data-testid={id} />
    </label>
  );
}

/** A DELETE carries its reason in the query: the web's proxy sends no DELETE body. */
export function withReason(path: string, reason: string): string {
  return `${path}${path.includes('?') ? '&' : '?'}reason=${encodeURIComponent(reason)}`;
}
