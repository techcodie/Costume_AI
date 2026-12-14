'use client';

/**
 * INTEGRATIONS — sir's Connected apps (7 December 2026), each as it really stands.
 *
 *   Pinterest        nothing to connect (sir's decision, 14 December 2026): a link to a public pin, board
 *                    or profile is pasted on a mood board and Pinterest's own embed shows it. No Pinterest
 *                    app, no account and no import, so no button pretends otherwise.
 *   YouTube          not connected: YouTube's terms do not allow downloading a video, so a transcript is
 *                    pasted instead (routes/transcription.ts, D16).
 *   WhatsApp, Google Drive, Google Calendar
 *                    not connected yet, and no button pretends otherwise. What the app does instead is
 *                    named: an export is a zip linked by mail, a booked call comes with a calendar invite.
 *
 * For owners and admins, the services the studio runs on follow (the control room's Connections), named
 * and never keyed.
 */
import { Card, Pill, Row, Unread, useLoad } from './parts';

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

/** Pinterest works by link: nothing to connect, so the row says how it works instead of offering a button. */
function PinterestRow(): React.ReactElement {
  return (
    <Row label="📌 Pinterest" testid="s7set-app" data={{ 'data-app': 'pinterest' }}
      desc="Paste the link of a public pin, board or profile on a mood board, and Pinterest shows it there itself. No account to connect.">
      <Pill ok testid="s7set-pinterest-state">Works by link</Pill>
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
