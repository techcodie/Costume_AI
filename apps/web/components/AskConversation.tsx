'use client';

/**
 * ONE TURN OF A CONVERSATION WITH THE COSTUME AI HELPER (Update 5, Prompt
 * 10b), as the floating helper and the full `/ask` page both draw it: what was
 * asked, then the answer under "Answered by <model> from the app's guides",
 * with "Take me there →" when it names a page — or, when the guides do not
 * cover it, an offer to email the team or ask for a call. Prompt 7's forms
 * open in place.
 */
import Link from 'next/link';

import type { AskTurn } from '../lib/use-ask';
import { CallForm, EmailForm } from './CareForms';

/** The classes a turn is drawn with: the app's own, or the teacher's chat bubbles (components/studio/StudioChat.tsx). */
export interface AskTurnClasses { turn: string; asked: string; reply: string }
const ASK_CLASSES: AskTurnClasses = { turn: 'ask__turn', asked: 'ask__asked', reply: 'ask__reply' };

export function AskTurnView({ turn, me, pageName, onAsk, classes = ASK_CLASSES }: {
  turn: AskTurn;
  me: { name: string; email: string };
  /** The page the question was asked on, for the email and call request; null when none. */
  pageName: string | null;
  onAsk: (text: string) => void;
  classes?: AskTurnClasses;
}): React.ReactElement {
  const r = turn.reply;
  const team = (
    <div className="ask__chips">
      <button type="button" className="ask__chip" onClick={() => onAsk('Email our team')} data-testid="ask-offer-email">Email our team</button>
      <button type="button" className="ask__chip" onClick={() => onAsk('Schedule a call')} data-testid="ask-offer-call">Schedule a call</button>
    </div>
  );
  return (
    <li className={classes.turn} data-testid="ask-turn" data-turn={turn.id}>
      <p className={classes.asked}>{turn.asked}</p>
      <div className={classes.reply}>
        {r.kind === 'thinking' ? <p className="know__hint" data-testid="ask-thinking">Looking in the app&rsquo;s guides…</p> : null}
        {r.kind === 'answer' ? (
          <div className="ask__answer" data-testid="ask-answer" data-covered={r.value.covered ? 'yes' : 'no'}>
            <p>{r.value.answer}</p>
            {r.value.goTo === null ? null : <Link href={r.value.goTo.href} data-testid="ask-go">Take me there → {r.value.goTo.name}</Link>}
            <small className="know__hint" data-testid="ask-by">Answered by {r.value.modelLabel} from the app&rsquo;s guides</small>
            {r.value.covered ? null : <div data-testid="ask-none"><p>Our team can help:</p>{team}</div>}
          </div>
        ) : null}
        {r.kind === 'stopped' ? <div><p className="tlib__error" role="alert" data-testid="ask-stopped">{r.message}</p>{team}</div> : null}
        {r.kind === 'email' ? <EmailForm me={me} page={pageName} /> : null}
        {r.kind === 'call' ? <CallForm me={me} page={pageName} /> : null}
      </div>
    </li>
  );
}
