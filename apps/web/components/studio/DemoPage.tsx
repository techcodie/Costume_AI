'use client';

/**
 * A WEBSITE'S DEMO PAGE (0248; the client's assistant v2, tabs 13 and 15): what "Book a demo" opens, from the chat's
 * team-or-demo prompt or its own button. Costume AI's is /demo; another website's is this app's /embed/<siteId>/demo,
 * so a website builds nothing for it.
 *
 * The admin's heading and introduction, a short form (name, an email or a WhatsApp number, one of the admin's time
 * slots — or, with none set, the visitor's own words — what they would like to see, and an optional note), and below
 * it the website's video tutorials as cards the visitor can filter by menu. A request is sent to the API, which keeps
 * it and puts it in the CMS's Leads as a demo request; nothing is sent anywhere else. A YouTube video plays in its
 * privacy-enhanced player; a Vimeo one is a card that opens it on Vimeo (lib/assistant-share.ts videoOf).
 */
import '../../app/assistant-demo.css';

import { useEffect, useId, useMemo, useState } from 'react';

import type { AssistantDemoPage, AssistantDemoRequest } from '../../lib/assistant-contract';
import { durationWords, menuGroup, videoOf } from '../../lib/assistant-share';

const UNREAD = 'The demo page could not be read. Try again in a moment.';
const UNSENT = 'Your request could not be sent. Try again in a moment.';

type Read = { state: 'loading' } | { state: 'ok'; page: AssistantDemoPage } | { state: 'refused'; error: string };

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const errorOf = (body: unknown, status: number, fallback: string): string =>
  (status < 500 && isRecord(body) && typeof body['error'] === 'string' ? body['error'] : fallback);

/** The page as the API sent it, or null when it is not one. */
function pageOf(x: unknown): AssistantDemoPage | null {
  if (!isRecord(x) || typeof x['heading'] !== 'string' || typeof x['intro'] !== 'string' || !Array.isArray(x['slots'])
    || !Array.isArray(x['tutorials']) || !Array.isArray(x['menus']) || !isRecord(x['site']) || typeof x['back'] !== 'string') return null;
  return x as unknown as AssistantDemoPage;
}

export function DemoPage({ siteId }: { siteId: string | null }): React.ReactElement {
  const at = siteId === null ? '/api/assistant/demo' : `/api/sites/${encodeURIComponent(siteId)}/demo`;
  const id = useId();
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const [form, setForm] = useState<AssistantDemoRequest>({ name: '', contact: '', slot: '', interest: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [booked, setBooked] = useState(false);
  const [group, setGroup] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void fetch(at, { cache: 'no-store' })
      .then(async (r) => {
        const body: unknown = await r.json().catch(() => null);
        const page = r.ok ? pageOf(body) : null;
        if (live) setRead(page === null ? { state: 'refused', error: errorOf(body, r.status, UNREAD) } : { state: 'ok', page });
      })
      .catch(() => { if (live) setRead({ state: 'refused', error: UNREAD }); });
    return () => { live = false; };
  }, [at]);

  const page = read.state === 'ok' ? read.page : null;
  /* The filter's groups, in the order the admin put the tutorials; "No menu" last. */
  const groups = useMemo(() => {
    const seen: string[] = [];
    for (const t of page?.tutorials ?? []) { const g = menuGroup(t.menu); if (!seen.includes(g)) seen.push(g); }
    return [...seen.filter((g) => g !== ''), ...(seen.includes('') ? [''] : [])];
  }, [page]);

  if (read.state === 'loading') return <main className="ad-page"><p className="ad-say" data-testid="demo-loading">Reading the demo page…</p></main>;
  if (read.state === 'refused' || page === null) {
    return <main className="ad-page"><p className="ad-say" role="alert" data-testid="demo-refused">{read.state === 'refused' ? read.error : UNREAD}</p></main>;
  }

  const set = <K extends keyof AssistantDemoRequest>(k: K, v: AssistantDemoRequest[K]): void => setForm((f) => ({ ...f, [k]: v }));
  const book = async (): Promise<void> => {
    if (busy) return;
    if (form.name.trim() === '') { setProblem('Type your name.'); return; }
    if (form.contact.trim() === '') { setProblem('Type an email or a WhatsApp number, so the team can reach you.'); return; }
    if (form.slot.trim() === '') { setProblem(page.slots.length > 0 ? 'Pick a time.' : 'Say when would suit you.'); return; }
    setBusy(true);
    setProblem(null);
    try {
      const r = await fetch(at, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form) });
      const body: unknown = await r.json().catch(() => null);
      if (r.ok) setBooked(true); else setProblem(errorOf(body, r.status, UNSENT));
    } catch {
      setProblem(UNSENT);
    } finally {
      setBusy(false);
    }
  };
  /* Back to the chat the visitor came from, when they came from this app; else the website's own address. */
  const back = (e: React.MouseEvent<HTMLAnchorElement>): void => {
    try {
      if (document.referrer !== '' && new URL(document.referrer).origin === window.location.origin && window.history.length > 1) {
        e.preventDefault();
        window.history.back();
      }
    } catch { /* an unreadable referrer: the link's own address */ }
  };
  const shown = page.tutorials.filter((t) => group === null || menuGroup(t.menu) === group);

  return (
    <main className="ad-page" data-testid="demo-page" data-site={page.site.home ? 'home' : 'website'}>
      <div className="ad-wrap">
        <header className="ad-head">
          <a className="ad-back" href={page.back} onClick={back} data-testid="demo-back">← Back to chat</a>
          <small className="ad-site">{page.site.name}</small>
          <h1 data-testid="demo-heading">{page.heading}</h1>
          {page.intro === '' ? null : <p className="ad-intro" data-testid="demo-intro">{page.intro}</p>}
        </header>

        <section className="ad-card" aria-labelledby={`${id}-form`}>
          <h2 id={`${id}-form`}>Book a time with our team</h2>
          {booked ? (
            <p className="ad-done" role="status" data-testid="demo-booked">Thank you, {form.name.trim()}. Your request is with our team, who will be in touch to confirm the time.</p>
          ) : (
            <form className="ad-form" onSubmit={(e) => { e.preventDefault(); void book(); }} data-testid="demo-form" noValidate>
              <label htmlFor={`${id}-name`}>Your name</label>
              <input id={`${id}-name`} value={form.name} maxLength={120} autoComplete="name" onChange={(e) => set('name', e.target.value)} data-testid="demo-name" />
              <label htmlFor={`${id}-contact`}>Email or WhatsApp number</label>
              <input id={`${id}-contact`} value={form.contact} maxLength={254} autoComplete="email" placeholder="you@example.com or +91 98765 43210"
                onChange={(e) => set('contact', e.target.value)} data-testid="demo-contact" />
              <label htmlFor={`${id}-slot`}>When would suit you</label>
              {page.slots.length > 0 ? (
                <select id={`${id}-slot`} value={form.slot} onChange={(e) => set('slot', e.target.value)} data-testid="demo-slot">
                  <option value="">Pick a time</option>
                  {page.slots.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              ) : (
                <input id={`${id}-slot`} value={form.slot} maxLength={80} placeholder="For example: Tuesday afternoon" onChange={(e) => set('slot', e.target.value)} data-testid="demo-slot" />
              )}
              <label htmlFor={`${id}-interest`}>What would you like to see</label>
              <select id={`${id}-interest`} value={form.interest} onChange={(e) => set('interest', e.target.value)} data-testid="demo-interest">
                <option value="">Everything</option>
                {page.menus.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <label htmlFor={`${id}-note`}>Anything we should know <span className="ad-opt">(optional)</span></label>
              <textarea id={`${id}-note`} value={form.note} maxLength={1000} rows={3} onChange={(e) => set('note', e.target.value)} data-testid="demo-note" />
              {problem === null ? null : <p className="ad-bad" role="alert" data-testid="demo-problem">{problem}</p>}
              <button type="submit" className="ad-main" disabled={busy} data-testid="demo-send">{busy ? 'Sending…' : 'Book the demo'}</button>
            </form>
          )}
        </section>

        {page.tutorials.length === 0 ? null : (
          <section className="ad-videos" aria-labelledby={`${id}-videos`} data-testid="demo-tutorials">
            <h2 id={`${id}-videos`}>Video tutorials</h2>
            {groups.length < 2 ? null : (
              <div className="ad-filter" role="group" aria-label="Show tutorials for" data-testid="demo-filter">
                <button type="button" aria-pressed={group === null} onClick={() => setGroup(null)} data-testid="demo-filter-all">All</button>
                {groups.map((g) => (
                  <button key={g === '' ? '-' : g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} data-testid="demo-filter-group" data-group={g}>
                    {g === '' ? 'Other' : g}
                  </button>
                ))}
              </div>
            )}
            <ul className="ad-grid">
              {shown.map((t) => {
                const video = videoOf(t.url);
                const length = durationWords(t.duration);
                return (
                  <li key={t.id} className="ad-video" data-testid="demo-tutorial" data-tutorial={t.id} data-group={menuGroup(t.menu)}>
                    {video?.kind === 'youtube' ? (
                      <div className="ad-frame">
                        <iframe src={video.embed} title={t.title} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
                      </div>
                    ) : video?.kind === 'link' ? (
                      <a className="ad-frame ad-link" href={video.href} target="_blank" rel="noopener noreferrer" data-testid="demo-tutorial-link">Watch on {video.site} ↗</a>
                    ) : null}
                    <h3>{t.title}</h3>
                    <p className="ad-meta">{[length, t.menu].filter((x) => x !== '').join(' · ')}</p>
                    {t.description === '' ? null : <p className="ad-desc">{t.description}</p>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
