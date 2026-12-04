/**
 * THE TEACHER'S CHARACTER CARD (his `cc()`): the avatar, the name, who plays
 * them and their standing, the production, the wardrobe money planned for
 * them, how much of them is measured, and their scenes and costumes.
 *
 * Every figure is a count or a sum of the studio's rows:
 *   - money: the budget plan's priced costumes for this character; with none
 *     priced, "No budget yet" — and a costume not priced yet is said, never
 *     counted as nothing;
 *   - measured: filled measurements out of his twenty-one;
 *   - scenes and costumes: the parser's roster and the costume rows.
 * The bars are drawn against the largest plan on the screen and against 21.
 */
import { PC_COLOUR, hue, inrMinor } from '../../lib/pc';
import { CardLink } from './PcSwitch';
import { hrefFor } from '../../lib/entities';

export interface PcCharacter {
  id: string; name: string; normalized: string; projectId: string; projectTitle: string; sceneCount: number; speakingSceneCount: number;
  costumeCount: number; measured: number; actors: string[]; photoUrl: string | null; contentLabel?: string | null;
}
/** The budget plan's figures for one character, from GET /v1/budget/workspaces. */
export interface PcPlan { plannedMinor: number; costumes: number; unpriced: number; standing: string }

const STANDING: Record<string, string> = { principal: 'Lead', supporting: 'Supporting', incidental: 'Incidental', group: 'Added by hand' };

export function standingLabel(plan: PcPlan | null | undefined): string | null {
  return plan === null || plan === undefined ? null : STANDING[plan.standing] ?? null;
}

export function Avatar({ name, photoUrl, large = false }: { name: string; photoUrl: string | null; large?: boolean }): React.ReactElement {
  const letters = large ? name.slice(0, 2) : name.slice(0, 1);
  return (
    /* A headshot is taller than the circle: centre it a little high, where the face is. */
    <div className={`pc-av${large ? ' pc-lg' : ''}`} aria-hidden="true" data-photo={photoUrl !== null ? 'yes' : 'no'}
      style={photoUrl !== null ? { backgroundImage: `url(${photoUrl})`, backgroundSize: 'cover', backgroundPosition: 'center 30%' } : { background: hue(name) }}>
      {photoUrl !== null ? null : letters}
    </div>
  );
}

export function CharacterCard({ c, plan, maxPlanned, measureTotal, currentProjectId }: {
  c: PcCharacter; plan: PcPlan | null | undefined; maxPlanned: number; measureTotal: number;
  /** The production the session is in: a card of another production switches to it first. */
  currentProjectId?: string;
}): React.ReactElement {
  const standing = standingLabel(plan);
  const who = [c.actors.length > 0 ? c.actors.join(', ') : null, standing].filter((x): x is string => x !== null).join(' · ');
  const planned = plan?.plannedMinor ?? 0;
  return (
    <CardLink className="pc-cc pc-a" href={hrefFor('character', c.id)} projectId={c.projectId} currentProjectId={currentProjectId ?? c.projectId} testid="pc-character" character={c.id}>
      <Avatar name={c.name} photoUrl={c.photoUrl} />
      <div style={{ flex: 1, minWidth: 0, width: '100%' }}>
        <b>{c.name}</b><small>{who === '' ? 'No actor linked yet' : who}</small>
        <div className="pc-pills" style={{ margin: '6px 0', gap: 4 }}><span className="pc-tg">{c.projectTitle}</span></div>
        <div className="pc-cbud">
          <span className="pc-mono" data-testid="pc-character-budget">
            {plan === null || plan === undefined ? 'Budget not read' : planned > 0 ? inrMinor(planned) : 'No budget yet'}
            {plan !== null && plan !== undefined && plan.unpriced > 0 ? ` · ${plan.unpriced} not priced` : ''}
          </span>
          <div className="pc-bar" title="Budget"><i style={{ width: `${maxPlanned > 0 ? (planned / maxPlanned) * 100 : 0}%`, background: PC_COLOUR.budgetBar }} /></div>
        </div>
        <div className="pc-bar" title="Measured"><i style={{ width: `${(c.measured / measureTotal) * 100}%` }} /></div>
        <small className="pc-mono" style={{ fontSize: 11 }} data-testid="pc-character-figures">
          {c.sceneCount} scene{c.sceneCount === 1 ? '' : 's'} · {c.costumeCount} costume{c.costumeCount === 1 ? '' : 's'} · {c.measured}/{measureTotal} measured
        </small>
      </div>
    </CardLink>
  );
}

/** A plan's figures for a character, matched within its own production by the roster's normalized name. */
export function planFor(plans: Map<string, Map<string, PcPlan>> | null, c: Pick<PcCharacter, 'projectId' | 'name' | 'normalized'>): PcPlan | null | undefined {
  if (plans === null) return null;
  const mine = plans.get(c.projectId);
  if (mine === undefined) return null;
  return mine.get(c.normalized.toUpperCase()) ?? mine.get(c.name.toUpperCase());
}

/** GET /v1/budget/workspaces, as a map: production → character (upper-cased name) → plan. Null when it could not be read. */
export interface WorkspacesAnswer {
  productions?: ({ projectId: string; readable: true; targetMinor: number | null; currency: string | null;
    byCharacter?: { name: string; standing: string; plannedMinor: number; costumes: number; unpriced: number }[] }
    | { projectId: string; readable: false })[];
}
export function plansFrom(answer: WorkspacesAnswer | null): Map<string, Map<string, PcPlan>> | null {
  if (answer === null) return null;
  const out = new Map<string, Map<string, PcPlan>>();
  for (const p of answer.productions ?? []) {
    if (!p.readable) continue;
    out.set(p.projectId, new Map((p.byCharacter ?? []).map((x) => [x.name.toUpperCase(), { plannedMinor: x.plannedMinor, costumes: x.costumes, unpriced: x.unpriced, standing: x.standing }])));
  }
  return out;
}
