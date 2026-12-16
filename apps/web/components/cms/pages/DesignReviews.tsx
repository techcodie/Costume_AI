'use client';

/**
 * CONSULT US ▸ DESIGN REVIEWS: the reviewer's side of sir's Fashion Law Library (16 December 2026).
 *
 * A designer, in /fashion-law ▸ File a design ▸ Dossier ▸ Send for review, sends their filing dossier to the Styleit
 * team or the Admin. Those requests are listed here (app.cms_law_reviews, 0229); a lawyer's copy is the designer's own
 * download and never lands here. The drawer reads the dossier as it was sent, in the library's own document
 * (dossierDoc), downloads the packet as a PDF or a Word file, and moves the request on: Start review, then Send reply.
 * The reply is what the designer reads under Saved.
 *
 * Added to his Consult us page, not drawn from his file (his CMS is older than the library), in his page's own idioms:
 * CmsTable, his drawer and its foot, the toast, and again() to reopen the drawer as it now stands.
 *
 * The read is its own (GET …/consult/law-reviews), so a failure of the reviews never blanks his requests, and a
 * failure of his requests never blanks the reviews (ConsultPage draws them alone then).
 */
import { useState } from 'react';

import type { AdminReview, AdminReviewRead, Dossier } from '../../../lib/fashion-law/contract';
import { dossierDoc, type DocBlock, type LawDoc } from '../../../lib/fashion-law/docs';
import { exportLawDoc, type LawExportFormat } from '../../../lib/fashion-law/exporting';
import { lawReviewImageSrc } from '../../../lib/fashion-law/paths';
import { getJson, send, useRead, type Load } from '../api';
import { Chip, Empty, Kv, Nm, Note, Tabs, type TabDef } from '../bits';
import { useCms } from '../CmsShell';
import { CmsTable, type Col } from '../CmsTable';
import { ago, cx, dS, fmt, tS } from '../format';
import { Icon } from '../icons';
import { Drawer, useLayer } from '../layer';

export const LAW_REVIEWS = '/api/admin/cms/consult/law-reviews';

interface LawReviewList { reviews: AdminReview[] }
export type LawReviewsRead = [Load<LawReviewList>, () => void];

/** The reviews' own read, beside his consult read. */
export function useLawReviews(): LawReviewsRead {
  return useRead<LawReviewList>(LAW_REVIEWS);
}

/* The designer's words for who it went to (sir's Send for review buttons), and the three steps of a request. */
const TO: Readonly<Record<AdminReview['to'], string>> = { styleit: 'Styleit team', admin: 'Admin' };
const STATUS: Readonly<Record<AdminReview['status'], string>> = { sent: 'Sent', in_review: 'In review', reviewed: 'Reviewed' };
/*
 * His chip colours by the words would draw "Sent" green and "Reviewed" amber (they start like "sent" and "review"),
 * which reads backwards to a reviewer: waiting is amber, as his New is; started is blue; answered is green.
 */
const TONE: Readonly<Record<AdminReview['status'], 'a' | 'b' | 'g'>> = { sent: 'a', in_review: 'b', reviewed: 'g' };

function StatusChip({ s }: { s: AdminReview['status'] }): React.ReactElement {
  return <Chip t={STATUS[s]} tone={TONE[s]} />;
}

/** The tab at the end of his Consult us tabs; its count is the requests not yet reviewed, and none until they are read. */
export function lawReviewsTab(load: Load<LawReviewList>): TabDef {
  if (load.state !== 'ok') return { k: 'reviews', l: 'Design reviews' };
  return { k: 'reviews', l: 'Design reviews', n: load.value.reviews.filter((r) => r.status !== 'reviewed').length };
}

/**
 * Sir's review packet (his `sendgo`: "Review request: <design>", for whom, then the dossier), with who sent it and when,
 * because the reviewer is not the person who wrote it.
 */
function packetDoc(r: AdminReview, d: Dossier): LawDoc {
  const doc = dossierDoc(d);
  const head: DocBlock[] = [
    { t: 'kv', k: 'Sent to', v: TO[r.to] },
    { t: 'kv', k: 'From', v: `${r.who}, ${r.org}` },
    { t: 'kv', k: 'Sent on', v: dS(r.at) },
    { t: 'kv', k: 'Note', v: r.note === '' ? '-' : r.note },
  ];
  return { title: `Review request: ${d.title.trim() === '' ? d.matter.name : d.title}`, sub: `For ${TO[r.to]}`, blocks: [...head, ...doc.blocks] };
}

/*
 * A document is drawn as runs: label-and-value lines together, as his "Their answers" list is, and bullet lines
 * together in one list. A run is keyed by where it starts in the document, which is rebuilt whole from the stored
 * dossier and never reordered or edited here.
 */
interface Run { readonly at: number; readonly blocks: readonly DocBlock[] }

function runsOf(blocks: readonly DocBlock[]): Run[] {
  const out: { at: number; blocks: DocBlock[] }[] = [];
  blocks.forEach((b, i) => {
    const last = out[out.length - 1];
    if (last !== undefined && (b.t === 'kv' || b.t === 'li') && last.blocks[0]?.t === b.t) last.blocks.push(b);
    else out.push({ at: i, blocks: [b] });
  });
  return out;
}

function RunView({ run, src }: { run: Run; src: (key: string) => string }): React.ReactElement | null {
  const first = run.blocks[0];
  if (first === undefined) return null;
  switch (first.t) {
    case 'h2': return <h4 className={cx('ch')} style={{ marginTop: 16 }}>{first.x}</h4>;
    case 'p': return <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 8px' }}>{first.x}</p>;
    case 'note': return <Note>{first.x}</Note>;
    case 'kv':
      return (
        <div className={cx('lst')} style={{ marginBottom: 8 }}>
          {run.blocks.map((b, i) => (b.t === 'kv' ? (
            <div key={i} className={cx('li')} style={{ display: 'block' }} data-kv={b.k}>
              <small>{b.k}</small><b style={{ display: 'block', whiteSpace: 'pre-wrap', fontWeight: 500 }}>{b.v}</b>
            </div>
          ) : null))}
        </div>
      );
    case 'li':
      return <ul style={{ margin: '0 0 8px', paddingLeft: 18 }}>{run.blocks.map((b, i) => (b.t === 'li' ? <li key={i} style={{ marginBottom: 3 }}>{b.x}</li> : null))}</ul>;
    case 'tbl':
      return (
        <div className={cx('tw')} style={{ marginBottom: 10 }}>
          <table>
            <thead><tr>{first.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody>{first.rows.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j} style={{ whiteSpace: 'normal' }}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    case 'imgs':
      return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))', gap: 10, marginBottom: 10 }}>
          {first.list.map((m, i) => (
            <figure key={`${i}:${m.key}`} style={{ margin: 0 }}>
              <img src={src(m.key)} alt={m.c} width={m.w} height={m.h} data-testid="law-review-picture" data-sha={m.key}
                style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10, background: '#faf8f3' }} />
              <figcaption className={cx('sub')} style={{ marginTop: 4 }}>{m.c}</figcaption>
            </figure>
          ))}
        </div>
      );
  }
}

/** The library's document, drawn with his CMS's own pieces. */
function LawDocView({ doc, src }: { doc: LawDoc; src: (key: string) => string }): React.ReactElement {
  return (
    <div data-testid="law-review-dossier">
      <b style={{ display: 'block' }}>{doc.title}</b><small className={cx('sub')}>{doc.sub}</small>
      {runsOf(doc.blocks).map((run) => <RunView key={run.at} run={run} src={src} />)}
    </div>
  );
}

function ReviewDrawer({ r, onStart, onReply }: {
  r: AdminReview; onStart: (r: AdminReview) => Promise<void>; onReply: (r: AdminReview, reply: string) => Promise<void>;
}): React.ReactElement {
  const [read] = useRead<{ review: AdminReviewRead }>(`${LAW_REVIEWS}/${encodeURIComponent(r.id)}`);
  const layer = useLayer();
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [making, setMaking] = useState(false);
  const src = (key: string): string => lawReviewImageSrc(r.id, key);
  const dossier = read.state === 'ok' ? read.value.review.dossier : null;

  const exportAs = (format: LawExportFormat): void => {
    if (dossier === null) return;
    setMaking(true);
    void exportLawDoc(packetDoc(r, dossier), format, src).then((x) => {
      setMaking(false);
      layer.toast(x.kind === 'failed' ? x.message : `Saved ${x.name}`);
    });
  };
  const act = (run: () => Promise<void>): void => {
    setBusy(true);
    void run().finally(() => setBusy(false));
  };

  return (
    <Drawer title={r.ref} sub={`Design review · ${r.who}`} testId="law-review-drawer"
      foot={r.status === 'reviewed' ? undefined : <>
        <div style={{ flexBasis: '100%' }}>
          <label className={cx('fl')} htmlFor="law-review-reply" style={{ marginTop: 0 }}>Your reply</label>
          <textarea id="law-review-reply" rows={3} maxLength={4000} value={reply} onChange={(e) => setReply(e.target.value)}
            placeholder="What you checked, and what they should do next." data-testid="law-review-reply" />
          <small className={cx('sub')}>The designer reads this under Saved, in the law library.</small>
        </div>
        {r.status === 'sent' ? (
          <button type="button" className={cx('btn g')} disabled={busy} onClick={() => act(() => onStart(r))} data-testid="law-review-start">Start review</button>
        ) : null}
        <button type="button" className={cx('btn vi')} disabled={busy} onClick={() => act(() => onReply(r, reply))} data-testid="law-review-send">
          <Icon n="send" s={13} /> Send reply
        </button>
      </>}>
      <Kv a={[
        ['From', r.who], ['Studio', r.org], ['Email', r.email], ['Sent', tS(r.at)], ['To', TO[r.to]], ['Status', <StatusChip key="s" s={r.status} />],
        ['Matter', r.matter], ['Design', r.title === '' ? 'Untitled design' : r.title],
      ]} />
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Their note</h4>
      <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 6px' }} data-testid="law-review-note">{r.note === '' ? '-' : r.note}</p>
      {r.status === 'reviewed' ? (
        <>
          <h4 className={cx('ch')} style={{ marginTop: 16 }}>Your reply</h4>
          <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 6px' }} data-testid="law-review-replied">{r.reply ?? '-'}</p>
          <small className={cx('sub')} data-testid="law-review-replied-at">Replied {tS(r.repliedAt)}</small>
        </>
      ) : null}
      <div className={cx('row')} style={{ marginTop: 16, flexWrap: 'wrap', gap: 8 }}>
        <h4 className={cx('ch')} style={{ margin: 0 }}>The dossier</h4>
        <span className={cx('sp')} />
        <button type="button" className={cx('btn g sm')} disabled={dossier === null || making} onClick={() => exportAs('pdf')} data-testid="law-review-pdf">
          <Icon n="dl" s={13} /> Download packet (PDF)
        </button>
        <button type="button" className={cx('btn g sm')} disabled={dossier === null || making} onClick={() => exportAs('docx')} data-testid="law-review-docx">
          <Icon n="dl" s={13} /> Word
        </button>
      </div>
      <small className={cx('sub')} style={{ display: 'block', margin: '4px 0 8px' }}>As it was sent: what the designer changes later is not here.</small>
      {read.state === 'loading' ? <div aria-busy="true"><Empty>Reading…</Empty></div> : null}
      {read.state === 'refused' ? <p className={cx('note')} role="alert" data-testid="law-review-read-refused">{read.error}</p> : null}
      {dossier === null ? null : <LawDocView doc={dossierDoc(dossier)} src={src} />}
    </Drawer>
  );
}

/** The Design reviews tab's table, and the drawer it opens. */
export function DesignReviews({ read }: { read: LawReviewsRead }): React.ReactElement {
  const [load, reload] = read;
  const layer = useLayer();
  const { refreshCounts } = useCms();

  const again = async (id: string): Promise<void> => {
    reload();
    refreshCounts();
    const l = await getJson<LawReviewList>(LAW_REVIEWS);
    const r = l.state === 'ok' ? l.value.reviews.find((x) => x.id === id) : undefined;
    if (r !== undefined) drawer(r);
  };
  const move = async (r: AdminReview, body: { status: 'in_review' | 'reviewed'; reply?: string }, done: string): Promise<void> => {
    const x = await send<{ id: string; status: string }>(`${LAW_REVIEWS}/${encodeURIComponent(r.id)}/move`, 'POST', body);
    if (x.error !== null) { layer.toast(x.error); return; }
    layer.toast(done);
    await again(r.id);
  };
  const onStart = (r: AdminReview): Promise<void> => move(r, { status: 'in_review' }, 'Moved to In review.');
  const onReply = (r: AdminReview, reply: string): Promise<void> =>
    move(r, { status: 'reviewed', reply }, 'Reviewed. The designer reads your reply under Saved.');
  // Keyed by the request and its step, so a reopened drawer starts from the request as it now stands.
  const drawer = (r: AdminReview): void => layer.open(<ReviewDrawer key={`${r.id}:${r.status}`} r={r} onStart={onStart} onReply={onReply} />);

  if (load.state === 'loading') return <div aria-busy="true"><Empty>Reading…</Empty></div>;
  if (load.state === 'refused') return <p className={cx('note')} role="alert" data-testid="law-reviews-refused">{load.error}</p>;
  const now = Date.now();
  const cols: Col<AdminReview>[] = [
    { k: 'ref', l: 'Request', f: (r) => <Nm n={r.ref} s={ago(r.at, now)} />, v: (r) => r.ref },
    { k: 'to', l: 'To', f: (r) => <span className={cx('chip ch-v')}>{TO[r.to]}</span>, v: (r) => TO[r.to] },
    { k: 'who', l: 'From', f: (r) => <Nm n={r.who} s={r.org} />, v: (r) => r.who },
    {
      k: 'matter', l: 'Matter', v: (r) => r.matter,
      f: (r) => <div className={cx('nm')}><div><b>{r.matter}</b><small>{r.title === '' ? 'Untitled design' : r.title}</small></div></div>,
    },
    { k: 'images', l: 'Pictures', a: 'right', f: (r) => <span data-testid="law-review-pictures">{fmt(r.images)}</span>, v: (r) => r.images },
    { k: 'status', l: 'Status', f: (r) => <StatusChip s={r.status} />, v: (r) => STATUS[r.status] },
  ];
  return (
    <CmsTable<AdminReview> id="lr" name="design reviews" rows={load.value.reviews} cols={cols}
      filters={[{ k: 'status', l: 'Status' }, { k: 'to', l: 'To' }]} search={['ref', 'who', 'matter']}
      onRow={drawer} actions={[{ l: 'View', i: 'eye', fn: drawer }]} />
  );
}

/** When his consult read fails, the reviews are still drawn: his card and tab row, with this one tab. */
export function DesignReviewsAlone({ read }: { read: LawReviewsRead }): React.ReactElement {
  return (
    <div className={cx('card')} style={{ marginTop: 14 }} data-card data-testid="law-reviews-alone">
      <Tabs tabs={[lawReviewsTab(read[0])]} cur="reviews" onPick={() => undefined} />
      <DesignReviews read={read} />
    </div>
  );
}
