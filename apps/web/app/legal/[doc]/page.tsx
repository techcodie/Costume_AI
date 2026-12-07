/**
 * /legal/terms, /legal/privacy, /legal/refunds, /legal/cookies — Update 5,
 * Prompt 11 (Appendix F item 12).
 *
 * Open to anyone, signed in or not: Razorpay asks for the terms, privacy and
 * refund pages to be reachable before it takes a payment. The text is the
 * owner's, set at /admin/settings; until then the page says it is being
 * prepared, and checkout stays off.
 *
 * Sir's CMS (0169): once an admin publishes the page with the same address
 * (Terms of use is /terms, Privacy policy /privacy, Cookie policy /cookies, a
 * refund page /refunds), that page is what visitors read here, in his
 * sections; the text set at /admin/settings is the fallback.
 */
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CmsPageView } from '../../../components/site/CmsPageView';
import { API_BASE } from '../../../lib/api';
import { readSitePage } from '../../../lib/site-server';

export const dynamic = 'force-dynamic';

const DOCS = ['terms', 'privacy', 'refunds', 'cookies'] as const;

export default async function Legal({ params }: { params: Promise<{ doc: string }> }): Promise<React.ReactElement> {
  const { doc } = await params;
  if (!(DOCS as readonly string[]).includes(doc)) notFound();
  const cms = await readSitePage(doc);
  if (cms.state === 'ok') {
    return (
      <main className="legal" data-testid="legal" data-doc={doc} data-source="cms">
        <p className="legal__brand"><Link href="/">Costume AI</Link></p>
        <CmsPageView page={cms.page} />
        <Policies />
      </main>
    );
  }
  const r = await fetch(`${API_BASE}/v1/legal/${encodeURIComponent(doc)}`, { cache: 'no-store' }).catch(() => null);
  const body = r?.ok === true ? await r.json().catch(() => null) as { title: string; text: string | null; updatedAt: string | null } | null : null;
  return (
    <main className="legal" data-testid="legal" data-doc={doc}>
      <p className="legal__brand"><Link href="/">Costume AI</Link></p>
      {body === null ? (
        <p role="alert" data-testid="legal-unread">This page could not be read. Refresh to try again.</p>
      ) : (
        <article>
          <h1 className="legal__title">{body.title}</h1>
          {body.text === null ? (
            <p data-testid="legal-preparing">This page is being prepared.</p>
          ) : (
            <>
              {body.updatedAt === null ? null : <p className="legal__date">Last updated {new Date(body.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}</p>}
              {body.text.split(/\n{2,}/).map((para, i) => <p key={i} className="legal__para">{para}</p>)}
            </>
          )}
        </article>
      )}
      <Policies />
    </main>
  );
}

function Policies(): React.ReactElement {
  return (
    <nav className="legal__nav" aria-label="Policies">
      <Link href="/legal/terms">Terms of service</Link> · <Link href="/legal/privacy">Privacy policy</Link> · <Link href="/legal/refunds">Refund policy</Link> · <Link href="/legal/cookies">Cookie notice</Link>
    </nav>
  );
}
