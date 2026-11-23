/**
 * A FIGURE THAT COUNTS UP, AND IS THE TRUE FIGURE FROM THE FIRST FRAME
 * (the look, more cinematic and calmer — 23 November 2026).
 *
 * A KPI's number rolls up into place like an odometer: each digit spins from
 * 0 to its own value. Nothing in the page ever holds a half-counted number.
 * The digits are the real text, in order, so `textContent`, a screen reader
 * and every test read the true figure at every moment; the rolling is a
 * column of digits drawn by CSS (`::before`, its content given an empty
 * alternative so nothing reads it) and moved with `transform` alone, while the
 * real glyph waits at opacity 0 and takes over when the roll ends. No script
 * runs: this renders on the server and animates in the browser's compositor.
 *
 * Under reduced motion nothing is drawn but the real digits (app/look.css).
 * Characters that are not digits — ₹, commas, spaces, "×" — are plain text.
 */
import type { CSSProperties, ReactElement } from 'react';

export function Tally({ value }: { value: string | number }): ReactElement {
  const text = String(value);
  const parts: (string | ReactElement)[] = [];
  let run = '';
  let digit = 0;
  for (let at = 0; at < text.length; at += 1) {
    const ch = text.charAt(at);
    if (ch >= '0' && ch <= '9') {
      if (run !== '') { parts.push(run); run = ''; }
      const style = { '--d': Number(ch), '--i': digit } as CSSProperties;
      // The position in a fixed string is the identity here: the figure is read-only, never edited.
      parts.push(<span key={at} className="tally__d" style={style}><span className="tally__g">{ch}</span></span>);
      digit += 1;
    } else {
      run += ch;
    }
  }
  if (run !== '') parts.push(run);
  return <span className="tally">{parts}</span>;
}
