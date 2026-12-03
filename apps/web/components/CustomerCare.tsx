'use client';

/**
 * CUSTOMER CARE (preview36's care strip and popover, as a page) — the team's
 * addresses, hours and phone, writing to the team, booking a call, and the
 * training videos.
 *
 * The details are platform settings (D19; Update 5, Prompt 12), set by the
 * platform's administrators: Software help and Costume designer help always,
 * the hours always, and the phone only once it is set — the design's
 * +91 98200 00000 was a placeholder, so no phone row is drawn until then. A
 * read that failed says so; the forms below still reach the team, by email
 * to the Costume designer help address.
 */
import Link from 'next/link';

import { telHref, type CareContacts } from '../lib/care';
import { CallForm, EmailForm } from './CareForms';
import { MyCalls } from './MyCalls';
import { TrainingVideos } from './TrainingVideos';

/** The team's details, signed in or not (a signed-out /care shows these above the sign-in panel). */
export function ReachUs({ contacts }: { contacts: CareContacts | null }): React.ReactElement {
  return (
    <section className="care__panel" aria-label="Reach us" data-testid="care-reach">
      <h3 className="iws__title">Reach us</h3>
      {contacts === null ? (
        <p className="prj__note" role="alert" data-testid="care-unread">
          The team&rsquo;s addresses could not be read. Refresh to try again.
        </p>
      ) : (
        <dl className="plan__facts">
          <div className="care__row" data-testid="care-contact" data-contact="software">
            <dt>Software help</dt>
            <dd><a href={`mailto:${contacts.emailSoftware}`}>{contacts.emailSoftware}</a></dd>
          </div>
          <div className="care__row" data-testid="care-contact" data-contact="designer">
            <dt>Costume designer help</dt>
            <dd><a href={`mailto:${contacts.emailDesigner}`}>{contacts.emailDesigner}</a></dd>
          </div>
          <div className="care__row" data-testid="care-contact" data-contact="hours">
            <dt>Customer care</dt>
            <dd>{contacts.hours}</dd>
          </div>
          {contacts.phone === null ? null : (
            <div className="care__row" data-testid="care-contact" data-contact="phone">
              <dt>Phone</dt>
              <dd><a href={telHref(contacts.phone)}>{contacts.phone}</a></dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

export function CustomerCare({ me, contacts }: { me: { name: string; email: string }; contacts: CareContacts | null }): React.ReactElement {
  return (
    <div className="care" data-testid="care">
      <ReachUs contacts={contacts} />

      <section className="care__panel" aria-label="Write to the team">
        <h3 className="iws__title">Write to the team</h3>
        <EmailForm me={me} page={null} />
      </section>

      {/* "Schedule a call" — the Support panel's and About us's — opens here: /care?call=1#call. */}
      <section className="care__panel" aria-label="Book a call" id="call" data-testid="care-call">
        <h3 className="iws__title">Book a call</h3>
        <CallForm me={me} page={null} />
        <MyCalls />
      </section>

      <section className="care__panel" aria-label="Training videos" data-testid="care-training">
        <h3 className="iws__title">Training videos</h3>
        <TrainingVideos />
      </section>

      <p className="know__hint"><Link href="/ask" data-testid="care-ask">Ask a question about the app</Link>: the answers come from each page&rsquo;s own guide.</p>
    </div>
  );
}
