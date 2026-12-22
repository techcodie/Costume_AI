/**
 * THE TEACHER'S CHARACTER CARD, as he drew it on 4 December 2026 (his `cc()`
 * in "CostumeAI Studio 4th December"): the portrait across the top with the
 * character's standing on it, then the name with the phone under it and a
 * WhatsApp button, the production, how much of them is measured, and who plays
 * them with their scenes and costumes.
 *
 * Every figure is the studio's own (lib/pc-card.ts says the words):
 *   - the portrait: the team's profile photo, else his coloured square with the
 *     initial;
 *   - the standing (Lead, Supporting…): the budget plan's, shown only when a
 *     plan says it;
 *   - the phone: as typed on the Identity tab, else his "No phone yet". His
 *     file made a number up for anyone without one; this never does;
 *   - measured: filled measurements out of his twenty-one; scenes and costumes:
 *     the parser's roster and the costume rows.
 * His 4 December card has no budget line, so neither has this one: the money
 * is on the character's page and in Budgeting.
 *
 * A card that holds a WhatsApp link cannot itself be a link (a link may not
 * hold a link), so the card is a box and the name's link stretches over all of
 * it (studio-pc-app.css); the WhatsApp button sits above that.
 */
import { hue } from '../../lib/pc';
import { STANDING_WORD, cardFigures, phoneLine, whatsappHref } from '../../lib/pc-card';
import { CardLink } from './PcSwitch';
import { hrefFor } from '../../lib/entities';

export interface PcCharacter {
  id: string; name: string; normalized: string; projectId: string; projectTitle: string; sceneCount: number; speakingSceneCount: number;
  costumeCount: number; measured: number; actors: string[]; photoUrl: string | null; contentLabel?: string | null;
  /** A name only an earlier reading printed (apps/api/src/cast/in-script.ts): its scene count is that reading's. */
  leftBehind: boolean;
  /** As typed on the Identity tab; null when nobody has. */
  phone?: string | null; whatsapp?: string | null;
}
/** The budget plan's figures for one character, from GET /v1/budget/workspaces. */
export interface PcPlan { plannedMinor: number; costumes: number; unpriced: number; standing: string }

export function standingLabel(plan: PcPlan | null | undefined): string | null {
  return plan === null || plan === undefined ? null : STANDING_WORD[plan.standing] ?? null;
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

/** WhatsApp's mark, as his card draws it; its colour is the stylesheet's. */
function WhatsAppMark(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

export function CharacterCard({ c, plan, measureTotal, currentProjectId }: {
  c: PcCharacter; plan: PcPlan | null | undefined; measureTotal: number;
  /** The production the session is in: a card of another production switches to it first. */
  currentProjectId?: string;
}): React.ReactElement {
  const standing = standingLabel(plan);
  const current = currentProjectId ?? c.projectId;
  const wa = whatsappHref(c.whatsapp, c.phone);
  return (
    <div className="pc-cc pc-pf pc-a" data-testid="pc-character" data-character={c.id} data-elsewhere={c.projectId === current ? undefined : 'true'}>
      <div className="pc-pf-i" aria-hidden="true" data-photo={c.photoUrl !== null ? 'yes' : 'no'}
        style={c.photoUrl !== null ? { backgroundImage: `url(${c.photoUrl})` } : { background: hue(c.name) }}>
        {c.photoUrl !== null ? null : <b className="pc-pf-ini">{c.name.slice(0, 1)}</b>}
        {standing === null ? null : <span className="pc-pf-t" data-testid="pc-character-standing">{standing}</span>}
      </div>
      <div className="pc-pf-b">
        <div className="pc-pf-r">
          <div className="pc-pf-nm">
            <CardLink className="pc-stretch" href={hrefFor('character', c.id)} projectId={c.projectId} currentProjectId={current} testid="pc-character-link" character={c.id}>
              <b>{c.name}</b>
            </CardLink>
            <small data-testid="pc-character-phone">{phoneLine(c.phone)}</small>
          </div>
          {wa === null ? null : (
            <a className="pc-pf-wa" href={wa} target="_blank" rel="noopener noreferrer" title={`WhatsApp ${c.name}`} aria-label={`WhatsApp ${c.name}`} data-testid="pc-character-whatsapp">
              <WhatsAppMark />
            </a>
          )}
        </div>
        <div className="pc-pills"><span className="pc-tg">{c.projectTitle}</span></div>
        <div className="pc-bar" title="Measured"><i style={{ width: `${(c.measured / measureTotal) * 100}%` }} /></div>
        <small className="pc-mono" style={{ fontSize: 11, color: 'var(--pc-mut)' }} data-testid="pc-character-figures">{cardFigures(c, measureTotal)}</small>
      </div>
    </div>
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
