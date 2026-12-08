'use client';

/**
 * NOTIFICATIONS — sir's "Send me a message when…" and "Where" (7 December 2026).
 *
 * The first card is the app's own notification kinds (GET /v1/notifications/prefs), each with the
 * switch that says whether it is also e-mailed; every one is on the bell regardless (the same choices
 * as /account/notifications). "Where" states the three ways, as they are: e-mail, chosen above; the
 * bell, always; WhatsApp, not connected yet — the app sends no WhatsApp message.
 */
import { useEffect, useState } from 'react';

import { Card, Pill, Row, Said, Switch, Unread, send, useLoad } from './parts';

interface Kind { kind: string; what: string; email: boolean }

export function Notify(): React.ReactElement {
  const [load] = useLoad<{ kinds: Kind[] }>('/api/notifications/prefs');
  const [kinds, setKinds] = useState<Kind[] | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (load.state === 'ok') setKinds(load.value.kinds); }, [load]);

  const flip = async (k: Kind, email: boolean): Promise<void> => {
    if (kinds === null) return;
    const before = kinds;
    setKinds(kinds.map((x) => (x.kind === k.kind ? { ...x, email } : x)));
    const r = await send('/api/notifications/prefs', 'PUT', { kind: k.kind, email });
    if (!r.ok) { setKinds(before); setSaid({ ok: false, text: r.error ?? 'Not saved; try again.' }); } else setSaid(null);
  };

  return (
    <div data-testid="s7set-notify">
      <Card title="Send me a message when…" extra={<><Said said={said} testid="s7set-notify-said" /><p className="sv-st-note">Every notification is on your bell. A switch chooses whether it is also e-mailed to you.</p></>}>
        {kinds === null ? <div className="sv-st-row"><Unread load={load} /></div> : kinds.map((k) => (
          <Row key={k.kind} label={k.what} testid="s7set-notify-kind" data={{ 'data-kind': k.kind }}>
            <Switch on={k.email} label={`E-mail me: ${k.what}`} onChange={(on) => { void flip(k, on); }} testid="s7set-notify-email" />
          </Row>
        ))}
      </Card>
      <Card title="Where">
        <Row label="E-mail" desc="Kind by kind, above">
          {kinds === null ? null : <Pill ok={kinds.some((k) => k.email)} testid="s7set-notify-email-count">{kinds.filter((k) => k.email).length} of {kinds.length} kinds</Pill>}
        </Row>
        <Row label="WhatsApp" desc="Approvals and reminders on WhatsApp"><Pill testid="s7set-notify-whatsapp">Not connected yet</Pill></Row>
        <Row label="In the app" desc="The bell in the top bar holds every notification"><Pill ok>Always</Pill></Row>
      </Card>
    </div>
  );
}
