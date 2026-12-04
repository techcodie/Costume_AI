'use client';

/**
 * A production's POSTER on its own page: shown across the head of the
 * teacher's project view when there is one, with "Change poster"; a quiet
 * "Add a poster" when there is not. The same store the Production setup's
 * poster field writes (`PUT /v1/projects/:id/cover`), so the card on Projects,
 * this page and every other screen that shows a cover show the same picture.
 *
 * The upload names the production, so a poster can be set on a production
 * other than the one the session is in without switching to it.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../../lib/upload';

export function ProjectPoster({ projectId, title, coverUrl }: { projectId: string; title: string; coverUrl: string | null }): React.ReactElement {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const pick = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return;
    setBusy(true);
    setMsg(null);
    const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES, projectId);
    if ('error' in up) { setMsg(up.error); setBusy(false); return; }
    const r = await fetch(`/api/project-status/${projectId}/cover`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(up),
    }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) {
      const body = r === null ? null : await r.json().catch(() => null) as { error?: string } | null;
      setMsg(`The poster was not saved${body?.error ? `: ${body.error}` : ''}. Try again.`);
      return;
    }
    setMsg('Poster saved.');
    router.refresh();
  };
  const control = (
    <label className={coverUrl === null ? 'pc-ghost pc-poster-add' : 'pc-poster-change'} style={{ cursor: busy ? 'wait' : 'pointer' }} data-testid="pc-poster-edit">
      {busy ? 'Saving…' : coverUrl === null ? '＋ Add a poster' : 'Change poster'}
      <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden disabled={busy}
        onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} data-testid="pc-poster-input" />
    </label>
  );
  return (
    <div className="pc-poster-wrap" data-testid="pc-poster" data-has={coverUrl === null ? 'no' : 'yes'}>
      {coverUrl === null ? null : <img className="pc-poster" src={coverUrl} alt={`${title} — poster`} data-testid="pc-poster-image" />}
      {control}
      {msg === null ? null : <span role="status" className="pc-mut pc-poster-msg" data-testid="pc-poster-msg">{msg}</span>}
    </div>
  );
}
