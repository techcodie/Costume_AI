'use client';

/**
 * WHERE A MAIL IS, IN THE MAIL'S OWN WORDS (Update 5, Prompt 7): "Sending…",
 * "Sent", "Could not send: …". Read from `/v1/mail/<id>/status` until it is
 * settled; nothing on a screen says "sent" before the mail's row does.
 */
import { useEffect, useRef, useState } from 'react';

export function MailState({ mailId, sentLabel = 'Sent', onSent }: { mailId: string; sentLabel?: string; onSent?: () => void }): React.ReactElement {
  const [s, setS] = useState<{ status: string; label: string } | null>(null);
  const onSentRef = useRef(onSent);
  onSentRef.current = onSent;
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const read = async (): Promise<void> => {
      const r = await fetch(`/api/mail/${encodeURIComponent(mailId)}/status`, { cache: 'no-store' }).catch(() => null);
      const body = r !== null && r.ok ? await r.json() as { status: string; label: string } : { status: 'unread', label: 'Whether it was sent could not be read.' };
      if (!live) return;
      setS(body);
      if (body.status === 'queued' || body.status === 'sending') timer = setTimeout(() => { void read(); }, 2000);
      else if (body.status === 'sent') onSentRef.current?.();
    };
    void read();
    return () => { live = false; if (timer !== null) clearTimeout(timer); };
  }, [mailId]);
  if (s === null) return <span className="mail-state" aria-live="polite" data-testid="mail-state" data-status="reading">Checking…</span>;
  return (
    <span className={`mail-state is-${s.status}`} role={s.status === 'failed' || s.label.startsWith('Could not') ? 'alert' : 'status'} data-testid="mail-state" data-status={s.status}>
      {s.status === 'sent' ? sentLabel : s.label}
    </span>
  );
}
