'use client';

/**
 * CUSTOMER CARE (preview36's utility bar: "Customer care" and "Training
 * videos"). The design printed two help addresses, a phone number and hours;
 * none of them is confirmed (decision D19), so each is said to be not set,
 * and nothing on this page can reach the team yet. Writing to the team and
 * booking a call are the Ask page's own drafts, written out in full and not
 * sent. Training videos are the team's to make, and there are none yet.
 */
import Link from 'next/link';

import { CallForm, EmailForm } from './CareForms';

const CONTACTS = ['Software help', 'Costume designer help', 'Phone and hours'] as const;

export function CustomerCare({ me }: { me: { name: string; email: string } }): React.ReactElement {
  return (
    <div className="care" data-testid="care">
      <section className="care__panel" aria-label="Reach us">
        <h3 className="iws__title">Reach us</h3>
        <dl className="plan__facts">
          {CONTACTS.map((c) => (
            <div key={c} className="care__row" data-testid="care-contact">
              <dt>{c}</dt>
              <dd>Not set yet</dd>
            </div>
          ))}
        </dl>
        <p className="prj__note" data-testid="care-not-set">
          The team&rsquo;s phone and hours are still to be set (D19). A message or a call request below does reach them, by email.
        </p>
      </section>

      <section className="care__panel" aria-label="Write to the team">
        <h3 className="iws__title">Write to the team</h3>
        <EmailForm me={me} page={null} />
      </section>

      <section className="care__panel" aria-label="Book a call">
        <h3 className="iws__title">Book a call</h3>
        <CallForm me={me} page={null} />
      </section>

      <section className="care__panel" aria-label="Training videos">
        <h3 className="iws__title">Training videos</h3>
        <p className="know__hint" data-testid="care-training">None yet: the training videos are the team&rsquo;s to make (D19).</p>
      </section>

      <p className="know__hint"><Link href="/ask" data-testid="care-ask">Ask a question about the app</Link>: the answers come from each page&rsquo;s own guide.</p>
    </div>
  );
}
