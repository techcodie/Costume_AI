/**
 * "Paste a Pinterest link" — one per board.
 *
 * The SERVER fetches the picture (apps/api/src/routes/moodboard-imports.ts);
 * this component only sends the pasted text. It is not rendered at all when
 * the server's capabilities say the import is switched off.
 *
 * Every failure has its own message with a next step, and a failure never
 * clears the box — the designer fixes the link rather than re-pasting it.
 */
'use client';

import { useEffect, useId, useState } from 'react';

import {
  MOODBOARD_IMAGE_CATEGORIES, MOODBOARD_IMAGE_CATEGORY_LABEL, type MoodboardImageCategory,
} from '../lib/api';

export const RIGHTS_NOTICE =
  "This picture belongs to its creator on Pinterest. I'm adding it as an internal reference for this production.";

const MESSAGES: Record<string, string> = {
  not_a_pinterest_link:
    "That doesn't look like a Pinterest pin or image link. In Pinterest, open the pin, tap Share, then Copy link.",
  board_link_not_supported: "That's a link to a whole board. Open one pin on it, tap Share, then Copy link.",
  pin_unavailable: 'Pinterest says this pin is private or was removed.',
  no_image_found: "Pinterest's page didn't include the picture. Save it to your computer and upload it instead.",
  pinterest_refused: "Pinterest didn't answer. Try again in a minute.",
  image_too_large: 'That picture is larger than 20 MB, which is more than a board accepts.',
  not_an_image: "That link didn't lead to a picture Costume AI can store (PNG, JPEG, WEBP or GIF).",
  rights_not_confirmed: 'Tick the box above to confirm the picture is an internal reference first.',
};

type Status =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'failed'; code: string; message: string }
  | { kind: 'duplicate' };

export interface DropRequest { text: string; nonce: number }

export function PinterestLinkImport({
  boardId, boardName, rightsConfirmed, onConfirmRights, onImported, onUploadInstead, drop,
}: {
  boardId: string;
  boardName: string;
  rightsConfirmed: boolean;
  onConfirmRights: (confirmed: boolean) => void;
  onImported: (imageId: string) => Promise<void>;
  onUploadInstead: () => void;
  drop: DropRequest | null;
}): React.ReactElement {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<MoodboardImageCategory>('other');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const noticeId = useId();

  const run = async (value: string): Promise<void> => {
    if (value.trim() === '' || !rightsConfirmed) return;
    setStatus({ kind: 'working' });
    let response: Response;
    try {
      response = await fetch(`/api/moodboards/${boardId}/images/from-link`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: value, confirmRights: true, category, ...(note.trim() === '' ? {} : { note: note.trim() }),
        }),
      });
    } catch {
      setStatus({ kind: 'failed', code: 'network', message: 'The connection dropped before the server answered. Try again.' });
      return;
    }
    let body: Record<string, unknown> = {};
    try { body = await response.json() as Record<string, unknown>; } catch { /* named below */ }
    const image = body['image'] as { id?: unknown } | undefined;
    if (response.ok && typeof image?.id === 'string') {
      if (body['duplicate'] === true) {
        setStatus({ kind: 'duplicate' });
      } else {
        setStatus({ kind: 'idle' });
        setText('');
        setNote('');
      }
      await onImported(image.id);
      return;
    }
    const code = typeof body['error'] === 'string' ? body['error'] : `http_${response.status}`;
    const message = code === 'rate_limited'
      ? `Too many imports just now. Try again in ${String(body['retryAfterSeconds'] ?? 60)} seconds.`
      : response.status === 404 && code === 'not found'
        ? 'Pinterest import is switched off on this server.'
        : MESSAGES[code] ?? `The import failed (${code}). Try again, or save the picture and upload it.`;
    setStatus({ kind: 'failed', code, message });
  };

  // A link dropped on the board lands in the box and starts the same flow.
  useEffect(() => {
    if (drop === null) return;
    setText(drop.text);
    void run(drop.text);
  }, [drop?.nonce]); // only a NEW drop starts an import

  return (
    <section
      className="moodboards__pinterest"
      data-testid="moodboards-pinterest"
      aria-label={`Paste a Pinterest link onto ${boardName}`}
    >
      {/* Stays on screen once ticked: the confirmation is what the import
          records, so the words it confirmed stay readable beside it. */}
      <label className="moodboards__pinterest-rights" data-testid="moodboards-pinterest-rights">
        <input
          type="checkbox"
          data-testid="moodboards-pinterest-rights-checkbox"
          checked={rightsConfirmed}
          onChange={(e) => onConfirmRights(e.target.checked)}
          aria-describedby={noticeId}
        />
        <span id={noticeId}>{RIGHTS_NOTICE}</span>
      </label>
      <form
        className="moodboards__pinterest-row"
        onSubmit={(e) => { e.preventDefault(); void run(text); }}
      >
        <label className="field field--wide">
          <span className="field__label">Paste a Pinterest link</span>
          <input
            className="field__input"
            data-testid="moodboards-pinterest-input"
            value={text}
            placeholder="https://pin.it/… or https://www.pinterest.com/pin/…"
            onChange={(e) => setText(e.target.value)}
            maxLength={2000}
            autoComplete="off"
          />
        </label>
        <label className="field">
          <span className="field__label">Category</span>
          <select
            className="field__input"
            data-testid="moodboards-pinterest-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as MoodboardImageCategory)}
          >
            {MOODBOARD_IMAGE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{MOODBOARD_IMAGE_CATEGORY_LABEL[c]}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Note (optional)</span>
          <input
            className="field__input"
            data-testid="moodboards-pinterest-note"
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className="button"
          data-testid="moodboards-pinterest-import"
          disabled={!rightsConfirmed || status.kind === 'working' || text.trim() === ''}
        >
          Import
        </button>
      </form>
      {status.kind === 'working' ? (
        <p className="moodboards__pinterest-status" role="status" data-testid="moodboards-pinterest-status">
          Getting the image from Pinterest...
        </p>
      ) : null}
      {status.kind === 'duplicate' ? (
        <p className="moodboards__pinterest-status" role="status" data-testid="moodboards-pinterest-status">
          Already on this board
        </p>
      ) : null}
      {status.kind === 'failed' ? (
        <div className="moodboards__pinterest-error" role="alert" data-testid="moodboards-pinterest-error" data-code={status.code}>
          <p>{status.message}</p>
          {status.code === 'no_image_found' ? (
            <button type="button" className="button button--ghost" data-testid="moodboards-pinterest-upload-instead" onClick={onUploadInstead}>
              Upload
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
