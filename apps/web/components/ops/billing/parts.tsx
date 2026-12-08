/**
 * Pieces of sir's Billing & Expenses app shared by its views: his class names
 * under the copy's `obl-` prefix (app/studio-obl.css), and his icon set (ICO),
 * path for path.
 */
export const b = (...names: (string | false | null | undefined)[]): string =>
  names.filter((n): n is string => typeof n === 'string' && n !== '').map((n) => `obl-${n}`).join(' ');

type IconName = 'doc' | 'cart' | 'wallet' | 'box' | 'bank' | 'chart' | 'grid' | 'plus' | 'hash' | 'tag' | 'up';

const PATHS: Record<IconName, React.ReactNode> = {
  doc: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>,
  cart: <><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M3 4h2l2.4 11h10.4L20 8H6" /></>,
  wallet: <><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M16 13h2M3 10h18" /></>,
  box: <path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8" />,
  bank: <path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  grid: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  hash: <path d="M5 9h14M5 15h14M10 4L8 20M16 4l-2 16" />,
  tag: <><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.2" /></>,
  up: <path d="M12 16V4M6 10l6-6 6 6M4 20h16" />,
};

/** His ICO[name]: 15px, or 14px for plus, hash, tag and up, as he drew them. */
export function Ico({ n }: { n: IconName }): React.ReactElement {
  const small = n === 'plus' || n === 'hash' || n === 'tag' || n === 'up';
  return (
    <svg width={small ? 14 : 15} height={small ? 14 : 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === 'plus' ? 2 : 1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[n]}</svg>
  );
}
export type { IconName };
