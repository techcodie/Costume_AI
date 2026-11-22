/**
 * GST ON A PLAN — Update 5, Prompt 11 (D14, D38).
 *
 * Plans are priced exclusive of 18% GST. A charge inside the company's own
 * state carries CGST 9% + SGST 9%; a charge to any other state carries IGST
 * 18%. The place of supply is the customer's billing state.
 *
 * Razorpay charges a fixed amount per plan, so a plan's Razorpay amount is its
 * price with GST added (Plus: ₹999 + ₹179.82 = ₹1,178.82). An invoice is
 * written from what Razorpay actually charged — a proration on an upgrade is
 * a different figure — split back into the taxable value and its tax.
 *
 * State codes are the GST codes (read 2026-11-22 from Zoho Books' list of
 * valid state codes, which matches the GST portal's): a GSTIN begins with its
 * state's code. 25 (Daman and Diu) and 28 (old Andhra Pradesh) are retired.
 */
export const GST_STATES: Readonly<Record<string, string>> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand',
  '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim',
  '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya',
  '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh',
  '24': 'Gujarat', '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa',
  '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other Territory',
};

/** GSTIN: two digits of state, a ten-character PAN, an entity number, Z, a check character. */
export const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const GST_PERCENT = 18;

export function isGstState(value: unknown): value is string {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(GST_STATES, value);
}

/** A plan's price with GST, in paise: what its Razorpay plan must charge. */
export function withGstMinor(priceInr: number): { subtotalMinor: number; gstMinor: number; totalMinor: number } {
  const subtotalMinor = Math.round(priceInr * 100);
  const gstMinor = Math.round((subtotalMinor * GST_PERCENT) / 100);
  return { subtotalMinor, gstMinor, totalMinor: subtotalMinor + gstMinor };
}

export interface GstSplit {
  subtotalMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  totalMinor: number;
}

/**
 * A charged amount (GST included, in paise) split into its taxable value and
 * its tax. The parts always add up to the charge, because the tax is what is
 * left after the taxable value: `total = subtotal + tax`, with the taxable
 * value rounded to the paisa. Inside the state the tax is halved, any odd
 * paisa going to SGST.
 */
export function splitCharge(totalMinor: number, intraState: boolean): GstSplit {
  if (!Number.isInteger(totalMinor) || totalMinor < 0) throw new Error(`a charge is a whole number of paise, not ${totalMinor}`);
  const subtotalMinor = Math.round((totalMinor * 100) / (100 + GST_PERCENT));
  const taxMinor = totalMinor - subtotalMinor;
  if (!intraState) return { subtotalMinor, cgstMinor: 0, sgstMinor: 0, igstMinor: taxMinor, totalMinor };
  const cgstMinor = Math.floor(taxMinor / 2);
  return { subtotalMinor, cgstMinor, sgstMinor: taxMinor - cgstMinor, igstMinor: 0, totalMinor };
}

/** "2026-27": India's financial year, April to March, by the date in India. */
export function financialYear(at: Date): string {
  const ist = new Date(at.getTime() + (5 * 60 + 30) * 60 * 1000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** ₹1,178.82 — Indian grouping, always two decimals. */
export function rupees(minor: number): string {
  return `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
