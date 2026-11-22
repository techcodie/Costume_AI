'use client';

/**
 * THE KNOWLEDGE BASE, FILTERED TO ONE PLACE'S RESEARCH (Update 5, Prompt
 * 13a) — where "Research · N" on a production's profile and on a page's
 * guide band leads: every saved piece of research tagged to that production
 * or page, newest first, each opening in its own folder.
 *
 * Read from the tags themselves (`GET /v1/research/tagged`), so the list is
 * exactly what the count counted. A failed read says so; it is never shown as
 * "nothing tagged".
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { Place } from '../lib/research-tags';

interface TaggedArticle { id: string; folderId: string; title: string; savedAt: string }

type Read =
  | { state: 'loading' }
  | { state: 'failed'; why: string }
  | { state: 'ok'; label: string; articles: TaggedArticle[] };

export function ResearchTagged({ place }: { place: Place }): React.ReactElement {
  const [read, setRead] = useState<Read>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const r = await fetch(`/api/research/tagged?kind=${place.kind}&ref=${encodeURIComponent(place.ref)}`, { cache: 'no-store' });
        const body = await r.json().catch(() => null) as { error?: string; label?: string; articles?: TaggedArticle[] } | null;
        if (!live) return;
        if (!r.ok || !Array.isArray(body?.articles)) {
          setRead({ state: 'failed', why: r.status === 404 ? (body?.error ?? 'There is no such place.') : 'The research tagged here could not be read. Reload to try again.' });
          return;
        }
        setRead({ state: 'ok', label: body.label ?? place.ref, articles: body.articles });
      } catch {
        if (live) setRead({ state: 'failed', why: 'The research tagged here could not be read. Reload to try again.' });
      }
    })();
    return () => { live = false; };
  }, [place.kind, place.ref]);

  if (read.state === 'loading') return <p className="know__hint" aria-live="polite">Reading the research tagged here…</p>;
  if (read.state === 'failed') return <p className="prj__note" role="alert" data-testid="kb-research-unread">{read.why}</p>;
  return (
    <section className="know" aria-label={`Research tagged to ${read.label}`} data-testid="kb-research" data-place={`${place.kind}:${place.ref}`}>
      <nav className="know__crumbs" aria-label="Where you are">
        <Link href="/designer/articles">Knowledge base</Link> › <b>Research tagged to {read.label}</b>
      </nav>
      {read.articles.length === 0 ? (
        <p className="prj__empty" data-testid="kb-research-none">
          No research is tagged to {read.label} yet. Ask in Costume AI Research at the top of any page, then Save &amp; tag it here.
        </p>
      ) : (
        <ul className="know__list" data-testid="kb-research-list">
          {read.articles.map((a) => (
            <li key={a.id} data-testid="kb-research-article" data-article={a.id}>
              <Link href={`/designer/articles?folder=${encodeURIComponent(a.folderId)}&article=${encodeURIComponent(a.id)}`}>{a.title}</Link>
              <small> · saved {new Date(a.savedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
