'use client';

/**
 * LOOK REVIEWS (preview36's "Look review with markers"): choose a character,
 * one of their looks, and review it on a picture of it — numbered markers
 * with a note each, "to" the roles that should act, or an approval
 * (lib/look-reviews.ts).
 *
 * NOTHING IS SENT. "To" records who should act; nobody receives it, and the
 * panel says so beside the buttons (rule 2). A round is signed with your
 * account's name and the role you chose to write it as: accounts per role are
 * not built (D17). Approving is offered to the roles the design lets approve —
 * the designer, the director and the producer — as chosen, not as proven.
 *
 * Kept in this browser (Preview): each look's picture, its rounds and markers.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { nextMarkerNumber, percent, type Marker } from '../lib/image-briefs';
import {
  EMPTY_LOOK_REVIEWS, LOOK_REVIEWS, REVIEW_ROLES, STATUS_LABEL, isReviewRole, statusOf,
  type LookReview, type LookReviewsDoc, type ReviewRole, type ReviewRound,
} from '../lib/look-reviews';
import { deleteFile, newId, projectKey, putFile, readFile } from '../lib/preview-store';
import type { LookSummary } from '../lib/project-profile';
import { usePreviewDoc } from '../lib/use-preview-doc';
import { PreviewNote, toast } from './Preview';

export interface DeskCharacter { id: string; name: string; looks: number; actor: string | null }

const APPROVERS: readonly ReviewRole[] = ['Designer', 'Director', 'Producer'];
const MAX_DRAFT_MARKERS = 9;
const whenLabel = (iso: string): string => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function LookReviewDesk({ projectId, director, characters, actorsUnread, characterId, looks, lookId, me }: {
  projectId: string;
  director: string | null;
  /** Null when they could not be read. */
  characters: DeskCharacter[] | null;
  actorsUnread: boolean;
  characterId: string | null;
  /** The chosen character's looks; 'unread' when they could not be read; null when no character is chosen. */
  looks: LookSummary[] | 'unread' | null;
  lookId: string | null;
  /** Your account's name, to sign a round with. */
  me: string;
}): React.ReactElement {
  const { state, value: doc, save } = usePreviewDoc<LookReviewsDoc>(projectKey(projectId, LOOK_REVIEWS), EMPTY_LOOK_REVIEWS);
  const base = `/projects/${encodeURIComponent(projectId)}/looks`;
  const character = characterId === null || characters === null ? undefined : characters.find((c) => c.id === characterId);
  const look = Array.isArray(looks) ? looks.find((l) => l.id === lookId) : undefined;
  const reviewOf = (costumeId: string): LookReview | undefined => doc.reviews.find((r) => r.costumeId === costumeId);
  const write = (next: LookReview): void => {
    const known = doc.reviews.some((r) => r.costumeId === next.costumeId);
    void save({ reviews: known ? doc.reviews.map((r) => (r.costumeId === next.costumeId ? next : r)) : [...doc.reviews, next] });
  };

  return (
    <div className="lrv" data-testid="look-reviews">
      <PreviewNote state={state} what="Look reviews, their pictures and notes" />
      <div className="lrv__wrap">
        <section className="iws__panel" aria-label="Characters">
          <h3 className="iws__title">Characters</h3>
          {characters === null ? <p className="prj__note" role="alert" data-testid="lrv-characters-unread">The characters could not be read.</p>
            : characters.length === 0 ? <p className="know__hint" data-testid="lrv-no-characters">No characters yet: they come from the script, as the parser reads it.</p>
              : (
                <ul className="lrv__list">
                  {characters.map((c) => (
                    <li key={c.id}>
                      <Link
                        className={`lrv__item${c.id === characterId ? ' is-on' : ''}`}
                        aria-current={c.id === characterId ? 'true' : undefined}
                        href={`${base}?character=${encodeURIComponent(c.id)}`}
                        data-testid="lrv-character"
                        data-character={c.id}
                      >
                        <b>{c.name}</b>
                        <small>{c.looks === 1 ? '1 look' : `${c.looks} looks`}{c.actor === null ? '' : ` · played by ${c.actor}`}</small>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
          {actorsUnread ? <p className="know__hint">Who plays whom could not be read.</p> : null}
        </section>

        <section className="iws__panel" aria-label="Looks">
          <h3 className="iws__title">{character === undefined ? 'Looks' : `${character.name}’s looks`}</h3>
          {character === undefined ? <p className="know__hint">Choose a character to see their looks.</p>
            : looks === 'unread' ? <p className="prj__note" role="alert" data-testid="lrv-looks-unread">{character.name}&rsquo;s looks could not be read.</p>
              : looks === null || looks.length === 0 ? (
                <p className="know__hint" data-testid="lrv-no-looks">
                  No looks yet. <Link href={`/characters/${encodeURIComponent(character.id)}`}>Design one on {character.name}&rsquo;s page</Link>.
                </p>
              ) : (
                <ul className="lrv__list">
                  {looks.map((l) => {
                    const status = statusOf(reviewOf(l.id));
                    return (
                      <li key={l.id}>
                        <Link
                          className={`lrv__item${l.id === lookId ? ' is-on' : ''}`}
                          aria-current={l.id === lookId ? 'true' : undefined}
                          href={`${base}?character=${encodeURIComponent(character.id)}&look=${encodeURIComponent(l.id)}`}
                          data-testid="lrv-look"
                          data-look={l.id}
                        >
                          <b>{l.name}{l.variationLabel === null || l.variationLabel === '' ? '' : ` · ${l.variationLabel}`}</b>
                          <span className={`lrv__status is-${status}`} data-testid="lrv-look-status">{STATUS_LABEL[status]}</span>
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
            : <Review key={look.id} look={look} character={character} director={director} review={reviewOf(look.id)} write={write} me={me} ready={state === 'ready'} projectId={projectId} />}
        </section>
      </div>
    </div>
  );
}

function Review({ look, character, director, review, write, me, ready, projectId }: {
  projectId: string;
  look: LookSummary;
  character: DeskCharacter;
  director: string | null;
  review: LookReview | undefined;
  write: (next: LookReview) => void;
  me: string;
  ready: boolean;
}): React.ReactElement {
  const current: LookReview = review ?? { costumeId: look.id, pictureFileId: '', pictureName: '', highestMarker: 0, rounds: [] };
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [draft, setDraft] = useState<Marker[]>([]);
  const [note, setNote] = useState('');
  const [to, setTo] = useState<ReviewRole[]>(['Designer', 'Assistant']);
  const [as, setAs] = useState<ReviewRole>('Designer');
  const [shown, setShown] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [told, setTold] = useState<number | null>(null);
  const status = statusOf(review);

  const fileId = current.pictureFileId;
  useEffect(() => {
    if (fileId === '') { setUrl(null); setMissing(false); return undefined; }
    let made: string | null = null;
    let live = true;
    void readFile(fileId).then((blob) => {
      if (!live) return;
      if (blob === null) { setMissing(true); return; }
      made = URL.createObjectURL(blob);
      setUrl(made);
      setMissing(false);
    });
    return () => { live = false; if (made !== null) URL.revokeObjectURL(made); };
  }, [fileId]);

  const keepPicture = (f: File): void => {
    if (!f.type.startsWith('image/')) { toast('That is not a picture.'); return; }
    void putFile(f).then((id) => {
      if (id === null) { toast('This browser could not keep the picture.'); return; }
      if (current.pictureFileId !== '') void deleteFile(current.pictureFileId);
      write({ ...current, pictureFileId: id, pictureName: f.name });
    });
  };

  const place = (x: number, y: number): void => {
    if (draft.length >= MAX_DRAFT_MARKERS) { toast(`A round holds up to ${MAX_DRAFT_MARKERS} markers.`); return; }
    const n = nextMarkerNumber(draft, current.highestMarker);
    setDraft((d) => [...d, { id: newId(), n, x, y, note: '' }]);
  };

  const keepNotes = (): void => {
    if (draft.length === 0 && note.trim() === '') { setProblem('Drop a marker on the picture, or write a note.'); return; }
    if (draft.some((m) => m.note.trim() === '')) { setProblem('Write a note for every marker.'); return; }
    if (to.length === 0) { setProblem('Choose who these notes are for.'); return; }
    setProblem(null);
    const round: ReviewRound = {
      id: newId(), kind: 'notes', by: me, as, to, at: new Date().toISOString(),
      markers: draft.map((m) => ({ n: m.n, x: m.x, y: m.y, note: m.note.trim() })), note: note.trim(),
    };
    write({ ...current, highestMarker: Math.max(current.highestMarker, ...draft.map((m) => m.n)), rounds: [...current.rounds, round] });
    setDraft([]); setNote(''); setShown(round.id);
    /*
     * The notes reach the people on this production in the roles they are for
     * (Update 5, Prompt 7): their bell, and email by their preferences. The
     * review itself stays in this browser until Prompt 8 moves it.
     */
    void fetch('/api/notifications/look-note', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        projectId, roles: to.map((t) => t.toLowerCase()),
        title: `Notes on ${look.name} for ${character.name}`,
        body: [round.note, ...round.markers.map((m) => `${m.n}. ${m.note}`)].filter((x) => x !== '').join('\n'),
      }),
    }).then(async (res) => {
      const b = await res.json().catch(() => ({})) as { told?: number; error?: string };
      setTold(res.ok ? (b.told ?? 0) : null);
      if (!res.ok) setProblem(`The notes are kept, but nobody was told: ${b.error ?? `the studio answered ${res.status}`}.`);
    }, () => { setTold(null); setProblem('The notes are kept, but nobody was told: the studio could not be reached.'); });
  };

  const approve = (): void => {
    if (!APPROVERS.includes(as)) return;
    if (draft.length > 0) { setProblem('Keep or clear the markers first: an approval carries no changes.'); return; }
    setProblem(null);
    const round: ReviewRound = { id: newId(), kind: 'approved', by: me, as, to, at: new Date().toISOString(), markers: [], note: note.trim() };
    write({ ...current, rounds: [...current.rounds, round] });
    setNote('');
  };

  const rounds = [...current.rounds].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const kept = rounds.flatMap((r) => r.markers.map((m) => ({ ...m, round: r.id })));
  const nameFor = (r: ReviewRole): string | null => (r === 'Director' ? director : r === 'Cast' ? character.actor : null);

  return (
    <div className="lrv__desk" data-testid="lrv-review" data-look={look.id}>
      <div className="lrv__head">
        <h3 className="iws__title">{look.name} · {character.name}</h3>
        <span className={`lrv__status is-${status}`} data-testid="lrv-status">{STATUS_LABEL[status]}</span>
      </div>
      <p className="know__hint">
        {character.actor === null ? 'Nobody is linked as playing them yet.' : `Played by ${character.actor}.`}
        {director === null ? '' : ` Directed by ${director}.`}
      </p>

      <div className="iws__ref lrv__ref" data-testid="lrv-picture">
        {url === null ? (
          <label className="iws__upload">
            <b>+</b>
            <span>{missing ? 'This look’s picture is not kept in this browser any more: add it again' : 'Add a picture of the look: a fitting photo or a render'}</span>
            <input type="file" accept="image/*" className="visually-hidden" disabled={!ready} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) keepPicture(f); }} data-testid="lrv-upload" />
          </label>
        ) : (
          <div className="iws__stage">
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
          <label className="button button--ghost button--sm">
            Replace the picture
            <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) keepPicture(f); }} />
          </label>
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
      <label className="gig__field"><span>Writing as</span>
        <select className="phx__input" value={as} onChange={(e) => { if (isReviewRole(e.target.value)) setAs(e.target.value); }} data-testid="lrv-as">
          {REVIEW_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
        </select></label>
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="lrv-problem">{problem}</p>}
      <div className="iws__tools">
        <button type="button" className="button button--primary button--sm" disabled={!ready} onClick={keepNotes} data-testid="lrv-keep">Keep these notes</button>
        <button type="button" className="button button--ghost button--sm" disabled={!ready || !APPROVERS.includes(as)} onClick={approve} aria-describedby="lrv-approve-why" data-testid="lrv-approve">Approve the look</button>
      </div>
      <p id="lrv-approve-why" className="know__hint">Approving is for the designer, the director or the producer, as you choose above: accounts for each role are not built yet (D17).</p>
      <p className="prj__note" data-testid="lrv-sent">
        Keeping notes tells the people on this production in the roles they are for — on their bell, and by email unless they turned it off.
        {told === null ? '' : told === 0 ? ' Nobody on this production has an account in those roles yet, so nobody was told.' : ` ${told} ${told === 1 ? 'person was' : 'people were'} told.`}
        {' '}The review itself is kept in this browser until it moves to the server.
      </p>

      <h4 className="lrv__rounds-title">Rounds <span>{rounds.length}</span></h4>
      {rounds.length === 0 ? <p className="know__hint" data-testid="lrv-no-rounds">No notes yet.</p> : (
        <ol className="lrv__rounds" data-testid="lrv-rounds">
          {rounds.map((r) => (
            <li key={r.id} className={`lrv__round${shown === r.id ? ' is-shown' : ''}`} data-testid="lrv-round" data-round={r.id} data-kind={r.kind}>
              <div className="lrv__round-head">
                <b>{r.by === '' ? 'Unnamed' : r.by}</b> <span>as {r.as}</span>
                <small>{whenLabel(r.at)}</small>
              </div>
              {r.kind === 'approved' ? <p className="lrv__approved">Approved this look.</p> : null}
              {r.markers.length === 0 ? null : (
                <ol className="lrv__round-markers">
                  {r.markers.map((m) => <li key={m.n} data-n={m.n}><i aria-hidden="true">{m.n}</i> {m.note}</li>)}
                </ol>
              )}
              {r.note === '' ? null : <p>{r.note}</p>}
              <small>For {r.to.join(', ')}</small>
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
