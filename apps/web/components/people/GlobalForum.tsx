'use client';

/**
 * THE GLOBAL FORUM (sir's 7 December Discussion room, `gfBody`): open to
 * every studio on CostumeAI, country by country. A country says how many
 * discussions it holds and how many people placed there are online now; a
 * discussion opens to its replies and a reply box.
 *
 * On the server since 0177: a post and its replies are written only through
 * the database's own functions, so nobody writes another studio's words; a
 * like is counted, never listed. "Online" is a person whose place names that
 * country and whose session was seen in the last five minutes. Viewing as a
 * guest shows what a visitor sees: everything to read, nothing to write.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { isOff, useFeatures } from '../../lib/features';
import { agoOf, hueHash, initialsOf, people } from '../../lib/people';
import { FeatureOff } from '../FeatureOff';
import { StudioIcon } from '../studio/StudioIcon';
import { toast } from '../Toast';
import { Flag } from './Flag';

interface Country { code: string; name: string; city: string; industry: string; discussions: number; online: number }
interface Post { id: string; title: string; body: string; author: string; role: string | null; mine: boolean; at: string | null; likes: number; liked: boolean; replies: { id: string; author: string; body: string; at: string | null }[] }
interface Forum { canPost: boolean; country: string; countries: Country[]; posts: Post[] }

const avatarStyle = (name: string, size: number): React.CSSProperties => {
  const h = hueHash(name);
  return { '--sv-s': `${size}px`, background: `linear-gradient(140deg,hsl(${h % 360} 60% 86%),hsl(${(h + 50) % 360} 55% 72%))` } as React.CSSProperties;
};

export function GlobalForum({ guestPreview }: { guestPreview: boolean }): React.ReactElement {
  const [code, setCode] = useState('IN');
  const [forum, setForum] = useState<Forum | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState({ title: '', body: '' });
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // Sharing across studios can be switched off by the platform team (Feature flags).
  const off = isOff(useFeatures(), 'publicBoards');

  const load = useCallback(async (country: string) => {
    const r = await people<Forum>('GET', `/api/forum?country=${encodeURIComponent(country)}`);
    if (!r.ok) { setFailed(r.error); return; }
    setFailed(null); setForum(r.value); setNow(Date.now());
  }, []);
  useEffect(() => { void load(code); }, [code, load]);

  // A guest reads; a viewer reads; a member of a studio writes (the API refuses the rest by its own sentence).
  const canWrite = !guestPreview && forum?.canPost === true;
  const countries = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (forum?.countries ?? []).filter((c) => term === '' || `${c.name}${c.city}`.toLowerCase().includes(term));
  }, [forum, q]);
  const here = forum?.countries.find((c) => c.code === code);

  const post = async (): Promise<void> => {
    if (draft.title.trim() === '' || busy) return;
    setBusy(true);
    const r = await people<{ id: string }>('POST', '/api/forum/posts', { country: code, title: draft.title, body: draft.body });
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    setDraft({ title: '', body: '' }); setWriting(false); setOpen(r.value.id);
    toast('Posted to the Global forum');
    await load(code);
  };
  const answer = async (id: string): Promise<void> => {
    if (reply.trim() === '' || busy) return;
    setBusy(true);
    const r = await people<{ id: string }>('POST', `/api/forum/posts/${encodeURIComponent(id)}/replies`, { body: reply });
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    setReply('');
    await load(code);
  };
  const like = async (p: Post): Promise<void> => {
    const r = await people<{ likes: number; liked: boolean }>(p.liked ? 'DELETE' : 'PUT', `/api/forum/posts/${encodeURIComponent(p.id)}/like`);
    if (!r.ok) { toast(r.error); return; }
    setForum((f) => (f === null ? f : { ...f, posts: f.posts.map((x) => (x.id === p.id ? { ...x, likes: r.value.likes, liked: r.value.liked } : x)) }));
  };

  return (
    <div className="sv-gf" data-testid="s7-forum" data-country={code} data-hydrated={forum === null ? 'false' : 'true'}>
      <aside className="sv-gf-l">
        <label className="sv-wa-s">
          <StudioIcon n="search" s={15} sw={2} />
          <input placeholder="Search countries" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search countries" data-testid="s7-forum-search" />
        </label>
        <div className="sv-gf-cl">
          {countries.map((c) => (
            <button key={c.code} type="button" className={c.code === code ? 'sv-on' : undefined} aria-pressed={c.code === code}
              onClick={() => { setCode(c.code); setOpen(null); setWriting(false); }} data-testid="s7-forum-country" data-country={c.code}>
              <Flag code={c.code} />
              <span><b>{c.name}</b><small>{c.discussions} discussion{c.discussions === 1 ? '' : 's'} · {c.online} online</small></span>
            </button>
          ))}
          {forum !== null && countries.length === 0 ? <p className="sv-cu-emp">No country matches.</p> : null}
        </div>
      </aside>
      <div className="sv-gf-m">
        <header>
          <span className="sv-gf-fl"><Flag code={code} /></span>
          <div><h3>{here?.name ?? ''}</h3><small>{here === undefined ? '' : `${here.industry} · open to everyone, read-only for guests`}</small></div>
          {guestPreview
            ? <Link className="sv-gf-pb" href="/sign-up" data-testid="s7-forum-signin">Sign in to post</Link>
            : canWrite ? <button type="button" className="sv-gf-pb" onClick={() => setWriting(!writing)} data-testid="s7-forum-start"><StudioIcon n="plus" s={14} sw={2.4} /> Start a discussion</button> : null}
        </header>
        {writing && canWrite ? (
          <form className="sv-gf-nf" onSubmit={(e) => { e.preventDefault(); void post(); }} data-testid="s7-forum-new">
            <input placeholder="Your topic, in one line" required aria-label="Topic" maxLength={200} value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })} data-testid="s7-forum-title" />
            <textarea rows={2} placeholder="Add details so others can help" maxLength={4000} value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })} data-testid="s7-forum-body" />
            <div>
              <button type="button" onClick={() => setWriting(false)}>Cancel</button>
              <button className="sv-p" disabled={busy} data-testid="s7-forum-post">Post to {here?.name ?? 'the forum'}</button>
            </div>
          </form>
        ) : null}
        {off ? <FeatureOff feature="publicBoards" /> : null}
        {failed !== null && !off ? <p className="sv-cu-emp" role="alert">The forum could not be read: {failed}</p> : null}
        <div className="sv-gf-ps">
          {forum !== null && forum.posts.length === 0 ? <p className="sv-cu-emp" data-testid="s7-forum-empty">No discussions in {here?.name ?? 'this country'} yet.{canWrite ? ' Start the first one.' : ''}</p> : null}
          {(forum?.posts ?? []).map((p) => {
            const on = open === p.id;
            return (
              <article key={p.id} className={`sv-gf-p${on ? ' sv-on' : ''}`} data-testid="s7-forum-post-row" data-post={p.id}>
                <button type="button" className="sv-gf-ph" aria-expanded={on} onClick={() => { setOpen(on ? null : p.id); setReply(''); }}>
                  <span className="sv-cu-av" style={avatarStyle(p.author, 38)}>{initialsOf(p.author)}</span>
                  <span className="sv-gf-pt"><b>{p.title}</b><small><Flag code={code} /> {p.author}{p.role === null ? '' : ` · ${p.role}`} · {agoOf(p.at, now)}</small></span>
                  <span className="sv-gf-pc">
                    <i><StudioIcon n="chat" s={13} sw={2} /> {p.replies.length}</i>
                    <i><StudioIcon n="heart" s={13} sw={2} /> {p.likes}</i>
                  </span>
                </button>
                {on ? (
                  <div className="sv-gf-pb2">
                    {p.body === '' ? null : <p>{p.body}</p>}
                    {canWrite ? (
                      <button type="button" className="s7-like" aria-pressed={p.liked} onClick={() => { void like(p); }} data-testid="s7-forum-like">
                        ♥ {p.liked ? 'Liked' : 'Like'} · {p.likes}
                      </button>
                    ) : null}
                    {p.replies.map((r) => (
                      <div key={r.id} className="sv-gf-rp" data-reply={r.id}>
                        <span className="sv-cu-av" style={avatarStyle(r.author, 28)}>{initialsOf(r.author)}</span>
                        <div><b>{r.author}</b><p>{r.body}</p></div>
                      </div>
                    ))}
                    {canWrite ? (
                      <form className="sv-gf-rf" onSubmit={(e) => { e.preventDefault(); void answer(p.id); }}>
                        <input placeholder="Write a reply" aria-label="Reply" required maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} data-testid="s7-forum-reply" />
                        <button disabled={busy} data-testid="s7-forum-reply-send">Reply</button>
                      </form>
                    ) : (
                      <div className="sv-gf-gn">{guestPreview ? <>Guests can read. <Link href="/sign-up">Sign in</Link> to reply.</> : 'Guests and viewers read the forum; members of a studio reply.'}</div>
                    )}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
        <p className="sv-gf-ft">Open to everyone on CostumeAI, from every studio. Be kind and keep it about costume work.</p>
      </div>
    </div>
  );
}
