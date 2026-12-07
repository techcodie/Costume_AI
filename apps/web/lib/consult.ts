/**
 * THE TEACHER'S "CONSULT US" (his 30 November top menu) — what the pages
 * read. No React here, so a spec can import it.
 *
 * The services' names and captions are his menu's (lib/studio.ts STUDIO_TOP.con),
 * the one place they are written in the web app. What each service ASKS is
 * the API's (apps/api/src/consult/services.ts, served by /v1/consult/services),
 * so the form and the check that refuses a bad request are the same list.
 */
import { STUDIO_TOP } from './studio';

export const CONSULT_KEYS = ['design', 'merchandise', 'scripts', 'ai', 'ask'] as const;
export type ConsultKey = (typeof CONSULT_KEYS)[number];

export function isConsultKey(v: string): v is ConsultKey {
  return (CONSULT_KEYS as readonly string[]).includes(v);
}

/** His menu's entry for a service: its label and caption. */
export function consultMenuItem(key: string): { label: string; caption: string } | undefined {
  const item = STUDIO_TOP['con']?.items.find((i) => i.key === `consult-${key}`);
  return item === undefined ? undefined : { label: item.label, caption: item.caption };
}

/** His menu's caption for Consult us itself. */
export const CONSULT_CAPTION = STUDIO_TOP['con']?.cap ?? '';

/** As GET /v1/consult/services sends them. */
export interface ConsultQuestion {
  key: string; label: string; kind: 'whole' | 'day' | 'text' | 'choices'; required: boolean;
  hint?: string; min?: number; max?: number; choices?: readonly { key: string; label: string }[];
}
export interface ConsultServiceDef {
  key: ConsultKey; label: string; caption: string; about: string;
  asks: { production: boolean; contentType: boolean; startOn: boolean; budget: boolean };
  questions: readonly ConsultQuestion[];
}

/** As GET /v1/consult/requests/mine sends them. */
export interface ConsultMine {
  id: string; service: string; serviceLabel: string; productionName: string | null; message: string;
  status: 'new' | 'in_review' | 'quoted' | 'scheduled' | 'done' | 'closed' | 'in_progress' | 'answered'; statusLabel: string; statusChangedAt: string | null; createdAt: string;
  confirmationMailId: string | null;
  /** 0168 · sir's five steps (Received, In review, Quoted, In progress, Done), as his drawer shows them to the team. */
  progress: ConsultProgress;
}
export interface ConsultProgress { steps: string[]; at: number; closed: boolean }

/** A day and time as the studio reads them (India). */
export function dayTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
}
