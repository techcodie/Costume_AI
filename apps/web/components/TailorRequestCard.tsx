/**
 * ONE REQUEST AS A CARD (preview25 `tdCard`, design line 15542) — on the inbox,
 * on the orders board, and (Prompt 4b) on the workshop's own desk.
 *
 * The production on top, who sent it, the subject, then Characters · Garments ·
 * Budget — each only when it is known from rows — the status, the due date, the
 * message count and the last message. The design painted each card's top with a
 * gradient by production type; here it is one flat colour (no gradients).
 */
import Link from 'next/link';

import { money } from '../lib/money';
import { KIND_LABEL, STATUS_LABEL, dueWords, type RequestCard } from '../lib/tailor-requests';

export function TailorRequestCard({ card, href, showVendor = true }: {
  card: RequestCard;
  /** Where the card opens: the designer's /tailor-requests/<id>, or the workshop's own view. */
  href: string;
  /** The workshop's name under the sender — off on a workshop's own desk, where it is always them (and a job it added is "yours"). */
  showVendor?: boolean;
}): React.ReactElement {
  const last = card.lastMessage;
  const who = card.sender.kind === 'workshop' ? (showVendor ? 'Added by the workshop' : 'Added by you') : (card.sender.role ?? 'Member');
  const due = dueWords(card.dueOn, card.status);
  return (
    <Link href={href} className="trq__card" data-testid="request-card" data-request={card.id} data-status={card.status} data-kind={card.kind}>
      <div className="trq__top">
        <span className="trq__type">{card.project.type ?? 'Production'}</span>
        <b className="trq__project">{card.project.title}</b>
        {card.project.house === null ? null : <small>{card.project.house}</small>}
      </div>
      <div className="trq__body">
        <div className="trq__who">
          <span className="trq__av" aria-hidden="true">{card.sender.name.charAt(0).toUpperCase()}</span>
          <div>
            <b>{card.sender.name}</b>
            <small>{who}{showVendor ? ` · to ${card.vendor.name}` : ''}</small>
          </div>
        </div>
        <h4 className="trq__subject" data-testid="request-subject">{card.subject}</h4>
        {card.characters === null && card.garments === null && card.budget === null ? null : (
          <dl className="trq__nums">
            {card.characters === null ? null : <div><dt>Characters</dt><dd>{card.characters}</dd></div>}
            {card.garments === null ? null : <div><dt>Garments</dt><dd>{card.garments}</dd></div>}
            {card.budget === null ? null : <div><dt>Budget</dt><dd>{money(card.budget.minor, card.budget.currency)}</dd></div>}
          </dl>
        )}
        <div className="trq__foot">
          <span className={`trq__pill is-${card.status}`} data-testid="request-status">{STATUS_LABEL[card.status]}</span>
          <span className="trq__meta">
            {KIND_LABEL[card.kind] ?? card.kind} · <span className={`trq__when is-${due.tone}`} data-testid="request-due" data-tone={due.tone}>{due.text}</span> · {card.messageCount} msg
          </span>
        </div>
        {last === null ? null : (
          <p className="trq__last" data-testid="request-last">
            &ldquo;{last.body.length > 80 ? `${last.body.slice(0, 80)}…` : last.body}&rdquo; <small className="trq__last-who">— {last.author}</small>
          </p>
        )}
      </div>
    </Link>
  );
}
