/** The Fashion Law Library's shapes on the page (sir, 16 December 2026). */

export interface LawCategory { readonly id: string; readonly name: string; readonly hue: number; readonly sat: number }
/** [term, meaning, the chapter it is explained in] */
export type GlossaryTerm = readonly [string, string, string];
/** [step, what to do, chapter] */
export type RoadStep = readonly [string, string, string];
/** [step, what to do, chapter] */
export type CopiedStep = readonly [string, string, string];
/** [right, what it protects, how you get it, how long, best for, what it lets you do, chapters] */
export type RightCompared = readonly [string, string, string, string, string, string, readonly string[]];
