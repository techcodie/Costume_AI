'use client';

/**
 * THE DISCUSSION ROOM AS SIR DREW IT ON 7 DECEMBER: a chat. Above it, the
 * Global forum (open to everyone) or My team rooms (private to the company),
 * and "Viewing as Guest / you · Studio". The team side is his WhatsApp-style
 * room: Rooms (search; All, Team, Open, Unread), and the open room with its
 * Group chat and its Queries; a room's header opens its info (members, Invite,
 * Mute).
 *
 * On the app's own rooms: a room is a group of this production's (0124) with
 * its members, and everything he draws reads a record — the unread badge is
 * each person's own read position (0140), the preview is the newest message,
 * "Queries" counts open queries (0177), a green dot is a person seen in the
 * last five minutes. Every row is keyed on its id.
 *
 * What his page has that this studio cannot do yet is said, not faked: a
 * room "Open to community" (a room shared with other studios) does not exist,
 * so the Open filter finds none and the create form says why; the Global
 * forum is where every studio talks.
 *
 * The app's picture decisions (approve, reject, comment — preview36) stay on
 * a shared picture, under it.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { hrefFor } from '../../lib/entities';
import { uploadFile } from '../../lib/files';
import { agoOf, clockOf, countryCode, dayOf, firstName, hueHash, initialsOf, people } from '../../lib/people';
import { useEvents } from '../../lib/use-events';
import { KeptRoomsImport } from '../KeptRoomsImport';
import { ServerImage } from '../ServerMedia';
import { StudioIcon } from '../studio/StudioIcon';
import { toast } from '../Toast';
import { CommunityHead, usePresence } from './CommunityHead';
import { Flag, LockIcon } from './Flag';
import { GlobalForum } from './GlobalForum';

interface Member { id: string; userId: string | null; email: string | null; displayName: string; kind: string }
interface Room {
  id: string; name: string; kind: string; description: string | null; createdAt: string; members: Member[]; lastMessageAt: string | null; unread: number;
  lastMessage: { authorId: string; author: string; body: string; kind: 'text' | 'moodboard' | 'document' | 'picture' } | null; openQueries: number; muted: boolean;
}
interface Person { key: string; userId: string | null; email: string | null; name: string; role: string; kind: string }
interface Board { id: string; title: string }
interface Decision { id: string; state: 'approved' | 'rejected' | 'cleared'; by: string; at: string }
interface Message {
  id: string; authorId: string; author: string; authorCity: string | null; authorCountry: string | null; body: string; fileId: string; fileKind: string | null;
  fileName: string | null; moodboard: { id: string | null; title: string } | null; at: string; decisions: Decision[]; comments: { id: string; text: string; by: string; at: string }[];
}
interface Reply { id: string; body: string; authorId: string; author: string; authorCity: string | null; at: string }
interface Query {
  id: string; title: string; body: string; state: 'open' | 'answered'; important: boolean; moodboard: { id: string | null; title: string } | null;
  authorId: string; author: string; authorCity: string | null; at: string; answeredAt: string | null; likes: number; liked: boolean; replies: Reply[];
}

const EMOJI = ['😊', '😂', '👍', '🙏', '🔥', '👏', '🎉', '❤️', '✨', '🧵', '👗', '✂️'] as const;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
type RoomFilter = 'all' | 'team' | 'open' | 'unread';
type QueryFilter = 'all' | 'open' | 'answered' | 'imp';

const avatarStyle = (name: string, size: number): React.CSSProperties => {
  const h = hueHash(name);
  return { '--sv-s': `${size}px`, background: `linear-gradient(140deg,hsl(${h % 360} 60% 86%),hsl(${(h + 50) % 360} 55% 72%))` } as React.CSSProperties;
};
const nameColour = (name: string): string => `hsl(${hueHash(name) % 360} 55% 36%)`;
const roomStyle = (name: string): React.CSSProperties => ({ '--sv-h': String(hueHash(name) % 360) } as React.CSSProperties);
const activeAt = (r: Room): string => r.lastMessageAt ?? r.createdAt;

/**
 * Busy and Away, as each person of the studio set them (0199), by user id. His `stL(p)` words them Busy and
 * Unavailable; a person marked either is never also Active now (the API leaves them out of the active ids).
 */
const StatusOf = createContext<ReadonlyMap<string, 'busy' | 'away'>>(new Map());
const STATUS_WORDS = { busy: 'Busy', away: 'Unavailable' } as const;

/** His `av(p, size)`: initials on a tint, with a green dot only for somebody seen in the last five minutes, amber for Busy, grey for Unavailable. */
function Avatar({ name, size, active, status }: { name: string; size: number; active: boolean; status?: 'busy' | 'away' }): React.ReactElement {
  const dot = status !== undefined ? `sv-d sv-${status}` : active ? 'sv-d sv-active' : null;
  return <span className="sv-cu-av" style={avatarStyle(name, size)}>{initialsOf(name)}{dot === null ? null : <i className={dot} />}</span>;
}

/** His `who2(p)`: avatar, name, place and whether they are active now. */
function Who({ name, you, city, country, active, userId = null }: { name: string; you: boolean; city: string | null; country: string | null; active: boolean; userId?: string | null }): React.ReactElement {
  const statuses = useContext(StatusOf);
  const status = userId === null ? undefined : statuses.get(userId);
  const word = status !== undefined ? STATUS_WORDS[status] : active ? 'Active now' : null;
  return (
    <span className="sv-cu-wh">
      <Avatar name={name} size={34} active={active} status={status} />
      <span>
        <b>{name}{you ? ' (you)' : ''}</b>
        <small><Flag code={countryCode(country)} />{city ?? ''}{word === null ? null : <>{city === null ? '' : ' · '}<em className={`sv-s sv-${status ?? 'active'}`} data-status={status ?? 'active'}>{word}</em></>}</small>
      </span>
    </span>
  );
}

/** His `modal(title, inner, ok)`: a dialog over the page. */
function Modal({ title, children, ok, onOk, onClose, busy = false, testid }: {
  title: string; children: React.ReactNode; ok: string | null; onOk?: () => void; onClose: () => void; busy?: boolean; testid: string;
}): React.ReactElement {
  return (
    <div className="sv-cu-md" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid={testid}>
      <div className="sv-b" role="dialog" aria-label={title} aria-modal="true">
        <button type="button" className="sv-x" aria-label="Close" onClick={onClose}>✕</button>
        <h3>{title}</h3>
        {children}
        {ok === null ? null : (
          <div className="sv-ft">
            <button type="button" onClick={onClose}>Cancel</button>
            <button type="button" className="sv-p" disabled={busy} onClick={onOk} data-testid={`${testid}-ok`}>{ok}</button>
          </div>
        )}
      </div>
    </div>
  );
}

export function DiscussionStudio({ projectId, projectTitle, me, role, initialGroup = null, productions = [] }: {
  projectId: string;
  projectTitle: string;
  me: { userId: string; name: string; city: string | null; country: string | null };
  /** The caller's role in the studio: a guest sees only their rooms and makes none; a viewer reads. */
  role: string;
  initialGroup?: string | null;
  /** A guest's productions when they are on more than one: they switch here (a studio member uses the Menu bar). */
  productions?: { id: string; title: string }[];
}): React.ReactElement {
  const router = useRouter();
  const guest = role === 'guest';
  const viewer = role === 'viewer';
  const canMakeRooms = !guest && !viewer;
  // A guest's page never asks who of the studio is active: the API refuses them that read (see usePresence).
  const presence = usePresence(!guest);
  const active = useMemo(() => new Set(presence?.userIds ?? []), [presence]);
  const statuses = useMemo(() => new Map<string, 'busy' | 'away'>([
    ...(presence?.busy ?? []).map((id) => [id, 'busy'] as const), ...(presence?.away ?? []).map((id) => [id, 'away'] as const),
  ]), [presence]);

  const [mode, setMode] = useState<'team' | 'global'>('team');
  const [guestPreview, setGuestPreview] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [rooms, setRooms] = useState<Room[]>([]);
  const [peopleList, setPeople] = useState<Person[]>([]);
  const [boards, setBoards] = useState<Board[]>([]);
  const [openId, setOpenId] = useState<string | null>(initialGroup);
  const [filter, setFilter] = useState<RoomFilter>('all');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'chat' | 'q'>('chat');
  const [info, setInfo] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const loadRooms = useCallback(async () => {
    const r = await people<{ groups: Room[]; people: Person[]; boards?: Board[] }>('GET', `/api/discussion/projects/${encodeURIComponent(projectId)}`);
    if (!r.ok) { setState('unavailable'); return; }
    setRooms(r.value.groups); setPeople(r.value.people); setBoards(r.value.boards ?? []); setNow(Date.now()); setState('ready');
  }, [projectId]);
  useEffect(() => { void loadRooms(); }, [loadRooms]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const sorted = useMemo(() => [...rooms].sort((a, b) => activeAt(b).localeCompare(activeAt(a)) || a.id.localeCompare(b.id)), [rooms]);
  // His first room opens when none is asked for.
  const room = sorted.find((r) => r.id === openId) ?? (openId === null ? sorted[0] : undefined);
  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    // Every room here is the studio's own ("Team"); a room open to other studios does not exist yet, so "Open" finds none.
    if (filter === 'open') return [];
    return sorted.filter((r) => (filter === 'all' || filter === 'team' || r.unread > 0) && (term === '' || r.name.toLowerCase().includes(term)));
  }, [sorted, filter, search]);

  const [tick, setTick] = useState(0);
  useEvents(['discussion'], () => { void loadRooms(); setTick((t) => t + 1); });

  const markRead = useCallback((id: string) => setRooms((rs) => rs.map((r) => (r.id === id ? { ...r, unread: 0 } : r))), []);

  const [creating, setCreating] = useState(false);
  const [inviting, setInviting] = useState(false);

  const preview = (r: Room): string => {
    const lm = r.lastMessage;
    if (lm === null) return r.description ?? 'No messages yet';
    const who = lm.authorId === me.userId ? 'You' : firstName(lm.author);
    const what = lm.kind === 'text' ? lm.body : lm.kind === 'moodboard' ? 'Mood board' : lm.kind === 'document' ? 'Document' : 'Photo';
    return `${who}: ${what}`;
  };
  const when = (r: Room): string => {
    if (r.lastMessageAt === null) return '';
    const d = dayOf(r.lastMessageAt, now);
    return d === 'Today' ? clockOf(r.lastMessageAt) : d;
  };

  const teamBody = guestPreview ? (
    <div className="sv-gf-lk" data-testid="s7-room-locked">
      <span><LockIcon s={30} sw={1.6} /></span>
      <h3>Team rooms are private</h3>
      <p>Sign in with your company or studio details and your own rooms open here: your team, your productions and your fittings. Until then, the Global forum is open to everyone.</p>
      <div>
        <Link className="sv-gf-pb" href="/sign-up">Sign in or register</Link>
        <button type="button" className="sv-gf-gb" onClick={() => setMode('global')}><StudioIcon n="globe" s={14} sw={2} /> Go to the Global forum</button>
      </div>
    </div>
  ) : (
    <div className={`sv-wa${info && room !== undefined ? ' sv-ii' : ''}`} data-testid="s7-rooms" data-state={state}>
      <aside className="sv-wa-l">
        <div className="sv-wa-lh">
          <h3>Rooms</h3>
          {canMakeRooms ? (
            <button type="button" aria-label="Create a room" title="Create a room" onClick={() => setCreating(true)} data-testid="s7-room-new"><StudioIcon n="plus" s={17} sw={2} /></button>
          ) : null}
        </div>
        <label className="sv-wa-s">
          <StudioIcon n="search" s={15} sw={2} />
          <input placeholder="Search rooms" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search rooms" data-testid="s7-room-search" />
        </label>
        <div className="sv-wa-f">
          {([['all', 'All'], ['team', 'Team'], ['open', 'Open'], ['unread', 'Unread']] as const).map(([f, label]) => (
            <button key={f} type="button" className={filter === f ? 'sv-on' : undefined} aria-pressed={filter === f} onClick={() => setFilter(f)} data-testid="s7-room-filter" data-filter={f}>{label}</button>
          ))}
        </div>
        <div className="sv-wa-rl">
          {state === 'unavailable' ? <p className="sv-cu-emp" role="alert">The rooms could not be read.</p> : null}
          {state === 'ready' && shown.length === 0 ? (
            <p className="sv-cu-emp" data-testid="s7-room-none">
              {filter === 'open' ? 'No open rooms. Rooms here are private to your studio; the Global forum is open to everyone.'
                : rooms.length === 0 ? (canMakeRooms ? 'No rooms yet. Create the first one with +.' : 'You are not in a room yet.') : 'No rooms.'}
            </p>
          ) : null}
          {shown.map((r) => (
            <button key={r.id} type="button" className={`sv-wa-r${room?.id === r.id ? ' sv-on' : ''}`} aria-current={room?.id === r.id ? 'true' : undefined}
              onClick={() => { setOpenId(r.id); setTab('chat'); }} data-testid="s7-room" data-room={r.id} data-unread={r.unread}>
              <span className="sv-wa-ra sv-team" style={roomStyle(r.name)}><StudioIcon n="building" s={20} sw={1.7} /></span>
              <span className="sv-wa-rt"><b>{r.name}</b><small>{preview(r)}</small></span>
              <span className="sv-wa-rm">
                <time className={r.unread > 0 ? 'sv-u' : undefined}>{when(r)}</time>
                {r.unread > 0 ? <em data-testid="s7-room-unread" aria-label={`${r.unread} unread`}>{r.unread}</em> : <i />}
              </span>
            </button>
          ))}
        </div>
      </aside>
      {room === undefined ? (
        <div className="sv-wa-c">
          <div className="sv-wa-bd"><p className="sv-cu-emp">{state === 'loading' ? 'Reading the rooms…' : 'Choose a room.'}</p></div>
        </div>
      ) : (
        <RoomView key={room.id} room={room} me={me} active={active} boards={boards} projectId={projectId} tab={tab} setTab={setTab}
          canQuery={!viewer} onInfo={() => setInfo(!info)} tick={tick} onRead={markRead} now={now} />
      )}
      {info && room !== undefined ? (
        <aside className="sv-wa-i" data-testid="s7-room-info">
          <button type="button" className="sv-x" aria-label="Close info" onClick={() => setInfo(false)}>✕</button>
          <div className="sv-wa-ia sv-team"><StudioIcon n="building" s={34} sw={1.5} /></div>
          <h3>{room.name}</h3>
          <span className="sv-kd2 sv-team">Team only</span>
          <p>{room.description ?? `A room for ${projectTitle}.`}</p>
          <div className="sv-wa-ib">
            {canMakeRooms ? <button type="button" onClick={() => setInviting(true)} data-testid="s7-room-invite"><StudioIcon n="plus" s={13} sw={2} /> Invite</button> : null}
            <button type="button" aria-pressed={room.muted} data-testid="s7-room-mute" onClick={() => {
              void (async () => {
                const r = await people<{ muted: boolean }>(room.muted ? 'DELETE' : 'PUT', `/api/discussion/groups/${encodeURIComponent(room.id)}/mute`);
                if (!r.ok) { toast(r.error); return; }
                setRooms((rs) => rs.map((x) => (x.id === room.id ? { ...x, muted: r.value.muted } : x)));
                toast(r.value.muted ? 'Room muted' : 'Room unmuted');
              })();
            }}>{room.muted ? 'Unmute' : 'Mute'}</button>
          </div>
          {canMakeRooms ? <p className="s7-room-more"><Link href={`/discussion?project=${encodeURIComponent(projectId)}&view=groups&group=${encodeURIComponent(room.id)}`} data-testid="s7-room-groups">Members, type and pictures to approve →</Link></p> : null}
          <h5 className="sv-cu-h">{room.members.length} member{room.members.length === 1 ? '' : 's'} <small>{room.members.filter((m) => m.userId !== null && active.has(m.userId)).length} active</small></h5>
          {[...room.members]
            .sort((a, b) => Number(b.userId !== null && active.has(b.userId)) - Number(a.userId !== null && active.has(a.userId)) || a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id))
            .map((m) => (
              <div key={m.id} className="sv-mm" data-member={m.id}>
                <Who name={m.displayName} you={m.userId === me.userId} city={m.userId === me.userId ? me.city : null} country={m.userId === me.userId ? me.country : null}
                  active={m.userId !== null && active.has(m.userId)} userId={m.userId} />
              </div>
            ))}
        </aside>
      ) : null}
    </div>
  );

  return (
    <StatusOf.Provider value={statuses}>
    <div className="sv-abp sv-sup sv-cup sv-own sv-wa-mode" data-testid="s7-discussion" data-project={projectId} data-hydrated={state === 'loading' ? 'false' : 'true'}>
      <CommunityHead view="disc" presence={presence} guest={guest} />
      <div className="sv-cu-m">
        <div className="sv-gf-wrap">
          <KeptRoomsImport projectId={projectId} onMoved={loadRooms} />
          <div className="sv-gf-bar">
            {productions.length > 1 ? (
              <label className="s7-prod">Production
                <select value={projectId} onChange={(e) => router.push(`/discussion?project=${encodeURIComponent(e.target.value)}`)} data-testid="room-productions">
                  {productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              </label>
            ) : null}
            <div className="sv-gf-sg">
              {/* A guest is confined to their production (D32): the API refuses them the forum, so it is not offered. */}
              {guest ? null : (
                <button type="button" className={mode === 'global' ? 'sv-on' : undefined} aria-pressed={mode === 'global'} onClick={() => setMode('global')} data-testid="s7-mode" data-mode="global">
                  <StudioIcon n="globe" s={15} sw={2} /> Global forum<small>Open to everyone</small>
                </button>
              )}
              <button type="button" className={mode === 'team' ? 'sv-on' : undefined} aria-pressed={mode === 'team'} onClick={() => setMode('team')} data-testid="s7-mode" data-mode="team">
                {guestPreview ? <LockIcon s={15} sw={2} /> : <StudioIcon n="building" s={15} sw={2} />} My team rooms<small>{guestPreview ? 'Sign in to open' : 'Private to your company'}</small>
              </button>
            </div>
            {guest ? null : <div className="sv-gf-as">
              <span>Viewing as</span>
              <div className="sv-gf-sg2">
                <button type="button" className={guestPreview ? 'sv-on' : undefined} aria-pressed={guestPreview}
                  onClick={() => { setGuestPreview(true); setMode('global'); }} data-testid="s7-view-as" data-as="guest">Guest</button>
                <button type="button" className={guestPreview ? undefined : 'sv-on'} aria-pressed={!guestPreview}
                  onClick={() => setGuestPreview(false)} data-testid="s7-view-as" data-as="me">{firstName(me.name.split('@')[0] ?? me.name)} · Studio</button>
              </div>
            </div>}
          </div>
          {mode === 'global' && !guest ? <GlobalForum guestPreview={guestPreview} /> : teamBody}
        </div>
      </div>
      {creating ? <CreateRoom projectId={projectId} onClose={() => setCreating(false)} onMade={(id) => { setCreating(false); setOpenId(id); setTab('chat'); void loadRooms(); }} /> : null}
      {inviting && room !== undefined ? (
        <InviteToRoom room={room} people={peopleList} onClose={() => setInviting(false)} onDone={() => { setInviting(false); void loadRooms(); }} />
      ) : null}
    </div>
    </StatusOf.Provider>
  );
}

/** His "Create a room": a name, what it is for, and who can join — the studio's team; a room open to other studios is not here yet, and says so. */
function CreateRoom({ projectId, onClose, onMade }: { projectId: string; onClose: () => void; onMade: (id: string) => void }): React.ReactElement {
  const [name, setName] = useState('');
  const [about, setAbout] = useState('');
  const [busy, setBusy] = useState(false);
  const make = async (): Promise<void> => {
    if (name.trim() === '') { toast('Give the room a name'); return; }
    setBusy(true);
    const r = await people<{ id: string }>('POST', `/api/discussion/projects/${encodeURIComponent(projectId)}/groups`, { name, description: about, kind: 'custom', members: [] });
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    toast('Room created');
    onMade(r.value.id);
  };
  return (
    <Modal title="Create a room" ok="Create room" onOk={() => { void make(); }} onClose={onClose} busy={busy} testid="s7-room-create">
      <label className="sv-f">Room name<input placeholder="For example: Wedding season prep" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} data-testid="s7-room-name" /></label>
      <label className="sv-f">What is it for?<input placeholder="A line about the topic" maxLength={200} value={about} onChange={(e) => setAbout(e.target.value)} data-testid="s7-room-about" /></label>
      <div className="sv-f">Who can join
        <div className="sv-kg">
          <label><input type="radio" name="rk" value="team" defaultChecked /><span><b>My team only</b><small>Only people in your studio</small></span></label>
          <label aria-disabled="true"><input type="radio" name="rk" value="open" disabled /><span><b>Open to community</b><small>Not available yet: rooms are private to your studio. Everyone on CostumeAI talks in the Global forum.</small></span></label>
        </div>
      </div>
    </Modal>
  );
}

/** His Invite: the studio's people not yet in the room, chosen and added. */
function InviteToRoom({ room, people: all, onClose, onDone }: { room: Room; people: Person[]; onClose: () => void; onDone: () => void }): React.ReactElement {
  const inRoom = new Set(room.members.map((m) => (m.userId !== null ? `user:${m.userId}` : `email:${(m.email ?? '').toLowerCase()}`)));
  const candidates = all.filter((p) => !inRoom.has(p.userId !== null ? `user:${p.userId}` : `email:${(p.email ?? '').toLowerCase()}`) && (p.userId !== null || p.email !== null));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const invite = async (): Promise<void> => {
    const add = candidates.filter((p) => picked.has(p.key));
    if (add.length === 0) { onClose(); return; }
    setBusy(true);
    const members = [
      ...room.members.map((m) => ({ userId: m.userId, email: m.email, displayName: m.displayName, kind: m.kind })),
      ...add.map((p) => ({ userId: p.userId, email: p.email, displayName: p.name, kind: p.kind === 'you' ? 'costume' : p.kind })),
    ];
    const r = await people<{ id: string }>('PATCH', `/api/discussion/groups/${encodeURIComponent(room.id)}`, { members });
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    toast(`${add.length} invited`);
    onDone();
  };
  return (
    <Modal title={`Invite to ${room.name}`} ok="Invite" onOk={() => { void invite(); }} onClose={onClose} busy={busy} testid="s7-room-invite-dialog">
      {candidates.length === 0 ? <p className="sv-cu-n">Everybody who can join is already in this room.</p> : (
        <div className="sv-cu-rp2">
          {candidates.map((p) => (
            <label key={p.key} data-person={p.key}>
              <input type="checkbox" checked={picked.has(p.key)} onChange={(e) => {
                const next = new Set(picked);
                if (e.target.checked) next.add(p.key); else next.delete(p.key);
                setPicked(next);
              }} data-testid="s7-invite-person" data-person={p.key} />
              <span><b>{p.name}</b><small>{p.role}{p.userId === null ? ' · by email' : ''}</small></span>
            </label>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** One room open: his header, Group chat and Queries tabs, and the composer. */
function RoomView({ room, me, active, boards, projectId, tab, setTab, canQuery, onInfo, tick, onRead, now }: {
  room: Room; me: { userId: string; name: string; city: string | null; country: string | null }; active: Set<string>; boards: Board[]; projectId: string;
  tab: 'chat' | 'q'; setTab: (t: 'chat' | 'q') => void; canQuery: boolean; onInfo: () => void; tick: number; onRead: (id: string) => void; now: number;
}): React.ReactElement {
  const [messages, setMessages] = useState<Message[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [queries, setQueries] = useState<Query[]>([]);
  const [readState, setReadState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [openQuery, setOpenQuery] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [emo, setEmo] = useState(false);
  const [att, setAtt] = useState(false);
  const [busy, setBusy] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const doc = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [m, q] = await Promise.all([
      people<{ messages: Message[]; next: string | null }>('GET', `/api/discussion/groups/${encodeURIComponent(room.id)}/messages`),
      people<{ queries: Query[] }>('GET', `/api/discussion/groups/${encodeURIComponent(room.id)}/queries`),
    ]);
    if (!m.ok || !q.ok) { setReadState('unavailable'); return; }
    // Newest first from the API; his chat reads top to bottom, oldest first.
    setMessages([...m.value.messages].reverse()); setNext(m.value.next); setQueries(q.value.queries); setReadState('ready');
    const newest = m.value.messages[0];
    if (newest !== undefined) {
      const r = await people<{ unread: number }>('POST', `/api/discussion/groups/${encodeURIComponent(room.id)}/read`, { messageId: newest.id });
      if (r.ok && r.value.unread === 0) onRead(room.id);
    }
  }, [room.id, onRead]);
  useEffect(() => { void load(); }, [load, tick]);
  // The newest message is in view, as his chat opens.
  useEffect(() => {
    const el = body.current;
    if (el !== null && tab === 'chat') el.scrollTop = el.scrollHeight;
  }, [messages.length, tab]);

  const earlier = async (): Promise<void> => {
    if (next === null) return;
    const r = await people<{ messages: Message[]; next: string | null }>('GET', `/api/discussion/groups/${encodeURIComponent(room.id)}/messages?before=${encodeURIComponent(next)}`);
    if (!r.ok) { toast(r.error); return; }
    setMessages((ms) => [...[...r.value.messages].reverse(), ...ms]); setNext(r.value.next);
  };

  const send = async (payload: { body?: string; fileId?: string; moodboardId?: string }): Promise<boolean> => {
    setBusy(true);
    const r = await people<{ id: string }>('POST', `/api/discussion/groups/${encodeURIComponent(room.id)}/messages`, payload);
    setBusy(false);
    if (!r.ok) { toast(r.error); return false; }
    await load();
    return true;
  };
  const upload = async (file: File | undefined, kind: 'picture' | 'document'): Promise<void> => {
    setAtt(false);
    if (file === undefined) return;
    if (file.size > MAX_FILE_BYTES) { toast('That file is larger than 10 MB.'); return; }
    setBusy(true);
    const up = await uploadFile(file, { kind, projectId });
    setBusy(false);
    if (!up.ok) { toast(up.error); return; }
    await send({ fileId: up.file.id });
  };

  const openQ = openQuery === null ? undefined : queries.find((q) => q.id === openQuery);
  const replyTo = async (): Promise<void> => {
    if (openQ === undefined || text.trim() === '') return;
    setBusy(true);
    const r = await people<{ id: string }>('POST', `/api/discussion/queries/${encodeURIComponent(openQ.id)}/replies`, { body: text });
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    setText('');
    await load();
  };
  const submit = async (): Promise<void> => {
    if (tab === 'q') { await replyTo(); return; }
    const v = text.trim();
    if (v === '') return;
    if (await send({ body: v })) { setText(''); setEmo(false); setAtt(false); }
  };

  const members = room.members.map((m) => (m.userId === me.userId ? 'You' : firstName(m.displayName)));
  const open = queries.filter((q) => q.state === 'open').length;
  const showComposer = tab === 'chat' || openQ !== undefined;
  const canWriteHere = tab === 'chat' || canQuery;

  return (
    <div className="sv-wa-c" data-testid="s7-room-open" data-room={room.id} data-hydrated={readState === 'loading' ? 'false' : 'true'}>
      <header className="sv-wa-ch">
        <button type="button" className="sv-wa-hd" onClick={onInfo} data-testid="s7-room-head">
          <span className="sv-wa-ra sv-team" style={roomStyle(room.name)}><StudioIcon n="building" s={20} sw={1.7} /></span>
          <span className="sv-wa-ht"><b>{room.name}</b><small>{members.join(', ')}</small></span>
        </button>
        <div className="sv-wa-tabs">
          <button type="button" className={tab === 'chat' ? 'sv-on' : undefined} aria-pressed={tab === 'chat'} onClick={() => { setTab('chat'); setOpenQuery(null); setEmo(false); setAtt(false); }} data-testid="s7-room-tab" data-tab="chat">
            <StudioIcon n="chat" s={15} sw={1.8} /> Group chat
          </button>
          <button type="button" className={tab === 'q' ? 'sv-on' : undefined} aria-pressed={tab === 'q'} onClick={() => { setTab('q'); setOpenQuery(null); setEmo(false); setAtt(false); }} data-testid="s7-room-tab" data-tab="q">
            <StudioIcon n="search" s={15} sw={1.8} /> Queries{open > 0 ? <em data-testid="s7-room-open-queries">{open}</em> : null}
          </button>
        </div>
      </header>
      <div className="sv-wa-bd" ref={body} data-testid="s7-room-body">
        {readState === 'unavailable' ? <p className="sv-cu-emp" role="alert">This room could not be read.</p> : null}
        {tab === 'chat'
          ? <ChatBody messages={messages} me={me} active={active} now={now} next={next} onEarlier={() => { void earlier(); }} readState={readState} onChanged={() => { void load(); }} />
          : <QueriesBody room={room} queries={queries} boards={boards} me={me} active={active} now={now} canQuery={canQuery} openQ={openQ}
            setOpen={setOpenQuery} onChanged={() => { void load(); }} />}
      </div>
      {showComposer && canWriteHere ? (
        <form className="sv-wa-cm" onSubmit={(e) => { e.preventDefault(); void submit(); }} data-testid="s7-composer">
          {tab === 'chat' ? (
            <div className="sv-wa-tools">
              <button type="button" aria-label="Emoji" className={emo ? 'sv-on' : undefined} onClick={() => { setEmo(!emo); setAtt(false); input.current?.focus(); }} data-testid="s7-emoji">😊</button>
              <button type="button" aria-label="Attach" className={att ? 'sv-on' : undefined} onClick={() => { setAtt(!att); setEmo(false); }} data-testid="s7-attach"><StudioIcon n="plus" s={20} sw={2} /></button>
            </div>
          ) : null}
          {emo ? (
            <div className="sv-wa-pop sv-emo" data-testid="s7-emoji-pop">
              {EMOJI.map((e) => <button key={e} type="button" onClick={() => { setText((t) => t + e); setEmo(false); input.current?.focus(); }}>{e}</button>)}
            </div>
          ) : null}
          {att ? (
            <div className="sv-wa-pop sv-att" data-testid="s7-attach-pop">
              <button type="button" onClick={() => photo.current?.click()} data-testid="s7-attach-photo">📷 Photo</button>
              <button type="button" onClick={() => doc.current?.click()} data-testid="s7-attach-document">📄 Document</button>
              {boards.length === 0 ? null : <div className="sv-sep">Mood board</div>}
              {boards.map((b) => (
                <button key={b.id} type="button" data-board={b.id} data-testid="s7-attach-board"
                  onClick={() => { setAtt(false); void send({ moodboardId: b.id }); }}>🎨 {b.title}</button>
              ))}
            </div>
          ) : null}
          <input type="file" accept="image/*" hidden ref={photo} onChange={(e) => { void upload(e.target.files?.[0], 'picture'); e.target.value = ''; }} />
          <input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,application/pdf" hidden ref={doc} onChange={(e) => { void upload(e.target.files?.[0], 'document'); e.target.value = ''; }} />
          <input ref={input} placeholder={tab === 'chat' ? 'Type a message' : 'Write a reply to this query'} aria-label="Message" autoComplete="off"
            maxLength={tab === 'chat' ? 4000 : 2000} value={text} onChange={(e) => setText(e.target.value)} data-testid="s7-message" />
          <button className="sv-wa-send" aria-label="Send" disabled={busy} data-testid="s7-send">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6 3 10l11 2-11 2z" /></svg>
          </button>
        </form>
      ) : null}
    </div>
  );
}

/** His `chatBody`: messages under day lines, a name on the first of a run, his ticks on yours. */
function ChatBody({ messages, me, active, now, next, onEarlier, readState, onChanged }: {
  messages: Message[]; me: { userId: string }; active: Set<string>; now: number; next: string | null; onEarlier: () => void; readState: string; onChanged: () => void;
}): React.ReactElement {
  if (readState === 'ready' && messages.length === 0) return <p className="sv-cu-emp" data-testid="s7-chat-empty">No messages yet. Say hello.</p>;
  const out: React.ReactNode[] = [];
  let lastDay = '';
  let lastBy: string | null = null;
  for (const m of messages) {
    const d = dayOf(m.at, now);
    if (d !== lastDay) { out.push(<div key={`d:${m.id}`} className="sv-wa-dt"><span>{d}</span></div>); lastDay = d; lastBy = null; }
    const first = lastBy !== m.authorId;
    lastBy = m.authorId;
    out.push(<Bubble key={m.id} m={m} mine={m.authorId === me.userId} first={first} active={active.has(m.authorId)} onChanged={onChanged} />);
  }
  return (
    <>
      {next !== null ? <div className="sv-wa-dt"><button type="button" className="s7-earlier" onClick={onEarlier} data-testid="s7-earlier">Earlier messages</button></div> : null}
      {out}
    </>
  );
}

/** His `bubble(m)`, on a real message: a mood board, a picture, a document and the words, with the time. */
function Bubble({ m, mine, first, active, onChanged }: { m: Message; mine: boolean; first: boolean; active: boolean; onChanged: () => void }): React.ReactElement {
  const decision = m.decisions.at(-1);
  const state = decision === undefined || decision.state === 'cleared' ? null : decision.state;
  return (
    <div className={`sv-wa-m ${mine ? 'sv-me' : 'sv-th'}${first ? ' sv-f' : ''}`} data-testid="s7-message-row" data-message={m.id}>
      {mine ? null : <span className="sv-wa-av">{first ? <Avatar name={m.author} size={30} active={active} /> : null}</span>}
      <div className="sv-wa-b">
        {!mine && first ? (
          <div className="sv-wa-n" style={{ color: nameColour(m.author) }}><Flag code={countryCode(m.authorCountry)} />{m.author}{m.authorCity === null ? null : <small>{m.authorCity}</small>}</div>
        ) : null}
        {m.moodboard === null ? null : m.moodboard.id === null ? (
          <span className="sv-wa-at" data-testid="s7-message-board"><b>{m.moodboard.title}</b><small>Mood board · since removed</small></span>
        ) : (
          <Link className="sv-wa-at" href={hrefFor('moodboard', m.moodboard.id)} data-testid="s7-message-board"><b>{m.moodboard.title}</b><small>Mood board</small></Link>
        )}
        {m.fileId !== '' && m.fileKind !== 'document' ? (
          <>
            <span className="sv-wa-ph"><ServerImage fileId={m.fileId} alt={`Shared by ${m.author}`} /></span>
            <PictureDecision m={m} state={state} onChanged={onChanged} />
          </>
        ) : null}
        {m.fileId !== '' && m.fileKind === 'document' ? (
          <div className="sv-wa-doc"><StudioIcon n="file" s={20} sw={1.6} /><span><b>{m.fileName ?? 'Document'}</b><small>Document</small></span></div>
        ) : null}
        {m.body === '' ? null : <span className="sv-wa-x">{m.body}</span>}
        <span className="sv-wa-t">{clockOf(m.at)}{mine ? <i className="sv-tk">✓✓</i> : null}</span>
      </div>
    </div>
  );
}

/** The app's picture decision (preview36), kept on a shared picture: who approved or rejected it last, and a comment. */
function PictureDecision({ m, state, onChanged }: { m: Message; state: 'approved' | 'rejected' | null; onChanged: () => void }): React.ReactElement {
  const decide = async (next: 'approved' | 'rejected' | 'cleared'): Promise<void> => {
    const r = await people<{ state: string }>('POST', `/api/discussion/messages/${encodeURIComponent(m.id)}/decisions`, { state: next });
    if (!r.ok) { toast(r.error); return; }
    onChanged();
  };
  const last = m.decisions.at(-1);
  return (
    <span className="s7-dec" data-testid="s7-picture-decision" data-state={state ?? 'none'}>
      {state === null ? null : <b className={`s7-dec-s s7-dec-${state}`}>{state === 'approved' ? 'Approved' : 'Rejected'}{last === undefined ? '' : ` by ${last.by}`}</b>}
      <button type="button" onClick={() => { void decide(state === 'approved' ? 'cleared' : 'approved'); }} aria-pressed={state === 'approved'}>{state === 'approved' ? 'Clear' : 'Approve'}</button>
      <button type="button" onClick={() => { void decide(state === 'rejected' ? 'cleared' : 'rejected'); }} aria-pressed={state === 'rejected'}>{state === 'rejected' ? 'Clear' : 'Reject'}</button>
      {m.comments.length === 0 ? null : <small>{m.comments.length} comment{m.comments.length === 1 ? '' : 's'}: {m.comments.map((c) => `${c.by}: ${c.text}`).join(' · ')}</small>}
    </span>
  );
}

/** His `qBody`: ask a query, filter them, open one to its replies. */
function QueriesBody({ room, queries, boards, me, active, now, canQuery, openQ, setOpen, onChanged }: {
  room: Room; queries: Query[]; boards: Board[]; me: { userId: string; city: string | null; country: string | null }; active: Set<string>; now: number;
  canQuery: boolean; openQ: Query | undefined; setOpen: (id: string | null) => void; onChanged: () => void;
}): React.ReactElement {
  const [qf, setQf] = useState<QueryFilter>('all');
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState({ title: '', body: '', board: '', important: false });
  const [busy, setBusy] = useState(false);

  const act = async (q: Query, change: { state?: 'open' | 'answered'; important?: boolean }, said: string): Promise<void> => {
    const r = await people<{ id: string }>('PATCH', `/api/discussion/queries/${encodeURIComponent(q.id)}`, change);
    if (!r.ok) { toast(r.error); return; }
    toast(said);
    onChanged();
  };
  const like = async (q: Query): Promise<void> => {
    const r = await people<{ likes: number }>(q.liked ? 'DELETE' : 'PUT', `/api/discussion/queries/${encodeURIComponent(q.id)}/like`);
    if (!r.ok) { toast(r.error); return; }
    onChanged();
  };
  const ask = async (): Promise<void> => {
    if (draft.title.trim() === '') return;
    setBusy(true);
    const r = await people<{ id: string }>('POST', `/api/discussion/groups/${encodeURIComponent(room.id)}/queries`, {
      title: draft.title, body: draft.body, important: draft.important, ...(draft.board === '' ? {} : { moodboardId: draft.board }),
    });
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    setDraft({ title: '', body: '', board: '', important: false }); setWriting(false);
    toast('Posted');
    onChanged();
  };
  const board = (b: Query['moodboard']): React.ReactNode => (b === null ? null : b.id === null
    ? <span className="sv-att sv-sm"><b>{b.title}</b></span>
    : <Link className="sv-att sv-sm" href={hrefFor('moodboard', b.id)}><b>{b.title}</b></Link>);

  if (openQ !== undefined) {
    return (
      <div data-testid="s7-query-open" data-query={openQ.id}>
        <button type="button" className="sv-cu-bk" onClick={() => setOpen(null)} data-testid="s7-query-back">‹ All queries in {room.name}</button>
        <div className="sv-cu-th sv-big sv-wa-qc">
          <div className="sv-ttl">
            <span className={`sv-sts sv-${openQ.state}`}>{openQ.state === 'answered' ? 'Answered' : 'Open'}</span>
            {openQ.important ? <span className="sv-imp">Important</span> : null}
          </div>
          <h3>{openQ.title}</h3>
          <div className="sv-by">
            <Who name={openQ.author} you={openQ.authorId === me.userId} city={openQ.authorCity} country={null} active={active.has(openQ.authorId)} userId={openQ.authorId} />
            <small>{agoOf(openQ.at, now)}</small>
          </div>
          {openQ.body === '' ? null : <p>{openQ.body}</p>}
          {board(openQ.moodboard)}
          {canQuery ? (
            <div className="sv-ta">
              <button type="button" aria-pressed={openQ.liked} onClick={() => { void like(openQ); }} data-testid="s7-query-like">♥ {openQ.likes}</button>
              {openQ.state === 'open'
                ? <button type="button" onClick={() => { void act(openQ, { state: 'answered' }, 'Marked as answered'); }} data-testid="s7-query-answered">Mark as answered</button>
                : <button type="button" onClick={() => { void act(openQ, { state: 'open' }, 'Opened again'); }} data-testid="s7-query-reopen">Open again</button>}
              <button type="button" onClick={() => { void act(openQ, { important: !openQ.important }, openQ.important ? 'Removed from important' : 'Marked as important'); }} data-testid="s7-query-important">
                {openQ.important ? 'Remove from important' : 'Mark important'}
              </button>
            </div>
          ) : null}
        </div>
        <div className="sv-wa-dt"><span>{openQ.replies.length} repl{openQ.replies.length === 1 ? 'y' : 'ies'}</span></div>
        {openQ.replies.map((r) => (
          <div key={r.id} className={`sv-wa-m ${r.authorId === me.userId ? 'sv-me' : 'sv-th'} sv-f`} data-reply={r.id}>
            {r.authorId === me.userId ? null : <span className="sv-wa-av"><Avatar name={r.author} size={30} active={active.has(r.authorId)} /></span>}
            <div className="sv-wa-b">
              {r.authorId === me.userId ? null : <div className="sv-wa-n" style={{ color: nameColour(r.author) }}>{r.author}{r.authorCity === null ? null : <small>{r.authorCity}</small>}</div>}
              <span className="sv-wa-x">{r.body}</span>
              <span className="sv-wa-t">{clockOf(r.at)}{r.authorId === me.userId ? <i className="sv-tk">✓✓</i> : null}</span>
            </div>
          </div>
        ))}
      </div>
    );
  }

  const list = queries.filter((q) => qf === 'all' || (qf === 'open' && q.state === 'open') || (qf === 'answered' && q.state === 'answered') || (qf === 'imp' && q.important));
  return (
    <div className="sv-wa-qt" data-testid="s7-queries">
      {canQuery ? (writing ? (
        <form className="sv-cu-new" onSubmit={(e) => { e.preventDefault(); void ask(); }} data-testid="s7-query-new">
          <input placeholder="Your question, in one line" aria-label="Title" required maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} data-testid="s7-query-title" />
          <textarea rows={3} placeholder="Add details so others can help" maxLength={4000} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} data-testid="s7-query-body" />
          <div className="sv-nr">
            <select value={draft.board} onChange={(e) => setDraft({ ...draft, board: e.target.value })} aria-label="Mood board" data-testid="s7-query-board">
              <option value="">No mood board</option>
              {boards.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
            </select>
            <label><input type="checkbox" checked={draft.important} onChange={(e) => setDraft({ ...draft, important: e.target.checked })} data-testid="s7-query-imp" /> Important subject</label>
            <span className="sv-fl" />
            <button type="button" onClick={() => setWriting(false)}>Cancel</button>
            <button className="sv-p" disabled={busy} data-testid="s7-query-post">Post query</button>
          </div>
        </form>
      ) : (
        <div className="sv-cu-new"><button type="button" className="sv-ph1" onClick={() => setWriting(true)} data-testid="s7-query-ask"><StudioIcon n="pen" s={14} sw={2} /> Ask a query in {room.name}</button></div>
      )) : <p className="sv-cu-n">Viewers read the queries.</p>}
      <div className="sv-cu-qf">
        {([['all', 'All'], ['open', 'Open'], ['answered', 'Answered'], ['imp', 'Important']] as const).map(([k, label]) => (
          <button key={k} type="button" className={qf === k ? 'sv-on' : undefined} aria-pressed={qf === k} onClick={() => setQf(k)} data-testid="s7-query-filter" data-filter={k}>
            {label}{k === 'all' ? ` · ${queries.length}` : k === 'imp' ? ` · ${queries.filter((q) => q.important).length}` : ''}
          </button>
        ))}
      </div>
      {list.length === 0 ? <p className="sv-cu-emp" data-testid="s7-queries-none">No queries here yet.</p> : list.map((q) => (
        <button key={q.id} type="button" className="sv-cu-th sv-wa-q" onClick={() => setOpen(q.id)} data-testid="s7-query" data-query={q.id} data-state={q.state}>
          <div className="sv-ttl">
            <span className={`sv-sts sv-${q.state}`}>{q.state === 'answered' ? 'Answered' : 'Open'}</span>
            {q.important ? <span className="sv-imp">Important</span> : null}
          </div>
          <h4>{q.title}</h4>
          <div className="sv-by">
            <Who name={q.author} you={q.authorId === me.userId} city={q.authorCity} country={null} active={active.has(q.authorId)} userId={q.authorId} />
            <small>{agoOf(q.at, now)}</small>
          </div>
          {q.moodboard === null ? null : <span className="sv-att sv-sm"><b>{q.moodboard.title}</b></span>}
          <div className="sv-ft"><span>{q.replies.length} repl{q.replies.length === 1 ? 'y' : 'ies'}</span><span>♥ {q.likes}</span></div>
        </button>
      ))}
    </div>
  );
}
