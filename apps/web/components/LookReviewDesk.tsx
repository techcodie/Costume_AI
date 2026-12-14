'use client';

/**
 * LOOK REVIEWS (preview36's "Look review with markers"): choose a character,
 * one of their looks, and review it on a picture of it — numbered markers
 * with a note each, "for" the roles that should act, or an approval.
 *
 * ON THE SERVER since Update 5, Prompt 8 (`/v1/look-reviews`). A round is
 * written AS your own role on this production — nobody chooses it any more —
 * and only the designer, director, producer or production house may approve:
 * the button is absent for anybody else, and the API refuses them too. Notes
 * reach the people in the roles they are for; an approval reaches the cast
 * member who wears the look. The status is the newest round's.
 *
 * Reviews kept in a browser before this are not moved: their rounds were
 * signed with a role somebody chose, and the server signs a round with the
 * account that wrote it. The panel says how many were left behind.
 */
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { uploadFile } from '../lib/files';
import { nextMarkerNumber, percent, type Marker } from '../lib/image-briefs';
import type { LookSketchFacts } from '../lib/look-sketch';
import { LOOK_REVIEWS, REVIEW_ROLES, STATUS_LABEL, type LookStatus, type LookReviewsDoc, type ReviewRole } from '../lib/look-reviews';
import { projectKey, readKept } from '../lib/import-bridge';
import { newId } from '../lib/new-id';
import type { LookSummary } from '../lib/project-profile';
import { Cheer } from './Cheer';
import { LookSketch } from './LookSketch';
import { useFileUrl } from './ServerMedia';
import { hrefFor } from '../lib/entities';

export interface DeskCharacter { id: string; name: string; looks: number; actor: string | null }

interface ServerRound { id: string; kind: 'notes' | 'approved'; byName: string; asRole: string; toRoles: string[]; note: string; at: string; markers: { n: number; x: number; y: number; note: string }[] }
interface ServerReview {
  costumeId: string; characterId: string; characterName: string; name: string; pictureFileId: string; highestMarker: number; rounds: ServerRound[]; status: LookStatus;
  /** What the look's sketch is drawn from while it has no picture (Update 5, Prompt 13h). */
  sketch?: LookSketchFacts;
}
export interface DeskRead { myRole: string; canApprove: boolean; title: string; director: string | null; reviews: ServerReview[] }

const MAX_DRAFT_MARKERS = 9;
const ROLE_LABEL: Record<string, string> = { designer: 'Designer', assistant: 'Assistant', director: 'Director', producer: 'Producer', cast: 'Cast', crew: 'Crew', production_house: 'Production house' };
const roleKey = (r: ReviewRole): string => r.toLowerCase();
const whenLabel = (iso: string): string => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function useLookReviews(projectId: string): { read: DeskRead | null; error: string | null; reload: () => Promise<void> } {
  const [read, setRead] = useState<DeskRead | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const r = await fetch(`/api/look-reviews/projects/${encodeURIComponent(projectId)}`, { cache: 'no-store' });
      const b = await r.json().catch(() => ({})) as DeskRead & { error?: string };
      if (!r.ok) { setError(b.error ?? `The studio answered ${r.status}.`); return; }
      setRead(b); setError(null);
    } catch { setError('The studio could not be reached.'); }
  }, [projectId]);
  useEffect(() => { void reload(); }, [reload]);
  return { read, error, reload };
}

/** One character's looks in this production, read by the browser: the same API read as ProjectLooks'. */
async function readLooks(projectId: string, characterId: string): Promise<LookSummary[] | 'unread'> {
  try {
    const r = await fetch(`/api/characters/${encodeURIComponent(characterId)}/costumes?projectId=${encodeURIComponent(projectId)}`, { cache: 'no-store' });
    const b = await r.json().catch(() => ({})) as { costumes?: LookSummary[] };
    return r.ok && Array.isArray(b.costumes) ? b.costumes : 'unread';
  } catch {
    return 'unread';
  }
}

export function LookReviewDesk({ projectId, director, characters, actorsUnread, characterId, looks }: {
  projectId: string;
  director: string | null;
  /** Null when they could not be read. */
  characters: DeskCharacter[] | null;
  actorsUnread: boolean;
  /** The character the server read looks for (the one in the address it was asked for). */
  characterId: string | null;
  /** That character's looks; 'unread' when they could not be read; null when no character is chosen. */
  looks: LookSummary[] | 'unread' | null;
}): React.ReactElement {
  const { read, error, reload } = useLookReviews(projectId);
  const [leftBehind, setLeftBehind] = useState(0);
  useEffect(() => {
    void readKept<LookReviewsDoc>(projectKey(projectId, LOOK_REVIEWS)).then((r) => setLeftBehind(r.ok ? (r.value?.reviews.filter((x) => x.rounds.length > 0).length ?? 0) : 0));
  }, [projectId]);
  const base = hrefFor('production', projectId, { view: 'looks' });
  /*
   * A CHOICE IS MADE HERE, NOT ASKED OF THE SERVER (after the merge, 23 November 2026).
   *
   * `?character=` and `?look=` stay the address, so a reload or a shared link opens the
   * same review and Back steps back through the choices. Choosing used to be a router
   * navigation to that address, and in a production build React could leave it waiting
   * with nothing left to wake it: the click did nothing until some other update on the
   * page (looks.spec and house-decides.spec, three runs of three). Now a click writes the
   * address with the browser's own pushState, which Next's router follows, and the choice
   * is read back from the address. A character the server did not read looks for has
   * them read here, and says so while they are read.
   */
  const params = useSearchParams();
  const chosenCharacter = params.get('character');
  const chosenLook = params.get('look');
  const character = chosenCharacter === null || characters === null ? undefined : characters.find((c) => c.id === chosenCharacter);
  const [readHere, setReadHere] = useState<Record<string, LookSummary[] | 'unread'>>({});
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (character === undefined || character.id === characterId || asked.current.has(character.id)) return;
    const id = character.id;
    asked.current.add(id);
    void readLooks(projectId, id).then((value) => setReadHere((m) => ({ ...m, [id]: value })));
  }, [character, characterId, projectId]);
  /* The server's read for its character, this page's read for any other; undefined while that is still being read. */
  const shownLooks: LookSummary[] | 'unread' | null | undefined = character === undefined ? null
    : character.id === characterId ? looks : readHere[character.id];
  const look = Array.isArray(shownLooks) ? shownLooks.find((l) => l.id === chosenLook) : undefined;
  const choose = (href: string) => (e: { preventDefault: () => void }): void => {
    e.preventDefault();
    window.history.pushState(null, '', href);
  };
  const reviewOf = (costumeId: string): ServerReview | undefined => read?.reviews.find((r) => r.costumeId === costumeId);
  const statusOf = (costumeId: string): LookStatus | null => (read === null ? null : reviewOf(costumeId)?.status ?? 'waiting');

  return (
    <div className="lrv" data-testid="look-reviews">
      {error === null ? null : <p className="prj__note" role="alert" data-testid="lrv-unread">The reviews could not be read: {error}</p>}
      {leftBehind === 0 ? null : (
        <p className="know__hint" data-testid="lrv-left-behind">
          {leftBehind === 1 ? '1 review was' : `${leftBehind} reviews were`} kept in this browser before reviews moved to the studio, and {leftBehind === 1 ? 'is' : 'are'} not moved: those rounds were signed with a role somebody chose, not by the account that wrote them.
        </p>
      )}
      <div className="lrv__wrap">
        <section className="iws__panel" aria-label="Characters">
          <h3 className="iws__title">Characters</h3>
          {characters === null ? <p className="prj__note" role="alert" data-testid="lrv-characters-unread">The characters could not be read.</p>
            : characters.length === 0 ? <p className="know__hint" data-testid="lrv-no-characters">No characters yet: they come from the script, as the parser reads it.</p>
              : (
                <ul className="lrv__list">
                  {characters.map((c) => {
                    const href = `${base}?character=${encodeURIComponent(c.id)}`;
                    return (
                      <li key={c.id}>
                        <Link
                          className={`lrv__item${c.id === character?.id ? ' is-on' : ''}`}
                          aria-current={c.id === character?.id ? 'true' : undefined}
                          href={href}
                          prefetch={false}
                          onNavigate={choose(href)}
                          data-testid="lrv-character"
                          data-character={c.id}
                        >
                          <b>{c.name}</b>
                          <small>{c.looks === 1 ? '1 look' : `${c.looks} looks`}{c.actor === null ? '' : ` · played by ${c.actor}`}</small>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
          {actorsUnread ? <p className="know__hint">Who plays whom could not be read.</p> : null}
        </section>

        <section className="iws__panel" aria-label="Looks">
          <h3 className="iws__title">{character === undefined ? 'Looks' : `${character.name}’s looks`}</h3>
          {character === undefined ? <p className="know__hint">Choose a character to see their looks.</p>
            : shownLooks === undefined ? <p className="know__hint" aria-busy="true" data-testid="lrv-looks-reading">Reading {character.name}&rsquo;s looks…</p>
            : shownLooks === 'unread' ? <p className="prj__note" role="alert" data-testid="lrv-looks-unread">{character.name}&rsquo;s looks could not be read.</p>
              : shownLooks === null || shownLooks.length === 0 ? (
                <p className="know__hint" data-testid="lrv-no-looks">
                  No looks yet. <Link href={hrefFor('character', character.id)}>Design one on {character.name}&rsquo;s page</Link>.
                </p>
              ) : (
                <ul className="lrv__list">
                  {shownLooks.map((l) => {
                    const status = statusOf(l.id);
                    const href = `${base}?character=${encodeURIComponent(character.id)}&look=${encodeURIComponent(l.id)}`;
                    return (
                      <li key={l.id}>
                        <Link
                          className={`lrv__item${l.id === look?.id ? ' is-on' : ''}`}
                          aria-current={l.id === look?.id ? 'true' : undefined}
                          href={href}
                          prefetch={false}
                          onNavigate={choose(href)}
                          data-testid="lrv-look"
                          data-look={l.id}
                        >
                          <b>{l.name}{l.variationLabel === null || l.variationLabel === '' ? '' : ` · ${l.variationLabel}`}</b>
                          <span className={`lrv__status is-${status ?? 'waiting'}`} data-testid="lrv-look-status">{status === null ? 'Reading…' : STATUS_LABEL[status]}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
        </section>

        <section className="iws__panel" aria-label="Review">
          {look === undefined || character === undefined
            ? <p className="know__hint">Choose a look to review it.</p>
            : read === null ? <p className="know__hint">{error === null ? 'Reading the review…' : 'The review could not be read.'}</p>
              : <Review key={look.id} look={look} character={character} director={director} review={reviewOf(look.id)} read={read} reload={reload} projectId={projectId} />}
        </section>
      </div>
    </div>
  );
}

export function Review({ look, character, director, review, read, reload, projectId }: {
  projectId: string;
  look: { id: string; name: string };
  character: { name: string; actor: string | null };
  director: string | null;
  review: ServerReview | undefined;
  read: DeskRead;
  reload: () => Promise<void>;
}): React.ReactElement {
  const current: ServerReview = review ?? { costumeId: look.id, characterId: '', characterName: character.name, name: look.name, pictureFileId: '', highestMarker: 0, rounds: [], status: 'waiting' };
  const { url, error: pictureError } = useFileUrl(current.pictureFileId);
  const [draft, setDraft] = useState<Marker[]>([]);
  const [note, setNote] = useState('');
  const [to, setTo] = useState<ReviewRole[]>(['Designer', 'Assistant']);
  const [shown, setShown] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /* A short celebration once an approval is kept (decoration; see Cheer.tsx). Bumped, so a second approval celebrates again. */
  const [cheer, setCheer] = useState(0);
  const teamMember = read.myRole === 'designer' || read.myRole === 'assistant';
  const hasPicture = current.pictureFileId !== '';

  const keepPicture = async (f: File): Promise<void> => {
    if (!f.type.startsWith('image/')) { setProblem('That is not a picture.'); return; }
    setBusy(true);
    const up = await uploadFile(f, { kind: 'picture', projectId });
    if (!up.ok) { setProblem(up.error); setBusy(false); return; }
    const r = await fetch(`/api/look-reviews/costumes/${encodeURIComponent(look.id)}/picture`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fileId: up.file.id }) });
    const b = await r.json().catch(() => ({})) as { error?: string };
    setProblem(r.ok ? null : b.error ?? `The studio answered ${r.status}.`);
    await reload();
    setBusy(false);
  };

  const place = (x: number, y: number): void => {
    if (draft.length >= MAX_DRAFT_MARKERS) { setProblem(`A round holds up to ${MAX_DRAFT_MARKERS} markers.`); return; }
    const n = nextMarkerNumber(draft, current.highestMarker);
    setDraft((d) => [...d, { id: newId(), n, x, y, note: '' }]);
  };

  const send = async (kind: 'notes' | 'approved'): Promise<void> => {
    if (kind === 'notes') {
      if (draft.length === 0 && note.trim() === '') { setProblem('Drop a marker on the picture, or write a note.'); return; }
      if (draft.some((m) => m.note.trim() === '')) { setProblem('Write a note for every marker.'); return; }
      if (to.length === 0) { setProblem('Choose who these notes are for.'); return; }
    } else if (draft.length > 0) { setProblem('Keep or clear the markers first: an approval carries no changes.'); return; }
    setBusy(true);
    try {
      const r = await fetch(`/api/look-reviews/costumes/${encodeURIComponent(look.id)}/rounds`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, toRoles: to.map(roleKey), note: note.trim(), markers: kind === 'notes' ? draft.map((m) => ({ n: m.n, x: m.x, y: m.y, note: m.note.trim() })) : [] }),
      });
      const b = await r.json().catch(() => ({})) as { id?: string; error?: string };
      if (!r.ok) { setProblem(b.error ?? `The studio answered ${r.status}.`); return; }
      setProblem(null); setDraft([]); setNote(''); setShown(b.id ?? null);
      await reload();
      if (kind === 'approved') setCheer((n) => n + 1);
    } catch { setProblem('The studio could not be reached; nothing was kept.'); } finally { setBusy(false); }
  };

  const rounds = [...current.rounds].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const kept = rounds.flatMap((r) => r.markers.map((m) => ({ ...m, round: r.id })));
  const nameFor = (r: ReviewRole): string | null => (r === 'Director' ? director : r === 'Cast' ? character.actor : null);

  return (
    <div className="lrv__desk" data-testid="lrv-review" data-look={look.id}>
      <div className="lrv__head">
        <h3 className="iws__title">{look.name} · {character.name}</h3>
        <span className={`lrv__status is-${current.status}`} data-testid="lrv-status">
          {STATUS_LABEL[current.status]}
          {cheer === 0 ? null : <Cheer key={cheer} onDone={() => setCheer(0)} />}
        </span>
      </div>
      <p className="know__hint">
        {character.actor === null ? 'Nobody is linked as playing them yet.' : `Played by ${character.actor}.`}
        {director === null ? '' : ` Directed by ${director}.`}
      </p>

      <div className="iws__ref lrv__ref" data-testid="lrv-picture">
        {!hasPicture ? (
          <div className="lrv__sketch-wrap">
            {/* D43: a look with no picture is drawn as the HTML's sketch, from its own colours, labelled as a sketch. */}
            {current.sketch === undefined ? null : <LookSketch name={look.name} sketch={current.sketch} />}
            {teamMember ? (
              <label className="iws__upload">
                <b>+</b>
                <span>Add a picture of the look: a fitting photo or a render</span>
                <input type="file" accept="image/*" className="visually-hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void keepPicture(f); }} data-testid="lrv-upload" />
              </label>
            ) : null}
            {teamMember ? (
              <Link href={`/image-workspace?costume=${encodeURIComponent(current.costumeId)}`} className="room__link" data-testid="lrv-make-picture">
                Or make one in the Image workspace: a reference, markers with notes, and generate
              </Link>
            ) : <p className="know__hint" data-testid="lrv-no-picture">The costume team has not added a picture of this look yet.</p>}
          </div>
        ) : url === null ? (
          <p className="know__hint">{pictureError ?? 'Loading the picture…'}</p>
        ) : (
          <div className="iws__stage">
            {/* eslint-disable-next-line @next/next/no-img-element -- a presigned URL from our own storage */}
            <img
              src={url}
              alt={`${look.name}, ${character.name}`}
              className="iws__img"
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); place(percent(e.clientX - r.left, r.width), percent(e.clientY - r.top, r.height)); }}
              data-testid="lrv-image"
            />
            {kept.map((m) => (
              <span key={`${m.round}:${m.n}`} className={`iws__pin lrv__pin--kept${shown === m.round ? ' is-shown' : ''}`} style={{ left: `${m.x}%`, top: `${m.y}%` }} data-testid="lrv-pin" data-n={m.n} data-kept="true">{m.n}</span>
            ))}
            {draft.map((m) => (
              <span key={m.id} className="iws__pin" style={{ left: `${m.x}%`, top: `${m.y}%` }} data-testid="lrv-pin" data-n={m.n} data-kept="false">{m.n}</span>
            ))}
          </div>
        )}
      </div>
      {url === null ? null : (
        <div className="iws__tools">
          <button type="button" className="button button--ghost button--sm" onClick={() => place(50, 50)} data-testid="lrv-add-marker">Add a marker in the middle</button>
          {teamMember ? (
            <label className="button button--ghost button--sm">
              Replace the picture
              <input type="file" accept="image/*" className="visually-hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void keepPicture(f); }} />
            </label>
          ) : null}
        </div>
      )}

      {draft.length === 0 ? (url === null ? null : <p className="know__hint">Click the picture where something should change, then say what.</p>) : (
        <ol className="iws__markers" data-testid="lrv-draft">
          {draft.map((m) => (
            <li key={m.id} data-testid="lrv-marker" data-n={m.n}>
              <i aria-hidden="true">{m.n}</i>
              <input
                className="phx__input"
                aria-label={`What should change at marker ${m.n}`}
                placeholder="What should change here?"
                value={m.note}
                onChange={(e) => setDraft((d) => d.map((x) => (x.id === m.id ? { ...x, note: e.target.value } : x)))}
                data-testid="lrv-marker-note"
              />
              <button type="button" className="room__link" onClick={() => setDraft((d) => d.filter((x) => x.id !== m.id))}>Remove</button>
            </li>
          ))}
        </ol>
      )}

      <label className="gig__field"><span>A note for everyone (optional)</span>
        <textarea className="phx__input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} data-testid="lrv-note" /></label>
      <div className="gig__field"><span>For</span>
        <div className="ask__chips" data-testid="lrv-to">
          {REVIEW_ROLES.map((r) => {
            const on = to.includes(r);
            const name = nameFor(r);
            return (
              <button key={r} type="button" className={`ask__chip${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => setTo((t) => (on ? t.filter((x) => x !== r) : [...t, r]))} data-testid="lrv-to-role" data-role={r}>
                {r}{name === null ? '' : ` · ${name}`}
              </button>
            );
          })}
        </div>
      </div>
      <p className="know__hint" data-testid="lrv-as">You write as {ROLE_LABEL[read.myRole] ?? read.myRole}: your role on this production.</p>
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="lrv-problem">{problem}</p>}
      <div className="iws__tools">
        <button type="button" className="button button--primary button--sm" disabled={busy} onClick={() => { void send('notes'); }} data-testid="lrv-keep">Send these notes</button>
        {read.canApprove ? <button type="button" className="button button--ghost button--sm" disabled={busy} onClick={() => { void send('approved'); }} data-testid="lrv-approve">Approve the look</button> : null}
      </div>
      <p className="prj__note" data-testid="lrv-sent">
        Notes reach the people on this production in the roles they are for — on their bell, and by email unless they turned it off. An approval reaches the cast member who wears the look.
        {read.canApprove ? '' : ' Approving a look is for the designer, director or producer of this production.'}
      </p>

      <h4 className="lrv__rounds-title">Rounds <span>{rounds.length}</span></h4>
      {rounds.length === 0 ? <p className="know__hint" data-testid="lrv-no-rounds">No notes yet.</p> : (
        <ol className="lrv__rounds" data-testid="lrv-rounds">
          {rounds.map((r) => (
            <li key={r.id} className={`lrv__round${shown === r.id ? ' is-shown' : ''}`} data-testid="lrv-round" data-round={r.id} data-kind={r.kind}>
              <div className="lrv__round-head">
                <b>{r.byName}</b> <span>as {ROLE_LABEL[r.asRole] ?? r.asRole}</span>
                <small>{whenLabel(r.at)}</small>
              </div>
              {r.kind === 'approved' ? <p className="lrv__approved">Approved this look.</p> : null}
              {r.markers.length === 0 ? null : (
                <ol className="lrv__round-markers">
                  {r.markers.map((m) => <li key={m.n} data-n={m.n}><i aria-hidden="true">{m.n}</i> {m.note}</li>)}
                </ol>
              )}
              {r.note === '' ? null : <p>{r.note}</p>}
              {r.toRoles.length === 0 ? null : <small>For {r.toRoles.map((x) => ROLE_LABEL[x] ?? x).join(', ')}</small>}
              {r.markers.length === 0 || url === null ? null : (
                <button type="button" className="room__link" onClick={() => setShown(shown === r.id ? null : r.id)}>{shown === r.id ? 'Stop showing' : 'Show on the picture'}</button>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
