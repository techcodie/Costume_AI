import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { apiFetch, readSession } from '../../../../../../lib/proxy';
import { ConnectedLayout } from '../../../../../../components/ConnectedPanel';
import { NextStep } from '../../../../../../components/NextStep';
import { EntityTrail } from '../../../../../../components/EntityTrail';
import { HeadingWithMark } from '../../../../../../components/CorrectedMark';
import { RecordElsewhere } from '../../../../../../components/RecordElsewhere';
import { findElsewhere } from '../../../../../../lib/elsewhere';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../../../components/SamplePrintNote';
import { productionHouseOf } from '../../../../../../lib/production-house';
import {
  MEASUREMENT_FIELDS, MEASUREMENT_SECTIONS, toDisplay, unitLabel,
} from '../../../../../../lib/units';
import type {
  CharacterDetail, CharacterMeasurements, Costume, CostumeEmbroidery, MeasurementSpecificationDetail,
  CostumeConfig,
} from '../../../../../../lib/api';
import { FitChecks } from '../../../../../../components/body/BodySizes';
import { hasGarment, type SpecFit } from '../../../../../../lib/body-sizes';
import {
  bodyDrawing, buildLine, chosenBuild, numbersOf, type RecordedGender,
} from '../../../../../../lib/body-view';
import { BodyFigure, BodyOutlineEmpty } from '../../../../../../components/body/BodyFigure';
import { fitCheck } from '../../../../../../lib/fit-check';
import { describeDesign, placementLabel, styleLabel, threadByKey } from '../../../../../../lib/embroidery';
import { GARMENT_ASSETS } from '../../../../../../lib/garment-assets';
import { CostumeDesignPreview } from '../../../../../../components/CostumeDesignPreview';
import { PrintButtonClient } from '../../../../../measurements/specs/[id]/print/PrintButtonClient';
import { NoSessionPrint } from '../../../../../../components/StatePanels';
import { hrefFor } from '../../../../../../lib/entities';
import { recordsMeasurement } from '../../../../../../lib/measured';
import { LOST_SCENE_LABEL, appearanceForCostume } from '../../../../../../lib/costume-scene';

/**
 * ══ THE COSTUME SHEET — "THIS IS THE COSTUME", ON ONE PAGE ══
 *
 * A character's costume (what it is made of), the embroidery on it (the
 * design the studio saved, with its artwork), the actor's own measurements,
 * and the garment specifications made for this character — read back from
 * the same stores the editors write, and printed together. Nothing on this
 * page is typed into it; every absence is said as an absence and says where
 * that thing is made.
 *
 * ── WHAT THIS IS NOT ──
 *
 * Not the script's costume plot (Breakdown Export — what the script says a
 * character wears, scene by scene) and not the production measurement sheet
 * (one specification's numbers for a tailor). Those print what THEY own; this
 * prints the costume a designer built, and links to the measurement sheet
 * rather than repeating it.
 */
export const dynamic = 'force-dynamic';

type Session = NonNullable<Awaited<ReturnType<typeof readSession>>>;

/** The costume as `/v1/costumes/:id` returns it: the summary, whose it is,
 * and the artwork as a presigned read minted for this request. */
type CostumeRead = Costume & { characterId: string; artworkUrl: string | null };

interface SpecRow {
  id: string;
  name: string;
  status: string;
  characterId: string | null;
  pomCount: number;
  sizeLabels: string[];
}

/** What a linked specification stores that the sheet reports: whether a
 * reference picture is on it, per side. Read from the specification's own
 * detail — the list summary does not carry it. */
interface SpecFacts {
  id: string;
  referenceSides: ('front' | 'back')[];
  /** The fit check against the character's saved numbers (Update 5, Prompt 14e); null with no garment, or unread. */
  fit: SpecFit | null;
}

const loadSheet = cache(async (characterId: string, costumeId: string): Promise<{
  session: Session | null;
  character: Awaited<ReturnType<typeof apiFetch<CharacterDetail>>> | null;
  costume: Awaited<ReturnType<typeof apiFetch<CostumeRead>>> | null;
  orgName: string | null;
  /** orgs.source === 'demo' (0077): the printed sheet labels itself as sample data. */
  demoOrg: boolean;
  projectHouse: string | null;
  specs: SpecRow[] | null;
  facts: SpecFacts[];
  /** The character's recorded gender (0107), for the figure's build when none is chosen (D48). */
  gender: RecordedGender | null;
}> => {
  const session = await readSession();
  if (session === null) {
    return {
      session: null, character: null, costume: null,
      orgName: null, demoOrg: false, projectHouse: null, specs: null, facts: [], gender: null,
    };
  }
  const [character, costume, org] = await Promise.all([
    apiFetch<CharacterDetail>(session, `/v1/characters/${characterId}?projectId=${session.projectId}`),
    apiFetch<CostumeRead>(session, `/v1/costumes/${costumeId}?projectId=${session.projectId}`),
    apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
  ]);
  const orgName = org.ok && org.body.name.trim() !== '' ? org.body.name : null;
  const demoOrg = isDemoOrg(org);
  if (!character.ok) {
    return { session, character, costume, orgName, demoOrg, projectHouse: null, specs: null, facts: [], gender: null };
  }
  const [projectHouse, specList, profile] = await Promise.all([
    productionHouseOf(session, character.body.projectId),
    apiFetch<{ specifications: SpecRow[] }>(
      session, `/v1/projects/${character.body.projectId}/measurement-specifications`,
    ),
    apiFetch<{ profile: { gender: RecordedGender | null } | null }>(
      session, `/v1/characters/${encodeURIComponent(characterId)}/profile`,
    ),
  ]);
  const gender = profile.ok ? profile.body.profile?.gender ?? null : null;
  const specs = specList.ok ? specList.body.specifications : null;
  /* The character's own specifications, read in full — for the reference
     picture, which only the detail carries. A handful at most. */
  const linked = specs === null ? [] : specs.filter((s) => s.characterId === character.body.id);
  const details = await Promise.all(linked.map((s) =>
    apiFetch<MeasurementSpecificationDetail>(
      session, `/v1/measurement-specifications/${s.id}?projectId=${character.body.projectId}`,
    )));
  const person = numbersOf(character.body.measurements);
  const facts: SpecFacts[] = linked.map((s, i) => {
    const detail = details[i];
    const sides: ('front' | 'back')[] = [];
    let fit: SpecFit | null = null;
    if (detail?.ok === true) {
      if (detail.body.references.front !== null) sides.push('front');
      if (detail.body.references.back !== null) sides.push('back');
      if (hasGarment(detail.body)) fit = { id: s.id, name: s.name, ...fitCheck(detail.body, person) };
    }
    return { id: s.id, referenceSides: sides, fit };
  });
  return {
    session, character, costume, orgName, demoOrg, projectHouse,
    /* A failed list is not "no specifications" — it is shown as unreadable. */
    specs,
    facts,
    gender,
  };
});

function safeFileSegment(text: string): string {
  return text.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '');
}

export async function generateMetadata(
  { params }: { params: Promise<{ id: string; costumeId: string }> },
): Promise<Metadata> {
  const { id, costumeId } = await params;
  const { character, costume } = await loadSheet(id, costumeId);
  if (character === null || !character.ok || costume === null || !costume.ok) {
    return { title: 'Costume AI — Costume Sheet' };
  }
  return {
    title: `CostumeAI_${safeFileSegment(costume.body.name)}_${safeFileSegment(character.body.canonicalName)}`,
  };
}

const HEX = /^#[0-9a-f]{6}$/i;

/** The measurement fields that are numbers — the ones the catalogue lists,
 * typed from the model itself so a renamed field fails here, not on paper. */
type NumericKey = {
  [K in keyof CharacterMeasurements]: CharacterMeasurements[K] extends number | null ? K : never
}[keyof CharacterMeasurements];

const COLOUR_ROLES: readonly { key: 'primary' | 'secondary' | 'accent'; label: string }[] = [
  { key: 'primary', label: 'Primary' }, { key: 'secondary', label: 'Secondary' }, { key: 'accent', label: 'Accent' },
];
const COMPONENT_SLOTS: readonly { key: 'top' | 'bottom' | 'outerwear' | 'footwear'; label: string }[] = [
  { key: 'top', label: 'Top' }, { key: 'bottom', label: 'Bottom' },
  { key: 'outerwear', label: 'Outerwear' }, { key: 'footwear', label: 'Footwear' },
];
/* The studio's own words for its settings, so the sheet and the studio agree. */
const DENSITY: Record<CostumeEmbroidery['density'], string> = { low: 'Low', medium: 'Medium', high: 'High' };
const STITCH: Record<CostumeEmbroidery['stitchLength'], string> = { short: 'Short', medium: 'Medium', long: 'Long' };
const THICKNESS: Record<CostumeEmbroidery['thickness'], string> = { fine: 'Fine', standard: 'Standard', heavy: 'Heavy' };

function garmentLabel(key: string | null | undefined): string {
  if (typeof key !== 'string' || key === '') return 'No garment saved with this design';
  return GARMENT_ASSETS.find((asset) => asset.key === key)?.label ?? `${key} (not in the garment library)`;
}

function Unset({ children = 'not set' }: { children?: string }): React.ReactElement {
  return <span className="print-sheet__unset">{children}</span>;
}

function ColourChip({ value }: { value: string | null }): React.ReactElement {
  const hex = value !== null && HEX.test(value) ? value.toLowerCase() : null;
  return (
    <span className="print-sheet__chip">
      <span
        className={`print-sheet__chip-colour${hex === null ? ' is-empty' : ''}`}
        style={hex === null ? undefined : { background: hex }}
        aria-hidden="true"
      />
      {value === null ? <Unset /> : <span>{value}</span>}
      {/* The hex beside the swatch: a colour alone cannot be written on a
          purchase order, and a printer may not keep it. */}
      {hex !== null ? <span className="print-sheet__chip-hex">{hex}</span> : null}
    </span>
  );
}

export default async function CostumeSheetPage(
  { params }: { params: Promise<{ id: string; costumeId: string }> },
) {
  const { id, costumeId } = await params;
  const { session, character, costume, orgName, demoOrg, projectHouse, specs, facts, gender } = await loadSheet(id, costumeId);
  if (session === null || character === null || costume === null) {
    return <NoSessionPrint what="this costume sheet" />;
  }
  /* "Not yours" and "does not exist" read the same, on purpose; so does an id
     that is not one. */
  if (character.status === 404 || character.status === 400 || costume.status === 404 || costume.status === 400) {
    /* Update 5, Prompt 15b: a costume in another production is one switch away, not "not found". */
    const where = await findElsewhere(session, 'costume', costumeId);
    if (where === null) notFound();
    return <main className="print-sheet"><RecordElsewhere where={where} noun="Costume" href={hrefFor('costume', costumeId, { parent: id })} /></main>;
  }
  if (!character.ok) return <main className="print-sheet"><p>Could not load this character.</p></main>;
  if (!costume.ok) return <main className="print-sheet"><p>Could not load this costume.</p></main>;
  /* A COSTUME IS ONE CHARACTER'S. The URL names both, and they must agree —
     a costume read under another character's name is a sheet with the wrong
     name at the top, which is worse than none. */
  if (costume.body.characterId !== character.body.id) notFound();

  const who = character.body;
  const look = costume.body;
  /* Update 5, Prompt 15: a costume whose stored config is the column's default
     `{}` (a row written around the API, which normalises) reads as an empty
     costume rather than throwing — every part the sheet reads has its empty value. */
  const config = sheetConfig(look.config);
  const design = config.embroidery;
  const house = projectHouse ?? orgName;
  /* Matched on the scene KEY the costume stores, never the appearance's row
     uuid — the two never meet, which printed "—" for every linked costume. */
  const scene = appearanceForCostume(who.appearances, look.sceneId);
  const speaking = who.appearances.filter((a) => a.speaking).length;
  const voiceOnly = who.appearances.filter((a) => !a.physicallyPresent).length;
  /* A profile holding only the chosen build (a stand-in) has no measurement in it: the sheet treats it as none taken. */
  const measurements = recordsMeasurement(who.measurements) ? who.measurements : null;
  const unit = measurements?.preferredUnit ?? 'cm';
  const linked = specs === null ? null : specs.filter((s) => s.characterId === who.id);
  const faceWord = design === null ? null : garmentLabel(design.garment);
  /* The studio, opened on THIS costume — the same door the editor offers. */
  const studioHref = `/embroidery?character=${who.id}&costume=${look.id}`;
  const fabric = config.fabric.material === null
    ? null
    : config.fabric.material === 'other' ? (config.fabric.custom ?? 'Other') : config.fabric.material;
  /* The editor, opened on THIS costume; the specification list, opened on
     THIS character. Links that keep their identity, so a step can be made
     and the sheet come back to. */
  const editorHref = hrefFor('character', who.id, { query: { costume: look.id } });
  const newSpecHref = `/measurements/specs?character=${who.id}`;
  const described = COMPONENT_SLOTS.some((slot) => config.components[slot.key] !== null) || fabric !== null;
  const measuredCount = measurements === null ? 0
    : MEASUREMENT_FIELDS.filter((f) => measurements[f.key as NumericKey] !== null).length;
  /* The character's specifications, by identity. ONE is a door to itself.
     MORE THAN ONE is a door to the list, where each is named — "the first"
     would be a choice by a position somebody else sorts. */
  const only = linked !== null && linked.length === 1 ? linked[0] ?? null : null;
  const none = linked !== null && linked.length === 0;
  const specNamed = (id: string): string => linked?.find((s) => s.id === id)?.name ?? 'a specification';
  const withReference = facts.filter((f) => f.referenceSides.length > 0);
  const listHref = '/measurements/specs';
  /* The garment a design was composed on, in a sentence — or the plain fact
     that none was saved, which every design from before the library has. */
  const rawGarment: unknown = design?.garment;
  const onGarment = design === null ? ''
    : typeof rawGarment === 'string' && rawGarment !== ''
      ? ` · on the ${garmentLabel(rawGarment)}`
      : ' · no garment saved with this design';
  /* Each step: what the store holds, said plainly, and the door to it. */
  const steps: {
    key: string; label: string; state: string; says: string; href: string; action: string;
  }[] = [
    {
      key: 'costume', label: 'Costume',
      state: described ? 'described' : 'undescribed',
      says: described
        ? `${String(COMPONENT_SLOTS.filter((slot) => config.components[slot.key] !== null).length)} of 4 garments named${fabric === null ? '' : ` · ${fabric}`}`
        : 'No garments or fabric described yet',
      href: editorHref, action: described ? 'Edit the costume' : 'Describe the costume',
    },
    {
      key: 'measurements', label: 'Measurements',
      state: measurements === null ? 'missing' : 'taken',
      says: measurements === null ? `None taken for ${who.canonicalName}` : `${String(measuredCount)} of ${String(MEASUREMENT_FIELDS.length)} taken`,
      href: editorHref, action: measurements === null ? 'Take measurements' : 'Edit measurements',
    },
    {
      key: 'embroidery', label: 'Embroidery',
      state: design === null ? 'missing' : 'designed',
      says: design === null ? 'No design on this costume' : `${describeDesign(design)}${onGarment}`,
      href: studioHref, action: design === null ? 'Open the Embroidery Studio' : 'Open in the Embroidery Studio',
    },
    {
      key: 'specification', label: 'Specification',
      state: linked === null ? 'unreadable' : linked.length === 0 ? 'missing' : 'linked',
      says: linked === null ? 'The specification list could not be read'
        : none ? `No garment specification for ${who.canonicalName} yet`
          : linked.map((spec) => `${spec.name} · ${spec.status} · ${String(spec.pomCount)} measurement${spec.pomCount === 1 ? '' : 's'}`).join('; '),
      href: linked === null ? listHref : none ? newSpecHref : only === null ? listHref : hrefFor('specification', only.id),
      action: linked === null ? 'Open the specification list'
        : none ? `Make one for ${who.canonicalName}`
          : only === null ? 'Open the specification list' : 'Open the specification',
    },
    {
      key: 'reference', label: 'Reference',
      state: linked === null ? 'unreadable' : none ? 'no-specification' : withReference.length === 0 ? 'missing' : 'stored',
      says: linked === null ? 'The specification list could not be read'
        : none ? 'Needs a specification first'
          : withReference.length === 0
            ? (only === null ? 'No reference picture on any of the specifications' : 'No reference picture on the specification')
            : only === null
              ? `Reference picture stored on ${withReference.map((f) => `${specNamed(f.id)}: ${f.referenceSides.join(' and ')}`).join('; ')}`
              : `Reference picture stored: ${withReference.map((f) => f.referenceSides.join(' and ')).join('; ')}`,
      href: linked === null ? listHref : none ? newSpecHref : only === null ? listHref : hrefFor('specification', only.id),
      action: linked === null ? 'Open the specification list'
        : none ? `Make a specification for ${who.canonicalName}`
          : only === null ? 'Open the specification list'
            : withReference.length === 0 ? 'Add a reference picture' : 'Open the reference',
    },
    {
      key: 'print', label: 'Print',
      state: 'ready',
      says: 'This sheet, as stored now',
      href: '#', action: 'Print / Save as PDF above',
    },
  ];

  return (
    /* Update 5, Prompt 15b: the costume's Connected rail, beside the sheet on screen and never on paper. */
    <ConnectedLayout kind="costume" id={look.id}>
    <main className="print-sheet" data-testid="costume-sheet" data-status={look.status}>
      {/* Update 5, Prompt 15g: Production › Character › Costume, from the registry. */}
      <EntityTrail steps={[{ kind: 'production', id: who.projectId, label: who.projectTitle }, { kind: 'character', id: who.id, label: who.canonicalName }]} here={look.name} />
      <PrintButtonClient
        backHref={hrefFor('character', who.id)}
        backLabel="Back to the character"
        /* The design frame is a canvas, which a browser will not wait for.
           While it reads `loading` this selector matches and the print holds. */
        pendingSelector='[data-design-state="loading"]'
      />
      <header className="print-sheet__header">
        <div className="print-sheet__org" data-testid="sheet-production-house">{house ?? '—'}</div>
        <SamplePrintNote demo={demoOrg} />
        <h1 className="print-sheet__title" data-testid="sheet-costume-name">{look.name}</h1>
        {look.variationLabel !== null && look.variationLabel.trim() !== '' ? (
          <p className="print-sheet__sub" data-testid="sheet-variation">{look.variationLabel}</p>
        ) : null}
        {/* WHOSE COSTUME THIS IS, SAID FIRST — and what state it is in, so a
            draft cannot be read as a decision. */}
        <p className="print-sheet__kind" data-testid="sheet-kind" data-kind={look.status}>
          {`Costume sheet — ${look.name} for ${who.canonicalName} · `}
          {look.status === 'approved' ? 'approved' : 'draft, not yet approved'}
        </p>
        <dl className="print-sheet__meta">
          <dt>Character</dt>
          <dd data-testid="sheet-character">{who.canonicalName}</dd>
          <dt>Production</dt>
          <dd data-testid="sheet-production">{who.projectTitle}</dd>
          <dt>Scene</dt>
          <dd data-testid="sheet-scene">
            {look.sceneId === null ? 'Any scene' : scene === null ? LOST_SCENE_LABEL : <HeadingWithMark scene={scene} empty="" />}
          </dd>
          <dt>Appears</dt>
          <dd data-testid="sheet-appearances">
            {`${String(who.sceneCount)} scene${who.sceneCount === 1 ? '' : 's'} · ${String(speaking)} speaking`}
            {voiceOnly > 0 ? ` · ${String(voiceOnly)} voice only` : ''}
          </dd>
          <dt>Status</dt>
          <dd data-testid="sheet-status">{look.status === 'approved' ? 'Approved' : 'Draft'}</dd>
        </dl>
      </header>

      {/* ── THE WORKFLOW: what is stored at every step, and where it is made ──
          Nothing subjective — no score, no colour code — one fact per step,
          from the store, and a link that arrives with the character, costume
          or specification already chosen. The links are for the screen; on
          paper only the facts print. */}
      <section className="print-sheet__block" data-testid="sheet-workflow">
        <h2 className="print-sheet__section-title">Production status</h2>
        <table className="print-sheet__table print-sheet__workflow">
          <thead>
            <tr><th>Step</th><th>Stored</th><th className="no-print">Go to</th></tr>
          </thead>
          <tbody>
            {steps.map((row) => (
              <tr key={row.key} data-testid={`sheet-step-${row.key}`} data-state={row.state}>
                <td>{row.label}</td>
                <td data-testid={`sheet-step-${row.key}-says`}>{row.says}</td>
                <td className="no-print">
                  {row.key === 'print' ? (
                    <span data-testid="sheet-step-print-action">{row.action}</span>
                  ) : (
                    <Link className="link" data-testid={`sheet-step-${row.key}-action`} href={row.href}>{row.action}</Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* ── THE GARMENTS: what the costume is made of, from the costume editor ── */}
      <section className="print-sheet__block" data-testid="sheet-garments">
        <h2 className="print-sheet__section-title">Garments &amp; materials</h2>
        <dl className="print-sheet__facts">
          {COMPONENT_SLOTS.map((slot) => {
            const value = config.components[slot.key];
            return (
              <div key={slot.key}>
                <dt>{slot.label}</dt>
                <dd data-testid={`sheet-component-${slot.key}`} data-set={value !== null}>
                  {value ?? <Unset />}
                </dd>
              </div>
            );
          })}
          <div>
            <dt>Fabric</dt>
            <dd data-testid="sheet-fabric" data-set={fabric !== null}>{fabric ?? <Unset />}</dd>
          </div>
        </dl>
        <h3 className="print-sheet__section-title">Colours</h3>
        <ul className="print-sheet__chips">
          {COLOUR_ROLES.map((role) => (
            <li key={role.key} data-testid={`sheet-colour-${role.key}`}>
              <span className="print-sheet__chip-hex">{role.label}</span>{' '}
              <ColourChip value={config.colors[role.key]} />
            </li>
          ))}
        </ul>
        <h3 className="print-sheet__section-title">Accessories</h3>
        {config.accessories.length > 0 ? (
          <ul className="print-sheet__chips" data-testid="sheet-accessories">
            {config.accessories.map((item) => <li key={item} className="print-sheet__chip">{item}</li>)}
          </ul>
        ) : (
          <p className="print-sheet__note" data-testid="sheet-accessories-none">No accessories listed.</p>
        )}
      </section>

      {/* ── THE EMBROIDERY: the design the studio saved onto this costume ── */}
      <section className="print-sheet__block" data-testid="sheet-embroidery">
        <h2 className="print-sheet__section-title">Embroidery</h2>
        {design === null ? (
          <p className="print-sheet__note" data-testid="sheet-embroidery-none">
            No embroidery on this costume. Designs are made and saved onto a costume in the{' '}
            <Link className="link" data-testid="sheet-embroidery-link" href={studioHref}>Embroidery Studio</Link>.
          </p>
        ) : (
          <div className="print-sheet__embroidery">
            {/*
              * TWO PICTURES, AND THEY ARE FOR TWO DIFFERENT READERS.
              *
              * The frame is how the design will SIT on the garment — what a
              * fitting room and a costume supervisor are looking for, and the
              * thing this product exists to work out. The artwork below it is
              * the FILE as supplied, which is what a digitiser converts to a
              * machine format; a picture of a crest on a coat is no use to
              * them. Neither replaces the other, so the sheet prints both and
              * labels which is which.
              */}
            <div className="print-sheet__design">
              {/* NO CAPTION AROUND THE FRAME. It writes its own — naming the
                  garment and refusing the word "photograph" — and a second
                  sentence under it said the same thing twice, which is what a
                  reader has to reconcile rather than read. */}
              {look.artworkUrl !== null ? (
                <CostumeDesignPreview
                  costumeId={look.id}
                  design={design}
                  artworkUrl={look.artworkUrl}
                  testId="sheet-composition"
                />
              ) : null}
              {look.artworkUrl !== null ? (
                <figure className="print-sheet__artwork-figure">
                  {/* A presigned read of the artwork the studio stored — minted
                      for this request, never kept.
                      eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    className="print-sheet__artwork"
                    data-testid="sheet-artwork"
                    src={look.artworkUrl}
                    alt={`${design.sourceName ?? 'The design'} — the artwork embroidered on this costume`}
                  />
                  <figcaption className="print-sheet__design-caption">
                    The artwork as supplied — the file to digitise.
                  </figcaption>
                </figure>
              ) : (
                <p className="print-sheet__note" data-testid="sheet-artwork-none">
                  The artwork file is no longer readable; the settings below are still the design's.
                </p>
              )}
            </div>
            <dl className="print-sheet__facts">
              <div>
                <dt>Design</dt>
                <dd data-testid="sheet-embroidery-summary">{describeDesign(design)}</dd>
              </div>
              <div>
                <dt>On</dt>
                <dd data-testid="sheet-embroidery-garment">{faceWord}</dd>
              </div>
              <div>
                {/*
                  * ONE ROW PER PLACEMENT, because each is a separate piece of
                  * work a workshop hoops and prices on its own. A lone
                  * placement renders exactly as it did when the record held
                  * only one, so this is an addition to the sheet rather than a
                  * change to it.
                  *
                  * Keyed on the placement's own id, never the index — this is
                  * the printed record, and a reordered list must not silently
                  * re-label which position carries which figures.
                  */}
                <dt>{design.placements.length === 1 ? 'Placement' : 'Placements'}</dt>
                {design.placements.map((place) => (
                  <dd data-testid="sheet-embroidery-placement" key={place.id}>
                    {placementLabel(place.preset)}
                    {place.preset === 'custom'
                      ? ` — ${(place.x * 100).toFixed(0)}% across, ${(place.y * 100).toFixed(0)}% down`
                      : ''}
                    {` · ${(place.scale * 100).toFixed(0)}% of the garment`}
                    {place.rotation !== 0 ? ` · rotated ${String(place.rotation)}°` : ''}
                  </dd>
                ))}
              </div>
              <div>
                <dt>Stitch</dt>
                <dd data-testid="sheet-embroidery-stitch">
                  {`${styleLabel(design.style)} · ${DENSITY[design.density]} density · ${STITCH[design.stitchLength]} stitch · ${THICKNESS[design.thickness]} thread`}
                </dd>
              </div>
              <div>
                <dt>Threads</dt>
                <dd>
                  {design.threadKeys.length === 0 ? (
                    <Unset>none chosen</Unset>
                  ) : (
                    <ul className="print-sheet__chips" data-testid="sheet-threads">
                      {design.threadKeys.map((key) => {
                        const thread = threadByKey(key);
                        return (
                          <li key={key} className="print-sheet__chip" data-testid={`sheet-thread-${key}`}>
                            <span className="print-sheet__chip-colour" style={{ background: thread.hex }} aria-hidden="true" />
                            {thread.name}
                            <span className="print-sheet__chip-hex">{thread.hex}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        )}
        {design !== null ? (
          <ul className="print-sheet__links no-print">
            <li>
              <Link className="link" data-testid="sheet-embroidery-link" href={studioHref}>
                Open in Embroidery Studio
              </Link>
            </li>
          </ul>
        ) : null}
      </section>

      {/* ── THE ACTOR'S MEASUREMENTS: the character page's own numbers ── */}
      <section className="print-sheet__block" data-testid="sheet-measurements">
        <h2 className="print-sheet__section-title">
          Measurements
          {measurements !== null ? (
            <span className="print-sheet__sub">{` · ${who.canonicalName}'s own, in ${unit === 'cm' ? 'centimetres' : 'inches'}`}</span>
          ) : null}
        </h2>
        {/* The body these numbers describe (Update 5, Prompt 14), drawn by the
            same `drawBody` as the character page — or, with no build and no
            recorded gender, not drawn at all (D48). */}
        {(() => {
          const drawing = bodyDrawing(numbersOf(measurements), chosenBuild(measurements?.build ?? null, gender), 'front');
          return (
            <figure className="bodyv__card-figure" data-testid="sheet-body" data-state={drawing.state}>
              {drawing.state === 'drawn'
                ? <BodyFigure body={drawing.body} unit="cm" size="full" />
                : <BodyOutlineEmpty size="full" label={drawing.state === 'no-build' ? 'No build chosen' : 'Not measured'} />}
              <figcaption>
                {drawing.state === 'drawn' ? buildLine(drawing.chosen, 'character')
                  : drawing.state === 'no-build' ? 'No build chosen — no figure is drawn'
                    : drawing.state === 'unmeasured' ? 'Not measured' : 'This body could not be drawn'}
              </figcaption>
            </figure>
          );
        })()}
        {measurements === null ? (
          <p className="print-sheet__note" data-testid="sheet-measurements-none">
            No measurements taken for {who.canonicalName} yet. They are entered on{' '}
            <Link className="link" href={hrefFor('character', who.id)}>the character&rsquo;s page</Link>.
          </p>
        ) : (
          <>
            <table className="print-sheet__table">
              <thead>
                <tr><th>Measurement</th><th>Value</th></tr>
              </thead>
              <tbody>
                {MEASUREMENT_SECTIONS.map((section) => (
                  MEASUREMENT_FIELDS.filter((f) => f.group === section.id).map((field) => {
                    const cm = measurements[field.key as NumericKey];
                    return (
                      <tr key={field.key} data-testid={`sheet-measure-${field.key}`} data-set={cm !== null}>
                        <td>{field.label}</td>
                        <td className="print-sheet__value">
                          {cm === null ? '—' : `${toDisplay(cm, unit, field.kind)} ${unitLabel(field.kind, unit)}`}
                        </td>
                      </tr>
                    );
                  })
                ))}
                <tr data-testid="sheet-body-type" data-set={measurements.bodyType !== null}>
                  <td>Body type</td><td>{measurements.bodyType ?? '—'}</td>
                </tr>
                <tr data-testid="sheet-shoe-size" data-set={measurements.shoeSize !== null}>
                  <td>Shoe size</td><td>{measurements.shoeSize ?? '—'}</td>
                </tr>
              </tbody>
            </table>
            {measurements.notes !== null && measurements.notes.trim() !== '' ? (
              <p className="print-sheet__note" data-testid="sheet-measure-notes">{measurements.notes}</p>
            ) : null}
          </>
        )}
      </section>

      {/* ── THE SPECIFICATIONS: each with its own production sheet ── */}
      <section className="print-sheet__block" data-testid="sheet-specs">
        <h2 className="print-sheet__section-title">Garment specifications</h2>
        {linked === null ? (
          <p className="print-sheet__note" data-testid="sheet-specs-failed">
            The specification list could not be read — this is not the same as there being none.
          </p>
        ) : linked.length === 0 ? (
          <p className="print-sheet__note" data-testid="sheet-specs-none">
            No garment specification is linked to {who.canonicalName} yet. One is made under{' '}
            <Link className="link" href="/measurements/specs">Sizes &amp; Measurements</Link> and linked by choosing the character on it.
          </p>
        ) : (
          <table className="print-sheet__table">
            <thead>
              <tr><th>Specification</th><th>Status</th><th>Measurements</th><th>Sheet</th></tr>
            </thead>
            <tbody>
              {linked.map((spec) => (
                <tr key={spec.id} data-testid="sheet-spec">
                  <td>{spec.name}</td>
                  <td>{spec.status}</td>
                  <td className="print-sheet__value">{String(spec.pomCount)}</td>
                  <td><Link className="link" href={hrefFor('specification', spec.id, { view: 'print' })}>Production sheet</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* ── FIT CHECK (Update 5, Prompt 14e): each garment against the
          character's saved numbers, every figure a subtraction shown. ── */}
      {facts.some((f) => f.fit !== null && (f.fit.rows.length > 0 || f.fit.unmeasured.length > 0)) ? (
        <section className="print-sheet__block" data-testid="sheet-fit-check">
          <h2 className="print-sheet__section-title">Fit check</h2>
          <FitChecks fits={facts.flatMap((f) => (f.fit === null ? [] : [f.fit]))} />
        </section>
      ) : null}

      <section className="print-sheet__block" data-testid="sheet-sign">
        <dl className="print-sheet__sign">
          <dt>Approved by</dt>
          <dd />
          <dt>Date</dt>
          <dd />
        </dl>
      </section>
      {/* Update 5, Prompt 15f: the costume's next step, on screen only. */}
      <div className="no-print"><NextStep kind="costume" id={look.id} /></div>
      <footer className="print-sheet__footer">
        Printed from Costume AI — the costume, embroidery and measurements as stored for {who.canonicalName}.
        Not a fitting, and not a substitute for one.
      </footer>
    </main>
    </ConnectedLayout>
  );
}

/** The config as the sheet reads it, every part present (CostumeConfig in lib/api.ts). */
function sheetConfig(raw: Partial<CostumeConfig> | null | undefined): CostumeConfig {
  const c = raw ?? {};
  return {
    colors: { primary: c.colors?.primary ?? null, secondary: c.colors?.secondary ?? null, accent: c.colors?.accent ?? null },
    fabric: { material: c.fabric?.material ?? null, custom: c.fabric?.custom ?? null },
    components: {
      top: c.components?.top ?? null, bottom: c.components?.bottom ?? null,
      outerwear: c.components?.outerwear ?? null, footwear: c.components?.footwear ?? null,
    },
    accessories: Array.isArray(c.accessories) ? c.accessories : [],
    embroidery: c.embroidery ?? null,
  };
}
