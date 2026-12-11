/**
 * WHAT A STUDIO SECTION SAYS WHEN IT IS NOT A PAGE FOR THIS ACCOUNT.
 *
 * A section the account has nothing in answers 404 — it is not drawn as a page
 * (the UI sweep, 9 December 2026; tests/guest-pages.spec.ts). But the 404 read
 * "This page could not be found", which a crew, student or freelancer login
 * reached from a link and read as the app being broken (the UI audit,
 * 11 December 2026). So the 404 stays and says what it means, with the way back.
 * It covers an address that names no section at all, too: neither is a
 * section this account uses.
 */
import Link from 'next/link';

import { PageShell } from '../../../components/PageShell';

export default function StudioSectionNotFound() {
  return (
    <PageShell active="studio-not-open" title="Not part of your account" crumb="Not open to you">
      <section className="panel panel--empty" data-testid="studio-group-not-open">
        <div className="panel__eyebrow">NOT PART OF YOUR ACCOUNT</div>
        <h2 className="panel__headline">This is not one of the sections your account uses</h2>
        <p><Link href="/studio/my-space">Go to My Space</Link></p>
      </section>
    </PageShell>
  );
}
