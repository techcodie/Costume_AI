'use client';

/**
 * THE KNOWLEDGE BASE (preview36 layer 29 `knKB`): folders of articles the
 * designer writes — how a fitting day runs, what to ask a tailor, a checklist
 * for a bridal look — searched by word and filtered by letter.
 *
 * Saved for the team (`lib/use-knowledge.ts`). Where you are is in the
 * address — `?folder=<id>` and `&article=<id>` — so a reload or a sent link
 * opens the same folder or article, by its id.
 *
 * The folder list reads as preview36's `knKB`: the search bar, "Your
 * collection" with its counts and "＋ New folder", the letters, then a card
 * per folder with the folder's sign, its name, category and articles.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { EMPTY_BASE, KNOWLEDGE_COLLECTIONS, letterOf, type KnowledgeArticle, type KnowledgeBaseDoc } from '../lib/knowledge';
import { newId } from '../lib/new-id';
import { useKnowledge } from '../lib/use-knowledge';
import { KnowledgeImports } from './KnowledgeImports';
import { RecordNote } from './RecordNote';

const BASE = '/designer/articles';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function dayOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The article's tags, each once (they key the chips, so a tag typed twice is shown once). */
function tagsOf(a: KnowledgeArticle): string[] {
  return [...new Set(a.tags.split(',').map((t) => t.trim()).filter((t) => t !== ''))];
}

export function KnowledgeBase({ orgId, folderId, articleId }: {
  orgId: string;
  folderId: string | null;
  articleId: string | null;
}): React.ReactElement {
  const { state, value: doc, save, error, reload } = useKnowledge<KnowledgeBaseDoc>(KNOWLEDGE_COLLECTIONS.base, EMPTY_BASE);
  const write = (next: KnowledgeBaseDoc): void => { void save(next); };
  const note = (
    <>
      <RecordNote state={state} what="Your folders and articles" />
      {error === null ? null : <p className="prj__note" role="alert" data-testid="kb-save-error">Not saved: {error}</p>}
      <KnowledgeImports orgId={orgId} collection={KNOWLEDGE_COLLECTIONS.base} onMoved={reload} />
    </>
  );
  if (state === 'loading') return <div className="know" data-testid="kb"><p className="know__hint" aria-live="polite">Reading the knowledge base…</p></div>;
  if (state === 'unavailable') return <div className="know" data-testid="kb">{note}</div>;

  const folder = folderId === null ? undefined : doc.folders.find((f) => f.id === folderId);
  if (folderId !== null && folder === undefined) {
    return (
      <div className="know" data-testid="kb">
        {note}
        <p className="prj__note" data-testid="kb-missing">This folder is not in the knowledge base. <Link href={BASE}>Every folder</Link></p>
      </div>
    );
  }
  if (folder !== undefined && articleId !== null) {
    const article = doc.articles.find((a) => a.id === articleId && a.folderId === folder.id);
    return (
      <div className="know" data-testid="kb">
        {note}
        <nav className="know__crumbs" aria-label="Where you are">
          <Link href={BASE}>Knowledge base</Link> › <Link href={`${BASE}?folder=${folder.id}`}>{folder.name}</Link>
          {article === undefined ? null : <> › <b>{article.title}</b></>}
        </nav>
        {article === undefined ? (
          <p className="prj__note" data-testid="kb-missing">This article is not in this folder.</p>
        ) : (
          <ArticleView key={article.id} article={article} doc={doc} write={write} />
        )}
      </div>
    );
  }
  if (folder !== undefined) {
    return (
      <div className="know" data-testid="kb">
        {note}
        <nav className="know__crumbs" aria-label="Where you are"><Link href={BASE}>Knowledge base</Link> › <b>{folder.name}</b></nav>
        <FolderView key={folder.id} folderId={folder.id} doc={doc} write={write} />
      </div>
    );
  }
  return <div className="know" data-testid="kb">{note}<FolderList doc={doc} write={write} /></div>;
}

function FolderList({ doc, write }: { doc: KnowledgeBaseDoc; write: (next: KnowledgeBaseDoc) => void }): React.ReactElement {
  const [q, setQ] = useState('');
  const [letter, setLetter] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [error, setError] = useState<string | null>(null);
  const needle = q.trim().toLowerCase();
  const hits = needle === '' ? [] : doc.articles.filter((a) => `${a.title} ${a.body} ${a.tags}`.toLowerCase().includes(needle));
  const shown = doc.folders
    .filter((f) => letter === '' || letterOf(f.name) === letter)
    .filter((f) => needle === '' || f.name.toLowerCase().includes(needle) || hits.some((a) => a.folderId === f.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const have = new Set(doc.folders.map((f) => letterOf(f.name)));
  return (
    <>
      <label className="pvr-kn__search">
        <span aria-hidden="true">🔍</span>
        <input aria-label="Search the knowledge base" placeholder="Search the knowledge base: shirt pattern, DTF, chikankari, AQL…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="kb-search" />
      </label>
      <div className="pvr-kn__sub">
        <div>
          <h3>Your collection</h3>
          <small data-testid="kb-counts">{doc.folders.length} folder{doc.folders.length === 1 ? '' : 's'} · {doc.articles.length} article{doc.articles.length === 1 ? '' : 's'}</small>
        </div>
        <button type="button" className="button button--primary button--sm" onClick={() => setAdding(!adding)} data-testid="kb-new-folder">＋ New folder</button>
      </div>
      {adding ? (
        <div className="know__form" data-testid="kb-folder-form">
          <input className="phx__input" aria-label="Folder name" placeholder="Folder name, e.g. Period costume" value={name} onChange={(e) => setName(e.target.value)} data-testid="kb-folder-name" />
          <input className="phx__input" aria-label="Category" placeholder="Category, e.g. Craft" value={category} onChange={(e) => setCategory(e.target.value)} data-testid="kb-folder-category" />
          <button
            type="button"
            className="button button--primary button--sm"
            onClick={() => {
              if (name.trim() === '') { setError('Name the folder.'); return; }
              write({ ...doc, folders: [...doc.folders, { id: newId(), name: name.trim(), category: category.trim(), updatedAt: new Date().toISOString() }] });
              setName(''); setCategory(''); setAdding(false); setError(null);
            }}
            data-testid="kb-folder-create"
          >
            Create folder
          </button>
          {error === null ? null : <p className="prj__note" role="alert">{error}</p>}
        </div>
      ) : null}
      <div className="know__letters pvr-kn__az" role="group" aria-label="Filter by first letter">
        <button type="button" className={`know__letter${letter === '' ? ' is-on' : ''}`} aria-pressed={letter === ''} onClick={() => setLetter('')}>All</button>
        {LETTERS.map((l) => (
          <button key={l} type="button" className={`know__letter${letter === l ? ' is-on' : ''}`} aria-pressed={letter === l} disabled={!have.has(l)} onClick={() => setLetter(l)}>{l}</button>
        ))}
      </div>
      {doc.folders.length === 0 ? (
        <p className="prj__empty" data-testid="kb-empty">No folders yet. Start one for a craft, a process or a kind of production, and write down how things are done.</p>
      ) : shown.length === 0 ? <p className="know__hint">No folder matches.</p> : (
        <ul className="know__grid pvr-kn__grid">
          {shown.map((f) => {
            const n = doc.articles.filter((a) => a.folderId === f.id).length;
            return (
              <li key={f.id}>
                <Link className="know__card pvr-kn__fold" href={`${BASE}?folder=${f.id}`} data-testid="kb-folder" data-folder={f.id}>
                  <span className="pvr-kn__fi" aria-hidden="true">🗂</span>
                  <b>{f.name}</b>
                  {f.category === '' ? null : <small>{f.category}</small>}
                  <small>{n} article{n === 1 ? '' : 's'} · updated {dayOf(f.updatedAt)}</small>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {hits.length === 0 ? null : (
        <section aria-label="Matching articles" data-testid="kb-hits">
          <h3 className="know__h">Matching articles</h3>
          <ul className="know__grid">
            {hits.map((a) => {
              const f = doc.folders.find((x) => x.id === a.folderId);
              return (
                <li key={a.id}>
                  <Link className="know__card" href={`${BASE}?folder=${a.folderId}&article=${a.id}`} data-testid="kb-hit" data-article={a.id}>
                    <small>{f?.name ?? 'A folder no longer here'}</small>
                    <b>{a.title}</b>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

function FolderView({ folderId, doc, write }: { folderId: string; doc: KnowledgeBaseDoc; write: (next: KnowledgeBaseDoc) => void }): React.ReactElement {
  const router = useRouter();
  const folder = doc.folders.find((f) => f.id === folderId);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  if (folder === undefined) return <p className="prj__note">This folder is not in the knowledge base.</p>;
  const articles = doc.articles.filter((a) => a.folderId === folder.id);
  const setFolder = (patch: Partial<typeof folder>): void => {
    write({ ...doc, folders: doc.folders.map((f) => (f.id === folder.id ? { ...f, ...patch, updatedAt: new Date().toISOString() } : f)) });
  };
  return (
    <section className="know__panel" aria-label={folder.name}>
      <div className="know__fhead">
        <input className="phx__input know__title-input" aria-label="Folder name" value={folder.name} onChange={(e) => setFolder({ name: e.target.value })} data-testid="kb-folder-rename" />
        <input className="phx__input" aria-label="Category" placeholder="Category" value={folder.category} onChange={(e) => setFolder({ category: e.target.value })} />
        <button type="button" className="button button--primary button--sm" onClick={() => setAdding(!adding)} data-testid="kb-new-article">+ New article</button>
        {confirming ? (
          <>
            <button
              type="button"
              className="button button--ghost button--sm"
              onClick={() => {
                write({ folders: doc.folders.filter((f) => f.id !== folder.id), articles: doc.articles.filter((a) => a.folderId !== folder.id) });
                router.push(BASE);
              }}
              data-testid="kb-folder-delete-confirm"
            >
              Delete the folder and its {articles.length} article{articles.length === 1 ? '' : 's'}
            </button>
            <button type="button" className="button button--ghost button--sm" onClick={() => setConfirming(false)}>Keep it</button>
          </>
        ) : (
          <button type="button" className="button button--ghost button--sm" onClick={() => setConfirming(true)} data-testid="kb-folder-delete">Delete folder</button>
        )}
      </div>
      {adding ? (
        <div className="know__form know__form--article" data-testid="kb-article-form">
          <input className="phx__input" aria-label="Title" placeholder="How we…" value={title} onChange={(e) => setTitle(e.target.value)} data-testid="kb-article-title" />
          <textarea className="phx__input know__body-input" aria-label="Write it up" placeholder="Write it up" value={body} onChange={(e) => setBody(e.target.value)} data-testid="kb-article-body" />
          <input className="phx__input" aria-label="Tags, separated by commas" placeholder="Tags, separated by commas" value={tags} onChange={(e) => setTags(e.target.value)} data-testid="kb-article-tags" />
          <button
            type="button"
            className="button button--primary button--sm"
            onClick={() => {
              if (title.trim() === '') { setError('Give the article a title.'); return; }
              const at = new Date().toISOString();
              write({
                folders: doc.folders.map((f) => (f.id === folder.id ? { ...f, updatedAt: at } : f)),
                articles: [...doc.articles, { id: newId(), folderId: folder.id, title: title.trim(), body, tags, updatedAt: at }],
              });
              setTitle(''); setBody(''); setTags(''); setAdding(false); setError(null);
            }}
            data-testid="kb-article-save"
          >
            Save article
          </button>
          {error === null ? null : <p className="prj__note" role="alert">{error}</p>}
        </div>
      ) : null}
      {articles.length === 0 ? <p className="know__hint" data-testid="kb-folder-empty">No articles in this folder yet.</p> : (
        <ul className="know__grid">
          {articles.map((a) => (
            <li key={a.id}>
              <Link className="know__card" href={`${BASE}?folder=${folder.id}&article=${a.id}`} data-testid="kb-article" data-article={a.id}>
                <b>{a.title}</b>
                <small>{a.body.length > 90 ? `${a.body.slice(0, 90)}…` : a.body}</small>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ArticleView({ article, doc, write }: { article: KnowledgeArticle; doc: KnowledgeBaseDoc; write: (next: KnowledgeBaseDoc) => void }): React.ReactElement {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: article.title, tags: article.tags, body: article.body });
  const [confirming, setConfirming] = useState(false);
  if (editing) {
    return (
      <section className="know__panel know__read" aria-label="Editing the article" data-testid="kb-article-edit">
        <input className="phx__input know__title-input" aria-label="Title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} data-testid="kb-edit-title" />
        <input className="phx__input" aria-label="Tags, separated by commas" value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} />
        <textarea className="phx__input know__body-input" aria-label="The article" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} data-testid="kb-edit-body" />
        <div className="know__acts">
          <button
            type="button"
            className="button button--primary button--sm"
            disabled={draft.title.trim() === ''}
            onClick={() => {
              const at = new Date().toISOString();
              write({
                folders: doc.folders.map((f) => (f.id === article.folderId ? { ...f, updatedAt: at } : f)),
                articles: doc.articles.map((a) => (a.id === article.id ? { ...a, title: draft.title.trim(), tags: draft.tags, body: draft.body, updatedAt: at } : a)),
              });
              setEditing(false);
            }}
            data-testid="kb-edit-save"
          >
            Save
          </button>
          <button type="button" className="button button--ghost button--sm" onClick={() => { setDraft({ title: article.title, tags: article.tags, body: article.body }); setEditing(false); }}>Cancel</button>
        </div>
      </section>
    );
  }
  return (
    <article className="know__panel know__read" data-testid="kb-article-read" data-article={article.id}>
      <h2 className="know__article-title">{article.title}</h2>
      {tagsOf(article).length === 0 ? null : (
        <ul className="know__tags">{tagsOf(article).map((t) => <li key={t}>{t}</li>)}</ul>
      )}
      <div className="know__text" data-testid="kb-article-body-text">{article.body}</div>
      <p className="know__hint">Updated {dayOf(article.updatedAt)}</p>
      <div className="know__acts">
        <button type="button" className="button button--ghost button--sm" onClick={() => setEditing(true)} data-testid="kb-edit">Edit</button>
        {confirming ? (
          <>
            <button
              type="button"
              className="button button--ghost button--sm"
              onClick={() => {
                write({ ...doc, articles: doc.articles.filter((a) => a.id !== article.id) });
                router.push(`${BASE}?folder=${article.folderId}`);
              }}
              data-testid="kb-delete-confirm"
            >
              Delete this article
            </button>
            <button type="button" className="button button--ghost button--sm" onClick={() => setConfirming(false)}>Keep it</button>
          </>
        ) : (
          <button type="button" className="button button--ghost button--sm" onClick={() => setConfirming(true)} data-testid="kb-delete">Delete article</button>
        )}
      </div>
    </article>
  );
}
