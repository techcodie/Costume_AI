/**
 * SERVICES — "What we do for you" (his `SV`, `CONS`, `ROLES`). His 7
 * December file moved it from the overview to Innovations (his `in-svc`,
 * before "Put together"), with a line sending you to Demo Studio; Demo
 * Studio opens Coming soon until each demo says only what the app does, so
 * the line says it is coming rather than that it is there.
 */
import Link from 'next/link';

import { ABOUT_COLOUR, CONSULT, ROLE_CHIPS, SERVICES, countWord } from '../../lib/about';
import { Accordion } from './AboutMotion';

const c = (colour: string): React.CSSProperties => ({ '--sv-c': colour } as React.CSSProperties);

export function ServicesSection(): React.ReactElement {
  return (
    <section id="in-svc" className="sv-in-svc" data-testid="about-services">
      <div className="sv-ab-ey sv-rv">Services</div>
      <h2 className="sv-rv sv-d1">What we do <em>for you</em></h2>
      <p className="sv-ab-lead sv-rv sv-d2">
        {countWord(SERVICES.length, true)} capabilities that cover the life of a costume project. Open any to see what is inside.
        {' '}<Link href="/soon/demo-studio" className="sv-l sv-about-link" data-testid="about-services-demo">Demo Studio</Link>, coming soon, will show each one at work.
      </p>
      <div className="sv-ab-sv">
        <div className="sv-ab-ac sv-rv">
          <Accordion testId="about-service" items={SERVICES.map((s) => ({
            title: s.title, icon: s.icon, colour: s.colour,
            body: <><p style={{ margin: '0 0 4px' }}>{s.lead}</p><ul className="sv-ab-b" style={c(s.colour)}>{s.points.map((p) => <li key={p}>{p}</li>)}</ul></>,
          }))} />
        </div>
        <div className="sv-rv sv-d1">
          <div className="sv-ab-card" style={c(ABOUT_COLOUR.consult)}>
            <div className="sv-ab-ey">Consult us</div>
            <h2 style={{ fontSize: 34, margin: '8px 0 6px' }}>Need something custom?</h2>
            <p style={{ margin: '0 0 6px' }}>Our consulting desk works with production teams on projects that go beyond software.</p>
            <div className="sv-ab-cons" style={{ gridTemplateColumns: '1fr 1fr' }}>
              {CONSULT.map((x) => <Link key={x.title} href="/care" className="sv-cn sv-a" style={c(x.colour)} data-testid="about-consult-desk"><span>{x.icon}</span>{x.title}</Link>)}
            </div>
          </div>
        </div>
      </div>
      <div className="sv-ab-ey sv-rv" style={{ marginTop: 44 }}>Built for every role</div>
      <div className="sv-ab-roles sv-rv sv-d1">{ROLE_CHIPS.map((r) => <span key={r.label} style={c(r.colour)} data-testid="about-role">{r.label}</span>)}</div>
    </section>
  );
}
