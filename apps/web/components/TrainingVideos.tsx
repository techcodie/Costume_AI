'use client';

/**
 * TRAINING VIDEOS (preview36 `openTraining`, `TRAIN`) — Update 5, Prompt 12.
 *
 * The published walkthroughs, in the order the platform's team set, each with
 * the length ffprobe measured from its file (never typed). Choosing one plays
 * it in place. Used inside the training pane (the care popover's button, the
 * Library's folder) and on Customer care.
 *
 * Addresses live 60 seconds: a video that stops loading when its address
 * expires asks once for a new one and carries on from where it was, as
 * `ServerVideo` does for the studio's own files.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { durationText, type TrainingVideo } from '../lib/care';
import { NavIcon } from './NavIcon';

type ListState = { status: 'loading' } | { status: 'unread' } | { status: 'ready'; videos: TrainingVideo[] };

export function useTrainingVideos(): ListState {
  const [state, setState] = useState<ListState>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    void fetch('/api/care/training-videos', { cache: 'no-store' })
      .then(async (r) => (r.ok ? (await r.json() as { videos?: TrainingVideo[] }).videos ?? null : null))
      .catch(() => null)
      .then((videos) => { if (live) setState(videos === null ? { status: 'unread' } : { status: 'ready', videos }); });
    return () => { live = false; };
  }, []);
  return state;
}

/** One video, playing in place: also the administrators' preview before publishing (AdminTraining). */
export function TrainingPlayer({ id, title }: { id: string; title: string }): React.ReactElement {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tries = useRef(0);
  const at = useRef(0);
  const ref = useRef<HTMLVideoElement>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/care/training-videos/${encodeURIComponent(id)}/url`, { cache: 'no-store' });
      const body = await r.json().catch(() => ({})) as { url?: string; error?: string };
      if (r.ok && typeof body.url === 'string') { setUrl(body.url); setError(null); } else setError(body.error ?? 'The video could not be opened.');
    } catch {
      setError('The video could not be opened — check the connection.');
    }
  }, [id]);
  useEffect(() => { tries.current = 0; void load(); }, [load]);
  useEffect(() => {
    const v = ref.current;
    if (v !== null && at.current > 0) v.currentTime = at.current;
  }, [url]);
  if (error !== null) return <p className="care-train__error" role="alert" data-testid="training-error">{error}</p>;
  if (url === null) return <p className="know__hint" aria-busy="true">Opening the video…</p>;
  return (
    <video
      ref={ref}
      className="care-train__player"
      src={url}
      controls
      autoPlay
      preload="metadata"
      title={title}
      data-testid="training-player"
      data-video={id}
      onError={() => {
        // One fresh address per failure; a video that fails twice is reported, not looped on.
        if (tries.current >= 1) { setError('The video could not be played.'); return; }
        tries.current += 1;
        at.current = ref.current?.currentTime ?? 0;
        void load();
      }}
    />
  );
}

export function TrainingVideos(): React.ReactElement {
  const state = useTrainingVideos();
  const [playing, setPlaying] = useState<string | null>(null);
  if (state.status === 'loading') return <p className="know__hint" aria-busy="true">Reading the training videos…</p>;
  if (state.status === 'unread') return <p className="care-train__error" role="alert" data-testid="training-unread">The training videos could not be read. Refresh to try again.</p>;
  if (state.videos.length === 0) return <p className="know__hint" data-testid="training-empty">None yet: training videos appear here once the team adds them.</p>;
  return (
    <ul className="care-train__list" data-testid="training-list">
      {state.videos.map((v) => {
        const open = playing === v.id;
        return (
          <li key={v.id} className="care-train__item" data-testid="training-video" data-video={v.id}>
            <button
              type="button"
              className={`care-train__row${open ? ' is-open' : ''}`}
              aria-expanded={open}
              aria-controls={`training-player-${v.id}`}
              data-testid="training-play"
              onClick={() => setPlaying(open ? null : v.id)}
            >
              <span className="care-train__thumb" aria-hidden="true"><NavIcon name="play" size={20} /></span>
              <span className="care-train__text">
                <b>{v.title}</b>
                <small data-testid="training-duration">{durationText(v.durationSeconds)}</small>
              </span>
            </button>
            {v.description === null ? null : <p className="care-train__about">{v.description}</p>}
            <div id={`training-player-${v.id}`}>{open ? <TrainingPlayer id={v.id} title={v.title} /> : null}</div>
          </li>
        );
      })}
    </ul>
  );
}
