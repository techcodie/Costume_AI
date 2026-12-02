'use client';

/**
 * HIS "SAVE TO BOARD" (his `modal()`): save for a project, a scene, a
 * character, the star cast, personal use or reference; a board; the production;
 * a note; who can see it.
 *
 * EVERY LIST IS THE STUDIO'S. His modal offers made-up productions, scenes,
 * characters, boards and members. Here they come from
 * GET /v1/component-saves/options for the chosen production: its newest
 * script's scenes by their derived keys, its characters, its star-cast
 * billings, its boards, and the studio's members.
 *
 * Two of his labels say something this build does not do, so they say what it
 * does instead: his "Existing project" select and his Project chip are one
 * production here (not two pickers for one fact), and his note "becomes a
 * prompt the AI can use" — no model reads it; it goes onto the board with the
 * picture.
 */
import { useEffect, useState } from 'react';

import { StudioIcon } from '../studio/StudioIcon';
import type { StudioIconName } from '../../lib/studio-icons';
import { CM_DESTINATIONS, cmTile, type CmOptions, type CmPicture, type CmSave } from '../../lib/components-taxonomy';

export type SaveTarget =
  | { kind: 'picture'; picture: CmPicture }
  | { kind: 'type'; subject: string; category: string; tab: string; type: string };

const NEW_BOARD = '__new';

async function said(r: Response): Promise<string> {
  try {
    const b = await r.json() as { error?: string };
    return b.error ?? `The server answered ${r.status}.`;
  } catch {
    return `The server answered ${r.status}.`;
  }
}

export function SaveModal({ target, subjectName, icon, existing, currentProjectId, onClose, onSaved, onUnsaved, onPictureRemoved }: {
  target: SaveTarget;
  subjectName: string;
  icon: StudioIconName;
  existing: CmSave | null;
  currentProjectId: string;
  onClose: () => void;
  onSaved: (save: CmSave, created: boolean) => void;
  onUnsaved: (id: string) => void;
  onPictureRemoved: (id: string) => void;
}): React.ReactElement {
  const picture = target.kind === 'picture' ? target.picture : null;
  const name = picture === null ? (target.kind === 'type' ? target.type : '') : picture.type;
  const tabName = picture === null ? (target.kind === 'type' ? target.tab : '') : picture.tab;
  const [production, setProduction] = useState(existing === null ? currentProjectId : existing.projectId ?? '');
  const [options, setOptions] = useState<CmOptions | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [dest, setDest] = useState<string[]>(existing?.destinations ?? ['personal']);
  const [sceneKey, setSceneKey] = useState(existing?.sceneKey ?? '');
  const [characterId, setCharacterId] = useState(existing?.characterId ?? '');
  const [billing, setBilling] = useState(existing?.billing ?? '');
  const [board, setBoard] = useState(existing?.moodboardId ?? '');
  const [newBoard, setNewBoard] = useState('');
  const [note, setNote] = useState(existing?.note ?? '');
  const [share, setShare] = useState<'me' | 'team' | 'selected'>(existing?.visibility ?? 'me');
  const [members, setMembers] = useState<string[]>(existing?.members ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  /* The lists for the chosen production. "No project yet" has none of its own. */
  useEffect(() => {
    let live = true;
    const ask = production === '' ? currentProjectId : production;
    setOptions(null);
    setOptionsError(null);
    fetch(`/api/component-saves/options?production=${encodeURIComponent(ask)}`)
      .then(async (r) => {
        if (!live) return;
        if (!r.ok) { setOptionsError(await said(r)); return; }
        const o = await r.json() as CmOptions;
        setOptions(o);
        // A pick from another production is not one of this one's.
        setSceneKey((k) => (o.scenes.some((s) => s.key === k) ? k : o.scenes[0]?.key ?? ''));
        setCharacterId((c) => (o.characters.some((x) => x.id === c) ? c : o.characters[0]?.id ?? ''));
        setBilling((b) => (o.billings.some((x) => x.billing === b) ? b : o.billings[0]?.billing ?? ''));
        setBoard((b) => (b === NEW_BOARD || o.boards.some((x) => x.id === b) ? b : ''));
      })
      .catch(() => { if (live) setOptionsError('The lists could not be read just now.'); });
    return () => { live = false; };
  }, [production, currentProjectId]);

  /* Escape closes, as his does. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const on = (d: string): boolean => dest.includes(d);
  const toggle = (d: string): void => setDest((all) => (all.includes(d) ? all.filter((x) => x !== d) : [...all, d]));

  const submit = async (): Promise<void> => {
    if (dest.length === 0) { setError('Choose where to save it: project, scene, character, starcast, personal or reference.'); return; }
    if (share === 'selected' && members.length === 0) { setError('Pick at least one team member.'); return; }
    if (board === NEW_BOARD && newBoard.trim() === '') { setError('Name the new board.'); return; }
    const body: Record<string, unknown> = picture !== null
      ? { pictureId: picture.id }
      : target.kind === 'type' ? { subject: target.subject, category: target.category, tab: target.tab, type: target.type } : {};
    body['destinations'] = dest;
    if (production !== '') body['projectId'] = production;
    if (on('scene')) { body['sceneKey'] = sceneKey; if (options?.script !== null && options?.script !== undefined) body['scriptId'] = options.script.id; }
    if (on('character') || board === NEW_BOARD) body['characterId'] = characterId === '' ? null : characterId;
    if (on('starcast')) body['billing'] = billing;
    if (picture !== null && board === NEW_BOARD) body['newBoardName'] = newBoard.trim();
    else if (picture !== null && board !== '') body['moodboardId'] = board;
    if (note.trim() !== '') body['note'] = note.trim();
    body['visibility'] = share;
    if (share === 'selected') body['members'] = members;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/component-saves', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) { setError(await said(r)); return; }
      const { save } = await r.json() as { save: CmSave };
      onSaved(save, r.status === 201);
    } catch {
      setError('The save could not be sent. Nothing was saved — try again.');
    } finally {
      setBusy(false);
    }
  };

  const unsave = async (): Promise<void> => {
    if (existing === null) return;
    setBusy(true);
    const r = await fetch(`/api/component-saves/${encodeURIComponent(existing.id)}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) { setError(r === null ? 'Nothing was removed — try again.' : await said(r)); return; }
    onUnsaved(existing.id);
  };

  const removePicture = async (): Promise<void> => {
    if (picture === null) return;
    if (!confirmRemove) { setConfirmRemove(true); return; }
    setBusy(true);
    const r = await fetch(`/api/component-pictures/${encodeURIComponent(picture.id)}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) { setError(r === null ? 'Nothing was removed — try again.' : await said(r)); return; }
    onPictureRemoved(picture.id);
  };

  const tile = cmTile(name);
  const selects: Record<string, React.ReactNode> = {
    scene: options === null ? null : options.scenes.length === 0
      ? <small className="sv-cm-hint" data-testid="cm-no-scenes">{options.script === null ? 'No script in this production yet' : 'No scenes to offer'}</small>
      : (
        <select value={sceneKey} onChange={(e) => setSceneKey(e.target.value)} aria-label="Scene" data-testid="cm-dest-select" data-dest="scene">
          {options.scenes.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      ),
    character: options === null ? null : options.characters.length === 0
      ? <small className="sv-cm-hint">No characters in this production yet</small>
      : (
        <select value={characterId} onChange={(e) => setCharacterId(e.target.value)} aria-label="Character" data-testid="cm-dest-select" data-dest="character">
          {options.characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      ),
    starcast: options === null ? null : (
      <select value={billing} onChange={(e) => setBilling(e.target.value)} aria-label="Star cast" data-testid="cm-dest-select" data-dest="starcast">
        {options.billings.map((b) => <option key={b.billing} value={b.billing}>{b.cast.length === 0 ? b.billing : `${b.billing} · ${b.cast.join(', ')}`}</option>)}
      </select>
    ),
  };

  return (
    <div className="sv-cm-ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sv-cm-md" role="dialog" aria-modal="true" aria-label="Save to board" data-testid="cm-save-modal">
        <button type="button" className="sv-cm-x" aria-label="Close" onClick={onClose}>✕</button>
        <div className="sv-cm-mh">
          <span className="sv-cm-mt">
            {picture === null
              ? <span className="sv-cm-img" style={{ background: tile.background }}><span className="sv-cm-pat" /><span className="sv-cm-ico" style={{ color: tile.ink }}><StudioIcon n={icon} s={46} sw={1.3} /></span></span>
              : (
                // eslint-disable-next-line @next/next/no-img-element -- the studio's own upload, from storage
                <span className="sv-cm-img sv-cm-photo"><img src={picture.url} alt="" /></span>
              )}
          </span>
          <div><h4>Save to board</h4><b>{name}</b><small>{subjectName} · {tabName}{picture?.caption ? ` · ${picture.caption}` : ''}</small></div>
        </div>
        <div className="sv-cm-mb">
          <div className="sv-cm-f">
            <label>Save for <em>choose one or more</em></label>
            <div className="sv-cm-chs">
              {CM_DESTINATIONS.map((d) => (
                <div key={d.key} className="sv-cm-cw">
                  <button type="button" className={`sv-cm-ch${on(d.key) ? ' sv-on' : ''}`} aria-pressed={on(d.key)} onClick={() => toggle(d.key)}
                    data-testid="cm-dest" data-dest={d.key}>{d.label}</button>
                  {on(d.key) ? selects[d.key] ?? null : null}
                </div>
              ))}
            </div>
          </div>
          <div className="sv-cm-f sv-cm-r2">
            <div>
              <label htmlFor="cm-board">Board</label>
              <select id="cm-board" value={board} onChange={(e) => setBoard(e.target.value)} disabled={picture === null} data-testid="cm-board">
                <option value="">No board</option>
                {(options?.boards ?? []).map((b) => <option key={b.id} value={b.id}>{b.characterName === null ? b.name : `${b.name} · ${b.characterName}`}</option>)}
                <option value={NEW_BOARD}>+ New board…</option>
              </select>
              {board === NEW_BOARD
                ? <input data-nb="" value={newBoard} onChange={(e) => setNewBoard(e.target.value)} placeholder="New board name — for the character chosen" aria-label="New board name" data-testid="cm-new-board" />
                : null}
              {picture === null ? <small className="sv-cm-hint">A board holds pictures: add one of this type to pin it.</small> : null}
            </div>
            <div>
              <label htmlFor="cm-production">Existing project</label>
              <select id="cm-production" value={production} onChange={(e) => setProduction(e.target.value)} data-testid="cm-production">
                {(options?.productions ?? []).map((p) => <option key={p.id} value={p.id}>{p.archived ? `${p.title} (archived)` : p.title}</option>)}
                {options === null && production !== '' ? <option value={production}>…</option> : null}
                <option value="">No project yet</option>
              </select>
            </div>
          </div>
          <div className="sv-cm-f">
            <label htmlFor="cm-note">Note <em>{board === '' ? 'kept with your save' : 'goes onto the board with the picture'}</em></label>
            <textarea id="cm-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
              placeholder="e.g. For the night scenes, add a mirror-work border" data-testid="cm-note" />
          </div>
          <div className="sv-cm-f">
            <label>Who can see this</label>
            <div className="sv-cm-seg" role="group" aria-label="Who can see this">
              {([['me', 'Only me'], ['team', 'Whole team'], ['selected', 'Selected members']] as const).map(([k, l]) => (
                <button key={k} type="button" className={share === k ? 'sv-on' : undefined} aria-pressed={share === k} onClick={() => setShare(k)}
                  data-testid="cm-share" data-share={k}>{l}</button>
              ))}
            </div>
            {share === 'selected' ? (
              <div className="sv-cm-who">
                {(options?.members ?? []).length === 0 ? <small className="sv-cm-hint">Nobody else is in the studio yet.</small> : null}
                {(options?.members ?? []).map((m) => (
                  <label key={m.id}>
                    <input type="checkbox" checked={members.includes(m.id)} data-testid="cm-member" data-member={m.id}
                      onChange={(e) => setMembers((all) => (e.target.checked ? [...all, m.id] : all.filter((x) => x !== m.id)))} />
                    <i aria-hidden="true">{m.displayName.split(' ').map((x) => x[0] ?? '').join('').slice(0, 2)}</i>{m.displayName}
                  </label>
                ))}
              </div>
            ) : null}
          </div>
          {optionsError === null ? null : <p className="sv-cm-err" role="alert">{optionsError}</p>}
          {options !== null && options.scenesNotOffered > 0 && on('scene')
            ? <p className="sv-cm-hint" data-testid="cm-scenes-not-offered">{options.scenesNotOffered} scene{options.scenesNotOffered === 1 ? '' : 's'} of this script cannot be saved to yet.</p>
            : null}
          {error === null ? null : <p className="sv-cm-err" role="alert" data-testid="cm-error">{error}</p>}
        </div>
        <div className="sv-cm-mf">
          {picture === null ? null : (
            <button type="button" className="sv-cm-g" onClick={() => window.location.assign(`/api/component-picture-file/${encodeURIComponent(picture.id)}`)}>
              <StudioIcon n="upload" s={14} sw={2} /> Download image
            </button>
          )}
          {picture === null ? null : (
            <button type="button" className="sv-cm-g" onClick={() => void removePicture()} disabled={busy} data-testid="cm-remove-picture">
              {confirmRemove ? 'Remove it for everyone' : 'Remove picture'}
            </button>
          )}
          <span />
          {existing === null ? null : <button type="button" className="sv-cm-g" onClick={() => void unsave()} disabled={busy} data-testid="cm-unsave">Unsave</button>}
          <button type="button" className="sv-cm-g" onClick={onClose}>Cancel</button>
          <button type="button" className="sv-cm-p" onClick={() => void submit()} disabled={busy || options === null} data-testid="cm-save-submit">Save</button>
        </div>
      </div>
    </div>
  );
}
