'use client';

/**
 * THE ORDERS BOARD — every request as a card in its status's column, on Tailor
 * Requests and on the workshop's desk.
 *
 * A card is dragged to another column to change its status, or moved with the
 * "Move to…" control under it, which does the same from a keyboard, a screen
 * reader or a phone (where dragging is not dependable). Either way the card
 * moves at once and the status is then saved; if the save is refused the card
 * goes back to where it was and the refusal is said, so the board never shows a
 * status the server does not hold. The page owns the list: a saved move is
 * written into it by the page's `move`, and only the move in flight is held
 * here.
 *
 * Cards are found by their id. `data-request` stays on the card itself, as
 * before; the draggable wrapper carries `data-board-item`, so a lookup by
 * `data-request` inside a column still finds exactly one element.
 */
import { useState } from 'react';

import { STATUSES, STATUS_LABEL, type RequestCard, type RequestStatus } from '../lib/tailor-requests';
import { TailorRequestCard } from './TailorRequestCard';

const DRAG_TYPE = 'application/x-costume-request';

export function RequestBoard({ requests, ready, prefix, hrefOf, showVendor, move }: {
  requests: readonly RequestCard[];
  /** The requests have been read. A column's count is a claim, so none is shown before. */
  ready: boolean;
  /** The test ids each page already used: `trq-board`, `trq-col-new` … or `desk-board`, `desk-col-new` … */
  prefix: 'trq' | 'desk';
  hrefOf: (c: RequestCard) => string;
  showVendor: boolean;
  /** Saves a status and writes it into the page's list. Resolves null once saved, else the sentence saying why not. */
  move: (id: string, status: RequestStatus) => Promise<string | null>;
}): React.ReactElement {
  const [pending, setPending] = useState<{ id: string; to: RequestStatus } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<RequestStatus | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [landed, setLanded] = useState<string | null>(null);

  const statusOf = (c: RequestCard): RequestStatus => (pending !== null && pending.id === c.id ? pending.to : c.status);

  const go = async (c: RequestCard, to: RequestStatus): Promise<void> => {
    if (pending !== null || c.status === to) return;
    setError(null);
    setPending({ id: c.id, to });
    const refused = await move(c.id, to).catch(() => 'the board could not reach the server. Nothing changed — try again.');
    setPending(null);
    if (refused !== null) { setError(`“${c.subject}” was not moved: ${refused}`); return; }
    setLanded(c.id);
    window.setTimeout(() => setLanded((l) => (l === c.id ? null : l)), 1500);
  };

  return (
    <div className="trq__board-wrap">
      {error === null ? null : <p className="tsend__error" role="alert" data-testid={`${prefix}-board-error`}>{error}</p>}
      <p className="tsend__hint trq__board-hint">Drag a card to another column to change its status, or use “Move to…” under it.</p>
      <div className="trq__board" data-testid={`${prefix}-board`} data-phase={ready ? 'ready' : 'loading'}>
        {STATUSES.map((s) => {
          const col = requests.filter((c) => statusOf(c) === s);
          return (
            <section
              key={s} className={`trq__col${over === s ? ' is-over' : ''}`} data-testid={`${prefix}-col-${s}`} aria-label={STATUS_LABEL[s]}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (over !== s) setOver(s);
              }}
              onDragLeave={(e) => {
                if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
                setOver((o) => (o === s ? null : o));
              }}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const card = requests.find((c) => c.id === e.dataTransfer.getData(DRAG_TYPE));
                if (card !== undefined) void go(card, s);
              }}
            >
              <h5><span>{STATUS_LABEL[s]}</span><span>{ready ? col.length : ''}</span></h5>
              {!ready ? null : col.length === 0 ? <p className="tsend__hint trq__col-empty">Nothing {STATUS_LABEL[s].toLowerCase()}</p> : col.map((c) => (
                <div
                  key={c.id} draggable data-board-item={c.id}
                  className={`trq__board-item${dragging === c.id ? ' is-dragging' : ''}${landed === c.id ? ' is-landed' : ''}${pending?.id === c.id ? ' is-saving' : ''}`}
                  onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, c.id); e.dataTransfer.effectAllowed = 'move'; setDragging(c.id); }}
                  onDragEnd={() => { setDragging(null); setOver(null); }}
                >
                  <TailorRequestCard card={{ ...c, status: statusOf(c) }} href={hrefOf(c)} showVendor={showVendor} />
                  <label className="trq__move">
                    <span className="visually-hidden">Move “{c.subject}” to</span>
                    <select value="" disabled={pending !== null} data-testid="board-move"
                      onChange={(e) => { const to = STATUSES.find((x) => x === e.target.value); if (to !== undefined) void go(c, to); }}>
                      <option value="">Move to…</option>
                      {STATUSES.filter((x) => x !== statusOf(c)).map((x) => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}
                    </select>
                  </label>
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
