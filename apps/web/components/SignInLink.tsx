'use client';

/** "Sign in" to /sign-in, with this page as where to come back to (Update 5, Prompt 6). */
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

export function SignInLink(): React.ReactElement {
  const path = usePathname();
  const query = useSearchParams().toString();
  const next = `${path}${query === '' ? '' : `?${query}`}`;
  return (
    <div className="panel" data-testid="sign-in-prompt">
      <div className="panel__eyebrow">SIGNED OUT</div>
      <h2 className="panel__headline">Costume AI</h2>
      <p>Sign in to see this page, or create an account as one of the eight roles.</p>
      <p>
        <Link className="button button--primary" href={`/sign-in?next=${encodeURIComponent(next)}`} data-testid="sign-in-link">Sign in</Link>{' '}
        <Link className="button button--ghost" href={`/sign-in?tab=signup&next=${encodeURIComponent(next)}`} data-testid="sign-up-link">Create an account</Link>
      </p>
    </div>
  );
}
