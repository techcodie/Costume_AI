/**
 * "This record is in another production" — with the switch, never a dead end
 * (Update 5, Prompt 15b). See lib/elsewhere.ts.
 */
import { SwitchAndOpen } from './ProjectBannerDetails';
import type { Elsewhere } from '../lib/elsewhere';

export function RecordElsewhere({ where, noun, href }: { where: Elsewhere; noun: string; href: string }): React.ReactElement {
  return (
    <section className="panel" data-testid="record-elsewhere" data-project={where.projectId}>
      <div className="panel__eyebrow">IN ANOTHER PRODUCTION</div>
      <h2 className="panel__headline">{where.label} is in {where.projectTitle}</h2>
      <p className="panel__primary">This {noun.toLowerCase()} belongs to another of your productions. Switch to it to open it there.</p>
      <SwitchAndOpen projectId={where.projectId} current={false} href={href} label={`Switch to ${where.projectTitle} and open`} testid="record-elsewhere-switch" />
    </section>
  );
}
