/**
 * WHEN EACH WORD WAS ON SCREEN, measured while recording, and the subtitle file
 * and manifest written from it.
 *
 * The cue list is the ONE source for both the burned-in overlays and the .srt:
 * the recorder opens a cue in the same breath as it shows the overlay, with the
 * same string, and closes it when the overlay goes. Two spellings of one fact
 * drift; one list cannot.
 *
 * Times are milliseconds from the video's first frame (Playwright numbers its
 * frames from the first one Chrome sends), so a subtitle lines up with the
 * picture rather than with when the recorder started waiting.
 */

export type CueKind = 'card' | 'caption' | 'end';

export interface Cue {
  readonly kind: CueKind;
  readonly text: string;
  readonly startMs: number;
  readonly endMs: number;
}

/**
 * Opens and closes cues against an injected clock. At most one cue is open at a
 * time — a card closes the caption under it first — so cues never overlap, and
 * `srt` treats an overlap as impossible.
 */
export class CueClock {
  private readonly done: Cue[] = [];
  private open: { kind: CueKind; text: string; startMs: number } | null = null;
  /** Cues closed within one frame of opening: never on screen, so not subtitles. Counted, never silent. */
  dropped = 0;

  constructor(private readonly now: () => number) {}

  /** Starts a cue, closing any cue still open at the same instant. */
  start(kind: CueKind, text: string): void {
    const at = this.now();
    if (this.open !== null) this.closeAt(at);
    this.open = { kind, text, startMs: at };
  }

  /** Ends the open cue. Ending when nothing is open is a no-op: a caption cleared twice is harmless. */
  end(): void {
    if (this.open !== null) this.closeAt(this.now());
  }

  get isOpen(): boolean {
    return this.open !== null;
  }

  /** Every cue so far, closing an open one at the current time. */
  finish(): Cue[] {
    this.end();
    return [...this.done];
  }

  private closeAt(at: number): void {
    const o = this.open;
    if (o === null) return;
    this.open = null;
    // A cue shorter than one frame of the 25 fps video was never on screen: dropped and counted, not stretched.
    if (at - o.startMs < 40) {
      this.dropped += 1;
      return;
    }
    this.done.push({ kind: o.kind, text: o.text, startMs: o.startMs, endMs: at });
  }
}

/** 3723004 -> "01:02:03,004" — the SubRip timestamp. */
export function srtTime(ms: number): string {
  if (!Number.isInteger(ms) || ms < 0) throw new Error(`impossible SubRip time: ${ms}`);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const r = ms % 1000;
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(h)}:${two(m)}:${two(s)},${String(r).padStart(3, '0')}`;
}

/**
 * The cues as a SubRip file. Rounds to whole milliseconds and THROWS on a cue
 * the recorder cannot produce: one that ends before it starts, starts before
 * zero, or overlaps the cue before it. Any of those means the clock was read
 * wrong, and a subtitle file built on a wrong clock is a confident falsehood.
 */
export function srt(cues: readonly Cue[]): string {
  let previousEnd = 0;
  return cues.map((c, i) => {
    const start = Math.round(c.startMs);
    const end = Math.round(c.endMs);
    if (start < 0) throw new Error(`impossible cue ${i + 1}: starts before the video (${start} ms)`);
    if (end <= start) throw new Error(`impossible cue ${i + 1}: ends at ${end} ms, not after its start at ${start} ms`);
    if (start < previousEnd) throw new Error(`impossible cue ${i + 1}: starts at ${start} ms, inside the cue before it (ends ${previousEnd} ms)`);
    if (c.text.trim() === '') throw new Error(`impossible cue ${i + 1}: no text`);
    previousEnd = end;
    return `${i + 1}\n${srtTime(start)} --> ${srtTime(end)}\n${c.text.replace(/\r?\n/g, ' ')}\n`;
  }).join('\n');
}

/** A highlight shown during the recording: on screen, but not a subtitle. */
export interface Mark {
  readonly label: string | null;
  readonly startMs: number;
  readonly endMs: number;
}

/** Everything known about one recording, written beside the video as JSON. */
export interface Manifest {
  readonly tour: string;
  readonly title: string;
  readonly format: string;
  readonly video: { readonly file: string; readonly width: number; readonly height: number; readonly fps: number; readonly codec: string; readonly bytes: number; readonly sha256: string };
  readonly firstFrame: { readonly width: number; readonly height: number } | null;
  readonly framesReceived: number;
  readonly durationMs: number;
  /**
   * What cue times count from: the first frame's own timestamp, which is the
   * video's zero, or — if that clock was not comparable with this machine's —
   * the moment the first frame arrived, which is close but not exact.
   */
  readonly clock: 'first-frame' | 'first-frame-arrival';
  /** A vertical video of three minutes or less is a YouTube Short. */
  readonly shortEligible: boolean;
  readonly cues: readonly Cue[];
  /** Cues that lasted under one frame and so were left out of the subtitles. */
  readonly cuesDropped: number;
  readonly marks: readonly Mark[];
  readonly baseHost: string;
  readonly playwright: string;
  readonly gitSha: string;
  readonly recordedAt: string;
  readonly cleanupFailures: readonly string[];
  readonly error: string | null;
}
