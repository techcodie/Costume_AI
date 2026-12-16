/**
 * PLANS & PRICING — preview36's `renderPricing`, made true (Update 5, Prompt 11; D14),
 * with sir's 10 December Monthly / "Yearly · 2 months free" switch and his
 * "Most chosen" ribbon (0192).
 *
 * The header and its line, "Your plan" with its meters, Starter (the free
 * plan a studio is on without a paid one), the plans on offer and
 * Enterprise, as the design draws them. Limits are sir's 10 December file's:
 * team seats, image credits a month, space and projects, where a plan with
 * no limit says "Unlimited". Every name, price, ribbon and
 * limit comes from the API's one source (GET /v1/billing/plans, the plan
 * catalogue an administrator edits), and every meter's figure is what the
 * studio holds, counted by the API (GET /v1/usage). A read that fails says
 * so; nothing on this page is a placeholder.
 *
 * The switch is the address (?cycle=yearly), so it works without script and a
 * yearly price can be linked to. Choosing a plan pays through Razorpay
 * (PlanChoose). Until the server can take payments, every button says why
 * not, in the server's words.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { PlanChoose } from '../../components/PlanChoose';
import { W, WordsProvider } from '../../components/site/Words';
import { NoSession } from '../../components/StatePanels';
import {
  chooseFor, cyclePrice, dayWords, gbUsed, limitLines, meterPercent, rupeesMinor, rupeesShort, shownPlans, yearlySaving,
  type Cycle, type PlanLimits, type PlansAnswer, type UsageAnswer,
} from '../../lib/plans';
import { apiFetch, readSession } from '../../lib/proxy';
import { readPageWords } from '../../lib/site-words-server';

export const dynamic = 'force-dynamic';

/** A meter against a limit; a null limit is none, and the meter says "no limit" rather than drawing a bar against nothing. */
function Meter({ name, used, limit, unit = '', testid, usedWords }: { name: string; used: number; limit: number | null; unit?: string; testid: string; usedWords?: string }): React.ReactElement {
  return (
    <div className="plan__meter" data-testid={testid} data-used={used} data-limit={limit ?? 'none'}>
      <span>{name}</span>
      <div className="plan__bar" aria-hidden="true"><i style={{ width: `${limit === null ? 0 : meterPercent(used, limit)}%` }} /></div>
      <b>{usedWords ?? used.toLocaleString('en-IN')}{unit} / {limit === null ? 'no limit' : `${limit.toLocaleString('en-IN')}${unit}`}</b>
    </div>
  );
}

/** What a plan includes, as sir's cards list it (lib/plans.ts limitLines), and every feature. */
function Covers({ limits }: { limits: PlanLimits }): React.ReactElement {
  return (
    <ul className="plan__covers">
      {limitLines(limits).map((line) => <li key={line}>{line}</li>)}
      <li><W s="pricing.covers">All features included</W></li>
    </ul>
  );
}

export default async function Plans({ searchParams }: { searchParams: Promise<{ cycle?: string | string[]; words?: string | string[] }> }): Promise<React.ReactElement> {
  const sp = await searchParams;
  const asked = sp.cycle;
  const session = await readSession();
  const title = <><W s="pricing.title">Plans &amp;</W> <em><W s="pricing.title">pricing</W></em></>;
  if (session === null) return <PageShell active="plans" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const [plansRead, usageRead] = await Promise.all([
    apiFetch<PlansAnswer>(session, '/v1/billing/plans').catch(() => null),
    apiFetch<UsageAnswer>(session, '/v1/usage').catch(() => null),
  ]);
  const plans = plansRead?.ok === true ? plansRead.body : null;
  const usage = usageRead?.ok === true ? usageRead.body : null;
  // The cycle shown: the one asked for, else the one the studio pays on, else monthly.
  const cycle: Cycle = asked === 'yearly' || asked === 'monthly' ? asked : usage?.cycle ?? 'monthly';

  const words = await readPageWords('pricing', sp.words === 'edit');
  return (
    <WordsProvider page="pricing" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <PageShell active="plans" title={title} crumb="Storage and limits">
      <div className="plan" data-testid="plans">
        {/* preview36's "← Back" is the breadcrumb's Back, which every page has. */}
        <p className="plan__lede"><W s="pricing.lede">All plans include every feature — pick the space and limits that fit your work.</W></p>

        <section className="plan__use" aria-label="Your plan" data-testid="plans-use">
          {usage === null ? (
            <p className="prj__note" role="alert" data-testid="plans-use-unread">Your plan and what the studio holds could not be read. Refresh to try again.</p>
          ) : (
            <>
              <h3 className="plan__use-title">
                Your plan: <span className="plan__cur" style={{ '--pc': usage.plan.colour } as React.CSSProperties} data-testid="plans-current" data-plan={usage.plan.key}>{usage.plan.name}</span>
                {usage.status === 'trialing' && usage.trialDaysLeft !== null ? <small className="plan__state" data-testid="plans-state">Trial · {usage.trialDaysLeft} {usage.trialDaysLeft === 1 ? 'day' : 'days'} left</small> : null}
                {usage.plan.key === 'starter' ? <small className="plan__state" data-testid="plans-state">Free</small> : null}
                {usage.readOnly ? <small className="plan__state plan__state--stop" data-testid="plans-state">Read-only</small> : null}
                {usage.paying && usage.currentPeriodEnd !== null ? (
                  <small className="plan__state" data-testid="plans-state">
                    {usage.cancelAtPeriodEnd ? `Ends on ${dayWords(usage.currentPeriodEnd)}` : usage.scheduledPlan !== null ? `Changes to ${usage.scheduledPlan.name} on ${dayWords(usage.currentPeriodEnd)}` : `Renews on ${dayWords(usage.currentPeriodEnd)}`}
                  </small>
                ) : null}
              </h3>
              <div className="plan__meters">
                <Meter name="Storage" used={usage.usage.storageBytes} usedWords={gbUsed(usage.usage.storageBytes)} limit={usage.limits.storageGb + usage.limits.addedStorageGb} unit=" GB" testid="plans-meter-storage" />
                <Meter name="Image credits" used={usage.usage.credits} limit={usage.limits.credits} testid="plans-meter-generations" />
                <Meter name="Team seats" used={usage.seats.used} limit={usage.seats.allowed} testid="plans-meter-seats" />
                <Meter name="Projects" used={usage.usage.productions} limit={usage.limits.productions} testid="plans-meter-productions" />
                {usage.limits.scripts === null ? null : <Meter name="Scripts" used={usage.usage.scripts} limit={usage.limits.scripts} testid="plans-meter-scripts" />}
              </div>
              <p className="know__hint" data-testid="plans-period">
                Image credits count from {dayWords(usage.usage.periodStart)} to {dayWords(usage.usage.periodEnd)}, at {usage.creditsPerImage} an image.
                {usage.limits.addedStorageGb > 0 ? ` Storage includes ${usage.limits.addedStorageGb} GB of add-ons.` : ''}
                {usage.plan.key === 'starter' ? ' On Starter, everything the studio holds stays; only making more than Starter allows is refused.' : ''}
                {' '}Past the plan’s image credits, the credit wallet pays. <Link className="sv-st-a" href="/payments" data-testid="plans-wallet-link">Credits, seats and add-ons</Link>
              </p>
            </>
          )}
        </section>

        {plans === null ? (
          <p className="prj__note" role="alert" data-testid="plans-unread">The plans could not be read. Refresh to try again.</p>
        ) : (
          <>
            {plans.payments.offered ? null : <p className="prj__note" role="status" data-testid="plans-payments">{plans.payments.why}</p>}
            <nav className="plan__cycle" aria-label="Pay monthly or yearly" data-testid="plans-cycle" data-cycle={cycle}>
              <Link href="/plans?cycle=monthly" className={`button button--sm ${cycle === 'monthly' ? 'button--primary' : 'button--ghost'}`} aria-current={cycle === 'monthly' ? 'page' : undefined} data-testid="plans-cycle-monthly">Monthly</Link>
              <Link href="/plans?cycle=yearly" className={`button button--sm ${cycle === 'yearly' ? 'button--primary' : 'button--ghost'}`} aria-current={cycle === 'yearly' ? 'page' : undefined} data-testid="plans-cycle-yearly">Yearly · 2 months free</Link>
            </nav>
            <div className="plan__grid">
              <article className={`plan__card${usage?.plan.key === 'starter' ? ' plan__card--on' : ''}`} style={{ '--pc': plans.starter.colour } as React.CSSProperties} data-testid="plan" data-plan="starter">
                {usage?.plan.key === 'starter' ? <span className="plan__tag" data-testid="plan-current-tag">Current plan</span> : null}
                <h4 className="plan__name">{plans.starter.name}</h4>
                <div className="plan__price" data-testid="plan-price"><b>Free</b></div>
                <Covers limits={plans.starter.limits} />
                <p className="know__hint" data-testid="plan-starter-note"><W s="pricing.starter">Where a studio is when it has no paid plan, after any trial. Nothing to buy.</W></p>
              </article>
              {shownPlans(plans.plans, usage?.plan.key ?? null).map((p) => {
                const current = usage !== null && usage.plan.key === p.key;
                const { mode, why, upgrade } = chooseFor(p, usage, plans, cycle);
                const price = cyclePrice(p, cycle);
                const saving = yearlySaving(p);
                return (
                  <article key={p.key} className={`plan__card${current ? ' plan__card--on' : ''}`} style={{ '--pc': p.colour } as React.CSSProperties} data-testid="plan" data-plan={p.key}>
                    {current ? <span className="plan__tag" data-testid="plan-current-tag">{usage?.status === 'trialing' ? 'Current plan · trial' : usage?.cycle === 'yearly' ? 'Current plan · yearly' : 'Current plan'}</span>
                      : p.badge === null ? null : <span className="plan__tag" data-testid="plan-badge">{p.badge}</span>}
                    <h4 className="plan__name">{p.name}</h4>
                    <div className="plan__price" data-testid="plan-price"><b>{rupeesShort(price.minor)}</b><small>/ {cycle === 'yearly' ? 'year' : 'month'} + GST</small></div>
                    {cycle === 'yearly' && saving > 0 ? <p className="know__hint" data-testid="plan-saving">You save {rupeesShort(saving)} a year</p> : null}
                    <Covers limits={p.limits} />
                    <PlanChoose
                      plan={{ key: p.key, name: p.name, priceMinor: price.minor, withGst: rupeesMinor(price.withGstMinor), limits: p.limits }}
                      cycle={cycle}
                      mode={mode}
                      why={why}
                      upgrade={upgrade}
                      periodEnd={usage?.currentPeriodEnd ?? null}
                      gstPercent={plans.gstPercent}
                    />
                  </article>
                );
              })}
              <article className="plan__card plan__card--ent" data-testid="plan" data-plan="enterprise">
                {usage?.plan.key === 'enterprise' ? <span className="plan__tag" data-testid="plan-current-tag">Current plan</span> : null}
                <h4 className="plan__name"><W s="pricing.enterprise">Enterprise</W></h4>
                <div className="plan__price"><b><W s="pricing.enterprise">Customisable</W></b></div>
                <ul className="plan__covers">
                  <li><W s="pricing.enterprise">Seats, image credits, space and projects</W> <b><W s="pricing.enterprise">tailored to you</W></b></li>
                  <li><W s="pricing.enterprise">Unlimited team seats &amp; single sign-on</W></li>
                  <li><W s="pricing.enterprise">Priority support &amp; onboarding</W></li>
                  <li><W s="pricing.covers">All features included</W></li>
                </ul>
                <Link className="button button--secondary plan__go" href="/care" data-testid="plans-talk"><W s="pricing.enterprise">Talk to us</W> <span aria-hidden="true">☎</span></Link>
              </article>
            </div>
          </>
        )}
      </div>
    </PageShell>
    </WordsProvider>
  );
}
