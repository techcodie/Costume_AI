'use client';

/**
 * A NOTE'S PICTURES, IN THE LIBRARY'S NOTE DRAWER (0235; sir's 19 December call: costume is visual).
 *
 * Up to four pictures on a note, each with an optional one-line caption. The chat shows them, in this order, under
 * any answer that quotes the note. A picture is uploaded as it is — its own bytes, never re-encoded, so its sha256
 * is the one the register of reference-only pictures (0227) knows it by — and one that has been on a mood board or
 * in the Image workspace is refused at upload, with the register's sentence. One marked after it was put here stays
 * listed, flagged, and is not shown in the chat; Save waits until it is removed.
 *
 * Rows are keyed by the picture's sha256, which typing a caption never changes. Every button's name is its visible
 * words; the list itself tells a screen reader which picture of how many each one is. Nothing is saved until Save.
 */
import '../../../app/cms-assistant-media.css';

import { useEffect, useRef, useState } from 'react';

import { ASSISTANT_CAPTION_MAX, ASSISTANT_NOTE_PICTURES } from '../../../lib/assistant-contract';
import { pictureName, pictureUrl } from '../../../lib/assistant-media';
import {
  draftOf, inputOf, isItemPictureList, moved, NOTE_FULL, sameDraft, saveBlock, tidyCaption, WITHHELD_LINE, withAdded, withCaption, withoutPicture,
  withWithheld, type DraftPicture,
} from '../../../lib/assistant-pictures-draft';
import { newId } from '../../../lib/new-id';
import { getJson, send, uploadImage, type Load } from '../api';
import { Btn, Empty, Note } from '../bits';
import { cx } from '../format';
import { useLayer } from '../layer';
import { PATH } from './model';
import { Unsaved } from './parts';

/** The CMS image store's own limit (0167), said before a large file is read. */
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function PicturesEditor({ itemId, title }: { itemId: string; title: string }): React.ReactElement {
  const { toast } = useLayer();
  const base = `${PATH}/items/${encodeURIComponent(itemId)}/pictures`;
  const [load, setLoad] = useState<Load<null>>({ state: 'loading' });
  const [saved, setSaved] = useState<DraftPicture[]>([]);
  const [rows, setRows] = useState<DraftPicture[]>([]);
  /** The draft as it is now, for the upload loop, which outlives the render it started in. */
  const latest = useRef<DraftPicture[]>([]);
  const [problems, setProblems] = useState<{ id: string; text: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  const put = (next: DraftPicture[]): void => {
    latest.current = next;
    setRows(next);
  };

  useEffect(() => {
    let live = true;
    void getJson<unknown>(base).then((l) => {
      if (!live) return;
      if (l.state !== 'ok') { setLoad(l); return; }
      if (!isItemPictureList(l.value)) { setLoad({ state: 'refused', error: 'The note’s pictures could not be read. Refresh to try again.' }); return; }
      const d = draftOf(l.value);
      setSaved(d);
      latest.current = d;
      setRows(d);
      setLoad({ state: 'ok', value: null });
    });
    return () => { live = false; };
  }, [base]);

  const take = async (files: readonly File[]): Promise<void> => {
    const found: { id: string; text: string }[] = [];
    setRefusal(null);
    for (const f of files) {
      if (latest.current.length >= ASSISTANT_NOTE_PICTURES) { found.push({ id: newId(), text: `${f.name}: ${NOTE_FULL}` }); continue; }
      if (!IMAGE_TYPES.includes(f.type)) { found.push({ id: newId(), text: `${f.name}: upload a JPG, PNG or WebP image.` }); continue; }
      if (f.size > IMAGE_MAX_BYTES) { found.push({ id: newId(), text: `${f.name}: an image is 8 MB at most.` }); continue; }
      setBusy(`Uploading ${f.name}…`);
      const up = await uploadImage(f, 'assistant_note');
      const sha = up.key !== null && up.key.startsWith('cms/') ? up.key.slice('cms/'.length) : null;
      if (up.error !== null || sha === null) { found.push({ id: newId(), text: `${f.name}: ${up.error ?? 'The image was not stored.'}` }); continue; }
      const added = withAdded(latest.current, sha);
      if (added.problem !== null) found.push({ id: newId(), text: `${f.name}: ${added.problem}` });
      else put(added.rows);
    }
    setBusy(null);
    setProblems(found);
  };

  const save = async (): Promise<void> => {
    setBusy('Saving…');
    setRefusal(null);
    const sent = latest.current;
    const r = await send<unknown>(base, 'PUT', { pictures: inputOf(sent) });
    if (r.error !== null) {
      setRefusal(r.error);
      // Refused, perhaps because a picture here was marked for reference only while this was open: what the note holds
      // now says which one, so its row is flagged and Save waits until it is removed. Save stays busy until then, so
      // it cannot be sent again before the flag arrives.
      setBusy('Checking the note…');
      const now = await getJson<unknown>(base);
      setBusy(null);
      if (now.state === 'ok' && isItemPictureList(now.value)) {
        const held = now.value;
        setSaved((s) => withWithheld(s, held));
        put(withWithheld(latest.current, held));
      }
      return;
    }
    setBusy(null);
    if (!isItemPictureList(r.value)) { setRefusal('Saved, but the answer could not be read. Refresh to see the pictures.'); return; }
    const d = draftOf(r.value);
    setSaved(d);
    // A caption typed while it was saving stays, and reads as unsaved; otherwise the rows are what the server kept.
    if (latest.current === sent) put(d);
    setProblems([]);
    toast(d.length === 0 ? 'Pictures saved: this note has none now' : 'Pictures saved. The chat shows them under answers that quote this note.');
  };

  const dirty = !sameDraft(rows, saved);
  const block = saveBlock(rows);

  return (
    <section className={cx('ape')} aria-labelledby={`cms-ape-h-${itemId}`} data-testid="cms-as-pics">
      <p className={cx('as-lab')} id={`cms-ape-h-${itemId}`}>Pictures</p>
      <p className={cx('sub')}>
        Up to four. The chat shows them, in this order, under any answer that quotes this note. A picture that has been on a mood
        board or in the Image workspace is for reference only and cannot be added.
      </p>
      {load.state === 'loading' ? <Empty>Reading…</Empty> : null}
      {load.state === 'refused' ? <Note>{load.error}</Note> : null}
      {load.state === 'ok' ? (
        <>
          {rows.length === 0 ? <p className={cx('sub')} data-testid="cms-as-pics-none">No pictures on this note.</p> : (
            <ol className={cx('se-pics ape-list')} data-testid="cms-as-pics-list">
              {rows.map((r, i) => {
                const name = pictureName({ caption: tidyCaption(r.caption) }, title);
                const capId = `cms-ape-cap-${itemId}-${r.sha256}`;
                return (
                  <li key={r.sha256} className={cx(r.withheld ? 'se-pic ape-held' : 'se-pic')} data-testid="cms-as-pic" data-sha={r.sha256} data-withheld={r.withheld ? 'yes' : 'no'}>
                    {/* A withheld picture's address no longer opens it (0237), so its place says so rather than drawing it broken. */}
                    {r.withheld ? <div className={cx('ape-gone')} data-testid="cms-as-pic-gone">Picture withheld</div> : <img src={pictureUrl(r.sha256)} alt={name} />}
                    {r.withheld ? <p className={cx('ape-why')} data-testid="cms-as-pic-withheld">{WITHHELD_LINE}</p> : null}
                    <div className={cx('ape-cap')}>
                      <label htmlFor={capId}>Caption</label>
                      <input id={capId} type="text" value={r.caption} maxLength={ASSISTANT_CAPTION_MAX} placeholder="Optional: what it shows"
                        onChange={(e) => put(withCaption(latest.current, r.sha256, e.target.value))} data-testid="cms-as-pic-caption" />
                    </div>
                    <div className={cx('ape-acts')}>
                      <button type="button" className={cx('btn g sm')} disabled={i === 0 || busy !== null}
                        onClick={() => put(moved(latest.current, r.sha256, -1))} data-testid="cms-as-pic-earlier">Earlier</button>
                      <button type="button" className={cx('btn g sm')} disabled={i === rows.length - 1 || busy !== null}
                        onClick={() => put(moved(latest.current, r.sha256, 1))} data-testid="cms-as-pic-later">Later</button>
                      <button type="button" className={cx('btn no sm')} disabled={busy !== null}
                        onClick={() => put(withoutPicture(latest.current, r.sha256))} data-testid="cms-as-pic-remove">Remove</button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {rows.length < ASSISTANT_NOTE_PICTURES ? (
            <label className={cx('se-add ape-add')}>
              <input type="file" accept={IMAGE_TYPES.join(',')} multiple disabled={busy !== null} data-testid="cms-as-pics-add"
                onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; if (fs.length > 0) void take(fs); }} />
              <b>+ Add pictures</b><small>JPG, PNG or WebP, 8 MB each</small>
            </label>
          ) : <p className={cx('sub')} data-testid="cms-as-pics-full">{NOTE_FULL}</p>}
          {/* There from the start and empty until needed: a screen reader announces what is put in a live region, not
              one that arrives already holding its words. */}
          <p className={cx('sub')} role="status" data-testid="cms-as-pics-busy">{busy}</p>
          {problems.length === 0 ? null : (
            <div role="alert" data-testid="cms-as-pics-problems">
              {problems.map((p) => <p key={p.id} className={cx('note')} data-testid="cms-as-pics-problem">{p.text}</p>)}
            </div>
          )}
          {block === null ? null : <p className={cx('note')} data-testid="cms-as-pics-blocked">{block}</p>}
          {refusal === null ? null : <p className={cx('note')} role="alert" data-testid="cms-as-pics-refused">{refusal}</p>}
          <div className={cx('row')} style={{ marginTop: 10, gap: 8 }}>
            <Btn c="vi" onClick={() => void save()} disabled={busy !== null || !dirty || block !== null} testId="cms-as-pics-save">Save pictures</Btn>
            <Unsaved on={dirty} />
          </div>
        </>
      ) : null}
    </section>
  );
}
