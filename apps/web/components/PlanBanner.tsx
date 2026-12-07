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

export function PlanBanner({ banner, compact = false }: { banner: PlanBannerFacts; compact?: boolean }): React.ReactElement {
  // The API's sentence may end by pointing at Plans & pricing; the words become the link.
  const pointed = banner.text.endsWith(SEE);
  const text = pointed ? banner.text.slice(0, -SEE.length) : banner.text;
  /* Sir's 7 December pages open straight under his top bar, with no strip above them. A calm notice (a trial's days)
     sits in the top bar as one link; a warning or a stop keeps its strip, because it changes what the studio can do. */
  if (compact) {
    return (
      <Link href="/plans" className={`plan-notice plan-notice--${banner.tone}`} title={banner.text} data-testid="plan-banner" data-tone={banner.tone}>
        <span data-testid="plan-banner-text">{text}</span>
      </Link>
    );
  }
  return (
    <div className={`plan-banner plan-banner--${banner.tone}`} role={banner.tone === 'stop' ? 'alert' : 'status'} data-testid="plan-banner" data-tone={banner.tone}>
      <span data-testid="plan-banner-text">{text}</span>{' '}
      {pointed ? <>See <Link href="/plans" className="plan-banner__link">Plans &amp; pricing</Link>.</> : <Link href="/plans" className="plan-banner__link">Plans &amp; pricing</Link>}
    </div>
  );
}
