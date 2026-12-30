'use client';

/**
 * INSIGHTS FROM THE FIELD, as the teacher's prototype draws Articles: the team's articles as cards by topic, with
 * search, a reader and a saved list. Saved is kept in this browser, and the screen says so. A person's own articles
 * are the knowledge base under this.
 */
import { useEffect, useState } from 'react';

import { FIELD_ARTICLES, TOPICS, TOPIC_ART, TOPIC_BODY, TOPIC_COLOR, type FieldArticle, type Topic } from '../lib/field-articles';

const KEY = 'fld-saved';

function Cover({ topic }: { topic: Topic }): React.ReactElement {
  /* The drawing is one of this app's own constants (lib/field-articles.ts), never a person's text. */
  return <span className="fld-cv"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: TOPIC_ART[topic] }} /></span>;
}

export function FieldArticles(): React.ReactElement {
  const [tab, setTab] = useState<'all' | 'saved'>('all');
  const [topic, setTopic] = useState<Topic | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [saved, setSaved] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    try { const s: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]'); if (Array.isArray(s)) setSaved(new Set(s.filter((x): x is number => typeof x === 'number'))); } catch { /* nothing saved here yet */ }
  }, []);
  const toggle = (n: number): void => setSaved((old) => {
    const next = new Set(old);
    if (!next.delete(n)) next.add(n);
    try { window.localStorage.setItem(KEY, JSON.stringify([...next])); } catch { /* kept for this visit only */ }
    return next;
  });

  const term = q.trim().toLowerCase();
  const list = FIELD_ARTICLES.filter((a) => (tab === 'all' || saved.has(a.n)) && (topic === null || a.topic === topic) && (term === '' || `${a.title} ${a.summary} ${a.topic}`.toLowerCase().includes(term)));
  const reading: FieldArticle | undefined = FIELD_ARTICLES.find((a) => a.n === open);
  const color = (t: Topic): React.CSSProperties => ({ ['--c' as string]: TOPIC_COLOR[t] });

  if (reading !== undefined) {
    return (
      <article className="fld fld-rd" style={color(reading.topic)} data-testid="fld-reader">
        <button type="button" className="fld-b" onClick={() => setOpen(null)}>← Articles</button>
        <span className="fld-tag">{reading.topic}</span>
        <h2>{reading.title}</h2>
        <div className="fld-by">BY COSTUME AI TEAM · {reading.minutes} MIN · {reading.date.toUpperCase()}</div>
        {TOPIC_BODY[reading.topic].map((p) => <p key={p}>{p}</p>)}
        <button type="button" className={`fld-b${saved.has(reading.n) ? ' fld-on' : ''}`} aria-pressed={saved.has(reading.n)} onClick={() => toggle(reading.n)} data-testid="fld-save">{saved.has(reading.n) ? 'Saved on this device' : 'Save it'}</button>
      </article>
    );
  }
  return (
    <section className="fld" data-testid="fld">
      <h2>Insights from the field</h2>
      <p>Practical articles on costume, research and teamwork by the Costume AI team. Keep your own below.</p>
      <div className="fld-row">
        <button type="button" className={`fld-b${tab === 'all' ? ' fld-on' : ''}`} aria-pressed={tab === 'all'} onClick={() => setTab('all')}>From Costume AI <em>{FIELD_ARTICLES.length}</em></button>
        <button type="button" className={`fld-b${tab === 'saved' ? ' fld-on' : ''}`} aria-pressed={tab === 'saved'} onClick={() => setTab('saved')} data-testid="fld-tab-saved">Saved <em>{saved.size}</em></button>
        <input aria-label="Search the team's articles" placeholder="Search articles…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="fld-search" />
      </div>
      <div className="fld-row">
        <button type="button" className={`fld-b${topic === null ? ' fld-on' : ''}`} onClick={() => setTopic(null)}>All topics</button>
        {TOPICS.map((t) => <button key={t} type="button" className={`fld-b${topic === t ? ' fld-on' : ''}`} onClick={() => setTopic(t)}>{t}</button>)}
      </div>
      {list.length === 0 ? <p data-testid="fld-none">{tab === 'saved' && saved.size === 0 ? 'Nothing saved yet. Open an article and choose Save it.' : 'No articles match.'}</p> : (
        <div className="fld-g">
          {list.map((a) => (
            <button key={a.n} type="button" className="fld-c" style={color(a.topic)} onClick={() => setOpen(a.n)} data-testid="fld-card" data-article={a.n}>
              <Cover topic={a.topic} />
              <span className="fld-n">.{String(a.n).padStart(2, '0')}</span>
              <b>{a.title}</b>
              <span className="fld-by">BY COSTUME AI TEAM · {a.topic.toUpperCase()}</span>
              <span className="fld-s">{a.summary}</span>
              <span className="fld-by">{a.minutes} min · {a.date}{saved.has(a.n) ? ' · Saved' : ''}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
