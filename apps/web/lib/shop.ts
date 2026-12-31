/**
 * THE SHOP (preview36 layers 29 and 36): the pieces in the catalogues of the
 * workshops and suppliers in your Tailor Network, at the charge each one
 * recorded, searched by piece, vendor or city.
 *
 * The pieces are the API's (`/v1/vendors/:id/work`); nothing is invented — the
 * design's products, ratings, stock and delivery days are not copied. What
 * you save and what is in your cart are kept in this browser until a cart
 * becomes purchase orders, which are the API's (`/api/shop-orders`).
 *
 * A cart line is a piece's id and a quantity; everything else is read from the
 * catalogue when it is drawn, so a piece that leaves the catalogue says so
 * instead of keeping an old price. No React here.
 */

export const SHOP_COLLECTION = 'shop';

export interface ShopPiece {
  id: string;
  title: string;
  category: string | null;
  imageUrl: string | null;
  /** What the workshop charged, in minor units; null when it recorded none. */
  priceMinor: number | null;
  currency: string | null;
  vendor: { id: string; name: string; city: string | null; kind: string };
}

export interface ShopKept {
  /** Piece ids. */
  saved: string[];
  cart: { pieceId: string; quantity: number }[];
}

export const EMPTY_SHOP: ShopKept = { saved: [], cart: [] };

/** The Tailor Network's vendor kinds (apps/api/src/routes/vendors.ts `KINDS`), as the Shop names them. */
export const KIND_LABEL: Record<string, string> = {
  fabric: 'Fabrics', tailor: 'Tailors', rental: 'Rentals', embroidery: 'Embroidery', dyer: 'Dyeing', print: 'Printing', raw_material: 'Raw material', factory: 'Factories', other: 'Other',
};

/** Today as YYYY-MM-DD in the reader's own time zone: the date an order is placed. */
export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
