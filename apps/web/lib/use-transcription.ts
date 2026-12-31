'use client';

/**
 * ONE TRANSCRIPT'S AUTOMATIC TRANSCRIPTION — Update 5, Prompt 10d.
 *
 * Reads `GET /api/transcripts/<id>/transcription`: the latest job (queued,
 * running with chunks done of chunks total, done, or failed and why), who
 * wrote the transcript's lines, and how many a person has changed since. A
 * live `transcription` event for this transcript says "go and read"; while a
 * job runs the page also re-reads every few seconds, in case the live stream
 * is not connected. Either way the progress shown is the server's real count
 * of chunks done, never a timer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useEvents } from './use-events';

export interface TranscriptionJob {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  done: number;
  total: number | null;
  error: string | null;
  provider: string;
  model: string;
  label: string | null;
  linesWritten: number | null;
}

export interface TranscriptionStatus { transcribedBy: string; job: TranscriptionJob | null; changedSince: number }

const READ_WHILE_RUNNING_MS = 4_000;

export const active = (job: TranscriptionJob | null | undefined): boolean => job?.status === 'queued' || job?.status === 'running';

/** "Transcribing… 40%" from the server's chunk count, or what it is doing before it knows the count. */
export function progressText(job: TranscriptionJob): string {
  if (job.status === 'queued') return 'Transcribing… waiting to start';
  if (job.total === null) return 'Transcribing… taking the sound from the video';
  return `Transcribing… ${Math.round((job.done / job.total) * 100)}% (${job.done} of ${job.total} parts)`;
}

/** Who wrote the lines, for the transcript and its printed sheet. */
export function provenanceLine(status: TranscriptionStatus | null | 'unread'): string {
  if (status === null) return '';
  if (status === 'unread') return 'Who wrote these lines could not be read.';
  if (status.transcribedBy === 'person') return 'Typed or pasted by the team. No speech-to-text service or AI wrote it.';
  const changed = status.changedSince === 0 ? '' : ` ${status.changedSince} line${status.changedSince === 1 ? '' : 's'} added or changed by the team since.`;
  return status.job?.label === null || status.job?.label === undefined ? `Transcribed by ${status.transcribedBy}.${changed}` : `${status.job.label}.${changed}`;
}

export function useTranscription(transcriptId: string, onDone?: () => void): {
  status: TranscriptionStatus | null | 'unread';
  start: () => Promise<string | null>;
  refresh: () => Promise<void>;
} {
  const [status, setStatus] = useState<TranscriptionStatus | null | 'unread'>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const wasActive = useRef(false);

  const refresh = useCallback(async (): Promise<void> => {
    if (transcriptId === '') return; // nothing is open yet (Audio transcriptions before a recording)
    try {
      const r = await fetch(`/api/transcripts/${encodeURIComponent(transcriptId)}/transcription`, { cache: 'no-store' });
      if (!r.ok) { setStatus('unread'); return; }
      const next = await r.json() as TranscriptionStatus;
      if (wasActive.current && next.job?.status === 'done') done.current?.();
      wasActive.current = active(next.job);
      setStatus(next);
    } catch {
      setStatus('unread');
    }
  }, [transcriptId]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEvents(['transcription'], (type, payload) => {
    if (type === 'poll' || (payload as { transcriptId?: unknown } | null)?.transcriptId === transcriptId) void refresh();
  });

  const running = status !== null && status !== 'unread' && active(status.job);
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => { void refresh(); }, READ_WHILE_RUNNING_MS);
    return () => clearInterval(t);
  }, [running, refresh]);

  const start = async (): Promise<string | null> => {
    try {
      const r = await fetch(`/api/transcripts/${encodeURIComponent(transcriptId)}/transcribe`, { method: 'POST' });
      const body = await r.json().catch(() => null) as { message?: string; error?: string } | null;
      if (!r.ok) return body?.message ?? body?.error ?? 'The transcription could not be started.';
      wasActive.current = true;
      await refresh();
      return null;
    } catch {
      return 'The studio could not be reached. Nothing was started.';
    }
  };

  return { status, start, refresh };
}
