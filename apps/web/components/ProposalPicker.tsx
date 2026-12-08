'use client';

/**
 * PREPARE A PROPOSAL, AS A PICKER (preview36 `openProposalPicker`) — Update 5,
 * Prompt 13b.
 *
 * The Menu bar's gold pill and Designer House's tab row open a dialog: "Pick
 * the project — the proposal builds itself from its characters, team,
 * references, tailors, scenes and budget." It lists EVERY production — one
 * read of all of them (`GET /v1/proposals/picker`), never a first page — each
 * with its type badge and where its proposal stands, and "＋ New project
 * first" in the foot beside Cancel (as preview36's picker has it, 24 November
 * 2026). Choosing one opens its proposal, `/projects/<id>/proposal`.
 * `/designer/proposal` stays as a deep link and shows the same grid.
 *
 * ── A DIALOG THAT BEHAVES AS ONE ──
 *
 * A native `<dialog>` opened with `showModal()`: the page behind it is inert,
 * so focus stays inside; Escape closes it; and focus goes back to the button
 * that opened it. The read happens each time it opens, so a proposal sent a
 * minute ago reads as sent.
 *
 * A failed read says so. It is never shown as a studio with no productions.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { hrefFor } from '../lib/entities';

import { FluentIcon } from './FluentIcon';

export interface PickerRow {
  id: string;
  title: string;
  typeLabel: string | null;
  houseName: string | null;
  proposal: { status: string; sentAt: string | null; decidedAt: string | null } | null;
}

type Read = { state: 'loading' } | { state: 'failed' } | { state: 'ok'; rows: PickerRow[] };

const day = (iso: string | null): string => (iso === null ? '' : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }));

/** Where a production's proposal stands, in the words the proposal tab uses. */
export function standing(p: PickerRow['proposal']): string {
  if (p === null) return 'Not started';
  if (p.status === 'sent') return `Sent ${day(p.sentAt)}`;
  if (p.status === 'accepted') return `Accepted ${day(p.decidedAt)}`;
  if (p.status === 'declined') return `Declined ${day(p.decidedAt)}`;
  return 'Draft';
}

/** Every production with its standing, read fresh. */
function usePickerRows(active: boolean): { read: Read; reload: () => void } {
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    setRead({ state: 'loading' });
    void (async () => {
      try {
        const r = await fetch('/api/proposals/picker', { cache: 'no-store' });
        const body = await r.json().catch(() => null) as { productions?: PickerRow[] } | null;
        if (!live) return;
        setRead(r.ok && Array.isArray(body?.productions) ? { state: 'ok', rows: body.productions } : { state: 'failed' });
      } catch {
        if (live) setRead({ state: 'failed' });
      }
    })();
    return () => { live = false; };
  }, [active, n]);
  return { read, reload: useCallback(() => setN((x) => x + 1), []) };
}

/**
 * The grid of every production, then "＋ New project first" — as a last card, or (`newCard={false}`) not at all,
 * for a caller that puts it in its foot beside Cancel, as preview36's picker does (`NewProjectFirst`).
 */
export function ProposalPickerGrid({ active = true, onPick, newCard = true, hrefOf }: {
  active?: boolean;
  onPick?: () => void;
  newCard?: boolean;
  /** Where choosing a production goes; its proposal tab when not given. Sir's 7 December Send proposal opens its editor instead. */
  hrefOf?: (projectId: string) => string;
}): React.ReactElement {
  const { read, reload } = usePickerRows(active);
  if (read.state === 'loading') return <p className="know__hint" aria-live="polite" data-testid="proposal-picker-loading">Reading your productions…</p>;
  if (read.state === 'failed') {
    return (
      <p className="tprof__error" role="alert" data-testid="proposal-picker-failed">
        Your productions could not be read. Nothing here is guessed.{' '}
        <button type="button" className="ppk__retry" onClick={reload}>Try again</button>
      </p>
    );
  }
  return (
    <ul className="ppk__grid" data-testid="proposal-picker" data-count={read.rows.length}>
      {read.rows.map((p) => (
        <li key={p.id}>
          <Link className="ppk__card" href={hrefOf === undefined ? hrefFor('production', p.id, { view: 'proposal' }) : hrefOf(p.id)} onClick={onPick} data-testid="proposal-pick" data-project={p.id}>
            <span className="prj__tag ppk__type">{p.typeLabel ?? 'Type not set'}</span>
            <b className="ppk__title">{p.title}</b>
            <small className="ppk__meta">
              {p.houseName ?? 'No production house set'} · <span data-testid="proposal-standing">{standing(p.proposal)}</span>
            </small>
          </Link>
        </li>
      ))}
      {newCard ? (
        <li>
          <Link className="ppk__card ppk__card--new" href="/projects/new" onClick={onPick} data-testid="proposal-new-project">
            <b className="ppk__title">＋ New project first</b>
            <small className="ppk__meta">Then prepare its proposal.</small>
          </Link>
        </li>
      ) : null}
    </ul>
  );
}

/** preview36's "＋ New project first", a soft button in the picker's foot (`.st-foot .btn-secondary`). */
export function NewProjectFirst({ onPick }: { onPick?: () => void }): React.ReactElement {
  return (
    <Link className="button button--secondary button--sm" href="/projects/new" onClick={onPick} data-testid="proposal-new-project">
      ＋ New project first
    </Link>
  );
}

/** The button that opens the picker: the Menu bar's gold pill, or Designer House's tab-row button. */
export function ProposalPickerButton({ variant, testid, label = 'Prepare a proposal' }: {
  variant: 'pill' | 'button';
  testid: string;
  label?: string;
}): React.ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const show = (): void => {
    const d = dialog.current;
    if (d === null) return;
    if (!d.open) d.showModal();
    setOpen(true);
  };
  const hide = (): void => { dialog.current?.close(); };

  return (
    <>
      <button
        ref={opener}
        type="button"
        className={variant === 'pill' ? 'menubar__proposal' : 'button button--primary button--sm dhp__proposal'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={show}
        data-testid={testid}
      >
        {variant === 'pill' ? (
          /* The Menu bar's honey pill, with preview36's writing hand in a white bubble at its right end (the look, 23–24 November 2026).
             It reads "Proposal" from 1024 to 1279px (Update 5, Prompt 17.5); the other label is display:none, so the button's name is the one on screen. */
          <>
            <span className="menubar__bubble" aria-hidden="true"><FluentIcon name="writing-hand" size={13} /></span>
            <span className="menubar__long">{label}</span>
            <span className="menubar__short">Proposal</span>
          </>
        ) : label}
      </button>
      <dialog
        ref={dialog}
        className="ppk mpg-prop"
        aria-labelledby={`${testid}-title`}
        data-testid="proposal-picker-dialog"
        onClose={() => { setOpen(false); opener.current?.focus(); }}
        onClick={(e) => { if (e.target === e.currentTarget) hide(); }}
      >
        {/* Its contents exist only while it is open: a closed dialog's buttons would
            otherwise sit in every page the Menu bar is on, where a page's own
            "Cancel" is no longer the only one. */}
        {open ? (
          <div className="ppk__card-wrap">
            <h3 className="ppk__heading" id={`${testid}-title`}>Prepare a proposal</h3>
            <p className="ppk__line">Pick the project — the proposal builds itself from its characters, team, references, tailors, scenes and budget.</p>
            <ProposalPickerGrid onPick={hide} newCard={false} />
            {/* preview36's foot (`.st-foot`): Cancel, and "＋ New project first". */}
            <div className="ppk__foot">
              <button type="button" className="button button--ghost button--sm" onClick={hide} data-testid="proposal-picker-cancel">Cancel</button>
              <NewProjectFirst onPick={hide} />
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
