/**
 * WHO PLAYS THIS CHARACTER — and the one-click copy of their saved sizes.
 *
 * The character page is where a costume assistant stands when an actor is cast,
 * so this is where the link is made. Once it is, the actor's saved sizes (from
 * the Families tab, or from the last production they were in) can be copied
 * onto the character, and the character's measurements can be saved back.
 *
 * ── A COPY ALWAYS SAYS SO ──
 *
 * Copied sizes carry the actor and the date, and an edit afterwards is reported
 * as one. "These are Theo's sizes from March" and "somebody measured this
 * character" send a person to different places before a fitting.
 */
'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { formatDay, type Casting, type Performer } from '../lib/sizes';

type Phase = 'loading' | 'ready' | 'failed';
interface Notice { kind: 'ok' | 'error'; text: string }

async function call(url: string, method: string, payload?: unknown):
  Promise<{ ok: boolean; body: Record<string, unknown> }> {
  try {
    const r = await fetch(url, {
      method,
      headers: payload === undefined ? {} : { 'content-type': 'application/json' },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    const body = await r.json().catch(() => ({})) as Record<string, unknown>;
    return { ok: r.ok, body };
  } catch {
    return { ok: false, body: { error: 'The server could not be reached' } };
  }
}

function explain(body: Record<string, unknown>): string {
  const error = typeof body['error'] === 'string' ? body['error'] : 'Something was refused';
  return typeof body['detail'] === 'string' ? `${error}. ${body['detail']}` : `${error}.`;
}

export function CastingPanel({ characterId, characterName, measured }: {
  characterId: string;
  characterName: string;
  /** Whether the character has measurements, as the page loaded them. */
  measured: boolean;
}): React.ReactElement {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('loading');
  const [casting, setCasting] = useState<Casting | null>(null);
  const [actors, setActors] = useState<Performer[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState('');
  const [newName, setNewName] = useState('');
  const [confirmCopy, setConfirmCopy] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    const [c, d] = await Promise.all([
      call(`/api/characters/${characterId}/performer`, 'GET'),
      call('/api/performers', 'GET'),
    ]);
    if (!c.ok || !d.ok) { setPhase('failed'); return; }
    setCasting(c.body as unknown as Casting);
    setActors((d.body['performers'] as Performer[] | undefined) ?? []);
    setPhase('ready');
  }, [characterId]);

  useEffect(() => { void load(); }, [load]);

  const act = async (
    url: string, method: string, payload: unknown, success: string, refreshPage = false,
  ): Promise<boolean> => {
    setBusy(true);
    setNotice(null);
    const r = await call(url, method, payload);
    setBusy(false);
    if (!r.ok) { setNotice({ kind: 'error', text: explain(r.body) }); return false; }
    setNotice({ kind: 'ok', text: success });
    await load();
    // The measurement form below reads the page's data; a copy changed it.
    if (refreshPage) router.refresh();
    return true;
  };

  const link = async (performerId: string, name: string): Promise<void> => {
    const ok = await act(`/api/characters/${characterId}/performer`, 'PUT', { performerId },
      `${name} now plays ${characterName}.`);
    if (ok) { setChoosing(false); setChosen(''); setNewName(''); }
  };

  const addAndLink = async (): Promise<void> => {
    const name = newName.trim();
    if (name === '') return;
    setBusy(true);
    const created = await call('/api/performers', 'POST', { name });
    setBusy(false);
    if (!created.ok) { setNotice({ kind: 'error', text: explain(created.body) }); return; }
    const performer = created.body['performer'] as { id: string } | undefined;
    if (performer === undefined) return;
    await link(performer.id, name);
  };

  if (phase === 'loading') {
    return (
      <section className="sizes-casting" aria-busy="true" data-testid="casting-panel" data-phase="loading">
        <h2 className="sizes-casting__title">Who plays {characterName}</h2>
        <p className="sizes-casting__line">Loading…</p>
      </section>
    );
  }
  if (phase === 'failed' || casting === null) {
    return (
      <section className="sizes-casting" data-testid="casting-panel" data-phase="failed">
        <h2 className="sizes-casting__title">Who plays {characterName}</h2>
        <p className="sizes-casting__line">
          Who plays this character could not be loaded. That is a failed request, not an answer.{' '}
          <button type="button" className="link-button" onClick={() => { setPhase('loading'); void load(); }}>
            Try again
          </button>
        </p>
      </section>
    );
  }

  const performer = casting.performer;
  const actor = performer === null ? undefined : actors.find((a) => a.id === performer.id);
  const others = actors.filter((a) => a.id !== performer?.id);
  const copied = casting.copiedFrom;

  return (
    <section className="sizes-casting" data-testid="casting-panel" data-phase="ready">
      <div className="sizes-casting__head">
        <h2 className="sizes-casting__title">Who plays {characterName}</h2>
        <a className="link" href="/measurements/families">Actors &amp; families →</a>
      </div>

      {performer === null ? (
        <p className="sizes-casting__line" data-testid="casting-nobody">
          No actor is linked yet. Link one to copy their saved sizes here, or to keep these
          measurements for the next production they are in.
        </p>
      ) : (
        <p className="sizes-casting__line" data-testid="casting-actor">
          Played by <b data-testid="casting-actor-name">{performer.name}</b>
          {performer.savedSizesUpdatedAt === null
            ? <> · no saved sizes yet</>
            : <> · sizes saved {formatDay(performer.savedSizesUpdatedAt)}</>}
        </p>
      )}

      {copied !== null ? (
        <p className="sizes-casting__provenance" data-testid="casting-provenance">
          {copied.performerName === null
            ? <>These measurements were copied from the saved sizes of an actor who has since been removed, on {formatDay(copied.copiedAt)}</>
            : <>These measurements were copied from {copied.performerName}&rsquo;s saved sizes on {formatDay(copied.copiedAt)}</>}
          {copied.editedSince ? <>, and edited since.</> : <>.</>}
        </p>
      ) : null}

      <div className="sizes-casting__actions">
        {performer !== null && performer.savedSizesUpdatedAt !== null && !confirmCopy ? (
          <button type="button" className="button" disabled={busy}
            onClick={() => (measured ? setConfirmCopy(true) : void act(
              `/api/characters/${characterId}/measurements/copy-from-performer`, 'POST', {},
              `${performer.name}’s sizes copied onto ${characterName}.`, true))}
            data-testid="casting-copy">
            Use {performer.name}&rsquo;s saved sizes
          </button>
        ) : null}
        {performer !== null && measured ? (
          <button type="button" className="button button--ghost" disabled={busy}
            onClick={() => void act(`/api/performers/${performer.id}/measurements/from-character`, 'POST',
              { characterId }, `${characterName}’s measurements saved to ${performer.name}’s profile.`)}
            data-testid="casting-save-to-actor">
            Save these measurements to {performer.name}
          </button>
        ) : null}
        {!choosing ? (
          <button type="button" className="button button--ghost" onClick={() => setChoosing(true)}
            data-testid="casting-choose">
            {performer === null ? 'Link an actor' : 'Change actor'}
          </button>
        ) : null}
        {performer !== null ? (
          <button type="button" className="button button--ghost" disabled={busy}
            onClick={() => void act(`/api/characters/${characterId}/performer`, 'DELETE', undefined,
              `${performer.name} is no longer linked. The measurements stay.`)}
            data-testid="casting-unlink">
            Unlink
          </button>
        ) : null}
      </div>

      {confirmCopy && performer !== null ? (
        <div className="sizes-confirm" role="alertdialog" aria-label="Replace measurements" data-testid="casting-copy-confirm">
          <p className="sizes-confirm__question">
            Replace {characterName}&rsquo;s current measurements with {performer.name}&rsquo;s saved sizes
            {actor?.savedSizes?.updatedAt === undefined ? '' : ` from ${formatDay(actor.savedSizes.updatedAt)}`}?
            The character&rsquo;s notes are kept.
          </p>
          <div className="sizes-confirm__actions">
            <button type="button" className="button" disabled={busy}
              onClick={async () => {
                const ok = await act(`/api/characters/${characterId}/measurements/copy-from-performer`, 'POST', {},
                  `${performer.name}’s sizes copied onto ${characterName}.`, true);
                if (ok) setConfirmCopy(false);
              }}
              data-testid="casting-copy-yes">
              Replace with saved sizes
            </button>
            <button type="button" className="button button--ghost" onClick={() => setConfirmCopy(false)}
              autoFocus data-testid="casting-copy-no">
              Keep current
            </button>
          </div>
        </div>
      ) : null}

      {choosing ? (
        <div className="sizes-casting__choose" data-testid="casting-chooser">
          {others.length > 0 ? (
            <form className="sizes-inline" onSubmit={(e) => {
              e.preventDefault();
              const who = others.find((a) => a.id === chosen);
              if (who !== undefined) void link(who.id, who.name);
            }}>
              <label className="sizes-inline__field">
                <span className="sizes-form__label">An actor you have already added</span>
                <select className="sizes-form__input" value={chosen} onChange={(e) => setChosen(e.target.value)}
                  data-testid="casting-select">
                  <option value="">Choose…</option>
                  {others.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}{a.savedSizes === null ? '' : ' (sizes saved)'}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="button" disabled={busy || chosen === ''} data-testid="casting-link">
                Link
              </button>
            </form>
          ) : null}
          <form className="sizes-inline" onSubmit={(e) => { e.preventDefault(); void addAndLink(); }}>
            <label className="sizes-inline__field">
              <span className="sizes-form__label">{others.length > 0 ? 'Or a new actor' : 'A new actor'}</span>
              <input className="sizes-form__input" value={newName} onChange={(e) => setNewName(e.target.value)}
                placeholder="Actor's full name" maxLength={200} data-testid="casting-new-name" />
            </label>
            <button type="submit" className="button" disabled={busy || newName.trim() === ''}
              data-testid="casting-add-and-link">
              Add and link
            </button>
          </form>
          <button type="button" className="link-button" onClick={() => setChoosing(false)}>Cancel</button>
        </div>
      ) : null}

      <div className="sizes-status" role="status" aria-live="polite" data-testid="casting-notice">
        {notice === null ? null : (
          <p className={`sizes-status__text${notice.kind === 'error' ? ' is-error' : ''}`}>{notice.text}</p>
        )}
      </div>
    </section>
  );
}
