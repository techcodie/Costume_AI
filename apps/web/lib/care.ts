/**
 * CUSTOMER CARE, HELP AND TRAINING — Update 5, Prompt 12 (D19).
 *
 * The care details are platform settings (0129), read once per page by
 * PageShell and shared with the care strip, its popover and the sidebar's
 * line through `CareContext`. The phone is NULL until a platform
 * administrator sets it, and its row is not drawn until then.
 *
 * Two window events open the strip's popover and the training videos from
 * anywhere — the sidebar's care button, the Library's folder — so there is
 * one popover and one list on a page, never a copy that can disagree.
 */
export interface CareContacts {
  emailSoftware: string;
  emailDesigner: string;
  /** NULL until set: no phone row anywhere. */
  phone: string | null;
  hours: string;
}

/**
 * What the chrome knows: nothing to draw (signed out, a guest, the Students
 * workspace), a read that failed (said, never shown as empty), or the details.
 */
export type CareState =
  | { status: 'off' }
  | { status: 'unread' }
  | { status: 'ready'; contacts: CareContacts; trainingVideos: number };

export interface TrainingVideo { id: string; title: string; description: string | null; durationSeconds: number }

export const OPEN_CARE_EVENT = 'care:open';
export const OPEN_TRAINING_EVENT = 'care:training';

export function openCare(): void { window.dispatchEvent(new Event(OPEN_CARE_EVENT)); }
export function openTraining(): void { window.dispatchEvent(new Event(OPEN_TRAINING_EVENT)); }

/** A contacts object as the API sends it, checked rather than trusted. */
export function isCareContacts(v: unknown): v is CareContacts {
  if (v === null || typeof v !== 'object') return false;
  const c = v as Record<string, unknown>;
  return typeof c['emailSoftware'] === 'string' && typeof c['emailDesigner'] === 'string' && typeof c['hours'] === 'string'
    && (c['phone'] === null || typeof c['phone'] === 'string');
}

/** The number as dialled: the stored form keeps its spaces for reading (`+91 22 4000 1234`). */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^+0-9]/g, '')}`;
}

/**
 * A measured length as the design prints it: `4:20 min`, or `1:02:03` past an
 * hour. Rounded to the second for reading; the stored measure is ffprobe's to
 * the microsecond.
 */
export function durationText(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s} min`;
}
