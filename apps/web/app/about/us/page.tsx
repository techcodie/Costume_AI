/**
 * ABOUT US — the teacher's overview page (his `aboutOpen` "ov" page, 30
 * November): the hero, Who we are, Team, Vision, the FAQ and Contact us,
 * each an anchor of its own (#who #team #vision #faq #contact). Open to
 * anybody, signed in or not. Services left this page on his 7 December file
 * for Innovations (components/about/ServicesSection), where Demo Studio took
 * its place in the nav.
 *
 * His four counters are the app's own counts (lib/about.ts). His three charts
 * under Who we are — "Where costume time goes", "Time on the platform",
 * "Project timeline" — are not drawn: he labels them illustrative models "to
 * be replaced with real usage data", and none exists yet. His Vision rings
 * carry no percentage, for the same reason.
 *
 * Its words are sir's to change in Live editing (0228): each text is a <W>, and
 * what was published replaces the design's own words for it, never the design.
 * The counters, the care phone and the contact details are data, not words.
 */
import type { Metadata } from 'next';
import Link from 'next/link';

import { AboutFrame, ContactSection, EndBand, readAboutCare } from '../../../components/about/AboutFrame';
import { W, WInitial, WordsProvider } from '../../../components/site/Words';
import { readPageWords } from '../../../lib/site-words-server';
import { Accordion, RotatingWord, Slider } from '../../../components/about/AboutMotion';
import { FaqCards } from '../../../components/about/FaqCards';
import { StudioIcon } from '../../../components/studio/StudioIcon';
import {
  ABOUT_COLOUR, BELIEFS, CONTENT_TYPE_COUNT, HERO_FLOATS, HORIZONS, MARQUEE, RESEARCH_OUTPUTS, ROLE_LOGIN_COUNT, STORY, TEAM,
} from '../../../lib/about';
import type { StudioIconName } from '../../../lib/studio-icons';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'About us · CostumeAI Studio' };

const c = (colour: string): React.CSSProperties => ({ '--sv-c': colour } as React.CSSProperties);

/* What each Vision ring holds where his percentage stood: a mark for the horizon, by its tag (lib/about.ts HORIZONS).
   An empty ring read as a picture that had not loaded. A tag with no mark keeps the ring as it was. */
const HORIZON_MARK: Readonly<Record<string, StudioIconName>> = { Now: 'check', Next: 'users', Later: 'globe' };

function HorizonMark({ tag }: { tag: string }): React.ReactElement | null {
  const n = HORIZON_MARK[tag];
  return n === undefined ? null : <b className="sv-about-mark"><StudioIcon n={n} s={44} sw={1.6} /></b>;
}

function Stat({ n, label, stat }: { n: number; label: string; stat: string }): React.ReactElement {
  return <div><b data-cnt={n} data-testid="about-stat" data-stat={stat}>{n}</b><small><W s="us.stat">{label}</W></small></div>;
}

export default async function AboutUs({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const [words, { contacts }] = await Promise.all([
    readPageWords('about-us', (await searchParams)['words'] === 'edit'),
    readAboutCare(),
  ]);
  const phone = contacts?.phone ?? null;
  return (
    <AboutFrame current="who" title="About us">
      <WordsProvider page="about-us" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null}>
        <section className="sv-ab-hero" id="top">
          <div className="sv-ab-float" aria-hidden="true">
            {HERO_FLOATS.map((f) => <i key={f.icon} style={f.style as React.CSSProperties}>{f.icon}</i>)}
          </div>
          <div className="sv-ab-ey sv-rv"><W s="us.hero">About CostumeAI Studio</W></div>
          <h1 className="sv-rv sv-d1"><W s="us.hero">One studio for every look in</W> <RotatingWord /></h1>
          <p className="sv-ab-lead sv-rv sv-d2"><W s="us.hero">CostumeAI Studio is a workspace for costume designers, production houses and the people who make their work real — from script breakdown and AI research to budgets, fittings and approvals.</W></p>
          <div className="sv-ab-cta sv-rv sv-d3">
            <a className="sv-btn sv-a" href="#who" data-testid="about-explore"><W s="us.hero">Explore the story →</W></a>
            <Link className="sv-btn sv-gh sv-a" href="/consult/ask" data-testid="about-consult"><W s="us.hero">Consult us</W></Link>
          </div>
          <div className="sv-ab-stats sv-rv sv-d3" data-testid="about-stats">
            <Stat n={CONTENT_TYPE_COUNT} label="Content types" stat="content-types" />
            <Stat n={ROLE_LOGIN_COUNT} label="Role logins" stat="role-logins" />
            <Stat n={RESEARCH_OUTPUTS.length} label="Research outputs" stat="research-outputs" />
            <Stat n={1} label="Shared workspace" stat="workspace" />
          </div>
        </section>
        <div className="sv-ab-mq" aria-hidden="true"><div>{[...MARQUEE, ...MARQUEE].map((x, i) => <span key={`${x}-${i}`}><W s="us.marquee">{x}</W></span>)}</div></div>

        <section id="who" data-testid="about-who">
          <div className="sv-ab-ey sv-rv"><W s="us.who">Who we are</W></div>
          <h2 className="sv-rv sv-d1"><W s="us.who">Built by people who know the</W> <em><W s="us.who">fitting room</W></em></h2>
          <div className="sv-ab-2">
            <div>
              <p className="sv-ab-lead sv-rv"><W s="us.who">We started with a simple observation: costume departments make hundreds of decisions a week, and most of them are lost in chats and spreadsheets. CostumeAI Studio gives that work a home.</W></p>
              <div className="sv-ab-ac sv-rv sv-d1" style={{ marginTop: 20 }}>
                <Accordion testId="about-belief" items={BELIEFS.map((b) => ({ title: b.title, label: <W s="us.belief">{b.title}</W>, body: <p style={{ margin: '0 0 4px' }}><W s="us.belief">{b.body}</W></p>, icon: b.icon, colour: b.colour }))} />
              </div>
            </div>
            <div className="sv-rv sv-d2">
              <Slider id="story">
                {STORY.map((j) => (
                  <div key={j.no} className="sv-ab-jr" style={{ ...c(j.colour), background: `linear-gradient(150deg,color-mix(in srgb,${j.colour} 16%,${ABOUT_COLOUR.white}),${ABOUT_COLOUR.paper})` }} data-testid="about-story" data-story={j.no}>
                    <span className="sv-no">{j.no}</span>
                    <div><small className="sv-about-kick" style={{ color: j.colour }}><W s="us.story">{j.label}</W></small><h3><W s="us.story">{j.title}</W></h3><p style={{ margin: 0 }}><W s="us.story">{j.body}</W></p></div>
                  </div>
                ))}
              </Slider>
            </div>
          </div>
        </section>

        <section id="team" style={{ background: ABOUT_COLOUR.cream }} data-testid="about-team">
          <div className="sv-ab-ey sv-rv"><W s="us.team">The team</W></div>
          <h2 className="sv-rv sv-d1"><W s="us.team">The people</W> <em><W s="us.team">behind</W></em> <W s="us.team">CostumeAI</W></h2>
          <p className="sv-ab-lead sv-rv sv-d2"><W s="us.team">A small, cross-disciplinary group: designers who understand costume, engineers who understand software, and advisors who have worked on set. Hover a card to see what each group owns.</W></p>
          <div className="sv-ab-tm">
            {TEAM.map((t, i) => (
              <div key={t.name} className={`sv-tc sv-rv sv-d${(i % 4) + 1}`} style={c(t.colour)} data-testid="about-team-card" data-team={t.name}>
                <div className="sv-av"><WInitial s="us.team.card">{t.name}</WInitial></div><b><W s="us.team.card">{t.name}</W></b><small><W s="us.team.card">{t.role}</W></small>
                <ul>
                  {t.owns.map((x) => <li key={x}><W s="us.team.card">{x}</W></li>)}
                  {/* His Customer success card ends with the team's phone: the platform's, when one is set. */}
                  {t.name === 'Customer success' ? <li data-testid="about-team-phone">{phone ?? 'The number on Customer care'}</li> : null}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="sv-ab-vis" id="vision" data-testid="about-vision">
          <div className="sv-ab-ey sv-rv"><W s="us.vision">Vision</W></div>
          <div className="sv-ab-vq sv-rv sv-d1"><W s="us.vision">Every costume, from the first sketch to the last fitting,</W> <em><W s="us.vision">designed once and understood by everyone</W></em> <W s="us.vision">who touches it.</W></div>
          <div className="sv-rv sv-d2">
            <Slider id="vision">
              {HORIZONS.map((h) => (
                <div key={h.tag} className="sv-ab-hz" style={c(h.colour)} data-testid="about-horizon" data-horizon={h.tag}>
                  <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
                    {/* His ring carried a progress percentage; nothing measures one, so the ring holds the horizon's mark instead. */}
                    <div className="sv-ab-ring" aria-hidden="true">
                      <svg viewBox="0 0 130 130"><circle cx="65" cy="65" r="56" fill="none" stroke={h.colour} strokeOpacity=".35" strokeWidth="12" /></svg>
                      <HorizonMark tag={h.tag} />
                    </div>
                    <div><span className="sv-tag"><W s="us.horizon">{h.tag}</W></span><h3><W s="us.horizon">{h.title}</W></h3><p style={{ margin: 0, color: ABOUT_COLOUR.vision, fontSize: 13 }}><W s="us.horizon">{h.body}</W></p></div>
                  </div>
                  <ul className="sv-ab-b" style={c(h.colour)}>{h.points.map((p) => <li key={p}><W s="us.horizon">{p}</W></li>)}</ul>
                </div>
              ))}
            </Slider>
          </div>
        </section>

        <FaqCards phone={phone} />
        <ContactSection contacts={contacts} />
        <div style={{ height: 56 }} />
        <EndBand phone={phone} />
      </WordsProvider>
    </AboutFrame>
  );
}
