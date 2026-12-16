/**
 * THE TEACHER'S "CONSULT US" (his 30 November top menu): his five services,
 * each opening its request form, and the requests this person has sent with
 * where the team has got to.
 *
 * His file draws nothing behind the menu, so the page is built in his
 * 2 December look (the pc- design) until he sends one; the services' names and
 * captions are his menu's (lib/studio.ts), what each asks is the API's.
 *
 * Signed out: the five services, how to reach the team (the care settings —
 * never a number written into the page), and the sign-in. Sending a request
 * needs an account: it is kept under a studio and answered to its email.
 *
 * Above them, signed in or out, sir's Consult us banners that an admin has
 * switched on in his CMS (0169; components/site/ConsultBanners.tsx).
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { ConsultBanners } from '../../components/site/ConsultBanners';
import { W, WordsProvider } from '../../components/site/Words';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { telHref } from '../../lib/care';
import { readPublicCare } from '../../lib/care-server';
import { CONSULT_CAPTION, CONSULT_KEYS, consultMenuItem, dayTime, type ConsultMine, type ConsultProgress, type ConsultServiceDef } from '../../lib/consult';
import { apiFetch, readSession } from '../../lib/proxy';
import { readSiteBanners } from '../../lib/site-server';
import { readPageWords } from '../../lib/site-words-server';

export const dynamic = 'force-dynamic';

const TITLE = <><W s="consult-us.title">Consult</W> <em><W s="consult-us.title">us</W></em></>;

/**
 * Sir's "Progress shown to the customer" (0168): the same five steps the team sees in its drawer, ticked up to
 * where the request is. A closed request says so rather than looking finished.
 */
function ProgressSteps({ p }: { p: ConsultProgress }): React.ReactElement {
  return (
    <span className="pc-mono pc-mut" style={{ fontSize: 11.5, flexBasis: '100%', marginTop: 4 }} data-testid="consult-mine-steps" data-at={p.at} data-closed={p.closed ? 'true' : 'false'}>
      {p.steps.map((s, i) => (
        <span key={s} data-step={s} data-done={i <= p.at ? 'true' : 'false'} style={{ marginRight: 10, opacity: i <= p.at ? 1 : 0.55 }}>{i <= p.at ? '✓' : '○'} {s}</span>
      ))}
      {p.closed ? <span>· Closed</span> : null}
    </span>
  );
}

function ServiceCards({ about, linked }: { about: ReadonlyMap<string, string>; linked: boolean }): React.ReactElement {
  return (
    <div className="pc-grid" data-testid="consult-services">
      {CONSULT_KEYS.map((key) => {
        const item = consultMenuItem(key);
        const label = item?.label ?? key;
        const body = (
          <>
            <span className="pc-tg pc-pu">{item?.caption ?? ''}</span>
            <h3>{label}</h3>
            <div className="pc-mut" style={{ fontSize: 13 }}>{about.get(key) ?? ''}</div>
            {linked ? <span className="pc-mono" style={{ fontSize: 12, marginTop: 'auto' }}><W s="consult-us.services">Send a request</W> →</span> : null}
          </>
        );
        return linked
          ? <Link key={key} className="pc-pc pc-a" href={`/consult/${key}`} data-testid="consult-service" data-service={key}>{body}</Link>
          : <div key={key} className="pc-pc" data-testid="consult-service" data-service={key}>{body}</div>;
      })}
    </div>
  );
}

export default async function Consult({ searchParams }: { searchParams: Promise<{ words?: string | string[] }> }): Promise<React.ReactElement> {
  const sp = await searchParams;
  const session = await readSession();
  /* A failed read shows no banners: they are the team's words, not part of the page's job. */
  const banners = (await readSiteBanners()) ?? [];
  if (session === null) {
    /* Signed out is the page a visitor reads, not a state panel: it carries the page's saved words too. */
    const [contacts, words] = await Promise.all([readPublicCare(), readPageWords('consult-us', sp.words === 'edit')]);
    return (
      <WordsProvider page="consult-us" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
      <PageShell active="consult-us" title={TITLE} crumb="Not signed in">
        <div className="pc-root pc-own" data-testid="consult-signed-out">
          <div className="pc-wrap">
            <ConsultBanners banners={banners} />
            <p className="pc-mut" style={{ marginBottom: 14 }}>{CONSULT_CAPTION} <W s="consult-us.signed-out">Sign in to send a request — the team replies to your account’s email, and you can see where it has got to here.</W></p>
            <ServiceCards about={new Map()} linked={false} />
            <div className="pc-card" style={{ marginTop: 16 }} data-testid="consult-reach">
              <div className="pc-lab"><W s="consult-us.signed-out">Or reach the team now</W></div>
              {contacts === null ? <p className="pc-mut">The team’s details could not be read just now.</p> : (
                <p style={{ margin: '6px 0 0' }}>
                  {contacts.phone === null ? null : <><a className="pc-a" href={telHref(contacts.phone)} data-testid="consult-phone">{contacts.phone}</a> · </>}
                  <a className="pc-a" href={`mailto:${contacts.emailDesigner}`} data-testid="consult-email">{contacts.emailDesigner}</a>
                  <span className="pc-mut"> · {contacts.hours}</span>
                </p>
              )}
            </div>
          </div>
        </div>
        <NoSession />
      </PageShell>
      </WordsProvider>
    );
  }
  const [services, mine] = await Promise.all([
    apiFetch<{ services?: ConsultServiceDef[] }>(session, '/v1/consult/services').catch(() => null),
    apiFetch<{ requests?: ConsultMine[] }>(session, '/v1/consult/requests/mine').catch(() => null),
  ]);
  if (services === null || !services.ok) {
    return <PageShell active="consult-us" title={TITLE} crumb="Could not be read"><ApiUnreachable what="Consult us." /></PageShell>;
  }
  const about = new Map((services.body.services ?? []).map((s) => [s.key, s.about]));
  const requests = mine !== null && mine.ok ? mine.body.requests ?? [] : null;
  const words = await readPageWords('consult-us', sp.words === 'edit');
  return (
    <WordsProvider page="consult-us" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <PageShell active="consult-us" title={TITLE} crumb="Talk to our team" bare keepCrumbs>
      <div className="pc-root pc-own" data-testid="consult">
        <div className="pc-wrap">
          <div className="pc-lab"><W s="consult-us.hero">Consult us</W></div>
          <h1 style={{ fontSize: 40, margin: '4px 0 6px' }}><W s="consult-us.hero">Consult</W> <em><W s="consult-us.hero">us</W></em></h1>
          <p className="pc-mut" style={{ marginBottom: 16 }}>{CONSULT_CAPTION}</p>
          <ConsultBanners banners={banners} />
          <ServiceCards about={about} linked />
          <div className="pc-card" style={{ marginTop: 18 }} data-testid="consult-mine">
            <div className="pc-lab"><W s="consult-us.mine">Your requests</W></div>
            {requests === null ? <p className="pc-mut" role="alert" data-testid="consult-mine-unread">Your requests could not be read just now.</p>
              : requests.length === 0 ? <p className="pc-mut" data-testid="consult-mine-none">None yet. Choose a service above to send one.</p> : (
                <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
                  {requests.map((r) => (
                    <li key={r.id} className="pc-row" style={{ padding: '8px 0', borderTop: '1px solid var(--pc-soft2)', flexWrap: 'wrap' }}
                      data-testid="consult-mine-row" data-request={r.id} data-status={r.status}>
                      <span>
                        <b>{consultMenuItem(r.service)?.label ?? r.serviceLabel}</b>{r.productionName === null ? '' : ` · ${r.productionName}`}
                        <span className="pc-mut pc-mono" style={{ fontSize: 11.5 }}> · sent {dayTime(r.createdAt)}</span>
                      </span>
                      <span className="pc-sp" />
                      <span className="pc-tg" data-testid="consult-mine-status">{r.statusLabel}</span>
                      <ProgressSteps p={r.progress} />
                    </li>
                  ))}
                </ul>
              )}
          </div>
        </div>
      </div>
    </PageShell>
    </WordsProvider>
  );
}
