'use client';

/**
 * "MEASUREMENTS SENT" ON A REQUEST (Update 5, Prompt 14f). Body-simulation
 * work requested by techcodie (Update 5, Prompt 14).
 *
 * One card per character the request named, at the newest snapshot — what the
 * workshop was SENT, never the record as it stands now.
 *
 *   The team (`/tailor-requests/[id]`) also sees "Changed since sent: …",
 *   listing every field the API found different, and "Send the update", which
 *   sends a new card and says what moved in the thread.
 *
 *   The workshop (`/tailor/requests/[id]`) sees the card it was sent; once a
 *   newer one replaces it, "Updated <date>" with the previous values below.
 *
 * Centimetres lead and inches stand beside them on every row: a workshop keeps
 * no unit preference in this product, so neither unit is hidden.
 */
import { useCallback, useEffect, useState } from 'react';

import { chosenBuild } from '../../lib/body-view';
import {
  cardNumbers, cardSizes, changedLine, previousValues, type SnapshotChain, type TeamChain,
} from '../../lib/fit-card';
import { dayText } from '../../lib/tailor-requests';
import { FitCard } from './FitCard';

function SentCard({ chain, team, busy, onSend }: {
  chain: SnapshotChain;
  team: TeamChain | null;
  busy: boolean;
  onSend: (characterId: string) => void;
}): React.ReactElement {
  const s = chain.newest;
  const sizes = cardSizes(s.numbers);
  const sent = dayText(s.capturedAt) ?? s.capturedAt;
  const changes = team?.changes ?? [];
  const desk = team === null;
  return (
    <section className="bodyv__sent" data-testid="measurements-sent" data-chain={chain.key} data-character={chain.characterId ?? ''}>
      <h3 className="bodyv__sent-title">Measurements sent — {chain.characterName}</h3>
      {desk && chain.previous.length > 0 ? (
        <p className="bodyv__sent-meta" data-testid="measurements-updated">Updated {sent}</p>
      ) : (
        <p className="bodyv__sent-meta" data-testid="measurements-sent-date">Sent {sent}</p>
      )}
      {chain.removed ? (
        <p className="bodyv__sent-removed" data-testid="measurements-removed">
          {chain.characterName} was removed from the production — these are the measurements as sent.
        </p>
      ) : null}
      {!desk && changes.length > 0 && chain.characterId !== null ? (
        <>
          <p className="bodyv__sent-changed" data-testid="measurements-changed">{changedLine(changes)}</p>
          <button
            type="button"
            className="button button--sm"
            disabled={busy}
            data-testid="measurements-send-update"
            onClick={() => { if (chain.characterId !== null) onSend(chain.characterId); }}
          >
            {busy ? 'Sending…' : 'Send the update'}
          </button>
        </>
      ) : null}
      <FitCard
        characterName={chain.characterName}
        production={null}
        actor={null}
        numbers={cardNumbers(s.numbers)}
        chosen={chosenBuild(s.build, null)}
        sizes={{ shirt: sizes.shirt, trouser: sizes.trouser, shoe: sizes.shoe }}
        notes={sizes.notes}
        provenance={{ measuredOn: s.measuredOn, measuredBy: s.measuredBy }}
        figures="front"
        footer={[{ key: 'sent-by', text: `Sent ${sent} by ${s.capturedBy}` }]}
      />
      {desk && chain.previous.length > 0 ? (
        <div data-testid="measurements-previous">
          <p className="bodyv__sent-meta">Previous values</p>
          <ul className="bodyv__sent-previous">
            {chain.previous.map((older) => {
              /* The card that replaced this one, by its supersedes link — never by where it sits. */
              const newer = [s, ...chain.previous].find((c) => c.supersedesId === older.id);
              const values = newer === undefined ? [] : previousValues(older.numbers, newer.numbers);
              return (
                <li key={older.id} data-testid="measurements-previous-card" data-snapshot={older.id}>
                  Sent {dayText(older.capturedAt) ?? older.capturedAt}: {values.length === 0 ? 'the same numbers' : values.join(', ')}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export function MeasurementsSent({ requestId, side, deskChains, onUpdated }: {
  requestId: string;
  side: 'member' | 'workshop';
  /** The desk's cards, from its own request read. */
  deskChains?: readonly SnapshotChain[];
  /** After "Send the update": the thread has a new message to show. */
  onUpdated: () => void;
}): React.ReactElement | null {
  const [chains, setChains] = useState<TeamChain[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/tailor-requests/${requestId}/measurements`).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setChains(((await r.json()) as { characters: TeamChain[] }).characters);
  }, [requestId]);
  useEffect(() => { if (side === 'member') void load(); }, [side, load]);

  const send = async (characterId: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/tailor-requests/${requestId}/measurements`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ characterId }),
      });
      const body = await r.json().catch(() => ({})) as { characters?: TeamChain[]; error?: string };
      if (!r.ok || body.characters === undefined) { setError(body.error ?? `Not sent (${r.status}).`); return; }
      setChains(body.characters);
      onUpdated();
    } finally {
      setBusy(false);
    }
  };

  if (side === 'workshop') {
    if (deskChains === undefined || deskChains.length === 0) return null;
    return (
      <div className="bodyv__fitting" data-testid="measurements-sent-list">
        {deskChains.map((c) => <SentCard key={c.key} chain={c} team={null} busy={false} onSend={() => undefined} />)}
      </div>
    );
  }
  if (failed) {
    return <p className="tsend__error" role="alert" data-testid="measurements-sent-failed">The measurements sent with this request could not be read.</p>;
  }
  if (chains === null || chains.length === 0) return null;
  return (
    <div className="bodyv__fitting" data-testid="measurements-sent-list">
      {chains.map((c) => <SentCard key={c.key} chain={c} team={c} busy={busy} onSend={(id) => { void send(id); }} />)}
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="measurements-send-error">{error}</p>}
    </div>
  );
}
