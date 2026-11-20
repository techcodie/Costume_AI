'use client';

/**
 * A CAST MEMBER'S SHARED CHART, on the character's measurements page (Update 5,
 * Prompt 8). "<Actor>'s own chart, shared <date>", read-only. It never writes
 * over the team's measurements: "Copy into the team's chart" does, and only
 * when somebody presses it — inches to the team's centimetres.
 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { MEAS_FIELDS } from './Portals';

interface Chart { id: string; actor: string; sharedAt: string; values: Record<string, string> }

export function SharedCharts({ characterId }: { characterId: string }): React.ReactElement | null {
  const router = useRouter();
  const [charts, setCharts] = useState<Chart[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/characters/${encodeURIComponent(characterId)}/shared-charts`, { cache: 'no-store' });
      const b = await r.json().catch(() => ({})) as { charts?: Chart[]; error?: string };
      if (!r.ok) { setError(b.error ?? `The studio answered ${r.status}.`); return; }
      setCharts(b.charts ?? []); setError(null);
    } catch { setError('The studio could not be reached.'); }
  }, [characterId]);
  useEffect(() => { void load(); }, [load]);
  const copy = async (id: string): Promise<void> => {
    const r = await fetch(`/api/characters/${encodeURIComponent(characterId)}/shared-charts/${encodeURIComponent(id)}/copy`, { method: 'POST' });
    const b = await r.json().catch(() => ({})) as { copied?: string[]; error?: string };
    const n = b.copied?.length ?? 0;
    setNote(r.ok ? `Copied ${n} ${n === 1 ? 'measurement' : 'measurements'} into the team's chart, in centimetres.` : b.error ?? `The studio answered ${r.status}.`);
    if (r.ok) router.refresh();
  };
  if (error !== null) return <p className="prj__note" role="alert" data-testid="shared-charts-unread">Charts shared by the cast could not be read: {error}</p>;
  if (charts === null || charts.length === 0) return null;
  return (
    <div data-testid="shared-charts">
      {charts.map((c) => (
        <section key={c.id} className="iws__panel" aria-label={`${c.actor}'s own chart`} data-testid="shared-chart" data-chart={c.id}>
          <h3 className="iws__title">{c.actor}&rsquo;s own chart, shared {new Date(c.sharedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</h3>
          <dl className="ptl__chart">
            {MEAS_FIELDS.filter(([k]) => (c.values[k] ?? '') !== '').map(([k, label]) => <div key={k}><dt>{label}</dt><dd data-field={k}>{c.values[k]}</dd></div>)}
          </dl>
          <button type="button" className="button button--ghost button--sm" onClick={() => { void copy(c.id); }} data-testid="shared-chart-copy">Copy into the team&rsquo;s chart</button>
        </section>
      ))}
      {note === null ? null : <p className="know__hint" role="status" data-testid="shared-chart-note">{note}</p>}
    </div>
  );
}
