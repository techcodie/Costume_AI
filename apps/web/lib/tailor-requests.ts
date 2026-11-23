/**
 * TAILOR REQUESTS ON THE WEB — the shapes the API returns (apps/api/src/tailor/
 * requests.ts) and the few words every surface uses for them, so a status or a
 * kind is never spelled two ways between the inbox, a card and a profile tab.
 */
import type { SnapshotChain } from './fit-card';

export type RequestStatus = 'new' | 'in_progress' | 'quoted' | 'done';
export const STATUSES: readonly RequestStatus[] = ['new', 'in_progress', 'quoted', 'done'];
export const STATUS_LABEL: Record<RequestStatus, string> = {
  new: 'New', in_progress: 'In progress', quoted: 'Quoted', done: 'Done',
};

/** What was sent, in a word or two. */
export const KIND_LABEL: Record<string, string> = {
  manual: 'Request', looks: 'Costumes', measurement_guide: 'Measurement guide', glossary: 'Measurement glossary',
  moodboard: 'Moodboard', pattern: 'Pattern', raw_material: 'Raw material', inventory: 'Inventory',
  budget: 'Budget', shipment: 'Shipment', proposal: 'Proposal',
};

/**
 * What an ITEM of a request is, in a word or two — the items' own vocabulary
 * (`ITEM_KINDS` in apps/api/src/tailor/requests.ts), which is not the
 * requests' one above: a budget request carries `budget_line` items.
 */
export const ITEM_KIND_LABEL: Record<string, string> = {
  costume: 'Costume', character: 'Character', moodboard_image: 'Moodboard', costume_image: 'Image', pattern: 'Pattern',
  inventory_item: 'Inventory', material_request: 'Material', budget_line: 'Budget line', shipment: 'Shipment',
  measurement_guide: 'Guide',
};

export interface RequestCard {
  id: string;
  kind: string;
  subject: string;
  note: string | null;
  status: RequestStatus;
  dueOn: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  project: { id: string; title: string; type: string | null; house: string | null };
  vendor: { id: string; name: string };
  sender: { kind: 'member'; name: string; role: string | null } | { kind: 'workshop'; name: string };
  characters: number | null;
  garments: number | null;
  quantity: number | null;
  budget: { minor: number; currency: string } | null;
  itemCounts: Record<string, number>;
  messageCount: number;
  lastMessage: { body: string; author: string; at: string | null } | null;
}

export interface ResolvedItem {
  id: string;
  kind: string;
  sortOrder: number;
  caption: string | null;
  sceneKey: string | null;
  scene: string | null;
  sceneMissing: boolean;
  characterId: string | null;
  characterName: string | null;
  missing: boolean;
  costume?: { changeKey: string; label: string; garments: string[]; described: boolean;
    estimate: { currency: string; totalMinor: number }[] };
  image?: { url: string | null; costumeImageId: string | null; title: string | null };
  pattern?: { id: string; code: string; name: string; garment: string; sizes: string | null; fileName: string };
  inventory?: { name: string; quantity: number; unit: string; note: string | null; imageUrl: string | null; dispatchedAt: string | null };
  material?: { title: string; quantity: string | null; unit: string | null; supplier: string | null; direction: string;
    spec: string | null; imageUrl: string | null };
  budget?: { garments: number; perGarmentMinor: number; currency: string; totalMinor: number };
  shipment?: { title: string; courierName: string | null; trackingRef: string | null; lengthCm: number | null; widthCm: number | null;
    heightCm: number | null; weightKg: number | null; pickupOn: string | null; pickupSlot: string | null;
    deliverAddress: string | null; status: string };
  guide?: { shot: string | null; values: number; characters: string[] };
}

export interface RequestMessage {
  id: string;
  body: string;
  createdAt: string | null;
  author: { kind: 'member'; name: string; role: string | null; mine: boolean } | { kind: 'workshop'; name: string };
  files: { id: string; fileName: string; mediaType: string; byteSize: number; url: string | null }[];
}

export interface RequestDetail {
  request: RequestCard & { scriptId: string | null };
  items: ResolvedItem[];
  messages: RequestMessage[];
  /** On the workshop's desk only: the measurement cards it was sent (Update 5, Prompt 14f). */
  measurements?: SnapshotChain[];
}

export interface RequestList {
  requests: RequestCard[];
  count: number;
  statusCounts: Record<RequestStatus, number>;
}

/** A status from an address (`?status=quoted`), or null when it names none of the four. */
export function parseStatus(v: string | null | undefined): RequestStatus | null {
  return STATUSES.find((s) => s === v) ?? null;
}

/** What an inbox is narrowed to: one status, one production (by id), and words to look for. */
export interface RequestFilter { status: RequestStatus | null; projectId: string | null; q: string }
export const NO_FILTER: RequestFilter = { status: null, projectId: null, q: '' };

export function isFiltered(f: RequestFilter): boolean {
  return f.status !== null || f.projectId !== null || f.q.trim() !== '';
}

/** A card passes when it has the status and the production, and the words appear in what the card says. */
export function matchesFilter(c: RequestCard, f: RequestFilter): boolean {
  if (f.status !== null && c.status !== f.status) return false;
  if (f.projectId !== null && c.project.id !== f.projectId) return false;
  const q = f.q.trim().toLocaleLowerCase();
  if (q === '') return true;
  return [c.subject, c.project.title, c.project.house ?? '', c.vendor.name, c.sender.name, c.note ?? '', c.lastMessage?.body ?? '']
    .some((t) => t.toLocaleLowerCase().includes(q));
}

/** "5 Dec 2026", or null. Dates are stored as `YYYY-MM-DD` and shown in the reader's day, not converted. */
export function dayText(isoDate: string | null): string | null {
  if (isoDate === null) return null;
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined || Number.isNaN(y + m + d)) return isoDate;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Whole calendar days from the reader's today to a `YYYY-MM-DD` date: 0 today,
 * 1 tomorrow, -2 the day before yesterday. A due date is a day, not a moment,
 * so it is compared with the reader's own date and never converted; null when
 * the text is not a date.
 */
export function daysFromToday(isoDate: string, now: Date = new Date()): number | null {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined || Number.isNaN(y + m + d)) return null;
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}

export type DueTone = 'overdue' | 'soon' | 'later' | 'none';

/**
 * A request's due date in words, and how near it is: "2 days overdue", "Due
 * today", "Due in 3 days", else the date. A done request is never late — it
 * keeps its date and no urgency.
 */
export function dueWords(dueOn: string | null, status: RequestStatus, now?: Date): { text: string; tone: DueTone; days: number | null } {
  if (dueOn === null) return { text: 'No due date', tone: 'none', days: null };
  const date = `Due ${dayText(dueOn) ?? dueOn}`;
  const days = daysFromToday(dueOn, now);
  if (days === null || status === 'done') return { text: date, tone: 'none', days };
  if (days < 0) return { text: `${-days} day${days === -1 ? '' : 's'} overdue`, tone: 'overdue', days };
  if (days === 0) return { text: 'Due today', tone: 'soon', days };
  if (days === 1) return { text: 'Due tomorrow', tone: 'soon', days };
  if (days <= 3) return { text: `Due in ${days} days`, tone: 'soon', days };
  return { text: date, tone: 'later', days };
}

/** The same, with the date always said: "Due 25 Nov 2026 · 2 days overdue", "Due 27 Nov 2026 · in 11 days". */
export function dueLong(dueOn: string | null, status: RequestStatus, now?: Date): { text: string; tone: DueTone } {
  const short = dueWords(dueOn, status, now);
  if (dueOn === null || short.days === null || status === 'done') return { text: short.text, tone: short.tone };
  const d = short.days;
  const near = d < 0 ? `${-d} day${d === -1 ? '' : 's'} overdue` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`;
  return { text: `Due ${dayText(dueOn) ?? dueOn} · ${near}`, tone: short.tone };
}

/** "15 Nov, 10:05" for a moment something happened. */
export function momentText(iso: string | null): string {
  if (iso === null) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Who sent it: "Alice Ferro · Designer", or the workshop for a job it added itself. */
export function senderText(card: RequestCard): string {
  return card.sender.kind === 'workshop'
    ? `${card.sender.name} · Workshop`
    : `${card.sender.name}${card.sender.role === null ? '' : ` · ${card.sender.role}`}`;
}
