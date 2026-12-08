'use client';

/**
 * SIR'S SETTINGS, 7 DECEMBER 2026 (his `settingsOpen`): his list of eight sections on the left, with
 * the person's name and e-mail at its foot, and the chosen section's title and form on the right.
 * The section is in the address (`?tab=`), so Back, a reload and a link open the same one; the old
 * control room's tab names open the section that holds that work now (lib/settings-studio.ts).
 */
import { useEffect, useState } from 'react';

import type { PlansAnswer, UsageAnswer } from '../../lib/plans';
import { SECTIONS, type SectionKey } from '../../lib/settings-studio';
import { Account } from './Account';
import { Billing } from './Billing';
import { General } from './General';
import { Integrations } from './Integrations';
import { Notify } from './Notify';
import { Privacy } from './Privacy';
import { Team } from './Team';
import { Usage } from './Usage';

export interface SettingsMe {
  name: string;
  email: string;
  verified: boolean;
  /** The person's studio role: owner, admin, designer, viewer or guest. */
  role: string;
  /** The account's role, as his Role pill says it ("Costume designer"); null when it has none. */
  roleLabel: string | null;
  studio: string;
  /** A student account: their school and programme are part of their profile. */
  student: boolean;
}

export function SettingsStudio({ me, initial, usage, plans, production }: {
  me: SettingsMe; initial: SectionKey; usage: UsageAnswer | null; plans: PlansAnswer | null; production: { id: string; title: string } | null;
}): React.ReactElement {
  const [sec, setSec] = useState<SectionKey>(initial);
  /* README rule 7: his list answers a click only once React can, so an early click is never swallowed. */
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const controls = me.role === 'owner' || me.role === 'admin';
  const choose = (k: SectionKey): void => {
    setSec(k);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', k);
    // A filter of the activity feed belongs to the Team section; it does not follow to another one.
    if (k !== 'team') { url.searchParams.delete('person'); url.searchParams.delete('kind'); }
    window.history.replaceState(null, '', url.toString());
    // His panel goes back to its top on a new section; here, only when the section's top has scrolled away.
    const main = document.getElementById('s7set-main');
    if (main !== null && main.getBoundingClientRect().top < 0) main.scrollIntoView({ block: 'start' });
  };
  const title = SECTIONS.find((s) => s.key === sec)?.name ?? '';
  return (
    <div className="sv-st-w" data-testid="s7set-page" data-section={sec}>
      <nav className="sv-st-nav" aria-label="Settings">
        {SECTIONS.map((s) => (
          <button key={s.key} type="button" className={sec === s.key ? 'sv-on' : ''} aria-current={sec === s.key ? 'page' : undefined} disabled={!ready}
            onClick={() => choose(s.key)} data-testid={`s7set-nav-${s.key}`}><span aria-hidden="true">{s.icon}</span>{s.name}</button>
        ))}
        <div className="sv-st-who" data-testid="s7set-who"><b>{me.name}</b><small>{me.email}</small></div>
      </nav>
      <div className="sv-st-m" id="s7set-main" data-testid={`s7set-section-${sec}`}>
        <h2>{title}</h2>
        {sec === 'general' ? <General name={me.name} studio={me.studio} roleLabel={me.roleLabel} controls={controls} student={me.student} /> : null}
        {sec === 'account' ? <Account email={me.email} verified={me.verified} role={me.role} studio={me.studio} /> : null}
        {sec === 'billing' ? <Billing usage={usage} plans={plans} role={me.role} onUsage={() => choose('usage')} /> : null}
        {sec === 'usage' ? <Usage usage={usage} controls={controls} /> : null}
        {sec === 'team' ? <Team role={me.role} studio={me.studio} production={production} /> : null}
        {sec === 'privacy' ? <Privacy /> : null}
        {sec === 'notify' ? <Notify /> : null}
        {sec === 'integ' ? <Integrations controls={controls} /> : null}
      </div>
    </div>
  );
}
