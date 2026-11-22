'use client';

/**
 * THE LIBRARY (preview36 layer 36, `renderLib`): everything a designer saves,
 * as folders, each opening the page that holds it.
 *
 * Every folder's items are saved for the team (the knowledge folders since
 * Update 5, Prompt 4; image briefs and transcripts since Prompt 5): each shows
 * the count the API read, or says it could not be read. "Training videos" comes
 * first, as in the design: the platform's published walkthroughs (Update 5,
 * Prompt 12), counted by the server, opening the training pane in place. "Image briefs" are what the
 * Image workspace keeps, and the design's "Generated images" are the pictures
 * drawn from them (Update 5, Prompt 10c), counted by the server. Transcripts
 * are one folder here however many folders they are filed in; their page
 * shows those.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { IMAGE_BRIEFS, type ImageBrief } from '../lib/image-briefs';
import { EMPTY_TRANSCRIPTION, TRANSCRIPTION, type TranscriptionDoc } from '../lib/transcripts';
import {
  EMPTY_BASE, EMPTY_GLOSSARY, EMPTY_VIDEOS, KNOWLEDGE_COLLECTIONS,
  type GlossaryDoc, type InspirationItem, type KnowledgeBaseDoc, type Reference, type VideosDoc,
} from '../lib/knowledge';
import { useKeptCollection } from '../lib/use-kept-collection';
import { useKnowledge } from '../lib/use-knowledge';
import { openTraining } from '../lib/care';
import type { PreviewState } from '../lib/use-preview-doc';

/** What the server read for the folders the team's tables hold: a count, or null when it could not be read. */
export interface SavedCounts { links: number | null; shops: number | null; brands: number | null; closet: number | null; notes: number | null }

interface Folder {
  key: string; name: string; href: string; what: [one: string, many: string]; count: number | null; state?: PreviewState;
  /** Opens in place instead of going to a page: the training videos (Update 5, Prompt 12). */
  onOpen?: () => void;
}

export function LibraryFolders({ orgId, counts }: { orgId: string; counts: SavedCounts }): React.ReactElement {
  const base = useKnowledge<KnowledgeBaseDoc>(KNOWLEDGE_COLLECTIONS.base, EMPTY_BASE);
  const glossary = useKnowledge<GlossaryDoc>(KNOWLEDGE_COLLECTIONS.glossary, EMPTY_GLOSSARY);
  const videos = useKnowledge<VideosDoc>(KNOWLEDGE_COLLECTIONS.videos, EMPTY_VIDEOS);
  const refs = useKnowledge<Reference[]>(KNOWLEDGE_COLLECTIONS.references, []);
  const inspiration = useKnowledge<InspirationItem[]>(KNOWLEDGE_COLLECTIONS.inspiration, []);
  const briefs = useKeptCollection<ImageBrief[]>(IMAGE_BRIEFS, null, []);
  const transcription = useKeptCollection<TranscriptionDoc>(TRANSCRIPTION, null, EMPTY_TRANSCRIPTION);
  const [generated, setGenerated] = useState<{ state: PreviewState; count: number | null }>({ state: 'loading', count: null });
  const [training, setTraining] = useState<{ state: PreviewState; count: number | null }>({ state: 'loading', count: null });
  useEffect(() => {
    let live = true;
    void fetch('/api/care/training-videos', { cache: 'no-store' })
      .then(async (r) => (r.ok ? ((await r.json() as { videos?: unknown[] }).videos ?? null) : null))
      .catch(() => null)
      .then((videos) => { if (live) setTraining(videos === null ? { state: 'unavailable', count: null } : { state: 'ready', count: videos.length }); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    void fetch('/api/image-generations', { cache: 'no-store' })
      .then(async (r) => (r.ok ? (await r.json() as { total: number }).total : null))
      .catch(() => null)
      .then((total) => { if (live) setGenerated(total === null ? { state: 'unavailable', count: null } : { state: 'ready', count: total }); });
    return () => { live = false; };
  }, []);

  const folders: Folder[] = [
    { key: 'training-videos', name: 'Training videos', href: '/care', what: ['video', 'videos'], count: training.count, state: training.state, onOpen: openTraining },
    { key: 'knowledge-base', name: 'Knowledge base', href: '/designer/articles', what: ['article', 'articles'], count: base.value.articles.length, state: base.state },
    { key: 'saved-links', name: 'Saved links', href: '/designer/articles?tab=links', what: ['link', 'links'], count: counts.links },
    { key: 'inspiration', name: 'Inspiration board', href: '/content?tab=inspiration', what: ['saved item', 'saved items'], count: inspiration.value.length, state: inspiration.state },
    { key: 'videos', name: 'Videos', href: '/designer/articles?tab=videos', what: ['video', 'videos'], count: videos.value.videos.length, state: videos.state },
    { key: 'references', name: 'References', href: '/designer/articles?tab=refs', what: ['picture', 'pictures'], count: refs.value.length, state: refs.state },
    { key: 'glossary', name: 'Your glossary terms', href: '/designer/articles?tab=glossary', what: ['term', 'terms'], count: glossary.value.own.length, state: glossary.state },
    { key: 'image-briefs', name: 'Image briefs', href: '/image-workspace', what: ['brief', 'briefs'], count: briefs.value.length, state: briefs.state },
    { key: 'generated-images', name: 'Generated images', href: '/image-workspace#generated', what: ['picture', 'pictures'], count: generated.count, state: generated.state },
    { key: 'transcripts', name: 'Transcripts', href: '/transcription?tab=transcripts', what: ['transcript', 'transcripts'], count: transcription.value.transcripts.length, state: transcription.state },
    { key: 'research-notes', name: 'Research notes', href: '/designer/research', what: ['note', 'notes'], count: counts.notes },
    { key: 'shops', name: 'E-commerce bookmarks', href: '/designer/shops', what: ['bookmark', 'bookmarks'], count: counts.shops },
    { key: 'brands', name: 'Favourite brands', href: '/designer/brands', what: ['brand', 'brands'], count: counts.brands },
    { key: 'closet', name: 'Closet', href: '/designer/closet', what: ['piece', 'pieces'], count: counts.closet },
  ];

  return (
    <ul className="lib__folders" data-testid="library">
      {folders.map((f) => (
        <li key={f.key}>
          {f.onOpen === undefined ? (
            <Link className="lib__folder" href={f.href} data-testid="library-folder" data-folder={f.key}>
              <span className="lib__icon" aria-hidden="true" />
              <b>{f.name}</b>
              <small data-testid="library-folder-count">{countLine(f)}</small>
            </Link>
          ) : (
            <button type="button" className="lib__folder lib__folder--open" onClick={f.onOpen} data-testid="library-folder" data-folder={f.key}>
              <span className="lib__icon" aria-hidden="true" />
              <b>{f.name}</b>
              <small data-testid="library-folder-count">{countLine(f)}</small>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function countLine(f: Folder): string {
  if (f.state === 'loading') return 'Reading…';
  if (f.count === null || f.state === 'unavailable') return 'Could not be read';
  return `${f.count} ${f.count === 1 ? f.what[0] : f.what[1]}`;
}
