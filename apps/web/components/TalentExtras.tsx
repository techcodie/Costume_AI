'use client';

/**
 * A FREELANCER'S PROFILE, WHAT preview36 ADDED (layers 26 and 34 `portfolio`
 * and `hireForm`): hire them for a production, messages, documents and notes,
 * and their charges.
 *
 * HIRE is real: it records a job with them through the talent jobs route, the
 * same one the Community page uses, on the production chosen (the job's own
 * column). The date it is needed by has no column, so it is written into the
 * brief, where it can be read. Nothing is sent to them: a freelancer here has
 * no account, and the panel says to email or call to agree it.
 *
 * MESSAGES go to their email, Reply-To you, so their answer arrives in your own
 * inbox; each says where its mail is (Update 5, Prompt 7). DOCUMENTS & NOTES and
 * CHARGES are saved for the team (Update 5,
 * Prompt 5: `lib/use-kept-collection.ts`). The design's simulated
 * replies, made-up experience, languages and availability are not copied.
 */
import { useCallback, useEffect, useState } from 'react';

import { fileUrl, uploadFile } from '../lib/files';
import { orgKey } from '../lib/import-bridge';
import { newId } from '../lib/new-id';
import { mailtoLink, telLink } from '../lib/project-preview';
import { useKeptCollection, type TalentKept } from '../lib/use-kept-collection';
import { KeptImports } from './KeptImports';
import { MailState } from './MailState';
import { toast } from './Toast';
import { RecordNote } from './RecordNote';

interface SentMessage { id: string; text: string; at: string; mailId: string | null }
const EMPTY_TEAM: TalentKept = { notes: '', docs: [], charges: [] };
const MAX_DOC_BYTES = 20 * 1024 * 1024;

export function TalentExtras({ orgId, talent, productions, onHired }: {
  orgId: string;
  talent: { id: string; name: string; role: string; email: string | null; phone: string | null };
  productions: { id: string; title: string }[];
  /** Called once a job is recorded, so the profile's own job list reloads. */
  onHired: () => void;
}): React.ReactElement {
  const [messages, setMessages] = useState<SentMessage[] | null | 'unread'>(null);
  const [sending, setSending] = useState(false);
  const [msgProblem, setMsgProblem] = useState<string | null>(null);
  const loadMessages = useCallback(async (): Promise<void> => {
    const r = await fetch(`/api/talent-messages/${encodeURIComponent(talent.id)}`, { cache: 'no-store' }).catch(() => null);
    setMessages(r !== null && r.ok ? ((await r.json()) as { messages: SentMessage[] }).messages : 'unread');
  }, [talent.id]);
  useEffect(() => { void loadMessages(); }, [loadMessages]);
  const team = useKeptCollection<TalentKept>('talent', talent.id, EMPTY_TEAM, true);
  const kept = team.value;
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [hire, setHire] = useState({ projectId: productions[0]?.id ?? '', neededBy: '', brief: '', budget: '' });
  const [hiring, setHiring] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const teamReady = team.state === 'ready';
  const mail = talent.email === null ? null : mailtoLink(talent.email);
  const tel = talent.phone === null ? null : telLink(talent.phone);
  const sendMessage = async (text: string): Promise<void> => {
    setSending(true); setMsgProblem(null);
    try {
      const r = await fetch(`/api/talent-messages/${encodeURIComponent(talent.id)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body: text }) });
      const a = await r.json().catch(() => ({})) as { error?: string };
      if (!r.ok) { setMsgProblem(a.error ?? `Not sent: the studio answered ${r.status}.`); return; }
      setMessage('');
      await loadMessages();
    } catch {
      setMsgProblem('The studio could not be reached. Nothing was sent.');
    } finally {
      setSending(false);
    }
  };
  const set = (patch: Partial<TalentKept>): void => { void team.save({ ...team.value, ...patch }); };

  const recordHire = async (): Promise<void> => {
    const production = productions.find((p) => p.id === hire.projectId);
    if (production === undefined) { setProblem('Choose the production.'); return; }
    if (hire.brief.trim() === '') { setProblem('Write what you are hiring them for.'); return; }
    setHiring(true); setProblem(null);
    try {
      const r = await fetch('/api/talent-jobs', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: (hire.brief.trim().split('\n')[0] ?? '').slice(0, 200),
          brief: `${hire.brief.trim()}${hire.neededBy === '' ? '' : `\n\nNeeded by ${hire.neededBy}.`}`.slice(0, 4000),
          role: talent.role,
          budgetNote: hire.budget.trim() === '' ? null : hire.budget.trim().slice(0, 80),
          talentId: talent.id,
          projectId: production.id,
        }),
      });
      if (!r.ok) {
        const body = (await r.json().catch(() => ({}))) as { error?: string };
        setProblem(`The job was not recorded: ${body.error ?? `the server answered ${r.status}`}.`);
        return;
      }
      setHire({ ...hire, brief: '', budget: '', neededBy: '' });
      toast(`Job recorded with ${talent.name}. Nothing was sent to them.`);
      onHired();
    } finally {
      setHiring(false);
    }
  };

  return (
    <>
      <section className="tprof__panel" aria-label={`Hire ${talent.name}`} data-testid="talent-hire">
        <h3 className="tprof__panel-title">Hire {talent.name}</h3>
        <p className="tprof__muted">This records the job for your team. Nothing is sent to {talent.name}: email or call to agree it.</p>
        <div className="tex__grid">
          <label className="gig__field"><span>For the production</span>
            <select className="phx__input" value={hire.projectId} onChange={(e) => setHire({ ...hire, projectId: e.target.value })} data-testid="talent-hire-project">
              {productions.length === 0 ? <option value="">No productions could be read</option> : null}
              {productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select></label>
          <label className="gig__field"><span>Needed by</span>
            <input className="phx__input" type="date" value={hire.neededBy} onChange={(e) => setHire({ ...hire, neededBy: e.target.value })} data-testid="talent-hire-date" /></label>
          <label className="gig__field"><span>Budget</span>
            <input className="phx__input" placeholder="₹25,000" value={hire.budget} onChange={(e) => setHire({ ...hire, budget: e.target.value })} data-testid="talent-hire-budget" /></label>
          <label className="gig__field gig__field--wide"><span>What you are hiring them for</span>
            <textarea className="phx__input" rows={3} value={hire.brief} onChange={(e) => setHire({ ...hire, brief: e.target.value })} data-testid="talent-hire-brief" /></label>
        </div>
        <button type="button" className="button button--primary button--sm" disabled={hiring} onClick={() => { void recordHire(); }} data-testid="talent-hire-save">
          {hiring ? 'Recording…' : 'Record the job'}
        </button>
        {problem === null ? null : <p className="tlib__error" role="alert" data-testid="talent-hire-problem">{problem}</p>}
      </section>

      <section className="tprof__panel" aria-label="Messages" data-testid="talent-messages">
        <h3 className="tprof__panel-title">Messages</h3>
        <KeptImports orgId={orgId} collection="talent-messages" ownerId={talent.id} onMoved={loadMessages} />
        {messages === null ? <p className="tprof__muted" aria-live="polite">Reading the messages…</p>
          : messages === 'unread' ? <p className="tlib__error" role="alert" data-testid="talent-messages-unread">The messages could not be read.</p>
            : messages.length === 0 ? <p className="tprof__muted">No messages yet.</p> : (
              <ol className="tex__messages">
                {messages.map((m) => (
                  <li key={m.id} data-testid="talent-message" data-message={m.id}>
                    <span>{m.text}</span>
                    <small>{new Date(m.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {m.mailId === null ? 'kept before messages could be sent' : <MailState mailId={m.mailId} />}</small>
                  </li>
                ))}
              </ol>
            )}
        <div className="tex__compose">
          <input className="phx__input" aria-label={`Message ${talent.name}`} placeholder={`Message ${talent.name}`} value={message} onChange={(e) => setMessage(e.target.value)} disabled={sending || talent.email === null} data-testid="talent-message-text" />
          <button
            type="button"
            className="button button--ghost button--sm"
            disabled={sending || message.trim() === '' || talent.email === null}
            onClick={() => { void sendMessage(message.trim()); }}
            data-testid="talent-message-send"
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
        {msgProblem === null ? null : <p className="tlib__error" role="alert" data-testid="talent-message-problem">{msgProblem}</p>}
        <p className="tprof__muted" data-testid="talent-message-note">
          {talent.email === null
            ? `${talent.name} has no email recorded, so a message cannot reach them. Add one to their profile.`
            : `Sent to ${talent.email}; their answer comes back to your own inbox.`}
          {mail === null && tel === null ? '' : ' Or reach them directly:'}
          {mail === null ? null : <> <a href={mail}>{talent.email}</a></>}
          {tel === null ? null : <> <a href={tel}>{talent.phone}</a></>}
        </p>
      </section>

      <section className="tprof__panel" aria-label="Documents and notes" data-testid="talent-docs">
        <h3 className="tprof__panel-title">Documents &amp; notes</h3>
        <RecordNote state={team.state} what="The documents, notes and charges" />
        {team.error === null ? null : <p className="tlib__error" role="alert" data-testid="talent-save-error">Not saved: {team.error}</p>}
        <KeptImports orgId={orgId} collection="talent" ownerId={talent.id} onMoved={team.reload} />
        {!teamReady ? null : kept.docs.length === 0 ? <p className="tprof__muted">No documents kept.</p> : (
          <ul className="tex__docs">
            {kept.docs.map((d) => (
              <li key={d.id} data-testid="talent-doc" data-doc={d.id}>
                <span>{d.name}</span>
                <small>{Math.max(1, Math.round(d.size / 1024))} KB</small>
                <button type="button" className="room__link" onClick={() => {
                  void (async () => {
                    const at = await fileUrl(d.fileId);
                    const blob = 'url' in at ? await fetch(at.url).then((res) => (res.ok ? res.blob() : null)).catch(() => null) : null;
                    if (blob === null) { toast('That file could not be read; try again.'); return; }
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url; a.download = d.name; a.click();
                    URL.revokeObjectURL(url);
                  })();
                }}>Download</button>
                <button type="button" className="room__link" onClick={() => { set({ docs: kept.docs.filter((x) => x.id !== d.id) }); }}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        <label className="button button--ghost button--sm know__upload">
          {uploading ? 'Uploading…' : '+ Keep a document'}
          <input
            type="file"
            accept="image/png,image/jpeg,application/pdf"
            className="visually-hidden"
            disabled={!teamReady || uploading}
            data-testid="talent-doc-add"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f === undefined) return;
              if (f.size > MAX_DOC_BYTES) { toast('That file is over 20 MB; documents are kept up to 20 MB.'); return; }
              setUploading(true);
              void uploadFile(f, { kind: 'document' }).then((up) => {
                setUploading(false);
                if (!up.ok) { toast(`The document was not uploaded: ${up.error}`); return; }
                set({ docs: [...kept.docs, { id: newId(), fileId: up.file.id, name: f.name, type: f.type, size: f.size, addedAt: new Date().toISOString() }] });
              });
            }}
          />
        </label>
        <label className="dcreate__field"><span>Notes</span>
          <textarea className="phx__input" rows={3} placeholder="How they work, what to ask for, what went well" value={kept.notes} onChange={(e) => set({ notes: e.target.value })} disabled={!teamReady} data-testid="talent-notes" /></label>
      </section>

      <section className="tprof__panel" aria-label="Charges" data-testid="talent-charges">
        <h3 className="tprof__panel-title">Charges</h3>
        <p className="tprof__muted">Their rates for each kind of work, as they quoted them to you.</p>
        {kept.charges.length === 0 ? null : (
          <table className="phx__table tex__charges">
            <thead><tr><th scope="col">Service</th><th scope="col">Unit</th><th scope="col">Charge</th><th scope="col" aria-label="Remove" /></tr></thead>
            <tbody>
              {kept.charges.map((c) => (
                <tr key={c.id} data-testid="talent-charge" data-charge={c.id}>
                  <td><input className="phx__input" aria-label="Service" value={c.service} onChange={(e) => set({ charges: kept.charges.map((x) => (x.id === c.id ? { ...x, service: e.target.value } : x)) })} data-testid="talent-charge-service" /></td>
                  <td><input className="phx__input" aria-label="Unit" placeholder="per design" value={c.unit} onChange={(e) => set({ charges: kept.charges.map((x) => (x.id === c.id ? { ...x, unit: e.target.value } : x)) })} /></td>
                  <td><input className="phx__input" aria-label="Charge" placeholder="₹2,800" value={c.charge} onChange={(e) => set({ charges: kept.charges.map((x) => (x.id === c.id ? { ...x, charge: e.target.value } : x)) })} data-testid="talent-charge-amount" /></td>
                  <td><button type="button" className="room__link" onClick={() => set({ charges: kept.charges.filter((x) => x.id !== c.id) })}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button type="button" className="button button--ghost button--sm" disabled={!teamReady} onClick={() => set({ charges: [...kept.charges, { id: newId(), service: '', unit: '', charge: '' }] })} data-testid="talent-charge-add">
          + Add a charge
        </button>
      </section>
    </>
  );
}
