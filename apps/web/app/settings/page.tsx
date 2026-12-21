/**
 * SETTINGS — sir's 7 December 2026 page (his side menu's footer item, "Settings — Account, team,
 * billing, preferences"): his head ("CS Settings ✕ Close"), his eight sections on the left and the
 * chosen one's form on the right (components/settings/SettingsStudio.tsx).
 *
 * Every field is a setting the app already keeps, gathered here from where it lived: the profile and
 * place (0165) and the short name (0181), the account's password and sessions (/account), the plan,
 * billing profile and invoices (/plans, /account/billing), the usage figures (GET /v1/usage), the
 * notification choices (/account/notifications), the Pinterest connection, and — for the studio's
 * owners and admins — every tab of the control room (Update 5, Prompt 16a), each in the section that
 * fits it. Those pages stay at their addresses.
 *
 * Read on the server: who is asking, the plan and its usage, and the plans' prices. A failed read of
 * who is asking says so (`cfg-failed`) rather than drawing a page of empty fields.
 */
/* Sir's 7 December Settings (his `.set` rules are in studio.css): our glue for his frame, loaded by this page only. */
import '../studio-s7-settings.css';

import Link from 'next/link';

import { HandOverAccept } from '../../components/ControlRoom';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { SettingsStudio } from '../../components/settings/SettingsStudio';
import type { PlansAnswer, UsageAnswer } from '../../lib/plans';
import { apiFetch, readSession } from '../../lib/proxy';
import { ROLES } from '../../lib/roles';
import { sectionOf } from '../../lib/settings-studio';

export const dynamic = 'force-dynamic';

/** The page's name: its own head says it, and the breadcrumb leaves out a crumb that would say it again. */
const TITLE = 'Settings';

interface Me { displayName: string | null; email: string; role: string; orgName: string | null; persona: string | null; verified: boolean; isPlatformAdmin: boolean }

/** "Costume designer": the role's label as his pill and the side menu write it. */
function roleLabelOf(persona: string | null): string | null {
  const def = ROLES.find((r) => r.key === persona);
  return def === undefined ? null : def.label.charAt(0) + def.label.slice(1).toLowerCase();
}

export default async function Settings({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; accept?: string | string[] }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="settings" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  const { tab, accept } = await searchParams;
  const [meRead, usageRead, plansRead, overviewRead] = await Promise.all([
    apiFetch<Me>(session, '/v1/me').catch(() => null),
    apiFetch<UsageAnswer>(session, '/v1/usage').catch(() => null),
    apiFetch<PlansAnswer>(session, '/v1/billing/plans').catch(() => null),
    apiFetch<{ projects: { id: string; title: string }[] }>(session, '/v1/projects/overview').catch(() => null),
  ]);
  const me = meRead?.ok === true ? meRead.body : null;
  const project = overviewRead?.ok === true ? overviewRead.body.projects.find((p) => p.id === session.projectId) ?? null : null;

  return (
    <PageShell active="settings" title={TITLE} crumb={me === null ? 'Could not be read' : 'Account, team, billing, preferences'} bare keepCrumbs named={TITLE}>
      <div className="sv-abp sv-sup sv-set sv-own s7set" data-testid="settings-root">
        <div className="sv-sp-head">
          <span className="sv-sp-logo">CS</span>
          <h1 className="sv-sp-title">{TITLE}</h1>
          {me?.isPlatformAdmin === true ? <Link className="sv-st-a s7set-console" href="/admin" data-testid="settings-console-link">The platform console</Link> : null}
          <Link className="sv-x sv-sp-x sv-a" href="/" data-testid="s7set-close">✕ Close</Link>
        </div>
        {typeof accept === 'string' && accept !== '' ? <div className="s7set-accept"><HandOverAccept token={accept} /></div> : null}
        {me === null ? (
          <div className="s7set-failed" role="alert" data-testid="cfg-failed">
            <b>The settings could not be read</b>
            <p>This is a failed request, not a production with nothing configured. Reload the page.</p>
          </div>
        ) : (
          <SettingsStudio
            me={{ name: me.displayName ?? '', email: me.email, verified: me.verified, role: me.role, roleLabel: roleLabelOf(me.persona), studio: me.orgName ?? '', student: me.persona === 'student' }}
            initial={sectionOf(typeof tab === 'string' ? tab : null)}
            usage={usageRead?.ok === true ? usageRead.body : null}
            plans={plansRead?.ok === true ? plansRead.body : null}
            production={project === null ? null : { id: project.id, title: project.title }}
          />
        )}
      </div>
    </PageShell>
  );
}
