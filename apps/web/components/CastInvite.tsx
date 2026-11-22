'use client';

/**
 * INVITE THE ACTOR WHO PLAYS THIS CHARACTER (Update 5, Prompt 6; Appendix J,
 * J.3): an email, and a mail with a link. The actor signs up from it as cast,
 * on this production, playing this character, and lands in the cast portal,
 * where they keep their own chart and may share it with the team.
 *
 * Over the API's own invitation route (`POST /v1/projects/:id/invitations`),
 * which decides everything that matters: who may invite (owners, admins and
 * designers, once their email is confirmed), that the character is in the
 * production, and the link's fourteen days. This screen says what it answered,
 * in its words, and where the mail is — never "sent" before the mail's row is.
 */
import { useState } from 'react';

import { MailState } from './MailState';

export function CastInvite({ projectId, characterId, characterName }: {
  projectId: string; characterId: string; characterName: string;
}): React.ReactElement {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ email: string; mailId: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const invite = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    try {
      const r = await fetch(`/api/project-records/${encodeURIComponent(projectId)}/invitations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), persona: 'cast', projectRole: 'cast', characterId }),
      });
      const b = await r.json().catch(() => ({})) as { mailId?: unknown; error?: unknown };
      if (r.ok && typeof b.mailId === 'string') {
        setSent({ email: email.trim(), mailId: b.mailId });
        setEmail('');
      } else {
        setProblem(typeof b.error === 'string' ? b.error : `The studio answered ${r.status}. Nobody was invited.`);
      }
    } catch {
      setProblem('The studio could not be reached. Nobody was invited.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="iws__panel" aria-label={`Invite the actor who plays ${characterName}`} data-testid="cast-invite">
      <h3 className="iws__title">Invite the actor to their cast portal</h3>
      <p className="know__hint">
        They sign up from the mailed link as {characterName}&rsquo;s actor, see this production&rsquo;s scenes and looks, and can share their own size chart with you.
      </p>
      <form className="iws__tools" onSubmit={(e) => { e.preventDefault(); void invite(); }}>
        <input
          className="phx__input" type="email" required autoComplete="off" maxLength={200}
          placeholder="The actor’s email" aria-label="The actor’s email"
          value={email} onChange={(e) => setEmail(e.target.value)} data-testid="cast-invite-email"
        />
        <button type="submit" className="button button--primary button--sm" disabled={busy || email.trim() === ''} data-testid="cast-invite-send">
          Invite
        </button>
      </form>
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="cast-invite-problem">{problem}</p>}
      {sent === null ? null : (
        <p className="know__hint" data-testid="cast-invite-sent" data-email={sent.email}>
          Invited {sent.email}: <MailState mailId={sent.mailId} sentLabel="Sent" />
        </p>
      )}
    </section>
  );
}
