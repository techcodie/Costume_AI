'use client';

/**
 * SIR'S APPROVAL QUEUE (VIEWS.approvals): Sign-ups, KYC check, Reports, and
 * Marketplace listings — everything waiting for an admin, read now — and the
 * Global forum's newest posts and replies, which the CMS can hide and put back
 * (0197; docs/studio-7dec.md asked who moderates the forum).
 *
 * Sign-ups wait only while Settings has "New sign-ups wait for approval" on;
 * otherwise this tab is honestly empty. KYC documents are shown blurred, as
 * he draws them; each opens through a link that lasts five minutes, and every
 * look is in the audit log. Removing reported content and dismissing a report
 * keep the console's rule: a reason, kept in the log.
 */
import { useState } from 'react';

import { send, useRead } from '../api';
import { Av, Btn, Chip, Empty, Tabs } from '../bits';
import { useCms } from '../CmsShell';
import { ago, cx, dS } from '../format';
import { Icon } from '../icons';
import { ConfirmBox, useLayer } from '../layer';

interface Signup { id: string; name: string; email: string; role: string; city: string; joined: string; answers: string[] }
interface KycPerson { id: string; name: string; role: string; documents: { kind: 'aadhaar' | 'pan'; contentType: string; uploadedAt: string }[] }
interface PendingListing { id: string; ref: string; item: string; type: string; seller: string; priceMinor: number; currency: string; unit: string; city: string; listed: string }
interface Report { id: string; kind: string; targetId: string; reason: string; note: string; at: string; reporter: string; title: string; poster: string; reports: number }
interface ForumItem { kind: 'forum_post' | 'forum_reply'; id: string; postId: string; title: string; body: string | null; author: string; studio: string; country: string; at: string; hidden: boolean }

const KIND_WORDS: Record<string, string> = { lead: 'Gig post', profile: 'Profile', listing: 'Marketplace listing', catalogue: 'Shop product' };
const REASON_WORDS: Record<string, string> = { spam: 'Spam', misleading: 'Misleading', offensive: 'Inappropriate', other: 'Other' };

function KycCard({ p, done }: { p: KycPerson; done: () => void }): React.ReactElement {
  const { toast } = useLayer();
  const openDoc = (kind: string): void => {
    void fetch(`/api/admin/cms/kyc/${p.id}/${kind}`, { cache: 'no-store' }).then(async (r) => {
      const b = (await r.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (r.ok && typeof b?.url === 'string') window.open(b.url, '_blank', 'noopener');
      else toast(b?.error ?? 'The document could not be opened.');
    });
  };
  const decide = async (verified: boolean): Promise<void> => {
    const r = await send(`/api/admin/cms/kyc/${p.id}`, 'POST', { verified });
    if (r.error !== null) { toast(r.error); return; }
    toast(verified ? `KYC verified for ${p.name}` : 'KYC rejected');
    done();
  };
  const has = (k: string): boolean => p.documents.some((d) => d.kind === k);
  return (
    <div className={cx('card')} style={{ boxShadow: 'inset 0 0 0 1px var(--cms-ln)' }} data-kyc={p.id}>
      <div className={cx('row')}><Av n={p.name} sz={34} /><div><b>{p.name}</b><small className={cx('sub')} style={{ display: 'block' }}>{p.role}</small></div></div>
      <div className={cx('row')} style={{ margin: '12px 0', gap: 8 }}>
        {(['aadhaar', 'pan'] as const).map((k) => (
          <button key={k} type="button" disabled={!has(k)} onClick={() => openDoc(k)} title={has(k) ? 'Open the document (a five-minute link, logged)' : 'Not uploaded'}
            style={{ flex: 1, height: 74, borderRadius: 10, background: 'linear-gradient(135deg,#fff,#e8e0ff)', boxShadow: 'inset 0 0 0 1px #ddd', position: 'relative', overflow: 'hidden', border: 0, opacity: has(k) ? 1 : 0.45 }}>
            <div className={cx('blur')} style={{ position: 'absolute', inset: 0, padding: 10, display: 'grid', gap: 5, alignContent: 'center' }}>
              <b style={{ font: '800 10px var(--cms-fm)' }}>{k === 'aadhaar' ? 'AADHAAR' : 'PAN CARD'}</b>
              <i style={{ height: 6, borderRadius: 3, background: '#9a95a8', opacity: 0.7 }} />
              <i style={{ height: 6, width: '60%', borderRadius: 3, background: '#9a95a8', opacity: 0.7 }} />
            </div>
          </button>
        ))}
      </div>
      <div className={cx('row')}>
        <Btn c="ok sm" i="check" onClick={() => void decide(true)}>Mark KYC verified</Btn>
        <Btn c="no sm" onClick={() => void decide(false)}>Reject</Btn>
      </div>
    </div>
  );
}

export function ApprovalsPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [tab, setTab] = useState('signup');
  const [people, reloadPeople] = useRead<{ signups: Signup[]; kyc: KycPerson[] }>('/api/admin/cms/queue/people');
  const [reports, reloadReports] = useRead<{ reports: Report[] }>('/api/admin/moderation');
  // Commerce group (0168): listings waiting while "New listings wait for review" is on.
  const [listings, reloadListings] = useRead<{ listings: PendingListing[] }>('/api/admin/cms/market/pending');
  const [forum, reloadForum] = useRead<{ items: ForumItem[] }>('/api/admin/forum');
  const waiting = listings.state === 'ok' ? listings.value.listings : [];
  const signups = people.state === 'ok' ? people.value.signups : [];
  const kyc = people.state === 'ok' ? people.value.kyc : [];
  const open_ = reports.state === 'ok' ? reports.value.reports : [];
  const refresh = (): void => { reloadPeople(); reloadReports(); reloadListings(); reloadForum(); refreshCounts(); };
  const listingAct = async (l: PendingListing, approve: boolean): Promise<void> => {
    const r = await send(`/api/admin/cms/market/${l.id}/${approve ? 'approve' : 'remove'}`, 'POST', {});
    toast(r.error ?? (approve ? 'Listing is live' : 'Listing rejected'));
    if (r.error === null) refresh();
  };
  const now = Date.now();

  const decide = async (u: Signup, approve: boolean): Promise<void> => {
    const r = await send<{ welcomed: boolean }>(`/api/admin/cms/signups/${u.id}`, 'POST', { approve });
    if (r.error !== null) { toast(r.error); return; }
    toast(approve ? (r.value?.welcomed ? `${u.name} approved. Welcome message sent` : `${u.name} approved`) : 'Sign-up rejected');
    refresh();
  };

  let body: React.ReactElement;
  if (people.state === 'refused') body = <Empty>{people.error}</Empty>;
  else if (tab === 'signup') {
    body = signups.length === 0 ? <Empty>No sign-ups waiting.</Empty> : (
      <div className={cx('lst')}>
        {signups.map((u) => (
          <div key={u.id} className={cx('li')} style={{ padding: '12px 14px' }} data-signup={u.id}>
            <Av n={u.name} sz={38} />
            <div style={{ flex: 1 }}><b>{u.name}</b> <Chip t={u.role} />
              <small>{u.email} · {u.city || 'City not given'} · applied {dS(u.joined)}</small>
              {u.answers.length > 0 ? <div className={cx('tg')} style={{ marginTop: 6 }}>{u.answers.slice(0, 5).map((a) => <span key={a}>{a}</span>)}</div> : null}
            </div>
            <Btn c="ok sm" i="check" onClick={() => void decide(u, true)}>Approve</Btn>
            <Btn c="no sm" i="x" onClick={() => void decide(u, false)}>Reject</Btn>
          </div>
        ))}
      </div>
    );
  } else if (tab === 'kyc') {
    body = kyc.length === 0 ? <Empty>No KYC documents waiting.</Empty> : (
      <div className={cx('cg')} style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))' }}>
        {kyc.map((p) => <KycCard key={p.id} p={p} done={refresh} />)}
      </div>
    );
  } else if (tab === 'listings') {
    body = listings.state === 'refused' ? <Empty>{listings.error}</Empty> : waiting.length === 0 ? <Empty>No listings waiting.</Empty> : (
      <div className={cx('lst')}>
        {waiting.map((l) => (
          <div key={l.id} className={cx('li')} style={{ padding: '12px 14px' }} data-listing={l.id}>
            <span style={{ color: '#3b7bdc' }}><Icon n="box" s={18} /></span>
            <div style={{ flex: 1 }}><b>{l.item}</b> <Chip t={l.type} />
              <small>{l.seller} · {l.currency === 'INR' ? '₹' : `${l.currency} `}{Math.round(l.priceMinor / 100).toLocaleString('en-IN')} {l.unit} · {l.city || 'City not given'}</small></div>
            <Btn c="ok sm" onClick={() => void listingAct(l, true)}>Approve</Btn>
            <Btn c="no sm" onClick={() => void listingAct(l, false)}>Reject</Btn>
          </div>
        ))}
      </div>
    );
  } else if (tab === 'forum') {
    const items = forum.state === 'ok' ? forum.value.items : [];
    body = forum.state === 'refused' ? <Empty>{forum.error}</Empty> : forum.state !== 'ok' ? <Empty>Reading the forum…</Empty> : items.length === 0 ? <Empty>Nothing has been posted on the Global forum yet.</Empty> : (
      <div className={cx('lst')} data-testid="cms-forum">
        {items.map((f) => {
          const what = f.kind === 'forum_post' ? 'Discussion' : 'Reply';
          const name = f.kind === 'forum_post' ? f.title : `on “${f.title}”`;
          return (
            <div key={`${f.kind}:${f.id}`} className={cx('li')} style={{ padding: '12px 14px', opacity: f.hidden ? 0.6 : 1 }} data-forum={f.id} data-hidden={f.hidden ? 'yes' : 'no'}>
              <span style={{ color: '#3b7bdc' }}><Icon n="chat" s={18} /></span>
              <div style={{ flex: 1, minWidth: 0 }}><b>{what} {name}</b> {f.hidden ? <Chip t="Hidden" tone="r" /> : null}
                {f.body === null ? null : <div style={{ margin: '4px 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{f.body.length > 280 ? `${f.body.slice(0, 280)}…` : f.body}</div>}
                <small>{f.author} · {f.studio} · {f.country} · {ago(f.at, now)}</small></div>
              {f.hidden ? (
                <Btn c="g sm" testId="cms-forum-show" onClick={() => open(<ConfirmBox msg={`Put this ${what.toLowerCase()} back on the forum?`} label="Show again" reason
                  onYes={async (reason) => { const x = await send('/api/admin/forum/show', 'POST', { kind: f.kind, id: f.id, reason }); if (x.error !== null) return x.error; toast('Back on the forum'); refresh(); return null; }} />)}>Show again</Btn>
              ) : (
                <Btn c="no sm" testId="cms-forum-hide" onClick={() => open(<ConfirmBox msg={`Hide this ${what.toLowerCase()} from every studio?${f.kind === 'forum_post' ? ' Its replies go with it.' : ''}`} label="Hide" reason
                  onYes={async (reason) => { const x = await send('/api/admin/moderation/hide', 'POST', { kind: f.kind, id: f.id, reason }); if (x.error !== null) return x.error; toast('Hidden from the forum'); refresh(); return null; }} />)}>Hide</Btn>
              )}
            </div>
          );
        })}
      </div>
    );
  } else if (reports.state === 'refused') body = <Empty>{reports.error}</Empty>;
  else {
    body = open_.length === 0 ? <Empty>No open reports.</Empty> : (
      <div className={cx('lst')}>
        {open_.map((r) => (
          <div key={r.id} className={cx('li')} style={{ padding: '12px 14px' }} data-report={r.id}>
            <span style={{ color: '#c33' }}><Icon n="flag" s={18} /></span>
            <div style={{ flex: 1 }}><b>{KIND_WORDS[r.kind] ?? r.kind}: {r.title || r.targetId}</b>
              <small>{REASON_WORDS[r.reason] ?? r.reason}{r.note ? ` (${r.note})` : ''} · reported by {r.reporter}{r.reports > 1 ? ` and ${r.reports - 1} more` : ''} · {ago(r.at, now)}</small></div>
            <Btn c="g sm" onClick={() => open(<ConfirmBox msg={`Dismiss the report on "${r.title || r.targetId}"? The item stays up.`} label="Dismiss" reason
              onYes={async (reason) => { const x = await send(`/api/admin/moderation/${r.id}/dismiss`, 'POST', { reason }); if (x.error !== null) return x.error; toast('Report dismissed'); refresh(); return null; }} />)}>Dismiss</Btn>
            <Btn c="no sm" onClick={() => open(<ConfirmBox msg={`Remove "${r.title || r.targetId}" from everyone's view? Its poster is told it was hidden.`} label="Remove content" reason
              onYes={async (reason) => { const x = await send('/api/admin/moderation/hide', 'POST', { kind: r.kind, id: r.targetId, reason }); if (x.error !== null) return x.error; toast('Content removed'); refresh(); return null; }} />)}>Remove content</Btn>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={cx('card')} data-card style={{ minHeight: 380 }}>
      <Tabs tabs={[{ k: 'signup', l: 'Sign-ups', n: signups.length }, { k: 'kyc', l: 'KYC check', n: kyc.length }, { k: 'reports', l: 'Reports', n: open_.length }, { k: 'listings', l: 'Marketplace listings', n: waiting.length }, { k: 'forum', l: 'Forum' }]} cur={tab} onPick={setTab} />
      {body}
    </div>
  );
}
