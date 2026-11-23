'use client';

/**
 * THE INSPIRATION BOARD (preview36 layer 36, `renderInsp`): links and videos
 * saved by category — a YouTube video, an Instagram reel, a LinkedIn post, a
 * Facebook page or any link — with a caption, filtered by site and category
 * and searched. A YouTube video plays here, through youtube-nocookie and only
 * when asked; anything else opens from its card. A video from this computer
 * can be kept too.
 *
 * Saved for the team, under the organisation (`lib/use-knowledge.ts`). The
 * design kept an uploaded video for the session only; here it is kept like
 * everything else, until it is removed.
 *
 * Nothing from the design's board is copied: its three "Example —" cards were
 * not anybody's saved links.
 */
import { useState } from 'react';

import {
  INSPIRATION_CATEGORIES, KNOWLEDGE_COLLECTIONS, PLATFORMS, asLink, platformOf, youTubeId,
  type InspirationItem, type Platform,
} from '../lib/knowledge';
import { uploadFile } from '../lib/files';
import { newId } from '../lib/new-id';
import { useKnowledge } from '../lib/use-knowledge';
import { KnowledgeImports } from './KnowledgeImports';
import { YouTubeCard } from './KnowledgeMedia';
import { RecordNote } from './RecordNote';
import { ServerVideo } from './ServerMedia';

const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const PLATFORM_LABEL: Record<Platform, string> = {
  YouTube: 'YouTube', Instagram: 'Instagram', LinkedIn: 'LinkedIn', Facebook: 'Facebook', Other: 'Other links', Upload: 'My uploads',
};
/* preview36's sign for each site, on its card (`.in-ph b`) and its pill (`.in-pl`). */
const PLATFORM_SIGN: Record<Platform, string> = { YouTube: '▶', Instagram: '◎', LinkedIn: 'in', Facebook: 'f', Other: '↗', Upload: '⬆' };

export function InspirationBoard({ orgId }: { orgId: string }): React.ReactElement {
  const { state, value: items, save, error, reload } = useKnowledge<InspirationItem[]>(KNOWLEDGE_COLLECTIONS.inspiration, []);
  const [link, setLink] = useState('');
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState<string>(INSPIRATION_CATEGORIES[0]);
  const [newCategory, setNewCategory] = useState('');
  const [platform, setPlatform] = useState<Platform | 'All'>('All');
  const [filter, setFilter] = useState('All');
  const [q, setQ] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const ready = state === 'ready';
  const categories = [...new Set([...INSPIRATION_CATEGORIES, ...items.map((i) => i.category)])];
  const chosen = (): string => (newCategory.trim() === '' ? category : newCategory.trim());
  const needle = q.trim().toLowerCase();
  const shown = items
    .filter((i) => platform === 'All' || i.platform === platform)
    .filter((i) => filter === 'All' || i.category === filter)
    .filter((i) => needle === '' || `${i.caption} ${i.url}`.toLowerCase().includes(needle));

  const add = (item: Omit<InspirationItem, 'id' | 'addedAt'>): void => {
    void save([{ ...item, id: newId(), addedAt: new Date().toISOString() }, ...items]);
    setLink(''); setCaption(''); setNewCategory(''); setProblem(null);
  };

  return (
    <div className="insp pvi-board" data-testid="inspiration">
      <RecordNote state={state} what="Your saved links and videos" />
      {error === null ? null : <p className="prj__note" role="alert" data-testid="inspiration-save-error">Not saved: {error}</p>}
      <KnowledgeImports orgId={orgId} collection={KNOWLEDGE_COLLECTIONS.inspiration} onMoved={reload} />
      <div className="insp__add" data-testid="inspiration-form">
        <input className="phx__input insp__link" aria-label="Link" placeholder="Paste a link: YouTube, Instagram, LinkedIn, Facebook or any page" value={link} onChange={(e) => setLink(e.target.value)} data-testid="inspiration-link" />
        <input className="phx__input" aria-label="Caption" placeholder="A caption, e.g. Instagram reel — angarkha cut" value={caption} onChange={(e) => setCaption(e.target.value)} data-testid="inspiration-caption" />
        <select className="phx__input" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} data-testid="inspiration-category">
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input className="phx__input" aria-label="Or a new category" placeholder="or a new category" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} data-testid="inspiration-new-category" />
        <button
          type="button"
          className="button button--primary button--sm"
          disabled={!ready}
          onClick={() => {
            const url = asLink(link);
            if (link.trim() === '') { setProblem('Paste a link first.'); return; }
            if (url === null) { setProblem('That is not a web address.'); return; }
            add({ url, caption: caption.trim(), category: chosen(), platform: platformOf(url), fileId: '' });
          }}
          data-testid="inspiration-add"
        >
          Add link
        </button>
        <label className="button button--ghost button--sm insp__upload">
          Upload a video
          <input
            type="file"
            accept="video/*"
            className="visually-hidden"
            disabled={!ready}
            data-testid="inspiration-upload"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f === undefined) return;
              if (f.size > MAX_VIDEO_BYTES) { setProblem('That video is over 200 MB; videos are kept up to 200 MB.'); return; }
              void uploadFile(f, { kind: 'video' }).then((up) => {
                if (!up.ok) { setProblem(`The video was not uploaded: ${up.error}`); return; }
                add({ url: '', caption: caption.trim() === '' ? f.name : caption.trim(), category: chosen(), platform: 'Upload', fileId: up.file.id });
              });
            }}
          />
        </label>
      </div>
      {problem === null ? null : <p className="prj__note" role="alert" data-testid="inspiration-problem">{problem}</p>}

      <div className="know__bar">
        <div className="know__chips" role="group" aria-label="Sites">
          {(['All', ...PLATFORMS] as const).map((p) => (
            <button key={p} type="button" className={`know__chip${platform === p ? ' is-on' : ''}`} aria-pressed={platform === p} onClick={() => setPlatform(p)} data-testid="inspiration-platform" data-platform={p}>
              {p === 'All' ? 'All' : PLATFORM_LABEL[p]}
            </button>
          ))}
        </div>
        <input className="phx__input insp__search" aria-label="Search what is saved" placeholder="Search what is saved…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="inspiration-search" />
      </div>
      <div className="know__chips" role="group" aria-label="Categories">
        {['All', ...categories].map((c) => {
          const n = c === 'All' ? items.length : items.filter((i) => i.category === c).length;
          return (
            <button key={c} type="button" className={`know__chip${filter === c ? ' is-on' : ''}`} aria-pressed={filter === c} onClick={() => setFilter(c)} data-testid="inspiration-filter" data-category={c}>
              {c} <span className="know__chip-n">{n}</span>
            </button>
          );
        })}
      </div>

      {!ready ? null : items.length === 0 ? (
        <p className="prj__empty" data-testid="inspiration-empty">Nothing saved here yet. Paste a link above.</p>
      ) : shown.length === 0 ? <p className="know__hint">Nothing saved matches.</p> : (
        <ul className="know__grid know__grid--media">
          {shown.map((i) => {
            const yt = i.platform === 'YouTube' ? youTubeId(i.url) : null;
            return (
              <li key={i.id} className="know__media" data-testid="inspiration-item" data-item={i.id} data-platform={i.platform}>
                {i.platform === 'Upload' ? <ServerVideo fileId={i.fileId} title={i.caption} className="know__player" />
                  : yt !== null ? <YouTubeCard id={yt} title={i.caption === '' ? i.url : i.caption} />
                    : (
                      /* preview36's `.in-ph`: the site's sign, large, over its name, on the site's tint. */
                      <span className="know__thumb know__thumb--link insp__site pvi-ph" aria-hidden="true"><b>{PLATFORM_SIGN[i.platform]}</b><small>{PLATFORM_LABEL[i.platform]}</small></span>
                    )}
                <div className="pvi-card__body">
                  <span className="know__badge pvi-pill">{i.platform === 'Upload' ? 'My upload' : `${PLATFORM_SIGN[i.platform]} ${PLATFORM_LABEL[i.platform]}`}</span>
                  <b>{i.caption === '' ? i.url : i.caption}</b>
                  <small>{i.category}</small>
                <div className="know__acts">
                  {i.url === '' ? null : <a className="button button--ghost button--sm" href={i.url} target="_blank" rel="noopener noreferrer">Open link ↗</a>}
                  <button
                    type="button"
                    className="button button--ghost button--sm"
                    onClick={() => { void save(items.filter((x) => x.id !== i.id)); }}
                    data-testid="inspiration-remove"
                  >
                    Remove <span aria-hidden="true">🗑</span>
                  </button>
                </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
