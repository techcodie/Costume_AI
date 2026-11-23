/**
 * "OPEN THE FITTING WORKSPACE" — one click from a character's Body view
 * (Update 5, Prompt 14d). Body-simulation work requested by techcodie
 * (Update 5, Prompt 14).
 *
 * The workspace lives on the character's own measurement specification. The
 * API finds it, or makes "<Character> — body" with the character's numbers
 * copied in; when there are several it lists them, and this shows them by name
 * and last change for a person to choose — never "the first", which would be a
 * row order deciding which fitting somebody works on.
 */
'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { dayText } from '../../lib/body-view';

type Answer =
  | { state: 'one' | 'created'; id: string }
  | { state: 'several'; specifications: { id: string; name: string; updatedAt: string }[] };

export function OpenFitting({ characterId }: { characterId: string }): React.ReactElement {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<{ id: string; name: string; updatedAt: string }[] | null>(null);

  const open = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/characters/${characterId}/fitting-specification`, { method: 'POST' });
      const body = await r.json().catch(() => ({})) as Partial<Answer> & { error?: string };
      if (!r.ok) { setError(body.error ?? 'The fitting workspace could not be opened.'); return; }
      if (body.state === 'several' && 'specifications' in body && Array.isArray(body.specifications)) {
        setChoices(body.specifications);
        return;
      }
      if ((body.state === 'one' || body.state === 'created') && 'id' in body && typeof body.id === 'string') {
        router.push(`/measurements/specs/${body.id}`);
        return;
      }
      setError('The fitting workspace could not be opened.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bodyv__fitting">
      <button type="button" className="button button--primary button--sm" data-testid="body-open-fitting" disabled={busy} onClick={() => void open()}>
        {busy ? 'Opening…' : 'Open the fitting workspace'}
      </button>
      {error === null ? null : <p className="bodyv__prov" role="alert" data-testid="body-open-fitting-error">{error}</p>}
      {choices === null ? null : (
        <div className="bodyv__choices" role="group" aria-label="Which measurement specification" data-testid="body-fitting-choices">
          <p className="bodyv__prov">This character has {choices.length} measurement specifications. Open one:</p>
          <ul className="bodyv__choice-list">
            {choices.map((c) => (
              <li key={c.id} data-specification={c.id}>
                <a href={`/measurements/specs/${c.id}`} className="bodyv__choice">{c.name}</a>
                <span className="bodyv__prov"> · changed {dayText(c.updatedAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
