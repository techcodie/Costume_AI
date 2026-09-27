import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { apiFetch, readSession } from '../../../../../../lib/proxy';
import { productionHouseOf } from '../../../../../../lib/production-house';
import {
  MEASUREMENT_FIELDS, MEASUREMENT_SECTIONS, toDisplay, unitLabel,
} from '../../../../../../lib/units';
import type { CharacterDetail, CharacterMeasurements, Costume, CostumeEmbroidery } from '../../../../../../lib/api';
import { describeDesign, placementLabel, styleLabel, threadByKey } from '../../../../../../lib/embroidery';
import { GARMENT_ASSETS } from '../../../../../../lib/garment-assets';
import { CostumeDesignPreview } from '../../../../../../components/CostumeDesignPreview';
import { PrintButtonClient } from '../../../../../measurements/specs/[id]/print/PrintButtonClient';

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

const loadSheet = cache(async (characterId: string, costumeId: string): Promise<{
  session: Session | null;
  character: Awaited<ReturnType<typeof apiFetch<CharacterDetail>>> | null;
  costume: Awaited<ReturnType<typeof apiFetch<CostumeRead>>> | null;
  orgName: string | null;
  projectHouse: string | null;
  specs: SpecRow[] | null;
}> => {
  const session = await readSession();
  if (session === null) {
    return { session: null, character: null, costume: null, orgName: null, projectHouse: null, specs: null };
  }
  const [character, costume, org] = await Promise.all([
    apiFetch<CharacterDetail>(session, `/v1/characters/${characterId}`),
    apiFetch<CostumeRead>(session, `/v1/costumes/${costumeId}`),
    apiFetch<{ name: string }>(session, '/v1/orgs/current'),
  ]);
  const orgName = org.ok && org.body.name.trim() !== '' ? org.body.name : null;
  if (!character.ok) return { session, character, costume, orgName, projectHouse: null, specs: null };
  const [projectHouse, specList] = await Promise.all([
    productionHouseOf(session, character.body.projectId),
    apiFetch<{ specifications: SpecRow[] }>(
      session, `/v1/projects/${character.body.projectId}/measurement-specifications`,
    ),
  ]);
  return {
    session, character, costume, orgName, projectHouse,
    /* A failed list is not "no specifications" — it is shown as unreadable. */
    specs: specList.ok ? specList.body.specifications : null,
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

function garmentLabel(key: string): string {
  return GARMENT_ASSETS.find((asset) => asset.key === key)?.label ?? key;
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
  const { session, character, costume, orgName, projectHouse, specs } = await loadSheet(id, costumeId);
  if (session === null || character === null || costume === null) {
    return <main className="print-sheet"><p>Not signed in.</p></main>;
  }
  /* "Not yours" and "does not exist" read the same, on purpose; so does an id
     that is not one. */
  if (character.status === 404 || character.status === 400) notFound();
  if (costume.status === 404 || costume.status === 400) notFound();
  if (!character.ok) return <main className="print-sheet"><p>Could not load this character.</p></main>;
  if (!costume.ok) return <main className="print-sheet"><p>Could not load this costume.</p></main>;
  /* A COSTUME IS ONE CHARACTER'S. The URL names both, and they must agree —
     a costume read under another character's name is a sheet with the wrong
     name at the top, which is worse than none. */
  if (costume.body.characterId !== character.body.id) notFound();

  const who = character.body;
  const look = costume.body;
  const config = look.config;
  const design = config.embroidery;
  const house = projectHouse ?? orgName;
  const scene = look.sceneId === null ? null : who.appearances.find((a) => a.sceneId === look.sceneId) ?? null;
  const speaking = who.appearances.filter((a) => a.speaking).length;
  const voiceOnly = who.appearances.filter((a) => !a.physicallyPresent).length;
  const measurements = who.measurements;
  const unit = measurements?.preferredUnit ?? 'cm';
  const linked = specs === null ? null : specs.filter((s) => s.characterId === who.id);
  const faceWord = design === null ? null : garmentLabel(design.garment);
  /* The studio, opened on THIS costume — the same door the editor offers. */
  const studioHref = `/embroidery?character=${who.id}&costume=${look.id}`;
  const fabric = config.fabric.material === null
    ? null
    : config.fabric.material === 'other' ? (config.fabric.custom ?? 'Other') : config.fabric.material;

  return (
    <main className="print-sheet" data-testid="costume-sheet" data-status={look.status}>
      <PrintButtonClient
        backHref={`/characters/${who.id}`}
        backLabel="Back to the character"
        /* The design frame is a canvas, which a browser will not wait for.
           While it reads `loading` this selector matches and the print holds. */
        pendingSelector='[data-design-state="loading"]'
      />
      <header className="print-sheet__header">
        <div className="print-sheet__org" data-testid="sheet-production-house">{house ?? '—'}</div>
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
            {look.sceneId === null ? 'Any scene' : scene === null ? '—' : scene.slug}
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
                  testId="sheet-design-preview"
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
                <dt>Placement</dt>
                <dd data-testid="sheet-embroidery-placement">
                  {placementLabel(design.placement.preset)}
                  {design.placement.preset === 'custom'
                    ? ` — ${(design.placement.x * 100).toFixed(0)}% across, ${(design.placement.y * 100).toFixed(0)}% down`
                    : ''}
                  {` · ${(design.placement.scale * 100).toFixed(0)}% of the garment`}
                  {design.placement.rotation !== 0 ? ` · rotated ${String(design.placement.rotation)}°` : ''}
                </dd>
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
        {measurements === null ? (
          <p className="print-sheet__note" data-testid="sheet-measurements-none">
            No measurements taken for {who.canonicalName} yet. They are entered on{' '}
            <Link className="link" href={`/characters/${who.id}`}>the character&rsquo;s page</Link>.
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
                  <td><Link className="link" href={`/measurements/specs/${spec.id}/print`}>Production sheet</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="print-sheet__block" data-testid="sheet-sign">
        <dl className="print-sheet__sign">
          <dt>Approved by</dt>
          <dd />
          <dt>Date</dt>
          <dd />
        </dl>
      </section>
      <footer className="print-sheet__footer">
        Printed from Costume AI — the costume, embroidery and measurements as stored for {who.canonicalName}.
        Not a fitting, and not a substitute for one.
      </footer>
    </main>
  );
}
