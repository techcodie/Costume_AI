'use client';

/**
 * THE VOICE IN USE, BESIDE ITS SWITCH (/admin ▸ Settings ▸ Feature flags; the client's point of 22 December: a human
 * voice by default, and never a silent failure). Which voice members hear now — the natural voice (OpenAI's, or
 * ElevenLabs' under SPEECH_PROVIDER=elevenlabs), or the browser's own — and why, in plain words: a missing key, no
 * credit left on the account, its rate limit, a voice the account cannot use. "Test voice" asks the server's voice to read one line and plays it here, or says why it
 * could not. Read from GET /api/admin/cms/voice; the test is POST /api/admin/cms/voice/test.
 *
 * Read again when the switch moves (`version`), and after every test.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { getJson, send, type Load } from './api';
import { Btn, Chip } from './bits';
import { cx } from './format';

interface VoiceStatusView {
  switchOn: boolean;
  inUse: 'server' | 'browser';
  label: string;
  why: string;
  service: string;
}

type TestAnswer = { ok: true; audio: string; contentType: string; label: string; ms: number } | { ok: false; message: string };

export function VoiceStatus({ version }: { version: number }): React.ReactElement {
  const [load, setLoad] = useState<Load<VoiceStatusView>>({ state: 'loading' });
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);

  const read = useCallback(async (): Promise<void> => { setLoad(await getJson<VoiceStatusView>('/api/admin/cms/voice')); }, []);
  useEffect(() => { void read(); }, [read, version]);
  useEffect(() => () => {
    audio.current?.pause();
    if (url.current !== null) URL.revokeObjectURL(url.current);
  }, []);

  const test = async (): Promise<void> => {
    setTesting(true);
    setResult(null);
    const r = await send<TestAnswer>('/api/admin/cms/voice/test', 'POST', {});
    setTesting(false);
    const now = await getJson<VoiceStatusView>('/api/admin/cms/voice');
    setLoad(now);
    if (r.error !== null || r.value === null) { setResult(r.error ?? 'The test could not be run.'); return; }
    const answer = r.value;
    if (!answer.ok) {
      // The reason is usually the one already on screen above; say so rather than print the same sentence twice.
      const same = now.state === 'ok' && now.value.why === answer.message;
      setResult(same ? 'Tested just now: nothing was played, for the reason above.' : `Tested just now: nothing was played. ${answer.message}`);
      return;
    }
    const bytes = Uint8Array.from(atob(answer.audio), (c) => c.charCodeAt(0));
    if (url.current !== null) URL.revokeObjectURL(url.current);
    url.current = URL.createObjectURL(new Blob([bytes], { type: answer.contentType }));
    audio.current?.pause();
    audio.current = new Audio(url.current);
    audio.current.play().then(
      () => setResult(`Played: ${answer.label}, ready in ${(answer.ms / 1000).toFixed(1)} s.`),
      () => setResult(`${answer.label} answered, but this browser would not play it. Press Test voice again.`),
    );
  };

  return (
    <div className={cx('li')} style={{ padding: '12px 14px', gridColumn: '1 / -1', alignItems: 'flex-start', gap: 12 }} data-testid="cms-voice-status">
      <div style={{ flex: 1, minWidth: 0 }}>
        {load.state === 'loading' ? <small>Reading the voice…</small> : load.state === 'refused' ? <small>{load.error}</small> : (
          <>
            <b>Voice in use: <span data-testid="cms-voice-label">{load.value.label}</span></b>
            <small data-testid="cms-voice-why" style={{ whiteSpace: 'normal' }}>{load.value.why}</small>
          </>
        )}
        {result === null ? null : <small role="status" data-testid="cms-voice-test-result" style={{ whiteSpace: 'normal' }}>{result}</small>}
      </div>
      {load.state === 'ok' ? <Chip t={load.value.inUse === 'server' ? 'Natural voice' : 'Browser voice'} tone={load.value.inUse === 'server' ? 'g' : 'a'} /> : null}
      <Btn c="vi sm" onClick={() => void test()} disabled={testing} testId="cms-voice-test">{testing ? 'Testing…' : 'Test voice'}</Btn>
    </div>
  );
}
