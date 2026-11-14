/**
 * The Tailor Network on the web: the shapes the API returns, and the few
 * sentences every surface must say the same way — so the library tile, the
 * profile hero and an order row never phrase a figure differently.
 *
 * No number here is made up. Each helper turns a stored figure into words, and
 * says nothing when there is nothing stored (`null` in, `null` out).
 */

export interface VendorStats {
  activeOrders: number;
  deliveredOrders: number;
  avgTurnaroundDays: number | null;
  turnaroundFrom: number;
  onTime: { n: number; of: number } | null;
  reviewAverage: number | null;
  reviewCount: number;
  lastActivityAt: string;
}

export interface TailorVendor {
  id: string;
  name: string;
  kind: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  notes: string | null;
  standing: string;
  standingNote: string | null;
  standingSetBy: string | null;
  standingSetAt: string | null;
  retiredAt: string | null;
  retiredReason: string | null;
  assignmentCount: number;
  createdAt: string;
  tagline: string | null;
  speciality: string | null;
  masterTailor: string | null;
  teamSize: number | null;
  foundedYear: number | null;
  address: string | null;
  website: string | null;
  videoUrl: string | null;
  hasCover: boolean;
  /** The workshop's categories — what it makes. */
  tags: string[];
  /** The workshop's services — what it does. */
  services: string[];
  stats: VendorStats;
}

export interface TailorProfile {
  coverUrl: string | null;
  videoUrl: string | null;
  videoSetBy: string | null;
  videoSetAt: string | null;
}

/** The library's category chips: label and the kinds each one counts. */
export const CATEGORIES: readonly { key: string; label: string; kinds: readonly string[] }[] = [
  { key: 'all', label: 'All', kinds: [] },
  { key: 'tailor', label: 'Tailors', kinds: ['tailor'] },
  { key: 'fabric', label: 'Fabric', kinds: ['fabric'] },
  { key: 'rental', label: 'Rental', kinds: ['rental'] },
  { key: 'embroidery', label: 'Embroidery', kinds: ['embroidery'] },
  { key: 'raw_material', label: 'Raw materials', kinds: ['raw_material'] },
  { key: 'factory', label: 'Factories', kinds: ['factory'] },
  { key: 'dyer', label: 'Dyers', kinds: ['dyer'] },
];

export const KIND_LABEL: Record<string, string> = {
  tailor: 'Tailor', fabric: 'Fabric', rental: 'Rental', embroidery: 'Embroidery',
  dyer: 'Dyer', other: 'Other', raw_material: 'Raw materials', factory: 'Factory',
};

/** "★ 4.5 · 6 reviews by your team", or null — the tile then says "No reviews yet". */
export function teamRating(stats: VendorStats): string | null {
  if (stats.reviewAverage === null || stats.reviewCount === 0) return null;
  return `★ ${stats.reviewAverage.toFixed(1)} · ${stats.reviewCount} review${stats.reviewCount === 1 ? '' : 's'} by your team`;
}

/** "Due in 3 days" / "Due today" / "Overdue 2 days", from the API's own day count. */
export function dueText(dueInDays: number | null): string | null {
  if (dueInDays === null) return null;
  if (dueInDays === 0) return 'Due today';
  if (dueInDays > 0) return `Due in ${dueInDays} day${dueInDays === 1 ? '' : 's'}`;
  const late = -dueInDays;
  return `Overdue ${late} day${late === 1 ? '' : 's'}`;
}

/** A short "who and when" line: "Rana Osei · 4 Nov 2026". */
export function addedBy(who: string, iso: string | null): string {
  if (iso === null) return who;
  const d = new Date(iso);
  return `${who} · ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export const PO_STATUS_LABEL: Record<string, string> = {
  draft: 'Draft', sent: 'Sent', accepted: 'Accepted', in_progress: 'In progress',
  ready: 'Ready', delivered: 'Delivered', cancelled: 'Cancelled',
};

/** The tabs of a tailor's profile, in the design's order. `built` flips per prompt. */
export const TAILOR_TABS: readonly { key: string; label: string; path: string; built: boolean }[] = [
  { key: 'profile', label: 'Profile', path: '', built: true },
  { key: 'clientele', label: 'Clientele', path: '/clientele', built: true },
  { key: 'guide', label: 'Measurement Guide', path: '/guide', built: true },
  { key: 'moodboard', label: 'Moodboard', path: '/moodboard', built: true },
  { key: 'patterns', label: 'Patterns Library', path: '/patterns', built: true },
  { key: 'requests', label: 'Material Requests', path: '/requests', built: true },
  { key: 'inventory', label: 'Inventory', path: '/inventory', built: true },
  { key: 'budgeting', label: 'Budgeting', path: '/budgeting', built: true },
  { key: 'shipping', label: 'Shipping', path: '/shipping', built: true },
];

/** Export exactly the rows on screen as CSV, quoting every cell. */
export function downloadCsv(filename: string, header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): void {
  const cell = (v: string | number | null): string => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const text = [header, ...rows].map((r) => r.map(cell).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
