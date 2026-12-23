/**
 * VOICE NOTES IN THE CHAT, THE BROWSER'S PART (0246; lib/voice-notes.ts, lib/assistant-chats.tsx fileLine): which
 * names are voice notes, a length as a person reads it, a note's line in the chat in each state, the question its
 * words become, a recording's name and type, and the length a recording made here carries with it.
 */
import { describe, expect, it } from 'vitest';

import type { AssistantChatFile } from '../lib/assistant-chats-contract';
import { fileLine } from '../lib/assistant-chats';
import {
  durationOf, isVoiceName, QUESTION_MAX, questionOf, recordedName, recordedSeconds, recorderType, VOICE_ACCEPT, VOICE_FAILED, voiceFileLine,
  voiceLength, voiceTooBigLine, voiceTooLongLine,
} from '../lib/voice-notes';

const note = (over: Partial<AssistantChatFile>): AssistantChatFile => ({
  id: 'f1', chatId: 'c1', pageKey: '/', name: 'fitting.wav', kind: 'voice', bytes: 1000, status: 'ready', reason: null, pagesDone: 1, pagesTotal: 1,
  passages: 1, createdAt: '2026-12-24T10:00:00Z', seconds: 42, ...over,
});

describe('which files are voice notes', () => {
  it("takes his list and what a browser records, by the name's ending, in any case", () => {
    for (const n of ['a.mp3', 'B.WAV', 'c.m4a', 'd.ogg', 'e.webm', 'f.opus', 'g.oga']) expect(isVoiceName(n), n).toBe(true);
    for (const n of ['a.pdf', 'b.mp4', 'c.wav.txt', 'mp3', 'noending']) expect(isVoiceName(n), n).toBe(false);
    expect(VOICE_ACCEPT.split(',')).toEqual(['.mp3', '.wav', '.m4a', '.ogg', '.oga', '.opus', '.webm']);
  });
});

describe('a length, and a note in the chat', () => {
  it('reads a length as a person does', () => {
    expect([voiceLength(0), voiceLength(9.4), voiceLength(42), voiceLength(65), voiceLength(600), voiceLength(3723)])
      .toEqual(['0:00', '0:09', '0:42', '1:05', '10:00', '1:02:03']);
    expect(voiceLength(-3)).toBe('0:00');
  });

  it('says what is happening to a note: sending, being turned into words, its length, or why not', () => {
    expect(voiceFileLine(note({ status: 'waiting' }))).toBe('Voice note · 0:42 · Sending…');
    expect(voiceFileLine(note({ status: 'reading', seconds: null }))).toBe('Voice note · Turning it into words…');
    expect(voiceFileLine(note({ status: 'ready' }))).toBe('Voice note · 0:42');
    expect(voiceFileLine(note({ status: 'failed', reason: 'No words could be heard in this voice note. You can type the question instead.' })))
      .toBe('No words could be heard in this voice note. You can type the question instead.');
    // A failure with no reason is never a blank line.
    expect(voiceFileLine(note({ status: 'failed', reason: null }))).toBe(VOICE_FAILED);
  });

  it("the chat's file line uses the voice line for a voice note, and pages for a document", () => {
    expect(fileLine(note({ status: 'ready' }))).toBe('Voice note · 0:42');
    expect(fileLine(note({ kind: 'pdf', name: 'book.pdf', status: 'ready', pagesTotal: 3, pagesDone: 3, seconds: null }))).toBe('Ready · 3 pages');
  });

  it('says a limit in a sentence', () => {
    expect(voiceTooBigLine('long.m4a', 5)).toBe('long.m4a is over 5 MB, the largest voice note this chat takes.');
    expect(voiceTooLongLine(1)).toBe('This voice note is longer than 1 minute, the longest this chat takes.');
    expect(voiceTooLongLine(10)).toBe('This voice note is longer than 10 minutes, the longest this chat takes.');
  });
});

describe('the question a note becomes', () => {
  it('is its words on one line', () => {
    expect(questionOf('  what  fabric\nfor the   wedding  ')).toBe('what fabric for the wedding');
  });

  it('is cut at the last whole word that fits a question, never part way through one', () => {
    const words = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ');
    const q = questionOf(words);
    expect(q.length).toBeLessThanOrEqual(QUESTION_MAX);
    expect(q.length).toBeGreaterThan(QUESTION_MAX - 12);
    expect(words.startsWith(`${q} `)).toBe(true);
  });
});

describe('a recording made here', () => {
  it("is named by the person's own clock", () => {
    expect(recordedName(new Date(2026, 11, 24, 9, 5), 'webm')).toBe('voice-note-0905.webm');
    expect(recordedName(new Date(2026, 11, 24, 14, 32), 'm4a')).toBe('voice-note-1432.m4a');
  });

  it("is made in the first type the browser can make, and none when it can make none", () => {
    expect(recorderType(() => true)).toEqual({ type: 'audio/webm;codecs=opus', extension: 'webm' });
    expect(recorderType((t) => t === 'audio/mp4')).toEqual({ type: 'audio/mp4', extension: 'm4a' });
    expect(recorderType((t) => t.startsWith('audio/ogg'))).toEqual({ type: 'audio/ogg;codecs=opus', extension: 'ogg' });
    expect(recorderType(() => false)).toBeNull();
  });

  it('carries the length the recorder timed, which its own file does not', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'voice-note-0905.webm', { type: 'audio/webm' });
    recordedSeconds.set(file, 7.5);
    await expect(durationOf(file)).resolves.toBe(7.5);
  });

  it('cannot tell the length of a file outside a page, and says so rather than guessing', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'note.mp3', { type: 'audio/mpeg' });
    await expect(durationOf(file)).resolves.toBeNull();
  });
});
