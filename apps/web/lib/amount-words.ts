/**
 * An amount in words, the way an Indian payment voucher writes it:
 * "Rupees One Lakh Twenty Thousand and Fifty Paise only".
 *
 * Indian grouping — thousand, lakh (1,00,000), crore (1,00,00,000) — because a
 * voucher written "One Hundred Twenty Thousand" reads as foreign to the person
 * signing it. Only INR is written out; any other currency prints as a figure,
 * because the words would have to be invented for it.
 */
const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n] ?? '';
  const ones = n % 10;
  return `${TENS[Math.floor(n / 10)] ?? ''}${ones === 0 ? '' : ` ${ONES[ones] ?? ''}`}`;
}

function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds === 0 ? '' : `${ONES[hundreds] ?? ''} Hundred`, rest === 0 ? '' : belowHundred(rest)]
    .filter((p) => p !== '')
    .join(' ');
}

/** A whole number in Indian-grouped words. Crores recurse, so any size works. */
export function indianWords(whole: number): string {
  if (!Number.isSafeInteger(whole) || whole < 0) throw new Error(`not a whole, non-negative amount: ${whole}`);
  if (whole === 0) return 'Zero';
  let n = whole;
  const crore = Math.floor(n / 10_000_000); n %= 10_000_000;
  const lakh = Math.floor(n / 100_000); n %= 100_000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  return [
    crore === 0 ? '' : `${indianWords(crore)} Crore`,
    lakh === 0 ? '' : `${belowHundred(lakh)} Lakh`,
    thousand === 0 ? '' : `${belowHundred(thousand)} Thousand`,
    n === 0 ? '' : belowThousand(n),
  ].filter((p) => p !== '').join(' ');
}

/** Paise as a voucher line. Null for any currency but INR. */
export function amountInWords(minor: number, currency: string): string | null {
  if (currency !== 'INR') return null;
  const rupees = Math.floor(minor / 100);
  const paise = minor % 100;
  // Under a rupee, a voucher names the paise alone.
  if (rupees === 0 && paise > 0) return `${belowHundred(paise)} Paise only`;
  return `Rupees ${indianWords(rupees)}${paise === 0 ? '' : ` and ${belowHundred(paise)} Paise`} only`;
}
