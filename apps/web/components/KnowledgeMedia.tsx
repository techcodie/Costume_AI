'use client';

/**
 * ARTICLES & KNOWLEDGE'S VIDEOS AND REFERENCES (preview36 layer 29 `knVid`
 * and the References tab), and the two players the Inspiration board shares:
 * a YouTube video played in place, and a video file kept in this browser
 * (still used by the transcription desk until Prompt 5 moves it).
 *
 * Videos sit in folders; each is a link or an uploaded video. References are
 * pictures with a title and a note. All of it is saved for the team
 * (`lib/use-knowledge.ts`). A folder is in the address (`&folder=<id>`).
 *
 * A YouTube video plays through youtube-nocookie.com, and only when asked: the
 * card shows the video's own thumbnail until then.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { EMPTY_VIDEOS, KNOWLEDGE_COLLECTIONS, asLink, youTubeId, type Reference, type VideosDoc } from '../lib/knowledge';
import { uploadFile } from '../lib/files';
import { newId, readFile } from '../lib/preview-store';
import { useKnowledge } from '../lib/use-knowledge';
import { KnowledgeImports } from './KnowledgeImports';
import { RecordNote } from './RecordNote';
import { ServerImage, ServerVideo } from './ServerMedia';

const BASE = '/designer/articles?tab=videos';
const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

/** A YouTube video: its thumbnail, then the player in place once asked for. */
export function YouTubeCard({ id, title }: { id: string; title: string }): React.ReactElement {
  const [playing, setPlaying] = useState(false);
  if (playing) {
    return (
      <iframe
        className="know__player"
        src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`}
        title={title}
        allow="autoplay; encrypted-media; fullscreen"
        allowFullScreen
        data-testid="youtube-player"
      />
    );
  }
  return (
    <button type="button" className="know__thumb" onClick={() => setPlaying(true)} aria-label={`Play ${title}`} data-testid="youtube-play" data-video={id}>
      <img src={`https://img.youtube.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" />
      <span className="know__thumb-play" aria-hidden="true">▶</span>
    </button>
  );
}

/** A video file kept in this browser, or a line saying it is not here. */
export function KeptVideo({ fileId, title }: { fileId: string; title: string }): React.ReactElement {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let made: string | null = null;
    let live = true;
    void readFile(fileId).then((blob) => {
      if (!live) return;
      if (blob === null) { setMissing(true); return; }
      made = URL.createObjectURL(blob);
      setUrl(made);
    });
    return () => { live = false; if (made !== null) URL.revokeObjectURL(made); };
  }, [fileId]);
  if (missing) return <p className="know__hint" data-testid="kept-video-missing">This video is not kept in this browser any more.</p>;
  if (url === null) return <p className="know__hint" aria-live="polite">Reading the video…</p>;
  return <video className="know__player" controls src={url} title={title} data-testid="kept-video" />;
}

export function KnowledgeVideos({ orgId, folderId }: { orgId: string; folderId: string | null }): React.ReactElement {
  const router = useRouter();
  const { state, value: doc, save, error, reload } = useKnowledge<VideosDoc>(KNOWLEDGE_COLLECTIONS.videos, EMPTY_VIDEOS);
  const write = (next: VideosDoc): void => { void save(next); };
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: '', url: '', note: '' });
  const [file, setFile] = useState<{ id: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const note = (
    <>
      <RecordNote state={state} what="Your video folders and videos" />
      {error === null ? null : <p className="prj__note" role="alert" data-testid="videos-save-error">Not saved: {error}</p>}
      <KnowledgeImports orgId={orgId} collection={KNOWLEDGE_COLLECTIONS.videos} onMoved={reload} />
    </>
  );
  if (state === 'loading') return <div className="know" data-testid="videos"><p className="know__hint" aria-live="polite">Reading the videos…</p></div>;
  if (state === 'unavailable') return <div className="know" data-testid="videos">{note}</div>;

  const folder = folderId === null ? undefined : doc.folders.find((f) => f.id === folderId);
  if (folderId !== null && folder === undefined) {
    return <div className="know" data-testid="videos">{note}<p className="prj__note" data-testid="videos-missing">This folder is not among the video folders. <Link href={BASE}>Every folder</Link></p></div>;
  }
  if (folder === undefined) {
    return (
      <div className="know" data-testid="videos">
        {note}
        <div className="know__bar">
          <input className="phx__input" aria-label="New folder's name" placeholder="New folder, e.g. Draping" value={name} onChange={(e) => setName(e.target.value)} data-testid="videos-folder-name" />
          <button
            type="button"
            className="button button--primary button--sm"
            disabled={name.trim() === ''}
            onClick={() => { write({ ...doc, folders: [...doc.folders, { id: newId(), name: name.trim() }] }); setName(''); }}
            data-testid="videos-folder-create"
          >
            + New folder
          </button>
        </div>
        {doc.folders.length === 0 ? <p className="prj__empty" data-testid="videos-empty">No video folders yet. Make one for a craft or a technique, then add the videos worth watching.</p> : (
          <ul className="know__grid">
            {[...doc.folders].sort((a, b) => a.name.localeCompare(b.name)).map((f) => {
              const n = doc.videos.filter((v) => v.folderId === f.id).length;
              return (
                <li key={f.id}>
                  <Link className="know__card" href={`${BASE}&folder=${f.id}`} data-testid="videos-folder" data-folder={f.id}>
                    <b>{f.name}</b>
                    <small>{n} video{n === 1 ? '' : 's'}</small>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  const videos = doc.videos.filter((v) => v.folderId === folder.id);
  return (
    <div className="know" data-testid="videos">
      {note}
      <nav className="know__crumbs" aria-label="Where you are"><Link href={BASE}>Videos</Link> › <b>{folder.name}</b></nav>
      <div className="know__fhead">
        <input className="phx__input know__title-input" aria-label="Folder name" value={folder.name} onChange={(e) => write({ ...doc, folders: doc.folders.map((f) => (f.id === folder.id ? { ...f, name: e.target.value } : f)) })} />
        <button type="button" className="button button--primary button--sm" onClick={() => setAdding(!adding)} data-testid="videos-add">+ Add video</button>
        {confirming ? (
          <>
            <button
              type="button"
              className="button button--ghost button--sm"
              onClick={() => {
                write({ folders: doc.folders.filter((f) => f.id !== folder.id), videos: doc.videos.filter((v) => v.folderId !== folder.id) });
                router.push(BASE);
              }}
            >
              Delete the folder and its {videos.length} video{videos.length === 1 ? '' : 's'}
            </button>
            <button type="button" className="button button--ghost button--sm" onClick={() => setConfirming(false)}>Keep it</button>
          </>
        ) : <button type="button" className="button button--ghost button--sm" onClick={() => setConfirming(true)}>Delete folder</button>}
      </div>
      {adding ? (
        <div className="know__form know__form--article" data-testid="videos-form">
          <input className="phx__input" aria-label="Title" placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} data-testid="videos-form-title" />
          <input className="phx__input" aria-label="YouTube or video link" placeholder="A YouTube or video link" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} data-testid="videos-form-url" />
          <label className="know__hint">
            …or a video file from this computer:{' '}
            <input
              type="file"
              accept="video/*"
              data-testid="videos-form-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f === undefined) return;
                if (f.size > MAX_VIDEO_BYTES) { setProblem('That video is over 200 MB; videos are kept up to 200 MB.'); return; }
                setProblem(null);
                setUploading(true);
                void uploadFile(f, { kind: 'video' }).then((up) => {
                  setUploading(false);
                  if (!up.ok) setProblem(`The video was not uploaded: ${up.error}`); else setFile({ id: up.file.id, name: f.name });
                });
              }}
            />
          </label>
          {uploading ? <p className="know__hint" aria-live="polite">Uploading the video…</p> : file === null ? null : <p className="know__hint" data-testid="videos-file-ready">Video ready: {file.name}</p>}
          <input className="phx__input" aria-label="Note" placeholder="What to watch for" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <button
            type="button"
            className="button button--primary button--sm"
            onClick={() => {
              const link = form.url.trim() === '' ? '' : asLink(form.url);
              if (form.title.trim() === '') { setProblem('Give the video a title.'); return; }
              if (link === null) { setProblem('That link is not a web address.'); return; }
              if (link === '' && file === null) { setProblem('Add a link or a video file.'); return; }
              if (link !== '' && file !== null) { setProblem('A video is a link or a file, not both: clear one.'); return; }
              write({ ...doc, videos: [...doc.videos, { id: newId(), folderId: folder.id, title: form.title.trim(), url: link, fileId: file?.id ?? '', fileName: file?.name ?? '', note: form.note.trim() }] });
              setForm({ title: '', url: '', note: '' }); setFile(null); setAdding(false); setProblem(null);
            }}
            disabled={uploading}
            data-testid="videos-form-save"
          >
            Save video
          </button>
          {problem === null ? null : <p className="prj__note" role="alert">{problem}</p>}
        </div>
      ) : null}
      {videos.length === 0 ? <p className="know__hint" data-testid="videos-folder-empty">No videos in this folder yet.</p> : (
        <ul className="know__grid know__grid--media">
          {videos.map((v) => {
            const yt = v.url === '' ? null : youTubeId(v.url);
            return (
              <li key={v.id} className="know__media" data-testid="video" data-video-id={v.id}>
                {v.fileId !== '' ? <ServerVideo fileId={v.fileId} title={v.title} className="know__player" />
                  : yt !== null ? <YouTubeCard id={yt} title={v.title} />
                    : <span className="know__thumb know__thumb--link" aria-hidden="true">▶</span>}
                <b>{v.title}</b>
                {v.note === '' ? null : <small>{v.note}</small>}
                <div className="know__acts">
                  {v.url === '' ? null : <a className="button button--ghost button--sm" href={v.url} target="_blank" rel="noopener noreferrer">Open the link ↗</a>}
                  <button
                    type="button"
                    className="button button--ghost button--sm"
                    onClick={() => { write({ ...doc, videos: doc.videos.filter((x) => x.id !== v.id) }); }}
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function KnowledgeReferences({ orgId }: { orgId: string }): React.ReactElement {
  const { state, value: refs, save, error, reload } = useKnowledge<Reference[]>(KNOWLEDGE_COLLECTIONS.references, []);
  const [form, setForm] = useState({ title: '', note: '' });
  const [picture, setPicture] = useState<{ id: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="know" data-testid="references">
      <RecordNote state={state} what="Your reference pictures" />
      {error === null ? null : <p className="prj__note" role="alert" data-testid="references-save-error">Not saved: {error}</p>}
      <KnowledgeImports orgId={orgId} collection={KNOWLEDGE_COLLECTIONS.references} onMoved={reload} />
      <div className="know__form know__form--ref" data-testid="references-form">
        <input className="phx__input" aria-label="Title" placeholder="Title, e.g. Colour story — monsoon" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} data-testid="references-title" />
        <input className="phx__input" aria-label="Note" placeholder="A note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        <label className="button button--ghost button--sm know__upload">
          {uploading ? 'Uploading…' : picture === null ? 'Choose a picture' : `Picture: ${picture.name}`}
          <input
            type="file"
            accept="image/*"
            className="visually-hidden"
            data-testid="references-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f === undefined) return;
              if (f.size > MAX_PICTURE_BYTES) { setProblem('That picture is over 10 MB; pictures are kept up to 10 MB.'); return; }
              setProblem(null);
              setUploading(true);
              void uploadFile(f, { kind: 'picture' }).then((up) => {
                setUploading(false);
                if (!up.ok) setProblem(`The picture was not uploaded: ${up.error}`); else setPicture({ id: up.file.id, name: f.name });
              });
            }}
          />
        </label>
        <button
          type="button"
          className="button button--primary button--sm"
          disabled={state !== 'ready' || uploading}
          onClick={() => {
            if (form.title.trim() === '') { setProblem('Give the reference a title.'); return; }
            if (picture === null) { setProblem('Choose a picture.'); return; }
            void save([...refs, { id: newId(), title: form.title.trim(), note: form.note.trim(), fileId: picture.id }]);
            setForm({ title: '', note: '' }); setPicture(null); setProblem(null);
          }}
          data-testid="references-save"
        >
          Save reference
        </button>
      </div>
      {problem === null ? null : <p className="prj__note" role="alert">{problem}</p>}
      {state !== 'ready' ? null : refs.length === 0 ? <p className="prj__empty" data-testid="references-empty">No references yet. Keep a colour story, a texture or a silhouette worth coming back to.</p> : (
        <ul className="know__grid know__grid--media">
          {refs.map((r) => (
            <li key={r.id} className="know__media" data-testid="reference" data-reference={r.id}>
              <ServerImage fileId={r.fileId} alt={r.title} className="know__picture" />
              <b>{r.title}</b>
              {r.note === '' ? null : <small>{r.note}</small>}
              <div className="know__acts">
                <button type="button" className="button button--ghost button--sm" onClick={() => { void save(refs.filter((x) => x.id !== r.id)); }}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
