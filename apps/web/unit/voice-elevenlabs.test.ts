/**
 * WHOSE VOICE THE PAGES SAY IT IS, when the server reads in ElevenLabs' voice (SPEECH_PROVIDER=elevenlabs; GET
 * /api/speech/voice answers `service: "ElevenLabs"`), and before the server has said which (lib/useServerVoice.ts).
 *
 * The disclosure must name the service the words are actually sent to: ElevenLabs once the server says so, and no
 * service by name until then — never OpenAI on a server that does not use it.
 */
import { describe, expect, it } from 'vitest';

import { UNREAD_VOICE } from '../lib/useServerVoice';
import { OWN_FILE_NOT_SENT, ownFileLine, UNREAD_VOICE_SERVICE, VOICE_BY_OPENAI, voiceByLine } from '../lib/voice';

describe('whose voice it is, under ElevenLabs', () => {
  it('names ElevenLabs as where the words go, and says it is not a person', () => {
    expect(voiceByLine('ElevenLabs')).toBe('Voice by ElevenLabs: an AI-generated voice, not a person. Answers read aloud are sent to ElevenLabs to be spoken.');
    expect(ownFileLine('ElevenLabs')).toBe('An answer that quotes your own file is never sent to ElevenLabs.');
    expect(voiceByLine('ElevenLabs')).not.toMatch(/OpenAI/);
  });

  it('before the server has said, names no service — not OpenAI', () => {
    expect(UNREAD_VOICE).toEqual({ service: UNREAD_VOICE_SERVICE, pieceChars: null });
    const line = voiceByLine(UNREAD_VOICE.service);
    expect(line).toBe('Voice by the server’s speech service: an AI-generated voice, not a person. Answers read aloud are sent to the server’s speech service to be spoken.');
    expect(line).not.toMatch(/OpenAI|ElevenLabs/);
    expect(ownFileLine(UNREAD_VOICE.service)).toBe('An answer that quotes your own file is never sent to the server’s speech service.');
  });

  it('OpenAI\'s own words are unchanged, letter for letter', () => {
    expect(voiceByLine('OpenAI')).toBe(VOICE_BY_OPENAI);
    expect(ownFileLine('OpenAI')).toBe(OWN_FILE_NOT_SENT);
  });
});
