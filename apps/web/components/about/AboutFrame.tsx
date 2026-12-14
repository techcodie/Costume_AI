/**
 * THE TEACHER'S ABOUT US, ITS FRAME (his `aboutOpen` page, "CostumeAI Studio
 * 30th november.html"): his sticky sub-nav over a page of sections, inside
 * his studio frame, for anybody — signed in or not. His file opens it over
 * the workspace with "✕ Close"; here each part is an address of its own
 * (/about, /about/innovations, /about/us#…) and Close goes home.
 *
 * The care details his Contact section, his Team card and his end band quote
 * are the platform's (Customer care's settings), read here once per page —
 * never his hard-coded number or his placeholder address.
 */
import Link from 'next/link';

import { PageShell } from '../PageShell';
import type { CareContacts } from '../../lib/care';
import { telHref } from '../../lib/care';
import { readCareState, readPublicCare } from '../../lib/care-server';
import { readSession } from '../../lib/proxy';
import { whatsAppHref } from '../../lib/about';
import { AboutNav, Reveal } from './AboutMotion';
import { W } from '../site/Words';

/** The care details for this visitor: a member's through /v1/care, anybody else's through the public read. Null when unread. */
export async function readAboutCare(): Promise<{ contacts: CareContacts | null; signedIn: boolean }> {
  const state = await readCareState();
  if (state.status === 'ready') return { contacts: state.contacts, signedIn: true };
  if (state.status === 'unread') return { contacts: null, signedIn: true };
  return { contacts: await readPublicCare(), signedIn: (await readSession()) !== null };
}

export async function AboutFrame({ current, title, children }: { current: string; title: string; children: React.ReactNode }): Promise<React.ReactElement> {
  /* Where ✕ Close goes when this tab has no page to go back to: a member's home (`/` routes them there), or the
     sign-in for a visitor, because a visitor's `/` is this page. */
  const closeTo = (await readSession()) === null ? '/sign-in' : '/';
  return (
    <PageShell active="about" title={title} crumb="About us" bare>
      <Reveal className="sv-abp sv-own" testId="about-page">
        <div data-about={current}>
          <AboutNav current={current} closeTo={closeTo} />
          {children}
          <div className="sv-ab-foot">© CostumeAI Studio · Designer House</div>
        </div>
      </Reveal>
    </PageShell>
  );
}

/** His Contact us: call, WhatsApp, email and "Schedule a call", from the platform's care details. */
export function ContactSection({ contacts }: { contacts: CareContacts | null }): React.ReactElement {
  return (
    <section id="contact" data-testid="about-contact">
      <div className="sv-ab-ey sv-rv"><W s="frame.contact">Contact us</W></div>
      <h2 className="sv-rv sv-d1"><W s="frame.contact">Let’s</W> <em><W s="frame.contact">talk</W></em> <W s="frame.contact">about your project</W></h2>
      <p className="sv-ab-lead sv-rv sv-d2"><W s="frame.contact">Tell us about your film, series or collection. We will set up the studio, or point you to the right service.</W></p>
      {contacts === null ? (
        <p className="sv-ab-lead sv-rv sv-d2" role="alert" data-testid="about-contact-unread">
          The team’s contact details could not be read just now. <Link href="/care" className="sv-l" style={{ textDecoration: 'underline' }}>Customer care</Link> has them.
        </p>
      ) : (
        <>
          <div className="sv-hm-ct sv-rv sv-d2">
            {contacts.phone === null ? null : (
              <>
                <a href={telHref(contacts.phone)} className="sv-a" style={{ '--sv-c': 'var(--about-call)' } as React.CSSProperties} data-testid="about-contact-call">
                  <span>📞</span><small>Call</small><b>{contacts.phone}</b>
                </a>
                <a href={whatsAppHref(contacts.phone)} target="_blank" rel="noopener noreferrer" className="sv-a" style={{ '--sv-c': 'var(--about-whatsapp)' } as React.CSSProperties} data-testid="about-contact-whatsapp">
                  <span>💬</span><small>WhatsApp</small><b>Message us</b>
                </a>
              </>
            )}
            <a href={`mailto:${contacts.emailSoftware}`} className="sv-a" style={{ '--sv-c': 'var(--about-email)' } as React.CSSProperties} data-testid="about-contact-email">
              <span>✉️</span><small>Email</small><b>{contacts.emailSoftware}</b>
            </a>
            <Link href="/care?call=1#call" className="sv-a" style={{ '--sv-c': 'var(--about-schedule)' } as React.CSSProperties} data-testid="about-contact-schedule">
              <span>📅</span><small>Schedule a call</small><b>Pick a time</b>
            </Link>
          </div>
          <p className="sv-about-note" data-testid="about-contact-hours">
            {contacts.hours}.{contacts.phone === null ? ' No phone number is set yet: write to us, or book a call.' : ''}
          </p>
        </>
      )}
    </section>
  );
}

/** His closing band: "Let's dress your next story." The phone line is the care phone, or none. */
export function EndBand({ phone }: { phone: string | null }): React.ReactElement {
  return (
    <div className="sv-ab-end sv-rv" data-testid="about-end">
      <div>
        <h2><W s="frame.end">Let’s dress your next story.</W></h2>
        <p><W s="frame.end">Tell us about your project and we will set up the studio — or register and start exploring today.</W></p>
        {phone === null ? null : <div className="sv-ab-ph" data-testid="about-end-phone">📞 {phone} · WhatsApp</div>}
      </div>
      <div className="sv-ab-cta" style={{ justifyContent: 'flex-end' }}>
        <Link className="sv-btn sv-a" href="/sign-in?tab=signup" data-testid="about-register"><W s="frame.end">Register</W></Link>
        <Link className="sv-btn sv-gh sv-a" href="/consult/ask" data-testid="about-frame-consult"><W s="frame.end">Consult us</W></Link>
      </div>
    </div>
  );
}
