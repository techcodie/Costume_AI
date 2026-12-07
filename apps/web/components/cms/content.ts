/**
 * SIR'S "OUR CONTENT" GROUP — his vocabularies (word for word from
 * design/uploads/costume-cms-7dec.html), the rows the API answers
 * (routes/cms-content.ts, migration 0167), and the one image upload these
 * pages make.
 *
 * The database holds the same lists as CHECKs; these are what the forms offer.
 */

/** His DSC: a design's category. */
export const DSC = ['Design customization', 'Fit sheet', 'Tech pack', 'Mood board template', '3D design', 'Pattern', 'Style board'] as const;
/** His MT: a merchandise product type. */
export const MT = ['T-shirt', 'Hoodie', 'Cap', 'Tote bag', 'Poster', 'Mug', 'Jacket', 'Phone case', 'Notebook', 'Scarf'] as const;
/** His merchandise canvas templates. */
export const TEMPLATES = ['Fabric.js canvas', 'Flat mockup', '3D mockup'] as const;
/** The five groups of his CC. */
export const GROUPS = ['Garments', 'Embroideries', 'Prints', 'Accessories', 'Fabrics'] as const;
/** His eras. */
export const ERAS = ['Ancient', 'Mughal', 'Colonial', '1920s', '1950s', 'Contemporary', 'Regional'] as const;
/** His MG: a measurement's body area. */
export const MG = ['Upper body', 'Lower body', 'Full body', 'Head and neck', 'Hands and feet'] as const;
/** His freelancer roles (GR) and shop categories (SC), for the card editor's other kinds. */
export const GR = ['Costume designer', 'Assistant designer', 'Wardrobe supervisor', 'Tailor', 'Cutter and pattern maker', 'Embroidery artist', 'Stylist', 'Dresser', 'Costume illustrator', 'Dyer and fabric artist'] as const;
export const SC = ['Menswear', 'Womenswear', 'Kidswear', 'Accessories', 'Footwear', 'Ethnic', 'Streetwear'] as const;

/** One item's card, as his card editor (`cdef`) keeps it. Every key optional: a missing one is his default. */
export interface CardStyle {
  sub?: string; desc?: string; tag?: string; badge?: string; btn?: string; icon?: string;
  accent?: string; auto?: boolean; hover?: string; bg?: string; rad?: number; img?: string;
  sB?: boolean; sP?: boolean; sM?: boolean; sT?: boolean; sD?: boolean; sBtn?: boolean;
}

type Pictured = { img: string | null; imgUrl: string | null; card: CardStyle | null; cardImgUrl: string | null };

export type DesignRow = Pictured & {
  id: string; ref: string; title: string; cat: string; price: number; status: string; imgs: number; dl: number; author: string; updatedAt: string;
}
export type MerchRow = Pictured & {
  id: string; ref: string; name: string; type: string; price: number; moq: number; stock: number; sold: number; tpl: string; status: string; updatedAt: string;
}
export type ComponentRow = Pictured & {
  id: string; ref: string; name: string; cat: string; era: string; region: string | null; status: string; imgs: number; saves: number; updatedAt: string;
}
export type MeasurementRow = {
  id: string; ref: string; name: string; group: string; unit: string; req: boolean; how: string; img: string | null; imgUrl: string | null; status: string; updatedAt: string;
}
export type Cell = string | number | null;
export type SizeChart = { id: string; name: string; unit: 'cm' | 'in'; note: string; cols: string[]; rows: Cell[][]; updatedAt: string; updatedBy?: string }

/** What users get (routes/cms-content.ts, the `our_*` reads). */
export type PublicDesign = Pictured & { id: string; ref: string; title: string; cat: string; price: number; dl: number }
export type PublicMerch = Pictured & { id: string; ref: string; name: string; type: string; price: number; moq: number; stock: number; tpl: string }
export type PublicComponent = Pictured & { id: string; ref: string; name: string; cat: string; era: string; region: string | null; saves: number; saved: boolean }
export type GuideEntry = { id: string; name: string; group: string; unit: string; req: boolean; how: string; img: string | null; imgUrl: string | null }

/** His Components subjects that are also his five CMS groups (the user's /components/<slug>). */
export const GROUP_OF_SUBJECT: Readonly<Record<string, string>> = {
  garments: 'Garments', embroideries: 'Embroideries', prints: 'Prints', accessories: 'Accessories', fabrics: 'Fabrics',
};

export const CMS_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => (typeof r.result === 'string' ? resolve(r.result) : reject(new Error('unreadable')));
    r.onerror = () => reject(new Error('unreadable'));
    r.readAsDataURL(file);
  });
}

/**
 * Store one picture for these pages: POST /api/admin/cms/images with JSON
 * {dataUrl, purpose}. (The kit's `uploadImage` posts a form, and the API reads
 * JSON only; this is the JSON one.) Answers the image's sha — what an item
 * names — and a link to show it, or the server's sentence.
 */
export async function uploadCmsImage(file: File, purpose: string): Promise<{ error: string | null; sha: string | null; url: string | null }> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return { error: 'Upload a JPG, PNG or WebP image.', sha: null, url: null };
  if (file.size > CMS_IMAGE_MAX_BYTES) return { error: 'An image is 8 MB at most.', sha: null, url: null };
  const dataUrl = await readAsDataUrl(file).catch(() => null);
  if (dataUrl === null) return { error: 'That file could not be read.', sha: null, url: null };
  const r = await fetch('/api/admin/cms/images', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dataUrl, purpose }) }).catch(() => null);
  const answer = r === null ? null : ((await r.json().catch(() => null)) as { sha?: string; url?: string; error?: string } | null);
  if (r !== null && r.ok && typeof answer?.sha === 'string') return { error: null, sha: answer.sha, url: answer.url ?? null };
  return { error: answer?.error ?? 'The image was not stored.', sha: null, url: null };
}
