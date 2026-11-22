/**
 * The plan's banner under the Menu bar — Update 5, Prompt 11 (D14).
 *
 * "Your Plus trial ends in N days" with N counted by the API from the trial's
 * end, a failed payment, a plan ending, or read-only and what to do about it.
 * The words are the API's (GET /v1/usage `banner`); this only places them.
 * Nothing renders when the read fails or there is nothing to say.
 */
import Link from 'next/link';

export interface PlanBannerFacts { tone: 'info' | 'warn' | 'stop'; text: string }

const SEE = ' See Plans & pricing.';

export function PlanBanner({ banner }: { banner: PlanBannerFacts }): React.ReactElement {
  // The API's sentence may end by pointing at Plans & pricing; the words become the link.
  const pointed = banner.text.endsWith(SEE);
  const text = pointed ? banner.text.slice(0, -SEE.length) : banner.text;
  return (
    <div className={`plan-banner plan-banner--${banner.tone}`} role={banner.tone === 'stop' ? 'alert' : 'status'} data-testid="plan-banner" data-tone={banner.tone}>
      <span data-testid="plan-banner-text">{text}</span>{' '}
      {pointed ? <>See <Link href="/plans" className="plan-banner__link">Plans &amp; pricing</Link>.</> : <Link href="/plans" className="plan-banner__link">Plans &amp; pricing</Link>}
    </div>
  );
}
