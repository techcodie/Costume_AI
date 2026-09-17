/**
 * RENAME THE PRODUCTION.
 *
 * ── WHY THIS IS WORTH A COMPONENT ──
 *
 * The title is not a settings-screen nicety. It is the heading of the MASTER
 * COSTUME BREAKDOWN and of every per-character costume plot — the documents a
 * costume department prints and works from. Until this existed the product had
 * no way to change it, so every sheet it produced was headed "Untitled
 * Development Project".
 *
 * ── WHY IT IS NOT A FULL EDITOR ──
 *
 * Only the title. `production_house` is not wrong on screen — it renders an
 * honest "not set" — and creating or switching productions still needs the
 * session model the Productions page describes as missing. This changes the one
 * field that was printing a placeholder onto a deliverable, and claims nothing
 * more.
 *
 * `router.refresh()` rather than local state: the title is rendered by a server
 * component here and by the page heading of six other routes. Holding a second
 * copy in this component would make two answers to "what is this production
 * called", which is the shape of bug this codebase spends its time removing.
 */
'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';

export function RenameProduction({ projectId, title }: {
  projectId: string;
  title: string;
}): React.ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: value }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        // The server's own words. It refuses an empty or over-long title and
        // says why; restating that here would be a second set of rules.
        setError(body.error ?? `rename refused (${response.status})`);
        return;
      }
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }, [projectId, value, router]);

  if (!open) {
    return (
      <button
        type="button"
        className="scene-card__action"
        data-testid="project-rename-start"
        onClick={() => { setValue(title); setError(null); setOpen(true); }}
      >
        rename
      </button>
    );
  }

  return (
    <span className="project-rename">
      <label>
        <span className="visually-hidden">Production title</span>
        <input
          className="palette__input"
          data-testid="project-rename-input"
          value={value}
          disabled={busy}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="button button--sm"
        data-testid="project-rename-save"
        disabled={busy}
        onClick={() => { void save(); }}
      >
        {busy ? 'Saving…' : 'Save'}
      </button>
      <button
        type="button"
        className="scene-card__action"
        data-testid="project-rename-cancel"
        disabled={busy}
        onClick={() => { setOpen(false); setError(null); }}
      >
        Cancel
      </button>
      {error !== null ? (
        <span className="sheet-bar__merge-error" role="alert" data-testid="project-rename-error">
          {error}
        </span>
      ) : null}
    </span>
  );
}
