'use client';

/**
 * THE LIBRARY (preview36 layer 36, `renderLib`): everything a designer saves,
 * as folders, each opening the page that holds it.
 *
 * A folder whose items are saved for the team shows the count the API read,
 * or says it could not be read (the knowledge folders joined them in Update
 * 5, Prompt 4). A folder still kept in this browser counts what this browser
 * keeps, and carries the Preview tag. The design's "Training videos"
 * folder is not here: its videos and their lengths were placeholders, and the
 * real ones are the business's to supply (D19). The design's "Generated
 * images" is "Image briefs": generating is not connected (D13), and the
 * briefs are what the Image workspace keeps. Transcripts are one folder here
 * however many folders they are filed in; their page shows those.
 */
import Link from 'next/link';

import { IMAGE_BRIEFS, type ImageBrief } from '../lib/image-briefs';
import { EMPTY_TRANSCRIPTION, TRANSCRIPTION, type TranscriptionDoc } from '../lib/transcripts';
import {
  EMPTY_BASE, EMPTY_GLOSSARY, EMPTY_VIDEOS, KNOWLEDGE_COLLECTIONS,
  type GlossaryDoc, type InspirationItem, type KnowledgeBaseDoc, type Reference, type VideosDoc,
} from '../lib/knowledge';
import { orgKey } from '../lib/preview-store';
import { useKnowledge } from '../lib/use-knowledge';
import { usePreviewDoc, type PreviewState } from '../lib/use-preview-doc';

/** What the server read for the folders the team's tables hold: a count, or null when it could not be read. */
export interface SavedCounts { links: number | null; shops: number | null; brands: number | null; closet: number | null; notes: number | null }

interface Folder { key: string; name: string; href: string; what: [one: string, many: string]; count: number | null; kept: boolean; state?: PreviewState }

export function LibraryFolders({ orgId, counts }: { orgId: string; counts: SavedCounts }): React.ReactElement {
  const base = useKnowledge<KnowledgeBaseDoc>(KNOWLEDGE_COLLECTIONS.base, EMPTY_BASE);
  const glossary = useKnowledge<GlossaryDoc>(KNOWLEDGE_COLLECTIONS.glossary, EMPTY_GLOSSARY);
  const videos = useKnowledge<VideosDoc>(KNOWLEDGE_COLLECTIONS.videos, EMPTY_VIDEOS);
  const refs = useKnowledge<Reference[]>(KNOWLEDGE_COLLECTIONS.references, []);
  const inspiration = useKnowledge<InspirationItem[]>(KNOWLEDGE_COLLECTIONS.inspiration, []);
  const briefs = usePreviewDoc<ImageBrief[]>(orgKey(orgId, IMAGE_BRIEFS), []);
  const transcription = usePreviewDoc<TranscriptionDoc>(orgKey(orgId, TRANSCRIPTION), EMPTY_TRANSCRIPTION);

  const folders: Folder[] = [
    { key: 'knowledge-base', name: 'Knowledge base', href: '/designer/articles', what: ['article', 'articles'], count: base.value.articles.length, kept: false, state: base.state },
    { key: 'saved-links', name: 'Saved links', href: '/designer/articles?tab=links', what: ['link', 'links'], count: counts.links, kept: false },
    { key: 'inspiration', name: 'Inspiration board', href: '/content?tab=inspiration', what: ['saved item', 'saved items'], count: inspiration.value.length, kept: false, state: inspiration.state },
    { key: 'videos', name: 'Videos', href: '/designer/articles?tab=videos', what: ['video', 'videos'], count: videos.value.videos.length, kept: false, state: videos.state },
    { key: 'references', name: 'References', href: '/designer/articles?tab=refs', what: ['picture', 'pictures'], count: refs.value.length, kept: false, state: refs.state },
    { key: 'glossary', name: 'Your glossary terms', href: '/designer/articles?tab=glossary', what: ['term', 'terms'], count: glossary.value.own.length, kept: false, state: glossary.state },
    { key: 'image-briefs', name: 'Image briefs', href: '/image-workspace', what: ['brief', 'briefs'], count: briefs.value.length, kept: true, state: briefs.state },
    { key: 'transcripts', name: 'Transcripts', href: '/transcription?tab=transcripts', what: ['transcript', 'transcripts'], count: transcription.value.transcripts.length, kept: true, state: transcription.state },
    { key: 'research-notes', name: 'Research notes', href: '/designer/research', what: ['note', 'notes'], count: counts.notes, kept: false },
    { key: 'shops', name: 'E-commerce bookmarks', href: '/designer/shops', what: ['bookmark', 'bookmarks'], count: counts.shops, kept: false },
    { key: 'brands', name: 'Favourite brands', href: '/designer/brands', what: ['brand', 'brands'], count: counts.brands, kept: false },
    { key: 'closet', name: 'Closet', href: '/designer/closet', what: ['piece', 'pieces'], count: counts.closet, kept: false },
  ];

  return (
    <ul className="lib__folders" data-testid="library">
      {folders.map((f) => (
        <li key={f.key}>
          <Link className="lib__folder" href={f.href} data-testid="library-folder" data-folder={f.key}>
            <span className="lib__icon" aria-hidden="true" />
            <b>{f.name}</b>
            <small data-testid="library-folder-count">{countLine(f)}</small>
            {f.kept ? <span className="pvw__tag">Preview</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function countLine(f: Folder): string {
  if (f.state === 'loading') return f.kept ? 'Reading this browser…' : 'Reading…';
  if (f.kept && f.state === 'unavailable') return 'This browser could not read it';
  if (f.count === null || f.state === 'unavailable') return 'Could not be read';
  return `${f.count} ${f.count === 1 ? f.what[0] : f.what[1]}${f.kept ? ', kept in this browser' : ''}`;
}
