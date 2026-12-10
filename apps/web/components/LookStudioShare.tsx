'use client';
/**
 * SHARING LOOKS FROM THE LOOK STUDIO — sir's 10 December messages panel (Director / Costume team / Producer).
 *
 * His panel was a mock: three contacts that answered on a timer. This one is the production's own discussion room
 * (`/v1/discussion`): its rooms are the contacts, a look goes in as a real message carrying the drawn picture, and the
 * thread shows only what people actually wrote. Nobody is shown as online, nothing is marked "seen", and nothing
 * replies by itself.
 *
 * Rooms are addressed by their id; a picture by its `org_files` id; a look by its render id.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { ServerImage } from './ServerMedia';
import { renderSrc } from '../lib/look-studio';
import { people as call } from '../lib/people';

export interface ShareItem {
  renderId: string;
  /** The drawn look's stored picture, which is what the message carries. */
  fileId: string;
  triedOn: boolean;
  caption: string;
}

interface Room {
  id: string;
  name: string;
  kind: string;
  members: { id: string }[];
  lastMessage: { author: string; body: string; kind: string } | null;
}
interface Person { userId: string | null; kind: string }
interface Message {
  id: string; authorId: string; author: string; body: string; fileId: string; fileKind: string | null;
  fileName: string | null; moodboard: { id: string | null; title: string } | null; at: string;
}

/** Sir's three contacts first, in his order; any other room after them. */
const FIRST = ['director', 'costume', 'producer'];
const rank = (kind: string): number => { const i = FIRST.indexOf(kind); return i === -1 ? FIRST.length : i; };
const initials = (name: string): string => name.split(/\s+/).filter((w) => w !== '').slice(0, 2).map((w) => w.charAt(0)).join('').toUpperCase();
const preview = (m: Room['lastMessage']): string => (m === null ? 'No messages yet'
  : `${m.author}: ${m.body !== '' ? m.body : m.kind === 'moodboard' ? 'a mood board' : m.kind === 'document' ? 'a document' : 'a picture'}`);

export function LookShare({ projectId, items, onClose, say }: {
  projectId: string;
  items: ShareItem[];
  onClose: () => void;
  say: (text: string, error?: boolean) => void;
}): React.ReactElement {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ShareItem[]>(items);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let live = true;
    void call<{ groups: Room[]; people: Person[] }>('GET', `/api/discussion/projects/${encodeURIComponent(projectId)}`).then((r) => {
      if (!live) return;
      if (!r.ok) { setError(r.error); setRooms([]); return; }
      const sorted = [...r.value.groups].sort((a, b) => rank(a.kind) - rank(b.kind));
      setRooms(sorted);
      setMe(r.value.people.find((p) => p.kind === 'you')?.userId ?? null);
      setRoomId((x) => x ?? sorted[0]?.id ?? null);
    });
    return () => { live = false; };
  }, [projectId]);

  const load = useCallback(async (id: string): Promise<void> => {
    const r = await call<{ messages: Message[] }>('GET', `/api/discussion/groups/${encodeURIComponent(id)}/messages`);
    if (!r.ok) { setError(r.error); setMessages([]); return; }
    setError(null);
    setMessages([...r.value.messages].reverse()); // the API answers newest first
  }, []);
  useEffect(() => { if (roomId !== null) { setMessages(null); void load(roomId); } }, [roomId, load]);

  const room = useMemo(() => rooms?.find((x) => x.id === roomId) ?? null, [rooms, roomId]);

  const send = async (like = false): Promise<void> => {
    if (room === null) return;
    setSending(true);
    let sent = 0;
    const left: ShareItem[] = [];
    let failure: string | null = null;
    if (!like) {
      for (const item of pending) {
        if (failure !== null) { left.push(item); continue; }
        const r = await call<{ id: string }>('POST', `/api/discussion/groups/${encodeURIComponent(room.id)}/messages`, { body: item.caption, fileId: item.fileId });
        if (r.ok) sent += 1; else { failure = r.error; left.push(item); }
      }
    }
    const words = like ? '♥' : text.trim();
    if (failure === null && words !== '') {
      const r = await call<{ id: string }>('POST', `/api/discussion/groups/${encodeURIComponent(room.id)}/messages`, { body: words });
      if (r.ok) { sent += 1; if (!like) setText(''); } else failure = r.error;
    }
    setPending(left);
    setSending(false);
    await load(room.id);
    if (failure !== null) say(failure, true);
    else if (sent > 0) say(`Sent to ${room.name}`);
  };

  let lastDay = '';
  return (
    <div className="s10l-dm" role="dialog" aria-modal="true" aria-label="Share looks" data-testid="ls-share">
      <div className="s10l-dml">
        <h5>Messages</h5>
        {rooms === null ? <p className="s10l-hint" style={{ padding: '0 16px' }}>Loading the production&rsquo;s rooms…</p> : null}
        {rooms !== null && rooms.length === 0 ? (
          <p className="s10l-hint" style={{ padding: '0 16px' }} data-testid="ls-share-no-rooms">
            This production has no discussion rooms yet. <Link href={`/discussion?project=${encodeURIComponent(projectId)}&view=groups`}>Make one in Discussion</Link>.
          </p>
        ) : null}
        {(rooms ?? []).map((g) => (
          <button key={g.id} type="button" className={`s10l-dc${g.id === roomId ? ' is-on' : ''}`} data-testid="ls-share-room" data-room={g.id}
            aria-pressed={g.id === roomId} onClick={() => setRoomId(g.id)}>
            <span className={`s10l-av${FIRST.includes(g.kind) ? ` is-${g.kind}` : ''}`} aria-hidden="true">{initials(g.name)}</span>
            <span><b>{g.name}</b><small>{preview(g.lastMessage)}</small></span>
          </button>
        ))}
      </div>
      <div className="s10l-dmr">
        <div className="s10l-dmh">
          {room === null ? <b>Share</b> : (
            <>
              <span className={`s10l-av is-small${FIRST.includes(room.kind) ? ` is-${room.kind}` : ''}`} aria-hidden="true">{initials(room.name)}</span>
              <span><b data-testid="ls-share-room-name">{room.name}</b><small>{room.members.length} {room.members.length === 1 ? 'member' : 'members'}</small></span>
            </>
          )}
          <button type="button" className="s10l-x2" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="s10l-thr" data-testid="ls-share-thread">
          {error !== null ? <p className="s10l-hint" role="alert">{error}</p> : null}
          {room !== null && messages === null ? <p className="s10l-hint">Loading the conversation…</p> : null}
          {messages !== null && messages.length === 0 && error === null ? <p className="s10l-hint">No messages in this room yet.</p> : null}
          {(messages ?? []).map((m) => {
            const day = new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
            const head = day !== lastDay;
            lastDay = day;
            const mine = me !== null && m.authorId === me;
            return (
              <div key={m.id} style={{ display: 'contents' }}>
                {head ? <div className="s10l-day">{day}</div> : null}
                <div className={`s10l-msg ${mine ? 'is-me' : 'is-them'}`} data-testid="ls-share-message" data-message={m.id}>
                  {mine ? null : <span className="s10l-seen">{m.author}</span>}
                  {m.fileId !== '' && m.fileKind === 'picture' ? <ServerImage fileId={m.fileId} alt={m.body !== '' ? m.body : 'A shared picture'} /> : null}
                  {m.fileId !== '' && m.fileKind === 'document' ? <div className="s10l-bub">{m.fileName ?? 'A document'}</div> : null}
                  {m.body !== '' ? <div className="s10l-bub">{m.body}</div> : null}
                  {m.moodboard !== null ? <div className="s10l-bub">Mood board · {m.moodboard.title}</div> : null}
                </div>
              </div>
            );
          })}
        </div>
        <div className="s10l-cmp">
          {pending.length > 0 ? (
            <>
              <div className="s10l-pend" data-testid="ls-share-pending">
                {pending.map((p) => (
                  <div key={p.renderId} data-render={p.renderId}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- our own picture route */}
                    <img alt={p.caption} src={renderSrc(p.renderId)} />
                    <button type="button" aria-label={`Leave out ${p.caption}`} onClick={() => setPending((x) => x.filter((y) => y.renderId !== p.renderId))}>✕</button>
                  </div>
                ))}
              </div>
              {pending.some((p) => p.triedOn) ? <p className="s10l-note" style={{ margin: '0 0 8px' }}>The drawn look is sent; the try-on is a view on this page.</p> : null}
            </>
          ) : null}
          <form className="s10l-inp" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Message…" aria-label="Message" data-testid="ls-share-text" maxLength={4000} />
            <button type="button" className="is-like" aria-label="Send a heart" disabled={room === null || sending} onClick={() => { void send(true); }}>♥</button>
            <button type="submit" data-testid="ls-share-send" disabled={room === null || sending || (pending.length === 0 && text.trim() === '')}>
              {sending ? 'Sending…' : 'Send'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
