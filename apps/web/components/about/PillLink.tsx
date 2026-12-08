/**
 * THE TEACHER'S PILL BUTTON (his 7 December `.pbt`): a rounded pill with a
 * white disc holding his navigation arrow. Dark by default, gold with `gold`
 * (his `.pbt.gd`). Here it is a link, because everywhere he draws one it
 * takes you somewhere: the global map, Customer care.
 */
import Link from 'next/link';

export function PillLink({ href, gold = false, testId, children }: { href: string; gold?: boolean; testId?: string; children: React.ReactNode }): React.ReactElement {
  const inner = (
    <>
      <span>{children}</span>
      <i className="sv-pb-c">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 3.5l-16.5 7 7 2.5 2.5 7z" fill="currentColor" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" /></svg>
      </i>
    </>
  );
  const className = `sv-pbt${gold ? ' sv-gd' : ''} sv-a`;
  /* An anchor on the same page is a plain link: Next's Link is for another page. */
  return href.startsWith('#')
    ? <a className={className} href={href} data-testid={testId}>{inner}</a>
    : <Link className={className} href={href} data-testid={testId}>{inner}</Link>;
}
