/**
 * THE FAMILIES TAB — actors, their saved sizes, and the families they belong to.
 *
 * A family is a saved group of actors whose sizes carry over between
 * productions: a real family, a regular ensemble, a background-cast pool. When
 * one of them is cast again, their sizes are already here.
 *
 * ── WHAT THIS DOES NOT SHOW, AND WHY ──
 *
 * The prototype's family cards had stock photographs and invented counts
 * ("142 measurements across 5 families"). Every count here is a count of rows
 * somebody created. There are no photographs, and no Instagram handles, phone
 * numbers or follower counts: none of those is a size, and an actor's contact
 * details are theirs to give, not this page's to collect.
 *
 * Every write re-reads the directory rather than patching local state: one
 * source of truth, and the counts on screen are always the server's.
 */
'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { hrefFor } from '../lib/entities';

import { MEASUREMENT_FIELDS, fromInput, toDisplay, type MeasurementUnit } from '../lib/units';
import {
  formatDay, formatLength, initials, plural,
  type Directory, type Family, type Performer, type SavedSizes,
} from '../lib/sizes';

/** Members shown on a closed family card; the rest are counted, and all show when it is opened. */
const FACES = 5;

type Phase = 'loading' | 'ready' | 'failed';
interface Notice { kind: 'ok' | 'error'; text: string }
interface Sent { ok: boolean; status: number; body: Record<string, unknown> }

async function send(url: string, method: string, payload?: unknown): Promise<Sent> {
  try {
    const r = await fetch(url, {
      method,
      headers: payload === undefined ? {} : { 'content-type': 'application/json' },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    const text = await r.text();
    let body: Record<string, unknown> = {};
    try { body = text === '' ? {} : JSON.parse(text) as Record<string, unknown>; } catch { body = {}; }
    return { ok: r.ok, status: r.status, body };
  } catch {
    return { ok: false, status: 0, body: { error: 'The server could not be reached.' } };
  }
}

/** The API's own words: its error, and its detail when it gave one. */
function explain(sent: Sent): string {
  const error = typeof sent.body['error'] === 'string' ? sent.body['error'] : `Request failed (${sent.status}).`;
  const detail = sent.body['detail'];
  if (typeof detail === 'string') return `${error}. ${detail}`;
  if (Array.isArray(detail)) return `${error}: ${detail.join('; ')}.`;
  return `${error}.`;
}

export function FamiliesBoard(): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [dir, setDir] = useState<Directory>({ performers: [], families: [] });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [openFamily, setOpenFamily] = useState<string | null>(null);
  const [creatingFamily, setCreatingFamily] = useState(false);
  const [addingActor, setAddingActor] = useState(false);

  /*
   * A FAILED FIRST READ IS A FAILED PAGE; A FAILED RE-READ IS A NOTICE. The
   * list already on screen stays, and says it may be stale, rather than being
   * replaced by an error panel that hides what was there.
   */
  const loaded = useRef(false);
  const load = useCallback(async (): Promise<void> => {
    const sent = await send('/api/performers', 'GET');
    if (!sent.ok) {
      if (loaded.current) {
        setNotice({ kind: 'error', text: 'The list could not be refreshed, so it may be out of date. Reload the page.' });
      } else {
        setPhase('failed');
      }
      return;
    }
    loaded.current = true;
    setDir({
      performers: (sent.body['performers'] as Performer[] | undefined) ?? [],
      families: (sent.body['families'] as Family[] | undefined) ?? [],
    });
    setPhase('ready');
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (notice === null || notice.kind === 'error') return undefined;
    const t = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  /** Every write: send, say what happened, re-read. Returns whether it worked. */
  const run = useCallback(async (
    url: string, method: string, payload: unknown, success: string,
  ): Promise<Sent> => {
    setBusy(true);
    setNotice(null);
    const sent = await send(url, method, payload);
    if (sent.ok) {
      setNotice({ kind: 'ok', text: success });
      await load();
    } else {
      setNotice({ kind: 'error', text: explain(sent) });
    }
    setBusy(false);
    return sent;
  }, [load]);

  if (phase === 'loading') {
    return (
      <div className="sizes-skeleton" aria-busy="true" data-testid="families-loading">
        <span className="visually-hidden">Loading actors and families…</span>
        <div className="sizes-skeleton__block" />
        <div className="sizes-skeleton__block" />
      </div>
    );
  }

  if (phase === 'failed') {
    return (
      <section className="panel panel--error" data-testid="families-failed">
        <div className="panel__eyebrow">FAMILIES</div>
        <h2 className="panel__headline">Actors and families could not be loaded</h2>
        <p className="panel__detail">
          This is a failed request, not an empty list. Nothing here is guessed — try again.
        </p>
        <button type="button" className="button button--ghost" onClick={() => { setPhase('loading'); void load(); }}>
          Try again
        </button>
      </section>
    );
  }

  const { performers, families } = dir;

  return (
    <div className="sizes-families" data-testid="families-board">
      <p className="sizes-intro">
        A <b>family</b> is a saved group of actors whose sizes carry over between productions —
        a real family, a regular ensemble, a background-cast pool. When one of them is cast
        again, link them to their character and their sizes are copied in one click.
      </p>

      <div className="sizes-status" role="status" aria-live="polite" data-testid="families-notice"
        data-kind={notice?.kind ?? 'none'}>
        {notice === null ? null : (
          <p className={`sizes-status__text${notice.kind === 'error' ? ' is-error' : ''}`}>
            {notice.text}
            {notice.kind === 'error' ? (
              <button type="button" className="sizes-status__dismiss" onClick={() => setNotice(null)}>
                Dismiss
              </button>
            ) : null}
          </p>
        )}
      </div>

      {/* ── FAMILIES ───────────────────────────────────────────────────────── */}
      <section className="sizes-section" aria-labelledby="families-heading">
        <div className="sizes-section__head">
          <h2 className="sizes-section__title" id="families-heading">
            Families <span className="sizes-section__count" data-testid="families-count">{families.length}</span>
          </h2>
        </div>

        <ul className="sizes-family-grid">
          {families.map((family) => (
            <FamilyCard
              key={family.id}
              family={family}
              performers={performers}
              open={openFamily === family.id}
              busy={busy}
              onToggle={() => setOpenFamily((id) => (id === family.id ? null : family.id))}
              onRename={(name, description) => run(`/api/performer-groups/${family.id}`, 'PATCH',
                { name, description }, 'Family updated.')}
              onDelete={() => run(`/api/performer-groups/${family.id}`, 'DELETE', undefined,
                `Family “${family.name}” deleted. Its actors and their sizes are still here.`)}
              onAdd={(performerId, name) => run(`/api/performer-groups/${family.id}/members/${performerId}`,
                'PUT', undefined, `${name} added to ${family.name}.`)}
              onRemove={(performerId, name) => run(
                `/api/performer-groups/${family.id}/members/${performerId}`, 'DELETE', undefined,
                `${name} taken out of ${family.name}.`)}
            />
          ))}

          {/* The last card makes the next family, as the prototype draws it. */}
          <li className={`sizes-family sizes-family--new${creatingFamily ? ' is-open' : ''}`}>
            {creatingFamily ? (
              <NewFamilyForm
                busy={busy}
                onCancel={() => setCreatingFamily(false)}
                onCreate={async (name, description) => {
                  const sent = await run('/api/performer-groups', 'POST', { name, description },
                    `Family “${name}” created.`);
                  if (sent.ok) setCreatingFamily(false);
                }}
              />
            ) : (
              <>
                <div className="sizes-family__head">
                  <span className="sizes-family__icon sizes-family__icon--new" aria-hidden="true">+</span>
                  <div className="sizes-family__title">
                    <h3 className="sizes-family__name">
                      <button type="button" className="sizes-family__create"
                        onClick={() => setCreatingFamily(true)} data-testid="new-family">
                        Create a new family
                      </button>
                    </h3>
                    <p className="sizes-family__meta">Group actors whose sizes you reuse</p>
                  </div>
                </div>
                {families.length === 0 ? (
                  <p className="sizes-family__hint" data-testid="families-empty">
                    No families yet. Make one for actors who work together — a real family, a regular
                    ensemble, a background-cast pool — then add them from the list below.
                  </p>
                ) : (
                  <p className="sizes-family__hint">
                    For a real family, a regular ensemble or a background-cast pool.
                  </p>
                )}
              </>
            )}
          </li>
        </ul>
      </section>

      {/* ── ALL ACTORS ─────────────────────────────────────────────────────── */}
      <section className="sizes-section" aria-labelledby="actors-heading">
        <div className="sizes-section__head">
          <h2 className="sizes-section__title" id="actors-heading">
            All actors <span className="sizes-section__count" data-testid="actors-count">{performers.length}</span>
          </h2>
          {!addingActor ? (
            <button type="button" className="button" onClick={() => setAddingActor(true)} data-testid="add-actor">
              Add an actor
            </button>
          ) : null}
        </div>

        {addingActor ? (
          <AddActorForm
            busy={busy}
            onCancel={() => setAddingActor(false)}
            onCreate={async (name, notes) => {
              const sent = await run('/api/performers', 'POST', { name, notes }, `${name} added.`);
              if (sent.ok) setAddingActor(false);
            }}
          />
        ) : null}

        {performers.length === 0 && !addingActor ? (
          <div className="sizes-empty" data-testid="actors-empty">
            <p>
              No actors yet. Add the people you dress, then save their sizes — or save them from a
              character&rsquo;s page once you know who plays it.
            </p>
          </div>
        ) : (
          <ul className="sizes-actor-list">
            {performers.map((p) => (
              <ActorRow
                key={p.id}
                performer={p}
                busy={busy}
                onRename={(name, notes) => run(`/api/performers/${p.id}`, 'PATCH', { name, notes },
                  'Actor updated.')}
                onDelete={() => run(`/api/performers/${p.id}`, 'DELETE', undefined, `${p.name} removed.`)}
                onSaveSizes={(payload) => run(`/api/performers/${p.id}/measurements`, 'PUT', payload,
                  `Sizes saved for ${p.name}.`)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ── a family ───────────────────────────────────────────────────────────────── */

function FamilyCard({
  family, performers, open, busy, onToggle, onRename, onDelete, onAdd, onRemove,
}: {
  family: Family;
  performers: Performer[];
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onRename: (name: string, description: string) => Promise<Sent>;
  onDelete: () => Promise<Sent>;
  onAdd: (performerId: string, name: string) => Promise<Sent>;
  onRemove: (performerId: string, name: string) => Promise<Sent>;
}): React.ReactElement {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(family.name);
  const [description, setDescription] = useState(family.description ?? '');
  const [adding, setAdding] = useState('');

  const memberIds = new Set(family.members.map((m) => m.id));
  const candidates = performers.filter((p) => !memberIds.has(p.id));
  // Saved sizes are read off the actor list, matched by id: "2 of 3" means two
  // of THESE members can be copied onto a character today.
  const withSizes = new Set(performers.filter((p) => p.savedSizes !== null).map((p) => p.id));
  const saved = family.members.filter((m) => withSizes.has(m.id)).length;
  const shown = open ? family.members : family.members.slice(0, FACES);
  const hidden = family.members.length - shown.length;

  return (
    <li className={`sizes-family${open ? ' is-open' : ''}`} data-testid="family-card" data-family={family.id}>
      {renaming ? (
        <form
          className="sizes-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const sent = await onRename(name, description);
            if (sent.ok) setRenaming(false);
          }}
        >
          <label className="sizes-form__field">
            <span className="sizes-form__label">Family name</span>
            <input className="sizes-form__input" value={name} onChange={(e) => setName(e.target.value)}
              maxLength={120} required data-testid="family-rename-input" />
          </label>
          <label className="sizes-form__field">
            <span className="sizes-form__label">Description (optional)</span>
            <input className="sizes-form__input" value={description}
              onChange={(e) => setDescription(e.target.value)} maxLength={500} />
          </label>
          <div className="sizes-form__actions">
            <button type="submit" className="button" disabled={busy || name.trim() === ''}>Save</button>
            <button type="button" className="button button--ghost" onClick={() => setRenaming(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <div className="sizes-family__head">
            <span className="sizes-family__icon" aria-hidden="true">{initials(family.name)}</span>
            <div className="sizes-family__title">
              <h3 className="sizes-family__name" data-testid="family-name">{family.name}</h3>
              <p className="sizes-family__meta">
                <span data-testid="family-count">{plural(family.memberCount, 'actor')}</span>
                {family.description !== null ? <> · {family.description}</> : null}
              </p>
            </div>
          </div>
          {family.members.length > 0 ? (
            <ul className="sizes-family__members" aria-label={`Members of ${family.name}`}>
              {shown.map((m) => (
                <li key={m.id} className="sizes-family__member" data-testid="family-member" data-performer={m.id}>
                  <span className="sizes-family__face" aria-hidden="true">{initials(m.name)}</span>
                  <span className="sizes-family__member-name">{m.name}</span>
                  {open ? (
                    <button
                      type="button"
                      className="sizes-family__remove"
                      disabled={busy}
                      onClick={() => { void onRemove(m.id, m.name); }}
                      aria-label={`Take ${m.name} out of ${family.name}`}
                      data-testid="family-remove-member"
                    >
                      ×
                    </button>
                  ) : null}
                </li>
              ))}
              {hidden > 0 ? (
                <li className="sizes-family__member sizes-family__member--more">+{hidden} more</li>
              ) : null}
            </ul>
          ) : <p className="sizes-family__none">Nobody in this family yet.</p>}
          <dl className="sizes-family__facts">
            <div className="sizes-family__fact">
              <dt>Saved sizes</dt>
              <dd data-testid="family-saved">
                {family.members.length === 0 ? 'nobody yet' : `${saved} of ${family.members.length}`}
              </dd>
            </div>
            <div className="sizes-family__fact">
              <dt>Cast in</dt>
              <dd data-testid="family-productions">
                {family.productions.length === 0
                  ? 'No production yet'
                  : family.productions.map((p) => p.projectTitle).join(', ')}
              </dd>
            </div>
          </dl>

          {open ? (
            <div className="sizes-family__add">
              {candidates.length === 0 ? (
                <p className="sizes-family__none">
                  {performers.length === 0
                    ? 'Add actors in “All actors” below, then add them here.'
                    : 'Every actor is already in this family.'}
                </p>
              ) : (
                <form
                  className="sizes-inline"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const who = candidates.find((p) => p.id === adding);
                    if (who === undefined) return;
                    const sent = await onAdd(who.id, who.name);
                    if (sent.ok) setAdding('');
                  }}
                >
                  <label className="sizes-inline__field">
                    <span className="visually-hidden">Actor to add to {family.name}</span>
                    <select className="sizes-form__input" value={adding} onChange={(e) => setAdding(e.target.value)}
                      data-testid="family-add-select">
                      <option value="">Choose an actor…</option>
                      {candidates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </label>
                  <button type="submit" className="button" disabled={busy || adding === ''} data-testid="family-add">
                    Add to family
                  </button>
                </form>
              )}
            </div>
          ) : null}

          <div className="sizes-family__actions">
            <button type="button" className="button button--ghost" onClick={onToggle}
              aria-expanded={open} data-testid="family-manage">
              {open ? 'Done' : 'Manage members'}
            </button>
            <button type="button" className="button button--ghost" onClick={() => {
              setName(family.name); setDescription(family.description ?? ''); setRenaming(true);
            }} data-testid="family-rename">
              Rename
            </button>
            <InlineConfirm
              label="Delete"
              question={`Delete the family “${family.name}”? Its actors and their saved sizes stay.`}
              confirmLabel="Delete family"
              busy={busy}
              onConfirm={onDelete}
              testid="family-delete"
            />
          </div>
        </>
      )}
    </li>
  );
}

function NewFamilyForm({ busy, onCreate, onCancel }: {
  busy: boolean;
  onCreate: (name: string, description: string) => Promise<void>;
  onCancel: () => void;
}): React.ReactElement {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  return (
    <form
      className="sizes-form"
      onSubmit={(e) => { e.preventDefault(); void onCreate(name.trim(), description.trim()); }}
      data-testid="new-family-form"
    >
      <label className="sizes-form__field">
        <span className="sizes-form__label">Family name</span>
        <input className="sizes-form__input" value={name} onChange={(e) => setName(e.target.value)}
          placeholder="e.g. The Sharma family, Background pool A" maxLength={120} required autoFocus
          data-testid="family-name-input" />
      </label>
      <label className="sizes-form__field">
        <span className="sizes-form__label">Description (optional)</span>
        <input className="sizes-form__input" value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder="Who they are, when you use them" maxLength={500} data-testid="family-description-input" />
      </label>
      <div className="sizes-form__actions">
        <button type="submit" className="button" disabled={busy || name.trim() === ''} data-testid="create-family">
          Create family
        </button>
        <button type="button" className="button button--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/* ── an actor ───────────────────────────────────────────────────────────────── */

const SUMMARY_KEYS = ['heightCm', 'chestCm', 'waistCm', 'hipsCm'] as const;

function sizesSummary(s: SavedSizes): string {
  const parts: string[] = [];
  for (const key of SUMMARY_KEYS) {
    const field = MEASUREMENT_FIELDS.find((f) => f.key === key);
    const value = s[key];
    if (field !== undefined && value !== null) {
      parts.push(`${field.label} ${formatLength(value, s.preferredUnit)} ${s.preferredUnit}`);
    }
  }
  if (s.shoeSize !== null) parts.push(`Shoe ${s.shoeSize}`);
  return parts.length === 0 ? 'Saved, with no sizes filled in' : parts.join(' · ');
}

function ActorRow({ performer, busy, onRename, onDelete, onSaveSizes }: {
  performer: Performer;
  busy: boolean;
  onRename: (name: string, notes: string) => Promise<Sent>;
  onDelete: () => Promise<Sent>;
  onSaveSizes: (payload: Record<string, unknown>) => Promise<Sent>;
}): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(performer.name);
  const [notes, setNotes] = useState(performer.notes ?? '');

  const consequences = [
    performer.groups.length > 0 ? `takes them out of ${plural(performer.groups.length, 'family', 'families')}` : null,
    performer.castAs.length > 0 ? `unlinks them from ${plural(performer.castAs.length, 'character')}` : null,
  ].filter((x): x is string => x !== null);

  return (
    <li className="sizes-actor" data-testid="actor-row" data-performer={performer.id}>
      {renaming ? (
        <form
          className="sizes-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const sent = await onRename(name, notes);
            if (sent.ok) setRenaming(false);
          }}
        >
          <label className="sizes-form__field">
            <span className="sizes-form__label">Name</span>
            <input className="sizes-form__input" value={name} onChange={(e) => setName(e.target.value)}
              maxLength={200} required data-testid="actor-rename-input" />
          </label>
          <label className="sizes-form__field">
            <span className="sizes-form__label">Notes (optional)</span>
            <input className="sizes-form__input" value={notes} onChange={(e) => setNotes(e.target.value)}
              maxLength={2000} />
          </label>
          <div className="sizes-form__actions">
            <button type="submit" className="button" disabled={busy || name.trim() === ''}>Save</button>
            <button type="button" className="button button--ghost" onClick={() => setRenaming(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="sizes-actor__main">
          <span className={`sizes-actor__avatar${performer.savedSizes === null ? ' is-unsaved' : ''}`} aria-hidden="true">
            {initials(performer.name)}
          </span>
          <div className="sizes-actor__who">
            <h3 className="sizes-actor__name" data-testid="actor-name">
              {/* Update 5, Prompt 15b: the actor's own page. */}
              <Link href={hrefFor('performer', performer.id)} data-testid="actor-open">{performer.name}</Link>
            </h3>
            {performer.notes !== null ? <p className="sizes-actor__notes">{performer.notes}</p> : null}
            <p className="sizes-actor__meta">
              {performer.groups.length > 0
                ? <>In {performer.groups.map((g) => g.name).join(', ')}</>
                : 'Not in a family'}
              {' · '}
              {performer.castAs.length > 0
                ? <>Plays {performer.castAs.map((c) => `${c.characterName} (${c.projectTitle})`).join(', ')}</>
                : 'Not cast yet'}
            </p>
          </div>
          <p className="sizes-actor__sizes" data-testid="actor-sizes">
            {performer.savedSizes === null ? (
              <span className="sizes-actor__none">No saved sizes</span>
            ) : (
              <>
                <span className="sizes-actor__figures">{sizesSummary(performer.savedSizes)}</span>
                <span className="sizes-actor__when">Saved {formatDay(performer.savedSizes.updatedAt)}</span>
              </>
            )}
          </p>
          <div className="sizes-actor__actions">
            <button type="button" className="button button--ghost" onClick={() => setEditing((v) => !v)}
              aria-expanded={editing} data-testid="actor-edit-sizes">
              {editing ? 'Close sizes' : performer.savedSizes === null ? 'Add sizes' : 'Edit sizes'}
            </button>
            <button type="button" className="button button--ghost" onClick={() => {
              setName(performer.name); setNotes(performer.notes ?? ''); setRenaming(true);
            }} data-testid="actor-rename">
              Rename
            </button>
            <InlineConfirm
              label="Remove"
              question={`Remove ${performer.name}?${consequences.length > 0 ? ` This ${consequences.join(' and ')}.` : ''} `
                + 'Sizes already copied onto characters stay.'}
              confirmLabel="Remove actor"
              busy={busy}
              onConfirm={onDelete}
              testid="actor-delete"
            />
          </div>
        </div>
      )}
      {editing ? (
        <SizesEditor
          initial={performer.savedSizes}
          busy={busy}
          onCancel={() => setEditing(false)}
          onSave={async (payload) => {
            const sent = await onSaveSizes(payload);
            if (sent.ok) setEditing(false);
          }}
        />
      ) : null}
    </li>
  );
}

function AddActorForm({ busy, onCreate, onCancel }: {
  busy: boolean;
  onCreate: (name: string, notes: string) => Promise<void>;
  onCancel: () => void;
}): React.ReactElement {
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  return (
    <form
      className="sizes-form sizes-form--card"
      onSubmit={(e) => { e.preventDefault(); void onCreate(name.trim(), notes.trim()); }}
      data-testid="add-actor-form"
    >
      <label className="sizes-form__field">
        <span className="sizes-form__label">Actor&rsquo;s name</span>
        <input className="sizes-form__input" value={name} onChange={(e) => setName(e.target.value)}
          maxLength={200} required autoFocus data-testid="actor-name-input" />
      </label>
      <label className="sizes-form__field">
        <span className="sizes-form__label">Notes (optional)</span>
        <input className="sizes-form__input" value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. prefers fittings in the morning" maxLength={2000} data-testid="actor-notes-input" />
      </label>
      <div className="sizes-form__actions">
        <button type="submit" className="button" disabled={busy || name.trim() === ''} data-testid="create-actor">
          Add actor
        </button>
        <button type="button" className="button button--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/* ── saved sizes: the whole profile, every field ────────────────────────────── */

type Draft = Record<string, string>;

function draftFrom(s: SavedSizes | null, unit: MeasurementUnit): Draft {
  const d: Draft = {
    bodyType: s?.bodyType ?? '',
    shoeSize: s?.shoeSize ?? '',
    notes: s?.notes ?? '',
  };
  for (const field of MEASUREMENT_FIELDS) {
    const v = s === null ? null : (s[field.key as keyof SavedSizes] as number | null);
    d[field.key] = v === null ? '' : toDisplay(v, unit, field.kind);
  }
  return d;
}

/**
 * Every field, because the save replaces the whole profile: a form that showed
 * four fields would clear the other seven on every save.
 */
function SizesEditor({ initial, busy, onSave, onCancel }: {
  initial: SavedSizes | null;
  busy: boolean;
  onSave: (payload: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}): React.ReactElement {
  const [unit, setUnit] = useState<MeasurementUnit>(initial?.preferredUnit ?? 'cm');
  const [draft, setDraft] = useState<Draft>(() => draftFrom(initial, initial?.preferredUnit ?? 'cm'));

  const problems: Record<string, string> = {};
  for (const field of MEASUREMENT_FIELDS) {
    const raw = draft[field.key] ?? '';
    if (raw.trim() === '') continue;
    const cm = fromInput(raw, unit, field.kind);
    if (cm === null) continue;
    if (Number.isNaN(cm)) problems[field.key] = 'must be a number';
    else if (cm < 0) problems[field.key] = 'cannot be negative';
    else if (cm > field.max) problems[field.key] = 'out of range';
  }

  const switchUnit = (next: MeasurementUnit): void => {
    if (next === unit) return;
    setDraft((current) => {
      const converted: Draft = { ...current };
      for (const field of MEASUREMENT_FIELDS) {
        if (field.kind === 'weight') continue;
        const cm = fromInput(current[field.key] ?? '', unit, field.kind);
        converted[field.key] = cm === null || Number.isNaN(cm) ? (current[field.key] ?? '') : toDisplay(cm, next, field.kind);
      }
      return converted;
    });
    setUnit(next);
  };

  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      bodyType: draft['bodyType'] ?? '',
      shoeSize: draft['shoeSize'] ?? '',
      notes: draft['notes'] ?? '',
      preferredUnit: unit,
    };
    for (const field of MEASUREMENT_FIELDS) {
      const cm = fromInput(draft[field.key] ?? '', unit, field.kind);
      payload[field.key] = cm === null || Number.isNaN(cm) ? null : cm;
    }
    void onSave(payload);
  };

  return (
    <form className="sizes-editor" onSubmit={submit} data-testid="actor-sizes-form">
      <div className="sizes-seg sizes-editor__units" role="group" aria-label="Units">
        {(['cm', 'in'] as const).map((u) => (
          <button key={u} type="button" className={`sizes-seg__option${unit === u ? ' is-on' : ''}`}
            aria-pressed={unit === u} onClick={() => switchUnit(u)} data-testid={`actor-unit-${u}`}>
            {u === 'cm' ? 'Centimetres' : 'Inches'}
          </button>
        ))}
      </div>
      <div className="sizes-editor__grid">
        {MEASUREMENT_FIELDS.map((field) => (
          <label key={field.key} className="sizes-form__field">
            <span className="sizes-form__label">
              {field.label} <span className="sizes-form__unit">{field.kind === 'weight' ? 'kg' : unit}</span>
            </span>
            <input
              className={`sizes-form__input${problems[field.key] !== undefined ? ' is-invalid' : ''}`}
              inputMode="decimal"
              value={draft[field.key] ?? ''}
              onChange={(e) => setDraft((d) => ({ ...d, [field.key]: e.target.value }))}
              aria-invalid={problems[field.key] !== undefined}
              data-testid={`actor-field-${field.key}`}
            />
            {problems[field.key] !== undefined ? (
              <span className="sizes-form__problem">{field.label} {problems[field.key]}</span>
            ) : null}
          </label>
        ))}
        <label className="sizes-form__field">
          <span className="sizes-form__label">Body type</span>
          <input className="sizes-form__input" value={draft['bodyType'] ?? ''}
            onChange={(e) => setDraft((d) => ({ ...d, bodyType: e.target.value }))} />
        </label>
        <label className="sizes-form__field">
          <span className="sizes-form__label">Shoe size <span className="sizes-form__unit">as written</span></span>
          <input className="sizes-form__input" value={draft['shoeSize'] ?? ''} placeholder="e.g. 9 US"
            onChange={(e) => setDraft((d) => ({ ...d, shoeSize: e.target.value }))} data-testid="actor-field-shoeSize" />
        </label>
      </div>
      <label className="sizes-form__field">
        <span className="sizes-form__label">Notes about fit (optional)</span>
        <textarea className="sizes-form__input sizes-form__textarea" value={draft['notes'] ?? ''} maxLength={2000}
          onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))} />
      </label>
      <div className="sizes-form__actions">
        <button type="submit" className="button" disabled={busy || Object.keys(problems).length > 0}
          data-testid="actor-sizes-save">
          Save sizes
        </button>
        <button type="button" className="button button--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/* ── a confirmation that lives on the page, not in a browser dialog ─────────── */

function InlineConfirm({ label, question, confirmLabel, busy, onConfirm, testid }: {
  label: string;
  question: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => Promise<Sent>;
  testid: string;
}): React.ReactElement {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className="button button--ghost sizes-danger" onClick={() => setAsking(true)}
        data-testid={testid}>
        {label}
      </button>
    );
  }
  return (
    <div className="sizes-confirm" role="alertdialog" aria-label={question} data-testid={`${testid}-confirm`}>
      <p className="sizes-confirm__question">{question}</p>
      <div className="sizes-confirm__actions">
        <button type="button" className="button sizes-danger--solid" disabled={busy}
          onClick={async () => { const sent = await onConfirm(); if (!sent.ok) setAsking(false); }}
          data-testid={`${testid}-yes`}>
          {confirmLabel}
        </button>
        <button type="button" className="button button--ghost" onClick={() => setAsking(false)} autoFocus
          data-testid={`${testid}-no`}>
          Keep it
        </button>
      </div>
    </div>
  );
}
