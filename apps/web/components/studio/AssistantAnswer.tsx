'use client';

/**
 * WHAT A REPLY ADDS SINCE 0245 — sir's assistant v2, tabs 07 and 13, and his call of 22 December 2026. The chat
 * corner (StudioChat.tsx) draws each reply and hands these the parts that are new:
 *
 *   WrittenAnswer   an answer written by AI from the sources: its paragraphs, each with the sources it names. A long
 *                   one ends with the website's choice — "Keep in chat" / "Get PDF" — or, when the website sends long
 *                   answers as a PDF, shows its first paragraph and the PDF.
 *   ExactMarker     "Exact passages": the website writes answers with AI, and this one is the library's own words.
 *   AnswerTools     under an answer: the buttons the website's admin chose (0248: Send to our team, WhatsApp, Email,
 *                   Copy, each written in its layout, lib/assistant-share.ts), Print, and the PDF where the server can
 *                   print it. "Send to our team" is Customer care for a signed-in member in Costume AI.
 *   PeopleAnswer    "What did someone do?": the counts and the latest ten, read by code from the activity log.
 *
 * lib/assistant-answer.ts holds the words and the checks; nothing here decides what an answer says.
 */
import '../../app/studio-assistant-answer.css';

import { useState } from 'react';

import {
  answerText, PEOPLE_HINT_NOTE, peopleHeadline, peopleOf, peopleText, shareText, teamMessage, WHATSAPP_CHARS,
  type ShownPeople, type ShownWritten,
} from '../../lib/assistant-answer';
import { sourceMark } from '../../lib/assistant-media';
import { isEntityKey, nounFor } from '../../lib/entities';
import { formatDateTime } from '../../lib/sizes';
import type { AssistantShare } from '../../lib/assistant-contract';
import { DEFAULT_SHARE, fillLayout, MAIL_CHARS, mailtoTo, subjectOf, teamWayOf, whatsappTo } from '../../lib/assistant-share';
import type { AssistantSite } from '../../lib/assistant-site';
import type { ShownReply } from '../../lib/useAssistant';
import { EntityChip } from '../EntityChip';

/** Where this corner's PDFs are printed: Costume AI's own, or the website's. */
export function pdfRouteOf(site: AssistantSite | null): string {
  return site === null ? '/api/assistant/pdf' : `/api/sites/${encodeURIComponent(site.publicId)}/pdf`;
}

const PDF_FAILED = 'The PDF could not be made. Try again, or use Print.';

/**
 * The answer's PDF, from the server. `into`: a tab opened by the click that asked, so no blocker stops it; without
 * one (blocked, or asked by voice) the file is downloaded instead. Resolves to the words of a failure, or null.
 */
export async function openAnswerPdf(route: string, pdf: { doc: string; seal: string }, into: Window | null): Promise<string | null> {
  try {
    const r = await fetch(route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ doc: pdf.doc, seal: pdf.seal }) });
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('application/pdf')) {
      into?.close();
      const body: unknown = await r.json().catch(() => null);
      return r.status < 500 && typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string' ? body.error : PDF_FAILED;
    }
    const url = URL.createObjectURL(await r.blob());
    if (into !== null && !into.closed) into.location.href = url;
    else {
      const a = document.createElement('a');
      a.href = url;
      a.download = 'answer.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
    return null;
  } catch {
    into?.close();
    return PDF_FAILED;
  }
}

/** A tab for the PDF, opened while the click still counts as the person's; null when the browser refuses one. */
function tabForPdf(): Window | null {
  try { return window.open('', '_blank'); } catch { return null; }
}

function usePdf(route: string, pdf: { doc: string; seal: string } | null): { open: () => void; busy: boolean; problem: string | null } {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const open = (): void => {
    if (pdf === null || busy) return;
    const tab = tabForPdf();
    setBusy(true);
    setProblem(null);
    void openAnswerPdf(route, pdf, tab).then((p) => { setProblem(p); setBusy(false); });
  };
  return { open, busy, problem };
}

/** An answer written by AI from the sources, paragraph by paragraph, and what the website does with a long one. */
export function WrittenAnswer({ reply, written, onCite, pdfRoute }: {
  reply: ShownReply; written: ShownWritten; onCite: (n: number) => void; pdfRoute: string;
}): React.ReactElement | null {
  const paragraphs = written.paragraphs;
  const [choice, setChoice] = useState<'chat' | 'pdf' | null>(null);
  const [showAll, setShowAll] = useState(false);
  const pdf = usePdf(pdfRoute, written.pdf);
  if (paragraphs === null) return null;
  const asPdf = written.long === 'pdf' && written.pdf !== null && !showAll;
  const shown = asPdf ? paragraphs.slice(0, 1) : paragraphs;
  return (
    <div className="sv-ans-body" data-testid="assistant-written" data-long={written.long ?? ''}>
      {shown.map((p) => (
        <p key={p.id} className="sv-ans-para" data-testid="assistant-paragraph" data-sources={p.sources.join(' ')}>
          {p.text}{' '}
          {p.sources.map((n) => (
            <button key={n} type="button" className="sv-asst-cite" onClick={() => onCite(n)} data-testid="assistant-cite" data-source={n}>{sourceMark(n)}</button>
          ))}
        </p>
      ))}
      {asPdf ? (
        <div className="sv-ans-long" data-testid="assistant-long" data-as="pdf">
          <p>This answer is long, so the full answer is ready as a PDF ({paragraphs.length} paragraphs).</p>
          <div className="sv-ans-row">
            <button type="button" className="sv-ans-main" onClick={pdf.open} disabled={pdf.busy} data-testid="assistant-long-pdf">{pdf.busy ? 'Making the PDF…' : 'Get PDF'}</button>
            <button type="button" onClick={() => setShowAll(true)} data-testid="assistant-long-show">Show it here</button>
          </div>
        </div>
      ) : null}
      {written.long === 'ask' && written.pdf !== null && choice === null ? (
        <div className="sv-ans-long" data-testid="assistant-long" data-as="ask">
          <p>This is a long answer ({reply.sources.length === 1 ? '1 source' : `${reply.sources.length} sources`}). Keep it here, or take it as a PDF?</p>
          <div className="sv-ans-row">
            <button type="button" onClick={() => setChoice('chat')} data-testid="assistant-long-keep">Keep in chat</button>
            <button type="button" className="sv-ans-main" onClick={() => { setChoice('pdf'); pdf.open(); }} disabled={pdf.busy} data-testid="assistant-long-pdf">
              Get PDF
            </button>
          </div>
        </div>
      ) : null}
      {pdf.problem === null ? null : <p className="sv-ans-bad" role="alert" data-testid="assistant-pdf-problem">{pdf.problem}</p>}
    </div>
  );
}

/** The website writes answers with AI, and this one is the library's own words: said, small. */
export function ExactMarker(): React.ReactElement {
  return <p className="sv-ans-mark" data-testid="assistant-exact">Exact passages, quoted word for word from our library.</p>;
}

/* Print: the answer alone, in a frame of its own, so the page around the chat is not printed with it. */
const escape = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

function printAnswer(bot: string, question: string, text: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  const body = text.split('\n').map((line) => (line.trim() === '' ? '<br>' : `<p>${escape(line)}</p>`)).join('');
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>${escape(`${bot} – answer`)}</title>`
    + '<style>body{font:14px/1.55 system-ui,sans-serif;margin:32px;color:#111}h1{font-size:13px;color:#555;margin:0 0 4px}'
    + 'h2{font-size:17px;margin:0 0 16px}p{margin:0 0 8px}</style></head>'
    + `<body><h1>${escape(bot)}</h1><h2>${escape(question)}</h2>${body}</body></html>`;
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  document.body.appendChild(frame);
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;opacity:0;';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

/**
 * Under an answer: the website's share buttons (0248: Send to our team, WhatsApp, Email, Copy, as its admin chose, each
 * written in its layout), then Print and the PDF. "Send to our team" is Customer care for a signed-in member in Costume
 * AI, else the team's email or WhatsApp (lib/assistant-share.ts teamWayOf), and is not drawn when the team has neither.
 */
export function AnswerTools({ reply, bot, question, member, pdfRoute, share = DEFAULT_SHARE, pageLink }: {
  reply: ShownReply; bot: string; question: string;
  /** A signed-in member, in Costume AI's own corner: Customer care is theirs to write to. */
  member: boolean; pdfRoute: string;
  /** 0248: the website's share settings, and the address of the page the person is on ({link}; this page when absent). */
  share?: AssistantShare; pageLink?: string;
}): React.ReactElement | null {
  const [said, setSaid] = useState<string | null>(null);
  const [team, setTeam] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const pdf = usePdf(pdfRoute, reply.written?.pdf ?? null);
  if (reply.kind !== 'answer') return null;
  // 0247: an answer from members-only or staff-only material is not offered for sharing.
  if (reply.restricted === true) return <p className="sv-ans-mark" data-testid="assistant-restricted">This answer uses material that is not for everyone, so it cannot be shared.</p>;
  const text = reply.people === undefined ? shareText(reply, window.location.origin) : reply.text;
  const parts = { title: question, text, link: pageLink ?? window.location.href };
  const teamWay = teamWayOf(share, member);
  const subject = subjectOf(question, bot);
  const sendTeam = (): void => {
    if (team === 'sending' || team === 'sent') return;
    setTeam('sending');
    const m = teamMessage(question, reply.people === undefined ? shareText(reply, window.location.origin) : reply.text, bot);
    void fetch('/api/care/messages', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ subject: m.subject, body: m.body, page: window.location.pathname.slice(0, 300) }),
    }).then((r) => setTeam(r.ok ? 'sent' : 'failed')).catch(() => setTeam('failed'));
  };
  return (
    <div className="sv-ans-tools" role="group" aria-label="Share this answer" data-testid="assistant-tools">
      {share.buttons.map((b) => {
        const mailBody = (): string => fillLayout(share.layout, parts, MAIL_CHARS);
        const waBody = (): string => fillLayout(share.layout, parts, WHATSAPP_CHARS);
        switch (b) {
          case 'team':
            if (teamWay === 'care') {
              return (
                <button key={b} type="button" onClick={sendTeam} disabled={team === 'sending' || team === 'sent'} data-testid="assistant-send-team" data-way="care" data-state={team}>
                  {team === 'sent' ? 'Sent to our team' : team === 'sending' ? 'Sending…' : 'Send to our team'}
                </button>
              );
            }
            if (teamWay === 'mail') return <a key={b} href={mailtoTo(share.teamEmail, subject, mailBody())} data-testid="assistant-send-team" data-way="mail">Send to our team</a>;
            if (teamWay === 'whatsapp') {
              return <a key={b} href={whatsappTo(share.teamWhatsapp, waBody())} target="_blank" rel="noopener noreferrer" data-testid="assistant-send-team" data-way="whatsapp">Send to our team</a>;
            }
            return null;
          case 'whatsapp': return <a key={b} href={whatsappTo(share.teamWhatsapp, waBody())} target="_blank" rel="noopener noreferrer" data-testid="assistant-whatsapp">WhatsApp</a>;
          case 'email': return <a key={b} href={mailtoTo(share.teamEmail, subject, mailBody())} data-testid="assistant-email">Email</a>;
          case 'copy':
            return (
              <button key={b} type="button" onClick={() => { void copy(fillLayout(share.layout, parts, Infinity)).then((ok) => setSaid(ok ? 'Copied.' : 'This browser would not copy it.')); }} data-testid="assistant-copy">Copy</button>
            );
        }
      })}
      <button type="button" onClick={() => printAnswer(bot, question, reply.people === undefined ? answerText(reply) + sourcesBlock(reply) : reply.text)} data-testid="assistant-print">Print</button>
      {reply.written?.pdf === undefined || reply.written.pdf === null ? null : (
        <button type="button" onClick={pdf.open} disabled={pdf.busy} data-testid="assistant-pdf">{pdf.busy ? 'Making the PDF…' : 'PDF'}</button>
      )}
      {said === null ? null : <span className="sv-ans-said" role="status">{said}</span>}
      {team === 'failed' ? <span className="sv-ans-bad" role="alert">It could not be sent. Try again.</span> : null}
      {pdf.problem === null ? null : <span className="sv-ans-bad" role="alert" data-testid="assistant-pdf-problem">{pdf.problem}</span>}
    </div>
  );
}

function sourcesBlock(reply: ShownReply): string {
  if (reply.sources.length === 0) return '';
  return `\n\nSources:\n${reply.sources.map((s) => `[${s.n}] ${s.title}${s.page === null ? '' : `, page ${s.page}`}`).join('\n')}`;
}

/** "What did someone do?" — the counts and the latest ten, from the activity log; a shared name is asked back. */
export function PeopleAnswer({ people }: { people: ShownPeople }): React.ReactElement {
  const [chosen, setChosen] = useState<ShownPeople | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const p = chosen ?? people;
  const choose = (personId: string): void => {
    setBusy(true);
    setProblem(null);
    void fetch('/api/activity-log/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: people.question, personId }) })
      .then(async (r) => {
        const read = r.ok ? peopleOf(people.question, await r.json().catch(() => null)) : null;
        if (read === null) setProblem('That could not be read. Try again.'); else setChosen(read);
      })
      .catch(() => setProblem('That could not be read. Try again.'))
      .finally(() => setBusy(false));
  };
  if (p.kind === 'which') {
    return (
      <div className="sv-ans-people" data-testid="assistant-people-which">
        <p>{peopleText(p)}</p>
        <div className="sv-ans-row">
          {p.people.map((x) => (
            <button key={x.id} type="button" onClick={() => choose(x.id)} disabled={busy} data-testid="assistant-people-choice" data-person={x.id}>{x.name}</button>
          ))}
        </div>
        {problem === null ? null : <p className="sv-ans-bad" role="alert">{problem}</p>}
      </div>
    );
  }
  return (
    <div className="sv-ans-people" data-testid="assistant-people" data-person={p.person.id} data-total={p.total}>
      <p className="sv-ans-head">{peopleHeadline(p)}</p>
      {p.period.assumed ? <p className="sv-ans-mark">{PEOPLE_HINT_NOTE}</p> : null}
      {p.counts.length === 0 ? null : (
        <ul className="sv-ans-counts" data-testid="assistant-people-counts">
          {p.counts.map((c) => (
            <li key={`${c.verb}:${c.kind}`} data-verb={c.verb} data-kind={c.kind} data-n={c.n}>
              <b>{c.n}</b> {c.verb} · {isEntityKey(c.kind) ? nounFor(c.kind, c.n) : c.kind.replace(/_/g, ' ')}
            </li>
          ))}
        </ul>
      )}
      {p.latest.length === 0 ? null : (
        <>
          <small className="sv-ans-sub">{p.total > p.latest.length ? `The latest ${p.latest.length} of ${p.total}, newest first` : 'Newest first'}</small>
          <ol className="sv-ans-rows">
            {p.latest.map((r) => (
              <li key={r.id} data-testid="assistant-people-row" data-event={r.id}>
                <time dateTime={r.at}>{formatDateTime(r.at)}</time>
                <span>{r.summary}</span>
                {isEntityKey(r.kind) ? (
                  <EntityChip kind={r.kind} identity={r.identity} removed={r.removed} label={r.removed ? undefined : (r.label ?? nounFor(r.kind))}
                    parent={r.parent} testid="assistant-people-chip" />
                ) : null}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
