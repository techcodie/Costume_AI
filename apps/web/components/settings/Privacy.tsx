'use client';

/**
 * PRIVACY — sir's Your data and AI, and Legal and consent (7 December 2026), with the person's
 * verification documents (0165), which are the most private thing anyone gives the app.
 *
 *   Your data and AI   which model provider writes the parts a model writes, set on the server and
 *                      read-only here; a fake one says so, and says the breakdown is not a model's.
 *   Verification       the KYC state and the Aadhaar and PAN uploads, opened only by the CostumeAI team.
 *   Newsletter         his marketing consent: newsletters and offers from the platform (0215), the same
 *                      state the unsubscribe link in every such email changes.
 *   Legal and consent  the terms, privacy, cookie and refund pages the platform team publishes.
 *
 * Not drawn, because nothing stores them: his switches for training on projects, keeping history, how
 * long data is kept, sharing boards by default and a public Marketplace profile, and his consent forms
 * and consent record. A switch that records nothing would be a promise the app does
 * not keep.
 */
import Link from 'next/link';
import { useState } from 'react';

import { aiServiceLines, type AiServiceSettings } from '../../lib/ai-services';
import { Card, Pill, Row, Said, Switch, Unread, getJson, send, useLoad } from './parts';

type Settings = AiServiceSettings;
interface Kyc { status: 'not_submitted' | 'pending' | 'verified' | 'rejected'; documents: { kind: 'aadhaar' | 'pan'; uploadedAt: string }[] }

const KYC_WORDS: Record<Kyc['status'], string> = {
  not_submitted: 'Not submitted. Upload your Aadhaar and PAN card to be verified.',
  pending: 'Waiting for the CostumeAI team to check your documents.',
  verified: 'Verified by the CostumeAI team.',
  rejected: 'Not accepted. Upload clearer pictures of your documents and they will be checked again.',
};
const MAX = 5 * 1024 * 1024;

export function Privacy(): React.ReactElement {
  return (
    <div data-testid="s7set-privacy">
      <DataAndAi />
      <Verification />
      <Newsletter />
      <Card title="Legal and consent" testid="s7set-legal">
        <Row label="Terms of use" desc="What you agree to when you use Costume AI"><Link className="sv-st-a" href="/legal/terms">Read</Link></Row>
        <Row label="Privacy policy" desc="What we collect and who can see it"><Link className="sv-st-a" href="/legal/privacy">Read</Link></Row>
        <Row label="Cookie policy" desc="Which cookies we use"><Link className="sv-st-a" href="/legal/cookies">Read</Link></Row>
        <Row label="Refund policy" desc="When a payment is refunded"><Link className="sv-st-a" href="/legal/refunds">Read</Link></Row>
      </Card>
    </div>
  );
}

/** The model provider in force (GET /v1/settings), the most consequential fact about "your data and AI". */
function DataAndAi(): React.ReactElement {
  const [load] = useLoad<Settings>('/api/settings');
  if (load.state === 'refused') {
    return (
      <Card title="Your data and AI">
        <div className="sv-st-row" data-testid="cfg-failed">
          <div><b>The settings could not be read</b><small>This is a failed request, not a production with nothing configured. Reload the page.</small></div>
        </div>
      </Card>
    );
  }
  return (
    <Card title="Your data and AI">
      {load.state !== 'ok' ? <div className="sv-st-row"><Unread load={load} /></div> : (
        <>
          <Row label="Model provider" testid="cfg-llm" data={{ 'data-provider': load.value.llm.provider }}
            desc={<span data-testid="cfg-llm-readonly"><b className="s7set-inline">Read-only here.</b> Set on the server, which uses the fake provider outside production so a forgotten setting cannot bill anybody. Ships as {load.value.llm.shipsAs}.</span>}>
            <Pill ok={!load.value.llm.fake} testid="cfg-llm-provider">{load.value.llm.provider}</Pill>
          </Row>
          {aiServiceLines(load.value).map((line) => (
            <Row key={line.key} label={line.label} testid={`cfg-ai-${line.key}`} {...(line.note === null ? {} : { desc: line.note })}>
              <span>{line.value}</span>
            </Row>
          ))}
          {load.value.llm.fake ? (
            <div className="sv-st-row">
              <small className="s7set-warn" data-testid="cfg-llm-fake">
                ⚠ FAKE PROVIDER — none of this was written by a model. Mood, costume briefs and alias suggestions are placeholder
                text. The breakdown itself is unaffected: scene boundaries, scene numbers and speaking characters are parsed
                deterministically and never come from a model.
              </small>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** A person's own Aadhaar and PAN (0165): straight to storage under their own key, opened only by the CostumeAI team. */
function Verification(): React.ReactElement {
  const [kyc, setKyc] = useState<Kyc | null>(null);
  const [load, reload] = useLoad<Kyc>('/api/me/kyc');
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const shown = kyc ?? (load.state === 'ok' ? load.value : null);
  const has = (k: 'aadhaar' | 'pan'): boolean => shown?.documents.some((d) => d.kind === k) === true;
  const upload = (kind: 'aadhaar' | 'pan', file: File | undefined): void => {
    if (file === undefined) return;
    if (file.size > MAX) { setSaid({ ok: false, text: 'A document is 5 MB at most.' }); return; }
    const reader = new FileReader();
    reader.onload = () => {
      setSaid({ ok: true, text: 'Uploading…' });
      void fetch('/api/me/kyc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, dataUrl: reader.result }) })
        .then(async (r) => {
          const b = (await r.json().catch(() => null)) as { error?: string } | null;
          if (!r.ok) { setSaid({ ok: false, text: b?.error ?? 'The document was not uploaded.' }); return; }
          setSaid({ ok: true, text: `${kind === 'aadhaar' ? 'Aadhaar' : 'PAN card'} uploaded.` });
          const k = await getJson<Kyc>('/api/me/kyc');
          if (k.state === 'ok') setKyc(k.value); else await reload();
        }, () => setSaid({ ok: false, text: 'The document was not uploaded. Check the connection and try again.' }));
    };
    reader.readAsDataURL(file);
  };
  return (
    <div data-testid="settings-kyc">
      <Card title="Verification (KYC)" extra={<><Said said={said} testid="s7set-kyc-said" /><p className="sv-st-note">Only the CostumeAI team can open your documents, and every time they do it is written in their log.</p></>}>
        <Row label="Status" desc={<span data-testid="settings-kyc-status">{shown !== null ? KYC_WORDS[shown.status] : load.state === 'refused' ? 'Your verification could not be read.' : 'Reading…'}</span>}>
          {shown === null ? null : <Pill ok={shown.status === 'verified'}>{shown.status === 'not_submitted' ? 'Not submitted' : shown.status === 'pending' ? 'Pending' : shown.status === 'verified' ? 'Verified' : 'Not accepted'}</Pill>}
        </Row>
        {load.state === 'refused' && kyc === null ? <div className="sv-st-row"><Unread load={load} /></div> : null}
        {(['aadhaar', 'pan'] as const).map((k) => (
          <Row key={k} label={k === 'aadhaar' ? 'Aadhaar' : 'PAN card'} desc={has(k) ? 'Uploaded. A new one replaces it.' : 'A JPG, PNG, WebP or PDF, 5 MB at most'}>
            <label className="sv-btn sv-gh sv-sm s7set-file">
              {has(k) ? 'Replace' : 'Upload'}
              <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => upload(k, e.target.files?.[0])} data-testid={`my-kyc-${k}`} />
            </label>
          </Row>
        ))}
      </Card>
    </div>
  );
}

/**
 * Newsletters and offers from the platform (0215). Switching on is subscribing, and sends the welcome
 * for people subscribing when one is switched on in the CMS; switching off is the unsubscribe link's
 * own change. Emails about the person's own account are not affected either way.
 */
function Newsletter(): React.ReactElement {
  const [load] = useLoad<{ state: 'subscribed' | 'unsubscribed' | 'not_subscribed' }>('/api/me/newsletter');
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const shown = on ?? (load.state === 'ok' ? load.value.state === 'subscribed' : null);
  const change = async (next: boolean): Promise<void> => {
    setBusy(true);
    const r = await send('/api/me/newsletter', 'PUT', { on: next });
    setBusy(false);
    if (!r.ok) { setSaid({ ok: false, text: r.error ?? 'Nothing was changed.' }); return; }
    setOn(next);
    setSaid({ ok: true, text: next ? 'Subscribed.' : 'Unsubscribed. No more newsletters or offers.' });
  };
  return (
    <Card title="Newsletter" testid="settings-newsletter" extra={<Said said={said} testid="settings-newsletter-said" />}>
      <Row label="Newsletters and offers" desc="News, offers and updates from Costume AI Studio, by email. Emails about your own account always come.">
        {shown === null ? <Unread load={load} /> : <Switch on={shown} label="Newsletters and offers" disabled={busy} onChange={(v) => void change(v)} testid="settings-newsletter-switch" />}
      </Row>
    </Card>
  );
}
