/**
 * The authored truth for scripts i-o.
 *
 * A scene's speaking cast is DERIVED FROM WHAT THE AUTHOR WROTE — the cue of
 * every speech block in it — minus anything the author marked as not a person
 * (a SUPER set at the cue margin, a sound effect). It is never derived from a
 * rendered file and never from the parser.
 */
import type { Block } from './layout.js';

/** One scene of truth.json, in the shape test/synthetic/README.md defines. */
export interface SceneTruth {
  /** The slug as printed, whitespace collapsed, scene number and SCENE keyword removed. */
  heading: string | null;
  /** The scene number exactly as printed, or null when none is printed. */
  number: string | null;
  /** Every CUE in the scene as printed, extension removed, in order of first cue. */
  speakers: string[];
  omitted: boolean;
  /** Not read by the checker: what this scene is testing. */
  trap?: string;
}

export interface AuthoredScene {
  number: string | null;
  heading: string;
  intExt: 'INT' | 'EXT' | 'INT/EXT' | null;
  location: string | null;
  timeOfDay: string | null;
  offScreen?: string[];
  silent?: string[];
  notCharacters?: string[];
  /** A cue naming several people at once (`A AND B`): the people it stands for. */
  joint?: Record<string, string[]>;
  trap?: string;
  blocks: Block[];
}

export function sceneTruth(s: AuthoredScene): SceneTruth {
  const not = new Set(s.notCharacters ?? []);
  const speakers: string[] = [];
  for (const b of s.blocks) {
    if (b.kind !== 'dialogue') continue;
    if (not.has(b.cue)) continue;
    if (!speakers.includes(b.cue)) speakers.push(b.cue);
  }
  return {
    heading: s.heading,
    number: s.number,
    speakers,
    omitted: false,
    ...(s.trap === undefined ? {} : { trap: s.trap }),
  };
}
