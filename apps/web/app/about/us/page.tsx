/**
 * ABOUT US — the teacher's overview page (his `aboutOpen` "ov" page, 30
 * November): the hero, Who we are, Team, Vision, Services, the FAQ and
 * Contact us, each an anchor of its own (#who #team #vision #services #faq
 * #contact). Open to anybody, signed in or not.
 *
 * His four counters are the app's own counts (lib/about.ts). His three charts
 * under Who we are — "Where costume time goes", "Time on the platform",
 * "Project timeline" — are not drawn: he labels them illustrative models "to
 * be replaced with real usage data", and none exists yet. His Vision rings
 * carry no percentage, for the same reason.
 */
import type { Metadata } from 'next';
import Link from 'next/link';

import { AboutFrame, ContactSection, EndBand, readAboutCare } from '../../../components/about/AboutFrame';
import { CmsPageView } from '../../../components/site/CmsPageView';
import { readSitePage } from '../../../lib/site-server';
import { Accordion, RotatingWord, Slider } from '../../../components/about/AboutMotion';
import { FaqCards } from '../../../components/about/FaqCards';
import {
  ABOUT_COLOUR, BELIEFS, CONSULT, CONTENT_TYPE_COUNT, HERO_FLOATS, HORIZONS, MARQUEE, RESEARCH_OUTPUTS, ROLE_CHIPS, ROLE_LOGIN_COUNT,
  SERVICES, STORY, TEAM,
} from '../../../lib/about';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'About us · CostumeAI Studio' };

const c = (colour: string): React.CSSProperties => ({ '--sv-c': colour } as React.CSSProperties);

function Stat({ n, label, stat }: { n: number; label: string; stat: string }): React.ReactElement {
  return <div><b data-cnt={n} data-testid="about-stat" data-stat={stat}>{n}</b><small>{label}</small></div>;
}

export default async function AboutUs(): Promise<React.ReactElement> {
  /* Sir's CMS: once an admin publishes "About us" (/about-us), that is what visitors see here; this page is the fallback. */
  const cms = await readSitePage('about-us');
  if (cms.state === 'ok') return <AboutFrame current="who" title="About us"><CmsPageView page={cms.page} /></AboutFrame>;
  const { contacts } = await readAboutCare();
  const phone = contacts?.phone ?? null;
  return (
    <AboutFrame current="who" title="About us">
      <section className="sv-ab-hero" id="top">
        <div className="sv-ab-float" aria-hidden="true">
          {HERO_FLOATS.map((f) => <i key={f.icon} style={f.style as React.CSSProperties}>{f.icon}</i>)}
        </div>
        <div className="sv-ab-ey sv-rv">About CostumeAI Studio</div>
        <h1 className="sv-rv sv-d1">One studio for every look in <RotatingWord /></h1>
        <p className="sv-ab-lead sv-rv sv-d2">CostumeAI Studio is a workspace for costume designers, production houses and the people who make their work real — from script breakdown and AI research to budgets, fittings and approvals.</p>
        <div className="sv-ab-cta sv-rv sv-d3">
          <a className="sv-btn sv-a" href="#who" data-testid="about-explore">Explore the story →</a>
          <Link className="sv-btn sv-gh sv-a" href="/care" data-testid="about-consult">Consult us</Link>
        </div>
        <div className="sv-ab-stats sv-rv sv-d3" data-testid="about-stats">
          <Stat n={CONTENT_TYPE_COUNT} label="Content types" stat="content-types" />
          <Stat n={ROLE_LOGIN_COUNT} label="Role logins" stat="role-logins" />
          <Stat n={RESEARCH_OUTPUTS.length} label="Research outputs" stat="research-outputs" />
          <Stat n={1} label="Shared workspace" stat="workspace" />
        </div>
      </section>
      <div className="sv-ab-mq" aria-hidden="true"><div>{[...MARQUEE, ...MARQUEE].map((x, i) => <span key={`${x}-${i}`}>{x}</span>)}</div></div>

      <section id="who" data-testid="about-who">
        <div className="sv-ab-ey sv-rv">Who we are</div>
        <h2 className="sv-rv sv-d1">Built by people who know the <em>fitting room</em></h2>
        <div className="sv-ab-2">
          <div>
            <p className="sv-ab-lead sv-rv">We started with a simple observation: costume departments make hundreds of decisions a week, and most of them are lost in chats and spreadsheets. CostumeAI Studio gives that work a home.</p>
            <div className="sv-ab-ac sv-rv sv-d1" style={{ marginTop: 20 }}>
              <Accordion testId="about-belief" items={BELIEFS.map((b) => ({ title: b.title, body: <p style={{ margin: '0 0 4px' }}>{b.body}</p>, icon: b.icon, colour: b.colour }))} />
            </div>
          </div>
          <div className="sv-rv sv-d2">
            <Slider id="story">
              {STORY.map((j) => (
                <div key={j.no} className="sv-ab-jr" style={{ ...c(j.colour), background: `linear-gradient(150deg,color-mix(in srgb,${j.colour} 16%,${ABOUT_COLOUR.white}),${ABOUT_COLOUR.paper})` }} data-testid="about-story" data-story={j.no}>
                  <span className="sv-no">{j.no}</span>
                  <div><small className="sv-about-kick" style={{ color: j.colour }}>{j.label}</small><h3>{j.title}</h3><p style={{ margin: 0 }}>{j.body}</p></div>
                </div>
              ))}
            </Slider>
          </div>
        </div>
      </section>

      <section id="team" style={{ background: ABOUT_COLOUR.cream }} data-testid="about-team">
        <div className="sv-ab-ey sv-rv">The team</div>
        <h2 className="sv-rv sv-d1">The people <em>behind</em> CostumeAI</h2>
        <p className="sv-ab-lead sv-rv sv-d2">A small, cross-disciplinary group: designers who understand costume, engineers who understand software, and advisors who have worked on set. Hover a card to see what each group owns.</p>
        <div className="sv-ab-tm">
          {TEAM.map((t, i) => (
            <div key={t.name} className={`sv-tc sv-rv sv-d${(i % 4) + 1}`} style={c(t.colour)} data-testid="about-team-card" data-team={t.name}>
              <div className="sv-av">{t.name.charAt(0)}</div><b>{t.name}</b><small>{t.role}</small>
              <ul>
                {t.owns.map((x) => <li key={x}>{x}</li>)}
                {/* His Customer success card ends with the team's phone: the platform's, when one is set. */}
                {t.name === 'Customer success' ? <li data-testid="about-team-phone">{phone ?? 'The number on Customer care'}</li> : null}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="sv-ab-vis" id="vision" data-testid="about-vision">
        <div className="sv-ab-ey sv-rv">Vision</div>
        <div className="sv-ab-vq sv-rv sv-d1">Every costume, from the first sketch to the last fitting, <em>designed once and understood by everyone</em> who touches it.</div>
        <div className="sv-rv sv-d2">
          <Slider id="vision">
            {HORIZONS.map((h) => (
              <div key={h.tag} className="sv-ab-hz" style={c(h.colour)} data-testid="about-horizon" data-horizon={h.tag}>
                <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
                  {/* His ring carried a progress percentage; nothing measures one, so the ring is drawn without it. */}
                  <div className="sv-ab-ring" aria-hidden="true">
                    <svg viewBox="0 0 130 130"><circle cx="65" cy="65" r="56" fill="none" stroke={h.colour} strokeOpacity=".35" strokeWidth="12" /></svg>
                  </div>
                  <div><span className="sv-tag">{h.tag}</span><h3>{h.title}</h3><p style={{ margin: 0, color: ABOUT_COLOUR.vision, fontSize: 13 }}>{h.body}</p></div>
                </div>
                <ul className="sv-ab-b" style={c(h.colour)}>{h.points.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
            ))}
          </Slider>
        </div>
      </section>

      <section id="services" data-testid="about-services">
        <div className="sv-ab-ey sv-rv">Services</div>
        <h2 className="sv-rv sv-d1">What we do <em>for you</em></h2>
        <p className="sv-ab-lead sv-rv sv-d2">Six capabilities that cover the life of a costume project. Open any to see what is inside.</p>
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

      <FaqCards phone={phone} />
      <ContactSection contacts={contacts} />
      <div style={{ height: 56 }} />
      <EndBand phone={phone} />
    </AboutFrame>
  );
}
