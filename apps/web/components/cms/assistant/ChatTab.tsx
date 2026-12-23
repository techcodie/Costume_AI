'use client';

/**
 * His tab 01, Chatbot: try a question as a customer would, on the page and lane you pick, and see how the answer
 * was found — the words searched, the passages used with their scores, and the menus offered. The answer and the
 * trace are the server's (POST /v1/admin/cms/assistant/try), so what you see here is what a customer would get
 * from what is saved; nothing is searched in the browser.
 *
 * As in his file: a confused customer gets the team-or-demo prompt at once; two searches in a row that find
 * nothing get it too; and after an answer, the configured seconds of silence bring the "After silence" line.
 */
import { useEffect, useRef, useState } from 'react';

import { pageMark } from '../../../lib/assistant-chat';
import { mediaLine, mediaOf, sourceMark } from '../../../lib/assistant-media';
import type { AssistantAudience, AssistantFile, AssistantReply, AssistantReplyKind, AssistantTryAsk, AssistantTryReply } from '../../../lib/assistant-contract';
import { send } from '../api';
import { Btn, Chip } from '../bits';
import { cx, fmt } from '../format';
import { useLayer } from '../layer';
import { atWebsite, byPosition, CHAT_EXTS, checkFile, FILE_MAX_MB, fill, fmtBytes, homePage, laneReads, menuWord, mimeOf, PATH, placeName } from './model';
import { AssistantPictures } from '../../studio/AssistantPictures';
import { Hb, readBase64, type TabProps } from './parts';

export interface TryRequest { pageId: string; seq: number }

type BotSaid = Exclude<AssistantReplyKind, 'answer' | 'confused'> | 'opening' | 'file';
type Line =
  | { id: number; kind: 'user'; text: string; file: string | null }
  | { id: number; kind: 'sys'; text: string }
  | { id: number; kind: 'bot'; said: BotSaid; text: string; quick: string[]; fileNote: string | null }
  | { id: number; kind: 'answer'; reply: AssistantReply }
  | { id: number; kind: 'cta'; said: 'confused' | 'misses' | 'nudge'; text: string };
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;
type NewLine = WithoutId<Line>;

/** His "Try asking": questions that show each way the bot can reply. Prompts to type, not answers. */
const TRY_ASKING = ['What measurements fit size M?', 'Where can I rent a costume?', 'What is an angarkha?', 'Who won the cricket match?', 'I am confused'] as const;

/** What happened to a customer's attached file, in a sentence. */
function fileNote(f: AssistantReply['file']): string | null {
  if (f === null) return null;
  if (f.read === 'text') return `Your file "${f.name}" was read with your question.`;
  return `Your file "${f.name}" was not read${f.reason === null ? '.' : `: ${f.reason}`}`;
}

const score = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** 0247 · his tab 01 "Customer is": who the question is asked as. The server decides it for real customers. */
const CUSTOMERS: readonly [AssistantAudience, string][] = [['visitor', 'A visitor'], ['member', 'A member'], ['staff', 'Staff (internal)']];
const AS_WHO: Readonly<Record<AssistantAudience, string>> = { visitor: 'a visitor', member: 'a signed-in member', staff: 'staff' };

export function ChatTab({ s, tryReq }: TabProps & { tryReq: TryRequest | null }): React.ReactElement {
  const { toast } = useLayer();
  const pages = byPosition(s.pages);
  const lanes = byPosition(s.lanes);
  const bot = s.settings.bot;
  const maxMB = Math.min(FILE_MAX_MB, s.settings.maxFileMB);

  const [pageId, setPageId] = useState<string | null>(() => homePage(s.pages)?.id ?? null);
  const [laneId, setLaneId] = useState<string | null>(() => lanes[0]?.id ?? null);
  const [projectId, setProjectId] = useState<string | null>(() => s.projects[0]?.id ?? null);
  const [customerIs, setCustomerIs] = useState<AssistantAudience>('visitor');
  const page = pages.find((p) => p.id === pageId) ?? homePage(s.pages);
  const lane = lanes.find((l) => l.id === laneId) ?? lanes[0] ?? null;
  const project = s.projects.find((p) => p.id === projectId) ?? s.projects[0] ?? null;
  /** A fixed line as the server would fill it on this page. */
  const say = (t: string): string => fill(t, bot, menuWord(page, s.menus));

  const seq = useRef(0);
  const opening = (pid: string | null): Line[] => {
    const p = pages.find((x) => x.id === pid) ?? homePage(s.pages);
    if (p === null) return [];
    seq.current += 1;
    return [{ id: seq.current, kind: 'bot', said: 'opening', text: fill(p.opening, bot, menuWord(p, s.menus)), quick: p.quick, fileNote: null }];
  };
  const [lines, setLines] = useState<Line[]>(() => opening(pageId));
  const [question, setQuestion] = useState('');
  const asked = useRef('');
  asked.current = question;
  const [file, setFile] = useState<{ name: string; size: number; file: AssistantFile } | null>(null);
  const [trace, setTrace] = useState<AssistantTryReply | null>(null);
  const [busy, setBusy] = useState(false);
  const misses = useRef(0);
  /** Which chat a reply belongs to: one that comes back after New chat is dropped, not shown in the new chat. */
  const chatNo = useRef(0);
  const idle = useRef<number | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);

  const push = (l: NewLine): void => {
    seq.current += 1;
    const line = { ...l, id: seq.current } as Line;
    setLines((xs) => [...xs, line]);
  };
  const stopIdle = (): void => {
    if (idle.current !== null) window.clearTimeout(idle.current);
    idle.current = null;
  };
  /* His armIdle: silence after a reply brings the team-or-demo line, unless the customer is typing. */
  const armIdle = (): void => {
    stopIdle();
    idle.current = window.setTimeout(() => {
      idle.current = null;
      if (asked.current.trim() !== '') return;
      push({ kind: 'cta', said: 'nudge', text: say(s.messages.nudge) });
    }, Math.max(3, s.settings.idleSeconds) * 1000);
  };
  useEffect(() => () => stopIdle(), []);
  useEffect(() => { if (box.current !== null) box.current.scrollTop = box.current.scrollHeight; }, [lines.length]);

  const openChat = (pid: string | null): void => {
    chatNo.current += 1;
    stopIdle();
    misses.current = 0;
    setFile(null);
    setTrace(null);
    setLines(opening(pid));
  };

  // Page openings' "Try in chat": this tab, on that page, from the start.
  useEffect(() => {
    if (tryReq === null) return;
    setPageId(tryReq.pageId);
    openChat(tryReq.pageId);
    // Only a new request opens the chat again, so the request is all this waits on.
  }, [tryReq]);

  const pickLane = (id: string): void => {
    const l = lanes.find((x) => x.id === id);
    if (l === undefined) return;
    setLaneId(id);
    push({ kind: 'sys', text: `Lane: ${l.name} · ${laneReads(l, s.menus)}` });
  };

  const attach = async (f: File): Promise<void> => {
    const c = checkFile(f, CHAT_EXTS, maxMB);
    if (c === 'type') { push({ kind: 'sys', text: `${f.name}: ${say(s.messages.fileType)}` }); return; }
    if (c === 'size') { push({ kind: 'sys', text: `${f.name} (${fmtBytes(f.size)}): ${say(s.messages.fileSize)} The limit is ${maxMB} MB.` }); return; }
    const data = await readBase64(f);
    if (data === null) { push({ kind: 'sys', text: `${f.name} could not be read in this browser.` }); return; }
    setFile({ name: f.name, size: f.size, file: { name: f.name, type: mimeOf(f.name, f.type), data } });
    push({ kind: 'bot', said: 'file', text: say(s.messages.fileOk), quick: [], fileNote: null });
  };

  const ask = async (given?: string): Promise<void> => {
    const q = (given ?? question).trim();
    if (q === '') { toast('Type a question first'); return; }
    if (busy) return;
    stopIdle();
    const f = file;
    push({ kind: 'user', text: q, file: f?.name ?? null });
    setQuestion('');
    setFile(null);
    setBusy(true);
    const mine = chatNo.current;
    const body: AssistantTryAsk = {
      question: q,
      customerIs,
      ...(lane === null ? {} : { laneId: lane.id }),
      ...(page === null ? {} : { path: page.match }),
      ...(project === null ? {} : { projectId: project.id }),
      ...(f === null ? {} : { file: f.file }),
    };
    const r = await send<AssistantTryReply>(atWebsite(`${PATH}/try`, s.website.id), 'POST', body);
    setBusy(false);
    if (mine !== chatNo.current) return;
    if (r.error !== null || r.value === null) { push({ kind: 'sys', text: r.error ?? 'No answer came back. Try again.' }); return; }
    const rep = r.value;
    setTrace(rep);
    if (rep.kind === 'confused') { push({ kind: 'cta', said: 'confused', text: rep.text }); return; }
    if (rep.kind === 'answer') {
      misses.current = 0;
      push({ kind: 'answer', reply: rep });
      armIdle();
      return;
    }
    push({ kind: 'bot', said: rep.kind, text: rep.text, quick: [], fileNote: fileNote(rep.file) });
    if (rep.kind === 'greet') return;
    if (rep.kind === 'notfound') {
      misses.current += 1;
      if (misses.current >= 2) { push({ kind: 'cta', said: 'misses', text: say(s.messages.confused) }); return; }
    }
    armIdle();
  };

  const teamOrDemo = (
    <div className={cx('as-opts')}>
      <Btn c="vi sm" onClick={() => toast(`Opens ${s.settings.contactHref}?type=team`)}>{say(s.messages.team)}</Btn>
      <Btn c="vi sm" onClick={() => toast(`Opens ${s.settings.contactHref}?type=demo`)}>{say(s.messages.demo)}</Btn>
    </div>
  );

  const draw = (l: Line): React.ReactElement => {
    if (l.kind === 'user') {
      return (
        <div key={l.id} className={cx('as-m as-u')} data-testid="cms-as-line" data-line="user">
          {l.text}{l.file === null ? null : <div className={cx('as-att')}>Attached: {l.file}</div>}
        </div>
      );
    }
    if (l.kind === 'sys') return <div key={l.id} className={cx('as-m as-s')} data-testid="cms-as-line" data-line="sys">{l.text}</div>;
    if (l.kind === 'cta') {
      return <div key={l.id} className={cx('as-m as-cta')} data-testid="cms-as-line" data-line="cta" data-said={l.said}>{l.text}{teamOrDemo}</div>;
    }
    if (l.kind === 'bot') {
      return (
        <div key={l.id} className={cx('as-m as-b')} data-testid="cms-as-line" data-line="bot" data-said={l.said}>
          {l.text}
          {l.fileNote === null ? null : <div className={cx('as-src')}>{l.fileNote}</div>}
          {l.quick.length > 0 ? (
            <div className={cx('as-opts')}>
              {l.quick.map((q, i) => <Btn key={`${i}|${q}`} c="g sm" onClick={() => void ask(q)} disabled={busy}>{q}</Btn>)}
            </div>
          ) : null}
        </div>
      );
    }
    const rep = l.reply;
    const note = fileNote(rep.file);
    const media = mediaOf(rep, rep.sources);
    const picturesLine = mediaLine(media);
    return (
      <div key={l.id} className={cx('as-m as-b')} data-testid="cms-as-answer" data-line="answer">
        <div>
          {rep.passages.map((p, i) => (
            <span key={`${p.source}:${i}`} data-testid="cms-as-passage">{p.text} <span className={cx('as-cite')}>{sourceMark(p.source)}</span>{' '}</span>
          ))}
        </div>
        {/* 0235: the quoted notes' pictures, as the customer's corner shows them, and the same line when some or all could not be shown. */}
        <AssistantPictures groups={media.bySource} />
        {picturesLine === null ? null : <div className={cx('as-src')} data-testid="cms-as-pictures-unread">{picturesLine}</div>}
        <div className={cx('as-src')}>
          {rep.sources.map((x, i) => (
            <span key={x.n} data-testid="cms-as-source" data-source-item={x.itemId ?? 'customer-file'} data-page={x.page}>
              {i > 0 ? ' · ' : ''}{sourceMark(x.n)} {x.title}{pageMark(x.page)}{x.itemId === null ? ' (the customer’s file)' : ''}
            </span>
          ))}
        </div>
        {note === null ? null : <div className={cx('as-src')}>{note}</div>}
        {rep.visit.length > 0 ? (
          <div className={cx('as-opts')} data-testid="cms-as-visit">
            <div className={cx('as-lbl')}>{say(s.messages.visit)}</div>
            {rep.visit.map((v) => <button key={`${v.href}|${v.path}`} type="button" className={cx('btn ok sm')} onClick={() => toast(`Opens ${v.href}`)}>{v.path}</button>)}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <Hb n="01" t="Chatbot" line="Try it as a customer · your library" />
      <div className={cx('as-chat')}>
        <aside className={cx('card as-t1')} data-card>
          <h3>Customer is</h3>
          {s.website.home ? (
            <select aria-label="Who the customer is" value={customerIs} data-testid="cms-as-customer"
              onChange={(e) => { const c = CUSTOMERS.find(([k]) => k === e.target.value); if (c !== undefined) { setCustomerIs(c[0]); openChat(page?.id ?? null); } }}>
              {CUSTOMERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          ) : <p data-testid="cms-as-customer-fixed">A visitor</p>}
          <p className={cx('sub')} style={{ marginTop: 6 }}>
            {s.website.home
              ? 'Items marked for members or staff in Add data are left out for anyone who may not see them. On the site, who is who comes from their sign-in, never from a choice like this one.'
              : 'Every visitor of another website is asked as a visitor: that website cannot show us who is signed in there.'}
          </p>
          <h3 style={{ marginTop: 12 }}>Customer is on</h3>
          <select aria-label="Page the customer is on" value={page?.id ?? ''} data-testid="cms-as-cpage"
            onChange={(e) => { setPageId(e.target.value); openChat(e.target.value); }}>
            {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <p className={cx('sub')} style={{ marginTop: 6 }}>
            {pages.length === 0 ? 'No pages yet: add one in Page openings.' : 'The opening line and the first suggestions come from tab 04. Answers from this page’s menu rank first.'}
          </p>
          <label className={cx('fl')} htmlFor="cms-as-cproj">Project</label>
          <select id="cms-as-cproj" value={project?.id ?? ''} onChange={(e) => { setProjectId(e.target.value); openChat(page?.id ?? null); }}>
            {s.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <h4 className={cx('as-h4')}>Try asking</h4>
          <ul className={cx('as-ul')}>{TRY_ASKING.map((q) => <li key={q}>{q}</li>)}</ul>
          <p style={{ marginTop: 12 }}><Btn onClick={() => openChat(page?.id ?? null)} testId="cms-as-newchat">New chat</Btn></p>
        </aside>

        <div className={cx('card')} data-card>
          <div className={cx('row as-lanes')} role="group" aria-label="Lanes">
            {lanes.length === 0 ? <span className={cx('sub')}>No lanes yet: add one in Settings.</span> : lanes.map((l) => (
              <button key={l.id} type="button" className={cx(l.id === lane?.id ? 'btn vi sm' : 'btn g sm')} aria-pressed={l.id === lane?.id} data-lane={l.id} onClick={() => pickLane(l.id)}>
                {l.name}
              </button>
            ))}
          </div>
          <div className={cx('as-msgs')} aria-live="polite" data-testid="cms-as-msgs" ref={box}>{lines.map(draw)}</div>
          {file === null ? null : (
            <div className={cx('as-fl')} data-testid="cms-as-attached">
              <div><b>{file.name}</b><div className={cx('sub')}>{fmtBytes(file.size)} · for this chat only</div></div>
              <button type="button" className={cx('btn g sm')} aria-label="Remove file" onClick={() => setFile(null)}>×</button>
            </div>
          )}
          <div className={cx('row')} style={{ marginTop: 8, gap: 8 }}>
            <input ref={picker} type="file" accept=".pdf,.doc,.docx" hidden aria-label="Attach a PDF or Word file" data-testid="cms-as-cfile"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void attach(f); }} />
            <Btn onClick={() => picker.current?.click()} title={`PDF or Word, up to ${maxMB} MB`}>Attach file</Btn>
            <input type="text" aria-label="Your question" placeholder="Ask about costumes, sizes, scenes…" value={question} data-testid="cms-as-question"
              style={{ flex: 1, minWidth: 0, width: 'auto' }}
              onChange={(e) => { setQuestion(e.target.value); if (idle.current !== null) armIdle(); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void ask(); } }} />
            <Btn c="vi" onClick={() => void ask()} disabled={busy} testId="cms-as-send">Send</Btn>
          </div>
        </div>

        <aside className={cx('card as-t2')} data-card data-testid="cms-as-trace">
          <h3>How the answer was found</h3>
          <p className={cx('sub')}>For you, not the customer.</p>
          {trace === null ? (
            <p className={cx('sub')}>
              {page === null ? 'Ask a question to see the lane, the passages found and their scores.' : `Page: ${page.name}${page.menuId === null ? '' : ` · menu ${placeName(page.menuId, s.menus, '(removed menu)')}`}. Ask a question to see how the answer is found.`}
            </p>
          ) : <Trace rep={trace} s={s} />}
        </aside>
      </div>
    </>
  );
}

const KIND_NOTE: Readonly<Record<Exclude<AssistantReplyKind, 'answer'>, readonly [string, 'a' | 'r' | 'b', string]>> = {
  notfound: ['Nothing found', 'a', 'No passage in this lane matched.'],
  offtopic: ['Off topic', 'r', 'No costume words and no match, so the bot declined.'],
  greet: ['Greeting', 'b', 'A hello gets the greeting line; nothing is searched.'],
  confused: ['Asked for help', 'b', 'The customer said they were lost, so the team-or-demo prompt shows at once.'],
};

/** His trace: lane, page and words; then each passage used, its places, the words it matched and its score; then the menus offered. */
function Trace({ rep, s }: { rep: AssistantTryReply; s: TabProps['s'] }): React.ReactElement {
  const t = rep.trace;
  const top = Math.max(0, ...t.used.map((u) => u.score)) || 1;
  const note = rep.kind === 'answer' ? null : KIND_NOTE[rep.kind];
  return (
    <div data-testid="cms-as-trace-body" data-kind={rep.kind}>
      <div className={cx('as-trace')}>
        <b>Lane:</b> {t.lane}<br />
        <b>Page:</b> {t.page ?? 'none'}<br />
        <b>Words searched:</b> <span data-testid="cms-as-trace-words">{t.words.length > 0 ? t.words.join(', ') : 'none'}</span>
        {t.customerIs === undefined ? null : (
          <><br /><b>Asked as:</b> <span data-testid="cms-as-trace-who" data-hidden={t.hidden ?? 0}>{AS_WHO[t.customerIs]} · {(t.hidden ?? 0) === 0
            ? 'nothing was left out'
            : `${fmt(t.hidden ?? 0)} item${t.hidden === 1 ? '' : 's'} left out before the search`}</span></>
        )}
        {t.linked === undefined || t.linked.length === 0 ? null : (
          <><br /><b>Added by menu links:</b> <span data-testid="cms-as-trace-linked">{t.linked.join(', ')}</span></>
        )}
      </div>
      {note === null ? null : (
        <div className={cx('as-trace')} data-testid="cms-as-trace-kind"><Chip t={note[0]} tone={note[1]} /> {note[2]}</div>
      )}
      {t.used.map((u, i) => {
        // Two passages from one item and page share its source number, so a passage is its number and its place in the list.
        const source = rep.sources.find((x) => x.n === u.source);
        const item = source?.itemId ?? null;
        return (
          <div key={`${u.source}:${i}`} className={cx('as-trace')} data-testid="cms-as-trace-used" data-item={item ?? 'customer-file'}>
            <b>{sourceMark(u.source)} {u.title}{pageMark(source?.page)}</b>
            <div className={cx('sub')}>
              {u.places.map((p) => placeName(p, s.menus, p)).join(', ') || 'no place'} · matched {u.hit.join(', ') || 'nothing'} · score <span data-testid="cms-as-trace-score">{score(u.score)}</span>
            </div>
            <div className={cx('as-bar')}><i style={{ width: `${Math.round((100 * u.score) / top)}%` }} /></div>
          </div>
        );
      })}
      {rep.kind === 'answer' ? (
        <>
          <div className={cx('as-trace')}><b>Menus offered:</b> {t.menus.length > 0 ? t.menus.map((m) => placeName(m, s.menus, m)).join(', ') : 'none'}</div>
          <p className={cx('sub')} style={{ marginTop: 6 }}>
            {fmt(t.matched)} passage{t.matched === 1 ? '' : 's'} matched; the best {fmt(t.used.length)} {t.used.length === 1 ? 'was' : 'were'} used.
          </p>
        </>
      ) : null}
    </div>
  );
}
