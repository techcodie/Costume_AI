'use client';

/**
 * THE SIGN-IN'S NAVY PANEL (Update 5, Prompt 18.2–18.3) — video with text
 * over it, as the teacher asked, on a scrim measured for contrast.
 *
 * ── THE VIDEO (D28) ──
 *
 * WebM and MP4 from object storage (`lib/sign-in.ts` `heroVideo`), muted,
 * looping, inline, no audio, hidden from assistive technology (it is texture,
 * not content). It is started from script rather than by an `autoplay`
 * attribute, because a server-rendered `autoplay` would start it before the
 * page could know the visitor asked for reduced motion; with that asked for it
 * never starts, the poster shows, and the control offers Play. It pauses
 * while the tab is hidden, while it is off-screen, and from the control.
 * With no video set, or one that will not load, the canvas reel takes its
 * place (`HeroReel`).
 *
 * ── THE MOTION CONTROL ──
 *
 * Required, not decoration: moving content longer than five seconds needs a
 * way to pause it (WCAG 2.2.2, Pause, Stop, Hide). One button, "❚❚ Pause
 * motion" / "▶ Play motion", whose name is the words it shows.
 */
import { useEffect, useRef, useState } from 'react';

import { FEATURES, INDUSTRIES, type HeroVideo } from '../lib/sign-in';
import { FluentIcon } from './FluentIcon';
import { HeroReel } from './HeroReel';

export function BrandPanel({ hero }: { hero: HeroVideo }): React.ReactElement {
  const hasVideo = hero.webm !== null || hero.mp4 !== null;
  const [failed, setFailed] = useState(false);
  /* null until the page knows whether the visitor asked for reduced motion: nothing starts before then. */
  const [paused, setPaused] = useState<boolean | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    // Reduced motion: nothing starts; the control offers Play.
    setPaused(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const onVis = (): void => setTabVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    const io = new IntersectionObserver((entries) => setOnScreen(entries.some((e) => e.isIntersecting)));
    if (panel.current !== null) io.observe(panel.current);
    return () => { document.removeEventListener('visibilitychange', onVis); io.disconnect(); };
  }, []);

  const showVideo = hasVideo && !failed;
  useEffect(() => {
    const v = video.current;
    if (!showVideo || v === null) return;
    v.muted = true;
    v.defaultMuted = true;
    if (paused === false && onScreen && tabVisible) void v.play().catch(() => { /* a refused play leaves the poster showing */ });
    else v.pause();
  }, [showVideo, paused, onScreen, tabVisible]);

  /*
   * A video that will not load gives way to the reel. Its sources may have
   * failed before this page could listen — the server rendered the element,
   * the browser fetched it, and a 404 came back before hydration — and the
   * element then says so itself: no source is left to try.
   */
  useEffect(() => {
    const v = video.current;
    if (!showVideo || v === null) return undefined;
    if (v.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) { setFailed(true); return undefined; }
    const sources = v.querySelectorAll('source');
    const last = sources[sources.length - 1];
    const fail = (): void => setFailed(true);
    last?.addEventListener('error', fail);
    return () => last?.removeEventListener('error', fail);
  }, [showVideo]);

  const userToggle = (): void => setPaused((p) => p !== true);

  return (
    <section ref={panel} className="gate__brand" aria-label="CostumeAI Studio" data-testid="gate-brand">
      {showVideo ? (
        <video
          ref={video}
          className="gate__video"
          muted
          loop
          playsInline
          preload="metadata"
          poster={hero.poster ?? undefined}
          aria-hidden="true"
          tabIndex={-1}
          data-testid="hero-video"
        >
          {hero.webm === null ? null : <source src={hero.webm} type="video/webm" />}
          {hero.mp4 === null ? null : <source src={hero.mp4} type="video/mp4" />}
        </video>
      ) : (
        <HeroReel paused={paused === true} className="gate__reel" />
      )}
      <div className="gate__scrim" aria-hidden="true" />
      <div className="gate__content">
        <div className="gate__logo">
          <span className="gate__tile" aria-hidden="true">C</span>
          <span className="gate__wordmark"><b>CostumeAI</b><small>Studio · Unified platform</small></span>
        </div>
        <div className="gate__rule" aria-hidden="true" />
        <p className="gate__headline">
          <span className="gate__h1">Every film industry.</span>
          <em className="gate__h1 gate__h1--gold">One global stage.</em>
          <span className="gate__h2">One platform for costume departments.</span>
        </p>
        <ul className="gate__chips" aria-label="Film industries">
          {INDUSTRIES.map((i) => <li key={i} className="gate__chip">{i}</li>)}
        </ul>
        <ul className="gate__features">
          {FEATURES.map(([icon, line]) => (
            <li key={line} className="gate__feature"><FluentIcon name={icon} size={28} />{line}</li>
          ))}
        </ul>
        <div className="gate__motion">
          <button type="button" className="gate__motion-button" onClick={userToggle} data-testid="hero-motion" data-paused={paused === true ? 'true' : 'false'}>
            <span aria-hidden="true">{paused === true ? '▶' : '❚❚'}</span> {paused === true ? 'Play motion' : 'Pause motion'}
          </button>
          {showVideo && hero.credit !== null ? <span className="gate__credit" data-testid="hero-credit">Video: {hero.credit}</span> : null}
        </div>
      </div>
    </section>
  );
}

/**
 * Behind the glass: the same video's poster frame, blurred and lightened, so
 * the two halves always match. With no poster, the reel's own frame as a still.
 */
export function GateBackdrop({ poster }: { poster: string | null }): React.ReactElement {
  return (
    <div className="gate__backdrop" aria-hidden="true">
      {poster === null
        ? <HeroReel still={6.5} seed={11} className="gate__backdrop-art" />
        // eslint-disable-next-line @next/next/no-img-element
        : <img className="gate__backdrop-art" src={poster} alt="" />}
      <div className="gate__veil" />
    </div>
  );
}
