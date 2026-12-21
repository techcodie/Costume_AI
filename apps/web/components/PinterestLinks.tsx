'use client';

/**
 * PINTEREST, SHOWN BY PINTEREST (0227). A person pastes the address of a Pinterest pin, board or profile; it is kept
 * (only the address) and shown here with Pinterest's own embed. Sir's question, answered: yes, they see their boards
 * and pins inside — public ones, and up to 50 pins of a board, which is what Pinterest's embed draws.
 *
 * Nothing is asked of Pinterest and nothing is copied from it: no app, no sign-in, no approval. Only what is public on
 * Pinterest can be drawn; the note under the box says so before anyone pastes a secret board.
 *
 * Two places use it: Moodboards › Pinterest (the person's own links, `board` null) and a board on the Pinterest mood
 * board page (that board's links, for the whole team).
 */
/* 0227 · reference pictures: the consent form, the watermark, saving turned off, Pinterest shown by Pinterest. Loaded with these. */
import '../app/reference-pictures.css';

import { useCallback, useEffect, useState } from 'react';

import { PinterestEmbed, type PinterestKind } from './PinterestEmbed';

interface Link { id: string; kind: PinterestKind; url: string; mine: boolean }

const LABEL: Record<PinterestKind, string> = { pin: 'Pin', board: 'Pinterest board', profile: 'Pinterest profile' };

export function PinterestLinks({ board, canEdit, buttonClass = 'button', title, intro }: {
  /** The Pinterest mood board's board these links are on; null for the person's own tab. */
  board: string | null;
  canEdit: boolean;
  buttonClass?: string;
  title: string;
  intro: string;
}): React.ReactElement {
  const [links, setLinks] = useState<Link[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = board === null ? '/api/pinterest-links' : `/api/pinterest-links?board=${encodeURIComponent(board)}`;

  const load = useCallback(async () => {
    try {
      const r = await fetch(path, { cache: 'no-store' });
      const body = await r.json().catch(() => ({})) as { links?: Link[]; error?: string };
      if (!r.ok || body.links === undefined) { setFailed(body.error ?? `The Pinterest links could not be read (${r.status}).`); return; }
      setFailed(null);
      setLinks(body.links);
    } catch {
      setFailed('The Pinterest links could not be read: the studio could not be reached.');
    }
  }, [path]);
  useEffect(() => { void load(); }, [load]);

  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (url.trim() === '') { setError('Paste a Pinterest link first.'); return; }
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/pinterest-links', {
        method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), ...(board === null ? {} : { board }) }),
      });
      const body = await r.json().catch(() => ({})) as { error?: string };
      if (!r.ok) { setError(body.error ?? `Not kept (${r.status}).`); return; }
      setUrl('');
      await load();
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string): Promise<void> => {
    const r = await fetch(`/api/pinterest-links/${id}`, { method: 'DELETE', cache: 'no-store' });
    if (!r.ok) {
      const body = await r.json().catch(() => ({})) as { error?: string };
      setError(body.error ?? `Not removed (${r.status}).`);
      return;
    }
    await load();
  };

  return (
    <section className="pinlinks" data-testid="pinterest-links" aria-label={title}>
      <header className="pinlinks__head">
        <h2>{title}</h2>
        <p>{intro}</p>
      </header>
      {canEdit ? (
        <form className="pinlinks__add" onSubmit={(e) => { void add(e); }}>
          <input
            value={url}
            onChange={(e) => setUrl(e.currentTarget.value)}
            placeholder="Paste a Pinterest pin, board or profile link"
            aria-label="Pinterest link"
            data-testid="pinterest-link-input"
          />
          <button type="submit" className={buttonClass} disabled={busy} data-testid="pinterest-link-add">{busy ? 'Adding…' : 'Show it here'}</button>
        </form>
      ) : null}
      <p className="pinlinks__note">
        Shown by Pinterest itself: nothing is copied into the studio. Public pins, boards and profiles only; a board shows up to 50 pins.
        A pin.it link from the Pinterest app works too: it is opened for the pin or board it leads to.
      </p>
      {error === null ? null : <p className="pinlinks__error" role="alert" data-testid="pinterest-link-error">{error}</p>}
      {failed !== null ? <p className="pinlinks__error" role="alert">{failed}</p>
        : links === null ? <p className="pinlinks__empty" aria-busy="true">Reading the Pinterest links…</p>
        : links.length === 0 ? <p className="pinlinks__empty" data-testid="pinterest-links-empty">No Pinterest links here yet.</p>
        : (
          <div className="pinlinks__list" data-testid="pinterest-links-list" data-count={links.length}>
            {links.map((l) => (
              <article key={l.id} className={`pinlinks__item pinlinks__item--${l.kind}`} data-link={l.id} data-testid="pinterest-link">
                <div className="pinlinks__bar">
                  <b>{LABEL[l.kind]}</b>
                  <a href={l.url} target="_blank" rel="noopener noreferrer">Open on Pinterest</a>
                  {canEdit && (board !== null || l.mine) ? (
                    <button type="button" className="pinlinks__remove" onClick={() => { void remove(l.id); }} data-testid="pinterest-link-remove">Remove</button>
                  ) : null}
                </div>
                <PinterestEmbed url={l.url} kind={l.kind} title={`${LABEL[l.kind]} from Pinterest`} />
              </article>
            ))}
          </div>
        )}
    </section>
  );
}
