'use client';

/**
 * ARTICLES & KNOWLEDGE'S VIDEOS AND REFERENCES (preview36 layer 29 `knVid`
 * and the References tab), and the two players the Inspiration board shares:
 * a YouTube video played in place, and a video file kept in this browser.
 *
 * Videos sit in folders; each is a link or a file kept here. References are
 * pictures with a title and a note. All of it is kept in this browser, and
 * the tab says so. A folder is in the address (`&folder=<id>`).
 *
 * A YouTube video plays through youtube-nocookie.com, and only when asked: the
 * card shows the video's own thumbnail until then.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { EMPTY_VIDEOS, KNOWLEDGE_COLLECTIONS, asLink, youTubeId, type Reference, type VideosDoc } from '../lib/knowledge';
import { deleteFile, newId, orgKey, putFile, readFile } from '../lib/preview-store';
import { usePreviewDoc } from '../lib/use-preview-doc';
import { PreviewImage, PreviewNote } from './Preview';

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
  const { state, value: doc, save } = usePreviewDoc<VideosDoc>(orgKey(orgId, KNOWLEDGE_COLLECTIONS.videos), EMPTY_VIDEOS);
  const write = (next: VideosDoc): void => { void save(next); };
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: '', url: '', note: '' });
  const [file, setFile] = useState<{ id: string; name: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const note = <PreviewNote state={state} what="Your video folders and videos" />;
  if (state === 'loading') return <div className="know" data-testid="videos">{note}<p className="know__hint" aria-live="polite">Reading what this browser keeps…</p></div>;

  const folder = folderId === null ? undefined : doc.folders.find((f) => f.id === folderId);
  if (folderId !== null && folder === undefined) {
    return <div className="know" data-testid="videos">{note}<p className="prj__note" data-testid="videos-missing">This folder is not kept in this browser. <Link href={BASE}>Every folder</Link></p></div>;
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
                for (const v of videos) if (v.fileId !== '') void deleteFile(v.fileId);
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
            …or a video file from this computer, kept in this browser:{' '}
            <input
              type="file"
              accept="video/*"
              data-testid="videos-form-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f === undefined) return;
                if (f.size > MAX_VIDEO_BYTES) { setProblem('That video is over 200 MB; this browser keeps videos up to 200 MB.'); return; }
                setProblem(null);
                void putFile(f).then((id) => { if (id === null) setProblem('This browser could not keep the video.'); else setFile({ id, name: f.name }); });
              }}
            />
          </label>
          {file === null ? null : <p className="know__hint" data-testid="videos-file-ready">Video ready: {file.name}</p>}
          <input className="phx__input" aria-label="Note" placeholder="What to watch for" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <button
            type="button"
            className="button button--primary button--sm"
            onClick={() => {
              const link = form.url.trim() === '' ? '' : asLink(form.url);
              if (form.title.trim() === '') { setProblem('Give the video a title.'); return; }
              if (link === null) { setProblem('That link is not a web address.'); return; }
              if (link === '' && file === null) { setProblem('Add a link or a video file.'); return; }
              write({ ...doc, videos: [...doc.videos, { id: newId(), folderId: folder.id, title: form.title.trim(), url: link, fileId: file?.id ?? '', fileName: file?.name ?? '', note: form.note.trim() }] });
              setForm({ title: '', url: '', note: '' }); setFile(null); setAdding(false); setProblem(null);
            }}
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
                {v.fileId !== '' ? <KeptVideo fileId={v.fileId} title={v.title} />
                  : yt !== null ? <YouTubeCard id={yt} title={v.title} />
                    : <span className="know__thumb know__thumb--link" aria-hidden="true">▶</span>}
                <b>{v.title}</b>
                {v.note === '' ? null : <small>{v.note}</small>}
                <div className="know__acts">
                  {v.url === '' ? null : <a className="button button--ghost button--sm" href={v.url} target="_blank" rel="noopener noreferrer">Open the link ↗</a>}
                  <button
                    type="button"
                    className="button button--ghost button--sm"
                    onClick={() => { if (v.fileId !== '') void deleteFile(v.fileId); write({ ...doc, videos: doc.videos.filter((x) => x.id !== v.id) }); }}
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
  const { state, value: refs, save } = usePreviewDoc<Reference[]>(orgKey(orgId, KNOWLEDGE_COLLECTIONS.references), []);
  const [form, setForm] = useState({ title: '', note: '' });
  const [picture, setPicture] = useState<{ id: string; name: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="know" data-testid="references">
      <PreviewNote state={state} what="Your reference pictures" />
      <div className="know__form know__form--ref" data-testid="references-form">
        <input className="phx__input" aria-label="Title" placeholder="Title, e.g. Colour story — monsoon" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} data-testid="references-title" />
        <input className="phx__input" aria-label="Note" placeholder="A note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        <label className="button button--ghost button--sm know__upload">
          {picture === null ? 'Choose a picture' : `Picture: ${picture.name}`}
          <input
            type="file"
            accept="image/*"
            className="visually-hidden"
            data-testid="references-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f === undefined) return;
              if (f.size > MAX_PICTURE_BYTES) { setProblem('That picture is over 10 MB; this browser keeps pictures up to 10 MB.'); return; }
              setProblem(null);
              void putFile(f).then((id) => { if (id === null) setProblem('This browser could not keep the picture.'); else setPicture({ id, name: f.name }); });
            }}
          />
        </label>
        <button
          type="button"
          className="button button--primary button--sm"
          disabled={state !== 'ready'}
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
              <PreviewImage fileId={r.fileId} alt={r.title} className="know__picture" />
              <b>{r.title}</b>
              {r.note === '' ? null : <small>{r.note}</small>}
              <div className="know__acts">
                <button type="button" className="button button--ghost button--sm" onClick={() => { void deleteFile(r.fileId); void save(refs.filter((x) => x.id !== r.id)); }}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
