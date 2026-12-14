/**
 * SERVICES — "What we do for you" (his `SV`, `CONS`, `ROLES`). His 7
 * December file moved it from the overview to Innovations (his `in-svc`,
 * before "Put together"), with a line sending you to Demo Studio, which
 * shows each one at work (/about/demo).
 */
import Link from 'next/link';

import { ABOUT_COLOUR, CONSULT, ROLE_CHIPS, SERVICES, countWord } from '../../lib/about';
import { W } from '../site/Words';
import { Accordion } from './AboutMotion';

const c = (colour: string): React.CSSProperties => ({ '--sv-c': colour } as React.CSSProperties);

export function ServicesSection(): React.ReactElement {
  return (
    <section id="in-svc" className="sv-in-svc" data-testid="about-services">
      <div className="sv-ab-ey sv-rv"><W s="svc">Services</W></div>
      <h2 className="sv-rv sv-d1"><W s="svc">What we do</W> <em><W s="svc">for you</W></em></h2>
      <p className="sv-ab-lead sv-rv sv-d2">
        {countWord(SERVICES.length, true)} <W s="svc">capabilities that cover the life of a costume project. Open any to see what is inside.</W>
        {' '}<W s="svc">To watch each one work, open</W> <Link href="/about/demo" className="sv-l sv-about-link" data-testid="about-services-demo"><W s="svc">Demo Studio</W></Link>.
      </p>
      <div className="sv-ab-sv">
        <div className="sv-ab-ac sv-rv">
          <Accordion testId="about-service" items={SERVICES.map((s) => ({
            title: s.title, label: <W s="svc.item">{s.title}</W>, icon: s.icon, colour: s.colour,
            body: <><p style={{ margin: '0 0 4px' }}><W s="svc.item">{s.lead}</W></p><ul className="sv-ab-b" style={c(s.colour)}>{s.points.map((p) => <li key={p}><W s="svc.item">{p}</W></li>)}</ul></>,
          }))} />
        </div>
        <div className="sv-rv sv-d1">
          <div className="sv-ab-card" style={c(ABOUT_COLOUR.consult)}>
            <div className="sv-ab-ey"><W s="svc.consult">Consult us</W></div>
            <h2 style={{ fontSize: 34, margin: '8px 0 6px' }}><W s="svc.consult">Need something custom?</W></h2>
            <p style={{ margin: '0 0 6px' }}><W s="svc.consult">Our consulting desk works with production teams on projects that go beyond software.</W></p>
            <div className="sv-ab-cons" style={{ gridTemplateColumns: '1fr 1fr' }}>
              {CONSULT.map((x) => <Link key={x.title} href={x.href} className="sv-cn sv-a" style={c(x.colour)} data-testid="about-consult-desk"><span>{x.icon}</span><W s="svc.consult">{x.title}</W></Link>)}
            </div>
          </div>
        </div>
      </div>
      <div className="sv-ab-ey sv-rv" style={{ marginTop: 44 }}><W s="svc">Built for every role</W></div>
      <div className="sv-ab-roles sv-rv sv-d1">{ROLE_CHIPS.map((r) => <span key={r.label} style={c(r.colour)} data-testid="about-role">{r.label}</span>)}</div>
    </section>
  );
}
