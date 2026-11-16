'use client';

/**
 * "WORKING ON" — which production everything sent from a workshop's tabs is
 * tagged to (preview25 `.tp-ctx`, design CSS 6100; Update 3, Prompt 3b).
 *
 * It is the SESSION'S production, not a second selection: changing it posts to
 * `/api/projects/switch`, which sets the cookie every page reads, and the page
 * re-renders against the new production. Two selections that could disagree —
 * one here, one in the breadcrumb — would be two answers to "which production
 * did I just send this for".
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function TailorWorkingOn({ vendorName, projects, projectId }: {
  vendorName: string;
  projects: readonly { id: string; title: string }[];
  projectId: string;
}): React.ReactElement {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const known = projects.some((p) => p.id === projectId);

  const change = async (id: string): Promise<void> => {
    if (id === projectId) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/projects/switch', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId: id }),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: string };
        setError(body.error ?? `The production was not changed (${r.status}).`);
        return;
      }
      router.refresh();
    } catch {
      setError('The production could not be changed — check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tprof__ctx" data-testid="tprof-working-on">
      <label className="tprof__ctx-label" htmlFor="tprof-working-on-select">Working on</label>
      {known ? (
        <select id="tprof-working-on-select" className="tprof__ctx-select" value={projectId} disabled={busy}
          data-testid="tprof-working-on-select" onChange={(e) => { void change(e.target.value); }}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
      ) : (
        <span className="tprof__ctx-select" data-testid="tprof-working-on-unread">This production</span>
      )}
      <span className="tprof__ctx-note">
        Everything you send from these tabs is tagged to this production and lands in {vendorName}&rsquo;s inbox.
      </span>
      {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
    </div>
  );
}
