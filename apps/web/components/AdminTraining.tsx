'use client';

/**
 * TRAINING VIDEOS, FOR THE PLATFORM'S ADMINISTRATORS (D19, D39) — Update 5,
 * Prompt 12, on /admin/training: upload, order, publish.
 *
 * Uploading is the studio's own upload (presign, PUT to storage, confirm), then
 * the server measures the stored file with ffprobe and adds it last,
 * unpublished. The length is never typed: there is no field for it, and the
 * server refuses one. A video that cannot be measured is not added, and the
 * file just uploaded for it is removed again rather than left behind.
 *
 * Publishing puts a video in every member's training videos (the care
 * popover, the Library's folder, Customer care). Order is by identity: moving
 * one sends every video's id in the new order. Rows are keyed by the video's
 * id. Anyone who is not a platform administrator reads the server's sentence.
 */
import { useEffect, useRef, useState } from 'react';

import { AdminReason, withReason } from './admin/AdminReason';

import { durationText } from '../lib/care';
import { removeUploadedFile, uploadFile } from '../lib/files';
import { ConfirmAction } from './ConfirmAction';
import { TrainingPlayer } from './TrainingVideos';

interface AdminVideo {
  id: string; title: string; description: string | null; durationSeconds: number; published: boolean;
  file: { id: string; name: string; byteSize: number; contentType: string };
}

const MB = 1024 * 1024;
const size = (bytes: number): string => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

async function send(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  try {
    const r = await fetch(path, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { ok: r.ok, body: r.status === 204 ? {} : await r.json().catch(() => ({})) as Record<string, unknown> };
  } catch {
    return { ok: false, body: { error: 'The studio could not be reached.' } };
  }
}
const errorOf = (b: Record<string, unknown>): string => (typeof b['error'] === 'string' ? b['error'] : 'That did not go through.');

export function AdminTraining(): React.ReactElement {
  const [videos, setVideos] = useState<AdminVideo[] | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [adding, setAdding] = useState<'uploading' | 'measuring' | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; title: string; description: string } | null>(null);
  const [watching, setWatching] = useState<string | null>(null);
  /* Prompt 16: every change carries a reason, kept in the audit log. */
  const [reason, setReason] = useState('');
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = async (): Promise<void> => {
    const r = await fetch('/api/admin/training-videos', { cache: 'no-store' }).catch(() => null);
    const body = await r?.json().catch(() => null) as { videos?: AdminVideo[]; error?: string } | null;
    if (r === null || r === undefined || !r.ok || body?.videos === undefined) { setRefused(body?.error ?? 'The training videos could not be read. Refresh to try again.'); return; }
    setVideos(body.videos);
  };
  useEffect(() => { void load(); }, []);

  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (file === null) { setSaid({ ok: false, text: 'Choose the video file first.' }); return; }
    if (title.trim() === '') { setSaid({ ok: false, text: 'Give the video a title.' }); return; }
    setSaid(null);
    setAdding('uploading');
    const up = await uploadFile(file, { kind: 'video' });
    if (!up.ok) { setAdding(null); setSaid({ ok: false, text: up.error }); return; }
    setAdding('measuring');
    const r = await send('/api/admin/training-videos', 'POST', { fileId: up.file.id, title: title.trim(), description: description.trim() === '' ? null : description.trim(), reason });
    setAdding(null);
    if (!r.ok) {
      // Not added, so the file uploaded for it goes too: nothing is left behind unexplained.
      await removeUploadedFile(up.file.id);
      setSaid({ ok: false, text: errorOf(r.body) });
      return;
    }
    const added = (r.body['video'] ?? null) as AdminVideo | null;
    setSaid({ ok: true, text: added === null ? 'Added. It is not published yet.' : `Added “${added.title}”, ${durationText(added.durationSeconds)} long as measured from the file. It is not published yet.` });
    setTitle('');
    setDescription('');
    setFile(null);
    if (fileInput.current !== null) fileInput.current.value = '';
    await load();
  };

  const update = async (v: AdminVideo, change: { title?: string; description?: string | null; published?: boolean }): Promise<boolean> => {
    setRowError(null);
    const r = await send(`/api/admin/training-videos/${encodeURIComponent(v.id)}`, 'PUT', {
      title: change.title ?? v.title, description: change.description === undefined ? v.description : change.description, published: change.published ?? v.published, reason,
    });
    if (!r.ok) { setRowError({ id: v.id, text: errorOf(r.body) }); return false; }
    await load();
    return true;
  };

  const move = async (v: AdminVideo, by: -1 | 1): Promise<void> => {
    if (videos === null) return;
    const ids = videos.map((x) => x.id);
    const at = ids.indexOf(v.id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= ids.length) return;
    const other = ids[to];
    if (other === undefined) return;
    ids[to] = v.id;
    ids[at] = other;
    setRowError(null);
    const r = await send('/api/admin/training-videos/order', 'PUT', { ids, reason });
    if (!r.ok) setRowError({ id: v.id, text: errorOf(r.body) });
    await load();
  };

  const remove = async (v: AdminVideo): Promise<void> => {
    setRowError(null);
    const r = await send(withReason(`/api/admin/training-videos/${encodeURIComponent(v.id)}`, reason), 'DELETE');
    if (!r.ok) { setRowError({ id: v.id, text: errorOf(r.body) }); return; }
    await load();
  };

  if (refused !== null) return <p className="prj__note" role="alert" data-testid="admin-training-refused">{refused}</p>;
  return (
    <div className="care care-admin" data-testid="admin-training">
      <AdminReason value={reason} onChange={setReason} id="admin-training-reason" />
      <form className="care__panel" aria-labelledby="admin-training-add-title" noValidate onSubmit={(e) => { void add(e); }} data-testid="admin-training-form">
        <h3 id="admin-training-add-title" className="iws__title">Add a training video</h3>
        <p className="know__hint">MP4, WebM or MOV, up to 500 MB. Its length is measured from the file when it is added.</p>
        <label className="gig__field"><span>Video file</span>
          <input ref={fileInput} type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => setFile(e.target.files?.[0] ?? null)} data-testid="admin-training-file" /></label>
        <label className="gig__field"><span>Title</span>
          <input className="phx__input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} data-testid="admin-training-title" /></label>
        <label className="gig__field"><span>What it shows (optional)</span>
          <textarea className="phx__input" rows={2} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} data-testid="admin-training-description" /></label>
        <div className="care-admin__actions">
          <button type="submit" className="button button--primary button--sm" disabled={adding !== null} data-testid="admin-training-add">
            {adding === 'uploading' ? 'Uploading…' : adding === 'measuring' ? 'Measuring…' : 'Upload and measure'}
          </button>
          {said === null ? null : <span className={said.ok ? 'care-admin__ok' : 'care-admin__error'} role={said.ok ? 'status' : 'alert'} data-testid="admin-training-status">{said.text}</span>}
        </div>
      </form>

      <section className="care__panel" aria-labelledby="admin-training-list-title">
        <h3 id="admin-training-list-title" className="iws__title">Training videos, in the order members see them</h3>
        {videos === null ? <p className="know__hint" aria-busy="true">Reading the training videos…</p>
          : videos.length === 0 ? <p className="know__hint" data-testid="admin-training-empty">None yet. Members see “None yet” until one is published.</p> : (
            <ol className="care-admin__list" data-testid="admin-training-list">
              {videos.map((v, i) => {
                const isEditing = editing?.id === v.id;
                return (
                  <li key={v.id} className="care-admin__video" data-testid="admin-training-row" data-video={v.id} data-published={v.published ? 'true' : 'false'}>
                    <div className="care-admin__video-head">
                      <b data-testid="admin-training-title-shown">{v.title}</b>
                      <span className={v.published ? 'care-admin__badge is-published' : 'care-admin__badge'} data-testid="admin-training-state">{v.published ? 'Published' : 'Not published'}</span>
                    </div>
                    <small className="care-admin__hint">
                      <span data-testid="admin-training-duration">{durationText(v.durationSeconds)}</span>, measured from {v.file.name} ({size(v.file.byteSize)})
                    </small>
                    {v.description === null || isEditing ? null : <p className="care-train__about">{v.description}</p>}
                    {isEditing ? (
                      <div className="care-admin__edit">
                        <label className="gig__field"><span>Title</span>
                          <input className="phx__input" value={editing.title} maxLength={120} onChange={(e) => setEditing({ ...editing, title: e.target.value })} data-testid="admin-training-edit-title" /></label>
                        <label className="gig__field"><span>What it shows (optional)</span>
                          <textarea className="phx__input" rows={2} value={editing.description} maxLength={1000} onChange={(e) => setEditing({ ...editing, description: e.target.value })} data-testid="admin-training-edit-description" /></label>
                        <div className="care-admin__actions">
                          <button type="button" className="button button--primary button--sm" data-testid="admin-training-edit-save"
                            onClick={() => { void update(v, { title: editing.title.trim(), description: editing.description.trim() === '' ? null : editing.description.trim() }).then((ok) => { if (ok) setEditing(null); }); }}>Save</button>
                          <button type="button" className="button button--ghost button--sm" onClick={() => setEditing(null)}>Cancel</button>
                        </div>
                      </div>
                    ) : null}
                    <div className="care-admin__actions">
                      <button type="button" className="button button--primary button--sm" data-testid="admin-training-publish" onClick={() => { void update(v, { published: !v.published }); }}>
                        {v.published ? 'Unpublish' : 'Publish'}
                      </button>
                      <button type="button" className="button button--ghost button--sm" aria-expanded={watching === v.id} data-testid="admin-training-watch" onClick={() => setWatching(watching === v.id ? null : v.id)}>
                        {watching === v.id ? 'Close the video' : 'Watch'}
                      </button>
                      {isEditing ? null : (
                        <button type="button" className="button button--ghost button--sm" data-testid="admin-training-edit" onClick={() => setEditing({ id: v.id, title: v.title, description: v.description ?? '' })}>Edit</button>
                      )}
                      <button type="button" className="button button--ghost button--sm" disabled={i === 0} aria-label={`Move “${v.title}” up`} data-testid="admin-training-up" onClick={() => { void move(v, -1); }}>Move up</button>
                      <button type="button" className="button button--ghost button--sm" disabled={i === videos.length - 1} aria-label={`Move “${v.title}” down`} data-testid="admin-training-down" onClick={() => { void move(v, 1); }}>Move down</button>
                      <ConfirmAction
                        label="Remove"
                        confirmLabel="Remove the video"
                        consequence={`“${v.title}” leaves every member’s training videos, and its file is deleted.`}
                        onConfirm={() => { void remove(v); }}
                        testid="admin-training-remove"
                        className="button button--ghost button--sm"
                      />
                    </div>
                    {rowError?.id === v.id ? <p className="care-admin__error" role="alert" data-testid="admin-training-row-error">{rowError.text}</p> : null}
                    {watching === v.id ? <TrainingPlayer id={v.id} title={v.title} /> : null}
                  </li>
                );
              })}
            </ol>
          )}
      </section>
    </div>
  );
}
