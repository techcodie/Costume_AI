'use client';

/**
 * TALK'S BUTTON AND BAR IN THE CHAT CORNER (sir's 19 December call: "how will voice work?"; lib/useTalk.ts runs it).
 *
 * The button says "Talk" and is pressed while Talk is on. The bar says what Talk is doing — Listening, Looking in
 * our library, Speaking — with Stop (stop saying the answer and listen again) and End talk; when Talk has paused, it
 * says why, with Listen again. Every button's name is its visible words. The moving dot is decoration, transform and
 * opacity only, and still under reduced motion (studio-assistant-media.css).
 *
 * While Talk is on the bar says, as every page with a microphone does (lib/speech.ts), that the browser's listening
 * and voice may run on its maker's servers. While the natural voice is on (feature.aiVoice), it says instead that the
 * answers are spoken by OpenAI's AI-generated voice, as OpenAI's usage policies ask (lib/voice.ts VOICE_BY_OPENAI),
 * and that an answer quoting the visitor's own file never goes there.
 *
 * What a screen reader is told as it happens: why Talk cannot start, why it paused, and a voice that failed. Each is
 * a live region there from the start and empty until needed, because a screen reader announces what is put in a
 * live region, not one that arrives already holding its words. "Listening…" and "Speaking…" are never announced:
 * said aloud on laptop speakers, they would come back through the open microphone as a question. The Talk button's
 * pressed state and the voice itself say what Talk is doing, and the line is there to read.
 */
import { talkLine } from '../../lib/assistant-talk';
import { TALK_LISTENS_NOTE, TALK_NOTE } from '../../lib/speech';
import type { Talk } from '../../lib/useTalk';
import { OWN_FILE_NOT_SENT, VOICE_BY_OPENAI } from '../../lib/voice';
import { StudioIcon } from './StudioIcon';

export function TalkToggle({ talk }: { talk: Talk }): React.ReactElement {
  return (
    <button type="button" className="sv-talk" aria-pressed={talk.on} onClick={() => (talk.on ? talk.end() : talk.start())}
      data-testid="assistant-talk" data-mode={talk.state.mode}>
      <StudioIcon n="mic" s={13} sw={2} />Talk
    </button>
  );
}

export function TalkBar({ talk }: { talk: Talk }): React.ReactElement {
  const s = talk.state;
  const why = talk.on ? null : talk.unsupported;
  return (
    <>
      {talk.on ? (
        <div className="sv-talk-bar" data-testid="assistant-talk-bar" data-mode={s.mode}>
          <span className="sv-talk-dot" aria-hidden="true" />
          <p data-testid="assistant-talk-status">{talkLine(s)}</p>
          {/* The words as they are heard: for the eye only, so a screen reader is not read every half-word. */}
          {talk.hearing === null ? null : <q className="sv-talk-heard" aria-hidden="true" data-testid="assistant-talk-heard">{talk.hearing}</q>}
          <span className="sv-talk-acts">
            {s.mode === 'speaking' || s.mode === 'asking' ? <button type="button" onClick={talk.hush} data-testid="assistant-talk-stop">Stop</button> : null}
            {s.mode === 'paused' ? <button type="button" onClick={talk.resume} data-testid="assistant-talk-resume">Listen again</button> : null}
            <button type="button" onClick={talk.end} data-testid="assistant-talk-end">End talk</button>
          </span>
          <small className="sv-talk-privacy" data-testid="assistant-talk-privacy" data-voice={talk.serverVoice ? 'openai' : 'browser'}>
            {talk.serverVoice ? `${TALK_LISTENS_NOTE} ${VOICE_BY_OPENAI} ${OWN_FILE_NOT_SENT}` : TALK_NOTE}
          </small>
          {/* Why Talk paused, for the ear: the line above says it to the eye. */}
          <span className="visually-hidden" role="status" data-testid="assistant-talk-paused">{s.mode === 'paused' ? talkLine(s) : null}</span>
          <small className="sv-talk-note" role="status" data-testid="assistant-talk-note">{talk.note}</small>
        </div>
      ) : null}
      <p className={why === null ? 'sv-talk-why' : 'sv-talk-bar sv-talk-why'} role="status" data-testid="assistant-talk-unsupported">{why}</p>
    </>
  );
}
