/**
 * THE PROPOSAL AS A POWERPOINT DECK (D40; Update 5, Prompt 13d): a title
 * slide, then one slide per section the designer has switched on, in the
 * proposal's own order — nothing the page leaves out, and nothing it does not
 * say.
 *
 * Every line is the page's own words over the same reads (`ProposalData`,
 * lib/proposal.ts): a part that could not be read says so, a part with nothing
 * in it says why, and a scene number that is our count says it is ("#3 (our
 * count)"), as the printed proposal does. Pictures stay in the printed
 * proposal; the deck names each reference picked.
 *
 * No React here.
 */
import type { Deck, DeckLine, DeckSlide } from './pptx';
import {
  PROPOSAL_SECTIONS, dayLabel, feeWithGst, type ProjectDetails, type ProposalDoc, type ProposalSection, type TeamMember,
} from './project-preview';
import { amounts } from './amounts';
import type { Part, ProposalData } from './proposal';

const UNREAD: DeckLine[] = [{ text: 'This could not be read. Nothing here is guessed.', note: true }];

/** A part's lines: its own when read, its reason when empty, and "could not be read" when not. */
function partLines<T>(part: Part<T>, lines: (value: T) => DeckLine[]): DeckLine[] {
  if (part.state === 'unread') return UNREAD;
  if (part.state === 'none') return [{ text: part.why, note: true }];
  return lines(part.value);
}

export interface DeckInputs {
  data: ProposalData;
  doc: ProposalDoc;
  /** Null when the team could not be read: the slide says so, never "No team yet". */
  team: TeamMember[] | null;
  details: ProjectDetails;
  /** "22 November 2026", as the cover's date reads. */
  today: string;
}

/** Each switched-on section's slide, by key. The cover is the title slide. */
function sectionSlide(key: Exclude<ProposalSection, 'cover'>, { data, doc, team, details }: DeckInputs): DeckSlide {
  const title = PROPOSAL_SECTIONS.find((s) => s.key === key)?.label ?? key;
  switch (key) {
    case 'house':
      return { title, lines: partLines(data.house, (h) => [{ text: h.name }, { text: h.place, note: true }]) };
    case 'characters': {
      const figures = data.figures.state === 'ok' ? data.figures.value : null;
      const people = partLines(data.cast, (cast) => cast.map((c): DeckLine => {
        const f = figures?.characters[c.id];
        const counts = `${c.scenes} scene${c.scenes === 1 ? '' : 's'} · ${f?.looks ?? c.costumes} look${(f?.looks ?? c.costumes) === 1 ? '' : 's'}${f === undefined ? '' : ` · ${f.garments} garment${f.garments === 1 ? '' : 's'}`}`;
        const cost = data.figures.state === 'unread' ? 'its garments and cost could not be read'
          : f === undefined ? 'its garments and cost are not known yet'
            : f.cost.length === 0 ? `no budget lines tagged to ${c.name}` : `budget plan ${amounts(f.cost)}`;
        return { text: `${c.name} — ${c.actor ?? 'Cast to be confirmed'} · ${counts} · ${cost}`, bullet: true };
      }));
      const extra: DeckLine[] = figures === null ? [] : [
        ...figures.unmatchedCost.map((u): DeckLine => ({ text: `Budget lines on ${u.character}, a cue no character on the roster carries: ${amounts(u.cost)}`, note: true })),
        { text: figures.looks === 0 ? 'To review: no looks yet.' : figures.toReview.length === 0 ? 'To review: every look is approved.' : `To review: ${figures.toReview.length}` },
        ...figures.toReview.map((r): DeckLine => ({
          text: `${r.name}${r.characterName === null ? '' : ` — ${r.characterName}`} · ${r.status === 'changes' ? 'Changes requested' : 'Waiting for notes'}`,
          bullet: true,
        })),
      ];
      return { title, lines: [...people, ...extra] };
    }
    case 'team':
      return {
        title,
        lines: team === null ? UNREAD : team.length === 0 ? [{ text: 'No team yet.', note: true }] : team.map((m) => ({
          text: `${m.name || 'Unnamed'} — ${[m.role, m.department].filter((x) => x !== '').join(' · ') || 'No designation'}`,
          bullet: true,
        })),
      };
    case 'refs': {
      const palette = partLines(data.palette, (colours) => [{ text: `Palette: ${colours.map((c) => c.word).join(', ')}` }]);
      const images = data.images.state === 'ok' ? new Map(data.images.value.map((i) => [i.id, i])) : null;
      const picked = doc.refs.length === 0 ? [{ text: 'No references picked.', note: true }]
        : images === null ? [{ text: 'The mood board images could not be read, so the references cannot be named.', note: true }]
          : doc.refs.map((id): DeckLine => {
            const img = images.get(id);
            return { text: img === undefined ? 'A picked reference that is no longer on its board' : `${img.note ?? 'A reference'} — from ${img.board}`, bullet: true };
          });
      return { title, lines: [...palette, ...picked, ...(doc.refs.length === 0 ? [] : [{ text: 'The pictures are in the printed proposal.', note: true }])] };
    }
    case 'tailors':
      return {
        title,
        lines: partLines(data.tailors, (tailors) => tailors.map((t) => ({ text: `${t.name} — ${t.requests} request${t.requests === 1 ? '' : 's'} for this production`, bullet: true }))),
      };
    case 'scenes':
      return {
        title,
        lines: partLines(data.scenes, ({ scriptName, scenes }) => [
          { text: `${scenes.length} scene${scenes.length === 1 ? '' : 's'} in ${scriptName}, as the parser found them`, note: true },
          ...scenes.map((s): DeckLine => {
            const here = data.figures.state === 'ok' ? data.figures.value.scenes[s.key] : undefined;
            const looks = data.figures.state !== 'ok' ? '' : here === undefined || here.looks.length === 0 ? ' · no look made for it yet'
              : ` · Looks: ${here.looks.map((l) => l.name).join(', ')} · ${here.garments} garment${here.garments === 1 ? '' : 's'}`;
            return {
              text: `${s.label}${s.ours ? ' (our count)' : ''} · ${s.slug}${s.speaking.length === 0 ? '' : ` · Speaking: ${s.speaking.join(', ')}`}${looks}`,
              bullet: true,
            };
          }),
        ]),
      };
    case 'budget': {
      const fee = feeWithGst(details.designerFee, details.designerFeeExclGst, details.gstPercent);
      const lines = partLines(data.budget, (b) => [
        { text: `Allocated: ${b.allocated ?? 'Not set'}` },
        { text: `Planned: ${b.planned}` },
        { text: `Projected: ${b.projected ?? 'Cannot project yet'}` },
        { text: `Invoiced so far: ${b.invoiced}` },
        ...b.byCategory.map((c): DeckLine => ({ text: `${c.label}: ${c.amount}`, bullet: true })),
        { text: `From the costume budget plan: ${b.costumes} costume${b.costumes === 1 ? '' : 's'} in it.`, note: true },
      ]);
      return { title, lines: fee === null ? lines : [...lines, { text: `Designer’s fee: ${fee.gst === null ? fee.fee : `${fee.fee} + ${fee.gst} = ${fee.total ?? ''}`}` }] };
    }
    case 'timeline':
      return {
        title,
        lines: doc.timeline.length === 0 ? [{ text: 'No timeline yet.', note: true }] : doc.timeline.map((t) => ({
          text: `${t.when === '' ? 'When to be set' : t.when} — ${t.what}${t.detail === '' ? '' : `: ${t.detail}`}`,
          bullet: true,
        })),
      };
    default:
      return { title, lines: [] };
  }
}

export function proposalDeck(inputs: DeckInputs): Deck {
  const { data, doc, today } = inputs;
  const p = data.project;
  const on = (k: ProposalSection): boolean => !doc.off.includes(k);
  const houseName = data.house.state === 'ok' ? data.house.value.name : data.house.state === 'unread' ? 'Not read' : 'No production house set';
  const foot = on('cover') ? [
    `For ${houseName}`,
    `Prepared by ${data.preparedBy ?? 'Not read'}${p.director === null || p.director === '' ? '' : ` · Director ${p.director}`}`,
    `${today}${doc.sentOn === '' ? ' · Draft' : ` · Sent ${dayLabel(doc.sentOn)}`}`,
    ...(doc.intro.trim() === '' ? [] : [doc.intro.trim()]),
  ] : [today];
  const slides = PROPOSAL_SECTIONS
    .filter((s): s is (typeof PROPOSAL_SECTIONS)[number] & { key: Exclude<ProposalSection, 'cover'> } => s.key !== 'cover' && on(s.key))
    .map((s) => sectionSlide(s.key, inputs));
  const subtitle = ['Costume design proposal', [p.typeLabel, p.genre.join(', ')].filter((x): x is string => x !== null && x !== '').join(' · ')]
    .filter((x) => x !== '').join(' — ');
  const safe = p.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'production';
  return { fileName: `${safe}-costume-proposal.pptx`, title: p.title, subtitle, foot, slides };
}
