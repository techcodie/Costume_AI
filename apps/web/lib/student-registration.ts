/**
 * A student's registration with their studio, and its approval (0191) — the
 * shapes `/v1/students/registration(s)` answers with, read by the dashboard
 * (server), the form and the queue (client). One spelling of each, here.
 */

export type RegistrationStatus = 'pending' | 'approved' | 'declined';

export interface StudentRegistration {
  id: string;
  /** Derived from the row's id by the API (`CAI-S-` and eight letters): the same for as long as the registration lives. */
  reference: string;
  status: RegistrationStatus;
  student: { id: string; name: string; email: string };
  institute: string;
  course: string;
  yearOfStudy: string;
  mentor: { id: string; name: string | null } | null;
  interests: string[];
  goals: string[];
  portfolioUrl: string | null;
  idFile: { name: string; mediaType: string; byteSize: number };
  adult: boolean;
  guardian: { name: string | null; email: string | null; phone: string | null; consentAt: string | null } | null;
  submittedAt: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  declineReason: string | null;
}

/** Who decides a registration: the named teacher first, then the studio's owners. */
export interface Decider { id: string; name: string; as: 'owner' | 'teacher' }

export interface RegistrationView {
  registration: StudentRegistration | null;
  account: { name: string; email: string };
  teachers: { id: string; name: string }[];
  deciders: Decider[];
  options: { yearsOfStudy: string[]; interests: string[]; goals: string[]; idFileMaxBytes: number };
}

export interface QueueRow extends StudentRegistration {
  decideAs: 'owner' | 'teacher' | null;
  canDecide: boolean;
}

export interface QueueResponse { registrations: QueueRow[] }

export const STATUS_WORD: Readonly<Record<RegistrationStatus, string>> = {
  pending: 'Waiting for approval',
  approved: 'Approved',
  declined: 'Declined',
};

/** The file types the API keeps (it reads the bytes too; this only saves a refused upload). */
export const ID_FILE_ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp';
export const ID_FILE_TYPES: readonly string[] = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

/** A date as a person reads it, in the studio's own time zone (the product's, India). */
export function day(iso: string | null): string {
  if (iso === null) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "Asha (your teacher) or Ravi (the studio’s owner)": the people who can decide, by name; null when nobody can. */
export function decidersInWords(deciders: readonly Decider[]): string | null {
  if (deciders.length === 0) return null;
  const named = deciders.map((d) => `${d.name} (${d.as === 'teacher' ? 'your teacher' : 'the studio’s owner'})`);
  return named.length === 1 ? (named[0] ?? null) : `${named.slice(0, -1).join(', ')} or ${named[named.length - 1] ?? ''}`;
}

/** A studio's class join link (0191) as its team reads it: never the token, which is shown once when made. */
export interface ClassLink { id: string; createdAt: string; expiresAt: string; expired: boolean; madeBy: string }
export interface ClassLinkView { canManage: boolean; link: ClassLink | null }
/** What making or replacing a link answers: the only time the link itself is seen. */
export interface MadeClassLink { link: ClassLink; token: string; url: string }
