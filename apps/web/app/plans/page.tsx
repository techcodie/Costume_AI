/**
 * PLANS & PRICING — preview36's `renderPricing`, made true (Update 5, Prompt 11; D14).
 *
 * The header and its line, "Your plan" with four meters, the three plans and
 * Enterprise, as the design draws them. Every price and limit comes from the
 * API's one source (GET /v1/billing/plans), and every meter's figure is what
 * the studio holds, counted by the API (GET /v1/usage). A read that fails
 * says so; nothing on this page is a placeholder.
 *
 * Choosing a plan pays through Razorpay (PlanChoose). Until the server can
 * take payments, every button says why not, in the server's words.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { PlanChoose, type ChooseMode } from '../../components/PlanChoose';
import { NoSession } from '../../components/StatePanels';
import { dayWords, gbUsed, meterPercent, priceWords, rupeesMinor, type PlanCard, type PlansAnswer, type UsageAnswer } from '../../lib/plans';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

function Meter({ name, used, limit, unit = '', testid, usedWords }: { name: string; used: number; limit: number; unit?: string; testid: string; usedWords?: string }): React.ReactElement {
  return (
    <div className="plan__meter" data-testid={testid} data-used={used} data-limit={limit}>
      <span>{name}</span>
      <div className="plan__bar" aria-hidden="true"><i style={{ width: `${meterPercent(used, limit)}%` }} /></div>
      <b>{usedWords ?? used.toLocaleString('en-IN')}{unit} / {limit.toLocaleString('en-IN')}{unit}</b>
    </div>
  );
}

/** What a plan's button does for this studio now. */
function modeFor(card: PlanCard, usage: UsageAnswer | null, plans: PlansAnswer): { mode: ChooseMode; why: string | null } {
  if (usage === null) return { mode: 'disabled', why: 'Your plan could not be read, so nothing can be chosen yet. Refresh to try again.' };
  if (usage.plan.key === 'student') return { mode: 'disabled', why: 'The Student plan is free, with Plus’s limits.' };
  if (usage.paying && usage.plan.key === card.key) return { mode: 'current', why: null };
  if (!plans.payments.offered) return { mode: 'disabled', why: plans.payments.why };
  return { mode: usage.paying ? 'change' : 'checkout', why: null };
}

export default async function Plans(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Plans &amp; <em>pricing</em></>;
  if (session === null) return <PageShell active="plans" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const [plansRead, usageRead] = await Promise.all([
    apiFetch<PlansAnswer>(session, '/v1/billing/plans').catch(() => null),
    apiFetch<UsageAnswer>(session, '/v1/usage').catch(() => null),
  ]);
  const plans = plansRead?.ok === true ? plansRead.body : null;
  const usage = usageRead?.ok === true ? usageRead.body : null;

  return (
    <PageShell active="plans" title={title} crumb="Storage and limits">
      <div className="plan" data-testid="plans">
        {/* preview36's "← Back" is the breadcrumb's Back, which every page has. */}
        <p className="plan__lede">All plans include every feature — pick the space and limits that fit your work.</p>

        <section className="plan__use" aria-label="Your plan" data-testid="plans-use">
          {usage === null ? (
            <p className="prj__note" role="alert" data-testid="plans-use-unread">Your plan and what the studio holds could not be read. Refresh to try again.</p>
          ) : (
            <>
              <h3 className="plan__use-title">
                Your plan: <span className="plan__cur" style={{ '--pc': usage.plan.colour } as React.CSSProperties} data-testid="plans-current" data-plan={usage.plan.key}>{usage.plan.name}</span>
                {usage.status === 'trialing' && usage.trialDaysLeft !== null ? <small className="plan__state" data-testid="plans-state">Trial · {usage.trialDaysLeft} {usage.trialDaysLeft === 1 ? 'day' : 'days'} left</small> : null}
                {usage.readOnly ? <small className="plan__state plan__state--stop" data-testid="plans-state">Read-only</small> : null}
                {usage.paying && usage.currentPeriodEnd !== null ? (
                  <small className="plan__state" data-testid="plans-state">
                    {usage.cancelAtPeriodEnd ? `Ends on ${dayWords(usage.currentPeriodEnd)}` : usage.scheduledPlan !== null ? `Changes to ${usage.scheduledPlan.name} on ${dayWords(usage.currentPeriodEnd)}` : `Renews on ${dayWords(usage.currentPeriodEnd)}`}
                  </small>
                ) : null}
              </h3>
              <div className="plan__meters">
                <Meter name="Storage" used={usage.usage.storageBytes} usedWords={gbUsed(usage.usage.storageBytes)} limit={usage.limits.storageGb} unit=" GB" testid="plans-meter-storage" />
                <Meter name="Image generations" used={usage.usage.generations} limit={usage.limits.generations} testid="plans-meter-generations" />
                <Meter name="Scripts" used={usage.usage.scripts} limit={usage.limits.scripts} testid="plans-meter-scripts" />
                <Meter name="Projects" used={usage.usage.productions} limit={usage.limits.productions} testid="plans-meter-productions" />
              </div>
              <p className="know__hint" data-testid="plans-period">
                Image generations count from {dayWords(usage.usage.periodStart)} to {dayWords(usage.usage.periodEnd)}.
              </p>
            </>
          )}
        </section>

        {plans === null ? (
          <p className="prj__note" role="alert" data-testid="plans-unread">The plans could not be read. Refresh to try again.</p>
        ) : (
          <>
            {plans.payments.offered ? null : <p className="prj__note" role="status" data-testid="plans-payments">{plans.payments.why}</p>}
            <div className="plan__grid">
              {plans.plans.map((p) => {
                const current = usage !== null && usage.plan.key === p.key;
                const { mode, why } = modeFor(p, usage, plans);
                return (
                  <article key={p.key} className={`plan__card${current ? ' plan__card--on' : ''}`} style={{ '--pc': p.colour } as React.CSSProperties} data-testid="plan" data-plan={p.key}>
                    {current ? <span className="plan__tag" data-testid="plan-current-tag">{usage?.status === 'trialing' ? 'Current plan · trial' : 'Current plan'}</span> : null}
                    <h4 className="plan__name">{p.name}</h4>
                    <div className="plan__price"><b>{priceWords(p.priceInr)}</b><small>/ month + GST</small></div>
                    <ul className="plan__covers">
                      <li><b>{p.limits.storageGb} GB</b> storage</li>
                      <li><b>{p.limits.generations.toLocaleString('en-IN')}</b> image generations</li>
                      <li><b>{p.limits.scripts}</b> scripts of your own</li>
                      <li><b>{p.limits.productions}</b> projects</li>
                      <li>All features included</li>
                    </ul>
                    <PlanChoose
                      plan={{ key: p.key, name: p.name, priceInr: p.priceInr, withGst: rupeesMinor(p.withGstMinor), limits: p.limits }}
                      mode={mode}
                      why={why}
                      currentKey={usage?.plan.key ?? null}
                      periodEnd={usage?.currentPeriodEnd ?? null}
                      gstPercent={plans.gstPercent}
                    />
                  </article>
                );
              })}
              <article className="plan__card plan__card--ent" data-testid="plan" data-plan="enterprise">
                {usage?.plan.key === 'enterprise' ? <span className="plan__tag" data-testid="plan-current-tag">Current plan</span> : null}
                <h4 className="plan__name">Enterprise</h4>
                <div className="plan__price"><b>Customisable</b></div>
                <ul className="plan__covers">
                  <li>Storage, generations, scripts and projects <b>tailored to you</b></li>
                  <li>Team seats &amp; single sign-on</li>
                  <li>Priority support &amp; onboarding</li>
                  <li>All features included</li>
                </ul>
                <Link className="button button--secondary plan__go" href="/care" data-testid="plans-talk">Talk to us <span aria-hidden="true">☎</span></Link>
              </article>
            </div>
          </>
        )}
      </div>
    </PageShell>
  );
}
