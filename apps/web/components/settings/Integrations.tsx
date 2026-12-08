'use client';

/**
 * INTEGRATIONS — sir's Connected apps (7 December 2026), each as it really stands.
 *
 *   Pinterest        the person's own connection (routes/pinterest.ts): Connect goes to Pinterest and
 *                    back to the mood boards; Disconnect removes it. A server with no Pinterest app says so.
 *   YouTube          not connected: YouTube's terms do not allow downloading a video, so a transcript is
 *                    pasted instead (routes/transcription.ts, D16).
 *   WhatsApp, Google Drive, Google Calendar
 *                    not connected yet, and no button pretends otherwise. What the app does instead is
 *                    named: an export is a zip linked by mail, a booked call comes with a calendar invite.
 *
 * For owners and admins, the services the studio runs on follow (the control room's Connections), named
 * and never keyed.
 */
import { useState } from 'react';

import { Card, Pill, Row, Said, Unread, send, useLoad } from './parts';

interface Pinterest { connected: boolean; username: string | null; status: string | null }
interface Service { key: string; name: string; state: string; words: string; lastSentAt?: string | null }

export function Integrations({ controls }: { controls: boolean }): React.ReactElement {
  return (
    <div data-testid="s7set-integ">
      <Card title="Connected apps">
        <PinterestRow />
        <Row label="▶ YouTube" desc="YouTube’s terms do not allow downloading a video to transcribe it; paste its transcript into Video transcription instead" testid="s7set-app" data={{ 'data-app': 'youtube' }}>
          <Pill>Not connected</Pill>
        </Row>
        <Row label="💬 WhatsApp" desc="Approvals and reminders: not connected yet. Notifications come by e-mail and on the bell." testid="s7set-app" data={{ 'data-app': 'whatsapp' }}>
          <Pill>Not connected yet</Pill>
        </Row>
        <Row label="📁 Google Drive" desc="Saving documents and exports: not connected yet. An export is a zip whose link is mailed to you." testid="s7set-app" data={{ 'data-app': 'drive' }}>
          <Pill>Not connected yet</Pill>
        </Row>
        <Row label="📅 Google Calendar" desc="Booked calls and fittings: not connected yet. A booked call is mailed with a calendar invite any calendar opens." testid="s7set-app" data={{ 'data-app': 'calendar' }}>
          <Pill>Not connected yet</Pill>
        </Row>
      </Card>
      {controls ? <Services /> : null}
    </div>
  );
}

function PinterestRow(): React.ReactElement {
  const [load, reload] = useLoad<Pinterest>('/api/pinterest/status');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const connect = async (): Promise<void> => {
    setBusy(true);
    const r = await fetch('/api/pinterest/connect/start').catch(() => null);
    const body = await r?.json().catch(() => null) as { url?: unknown } | null;
    if (r === null || r === undefined || !r.ok || typeof body?.url !== 'string') { setBusy(false); setSaid({ ok: false, text: 'Could not start connecting. Try again.' }); return; }
    window.location.href = body.url;
  };
  // A server with no Pinterest app answers 404 with its own sentence; that is a fact about the server, not a failed read.
  const off = load.state === 'refused' && /not set up/i.test(load.error);
  const p = load.state === 'ok' ? load.value : null;
  /* No wrapper around the row: his `.st-row:last-child` would take away the line under it. */
  return (
      <Row label="📌 Pinterest" testid="s7set-app" data={{ 'data-app': 'pinterest' }}
        desc={<>{p !== null && p.connected ? `Import boards into mood boards · connected as ${p.username ?? 'your Pinterest account'}${p.status === 'needs_reconnect' ? ' · Pinterest asked us to reconnect' : ''}` : 'Import boards into mood boards'}<Said said={said} testid="s7set-pinterest-said" inline /></>}>
        {off ? <Pill testid="s7set-pinterest-state">Not set up on this server</Pill>
          : load.state === 'loading' ? <Unread load={load} />
            : load.state === 'refused' ? <Pill testid="s7set-pinterest-state">Could not be checked</Pill>
              : p !== null && p.connected ? (
                <>
                  <Pill ok={p.status === 'active'} testid="s7set-pinterest-state">{p.status === 'active' ? 'Connected' : 'Reconnect'}</Pill>
                  {p.status === 'active' ? null : <button type="button" className="sv-btn sv-gh sv-sm" disabled={busy} onClick={() => { void connect(); }}>Reconnect</button>}
                  <button type="button" className="sv-btn sv-gh sv-sm" data-testid="s7set-pinterest-disconnect" onClick={() => {
                    void send('/api/pinterest/disconnect', 'POST').then(async (r) => { setSaid(r.ok ? { ok: true, text: 'Pinterest is disconnected.' } : { ok: false, text: r.error ?? 'Not disconnected.' }); await reload(); });
                  }}>Disconnect</button>
                </>
              ) : (
                <>
                  <Pill testid="s7set-pinterest-state">Not connected</Pill>
                  <button type="button" className="sv-btn sv-gh sv-sm" disabled={busy} onClick={() => { void connect(); }} data-testid="s7set-pinterest-connect">{busy ? 'Connecting…' : 'Connect'}</button>
                </>
              )}
      </Row>
  );
}

/** The control room's Connections: each service by name, never a key. */
function Services(): React.ReactElement {
  const [load] = useLoad<{ services: Service[] }>('/api/org/connections');
  return (
    <div data-testid="ops-connections">
      <Card title="Services the studio runs on" extra={<p className="sv-st-note">The platform team sets these up. No key, and no part of one, is ever shown.</p>}>
        {load.state !== 'ok' ? <div className="sv-st-row"><Unread load={load} /></div> : load.value.services.map((s) => (
          <Row key={s.key} label={s.name} testid="ops-service" data={{ 'data-service': s.key, 'data-state': s.state }}
            desc={s.key === 'email' && s.lastSentAt !== undefined ? (s.lastSentAt === null ? 'Nothing sent yet' : `Last sent ${new Date(s.lastSentAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}`) : undefined}>
            <Pill ok={s.state === 'ready'} testid="ops-service-state">{s.words}</Pill>
          </Row>
        ))}
      </Card>
    </div>
  );
}
