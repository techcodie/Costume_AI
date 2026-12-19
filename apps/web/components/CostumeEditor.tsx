/**
 * The costume editor.
 *
 * ── THE PREVIEW IS A SPECIFICATION, NOT A PICTURE ──
 *
 * The centre pane renders the config as labelled swatches and named garments.
 * It does not render an illustration of a costume, and there is no image
 * pipeline behind it, because a generated picture of *a* naval greatcoat on a
 * card that says "Naval Greatcoat" is the same confident-looking placeholder
 * the scene card's stock photograph was deleted for: it looks like a decision
 * somebody made and it is not one.
 *
 * What a costume supervisor takes to a fitting is the specification — colours,
 * material, garment by garment. That is what this shows.
 *
 * ── VARIATIONS ARE SIBLING ROWS ──
 *
 * "Casual" and "Formal" are two costumes sharing a character, not one costume
 * with a variants array. Duplicating is a POST with the current config in the
 * body; there is no /duplicate endpoint, because a second way to create one
 * would drift from the first.
 */
'use client';

import { useCallback, useMemo, useState } from 'react';

import {
  EMPTY_COSTUME_CONFIG, costumeConfigForWrite,
  type CharacterAppearance, type Costume, type CostumeConfig,
} from '../lib/api';
import {
  COLOR_ROLES, COLOR_SWATCHES, COMPONENT_SLOTS, COSTUME_PRESETS,
  FABRIC_OPTIONS, FABRIC_OTHER,
} from '../lib/costume-options';
import { describeDesign } from '../lib/embroidery';
import { CostumeDesignPreview } from './CostumeDesignPreview';
import { costumeErrorMessage } from '../lib/costume-errors';
import { costumeSceneOptions, costumeScenePatch } from '../lib/costume-scene';
import { CostumeReferences } from './CostumeReferences';
import { COLOR } from '../lib/tokens';
import { ConfirmAction } from './ConfirmAction';
import { hrefFor } from '../lib/entities';

interface Draft {
  name: string;
  variationLabel: string;
  status: 'draft' | 'approved';
  sceneId: string | null;
  config: CostumeConfig;
}

function draftFrom(costume: Costume): Draft {
  return {
    name: costume.name,
    variationLabel: costume.variationLabel ?? '',
    status: costume.status,
    sceneId: costume.sceneId,
    // Every key is guaranteed present by the API's normaliser, but a costume
    // saved before a slot existed would still read back without it.
    config: { ...EMPTY_COSTUME_CONFIG, ...costume.config,
      colors: { ...EMPTY_COSTUME_CONFIG.colors, ...costume.config?.colors },
      fabric: { ...EMPTY_COSTUME_CONFIG.fabric, ...costume.config?.fabric },
      components: { ...EMPTY_COSTUME_CONFIG.components, ...costume.config?.components },
      accessories: costume.config?.accessories ?? [] },
  };
}

export function CostumeEditor({
  characterId, characterName, initial, appearances, linkedCostumeId = null,
}: {
  characterId: string;
  characterName: string;
  initial: Costume[];
  appearances: CharacterAppearance[];
  /** The costume a link named (`?costume=`), or null. Honoured only if it
   * is one of THIS character's; otherwise nothing is selected and the
   * refusal is said — never the first costume in the list, which is a
   * costume the link did not name. */
  linkedCostumeId?: string | null;
}): React.ReactElement {
  const [costumes, setCostumes] = useState<Costume[]>(initial);
  const linked = linkedCostumeId === null ? null : initial.find((c) => c.id === linkedCostumeId) ?? null;
  const linkRefused = linkedCostumeId !== null && linked === null;
  const opening = linked ?? (linkRefused ? undefined : initial[0]);
  const [selectedId, setSelectedId] = useState<string | null>(opening?.id ?? null);
  const [draft, setDraft] = useState<Draft | null>(
    opening === undefined ? null : draftFrom(opening),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = useMemo(
    () => costumes.find((c) => c.id === selectedId) ?? null,
    [costumes, selectedId],
  );

  const dirty = useMemo(() => {
    if (selected === null || draft === null) return false;
    return JSON.stringify(draftFrom(selected)) !== JSON.stringify(draft);
  }, [selected, draft]);

  const pick = useCallback((costume: Costume) => {
    setSelectedId(costume.id);
    setDraft(draftFrom(costume));
    setError(null);
  }, []);

  const edit = useCallback((patch: Partial<Draft>) => {
    setDraft((current) => (current === null ? current : { ...current, ...patch }));
  }, []);

  const editConfig = useCallback((patch: Partial<CostumeConfig>) => {
    setDraft((current) => (
      current === null ? current : { ...current, config: { ...current.config, ...patch } }
    ));
  }, []);

  const create = useCallback(async (seed: Partial<Draft> & { name: string }) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/characters/${characterId}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: seed.name,
          variationLabel: seed.variationLabel ?? null,
          sceneId: seed.sceneId ?? null,
          /* Duplicating sends the source costume's config, so this path
             carries a design too whenever the original had one. */
          config: costumeConfigForWrite(seed.config ?? EMPTY_COSTUME_CONFIG),
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        /* The server's own words name request shapes and internal fields;
           what goes on the panel is what the person can act on. */
        console.error('costume create refused', body.error);
        setError(costumeErrorMessage(body.error, 'create'));
        return;
      }
      setCostumes((current) => [...current, body]);
      setSelectedId(body.id);
      setDraft(draftFrom(body));
    } catch (cause) {
      console.error('costume create failed', cause);
      setError(costumeErrorMessage(null, 'create'));
    } finally {
      setBusy(false);
    }
  }, [characterId]);

  const save = useCallback(async () => {
    if (selected === null || draft === null) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/costumes/${selected.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: draft.name,
          variationLabel: draft.variationLabel === '' ? null : draft.variationLabel,
          status: draft.status,
          /* Only when the person changed it. The stored link is a derived key
             (lib/costume-scene.ts), and re-sending one nobody touched could
             refuse a save that only renamed the costume. */
          ...costumeScenePatch(selected.sceneId, draft.sceneId),
          config: costumeConfigForWrite(draft.config),
          /*
           * THE VERSION OF THE ROW THIS DRAFT WAS MADE FROM, not of anything
           * on screen. `selected` comes out of `costumes` keyed by id and is
           * replaced by each save's own response, so this is always the token
           * for the copy the draft diverged from — which is exactly what the
           * server has to compare.
           *
           * The draft deliberately does NOT hold it. A draft is what the
           * person typed; a version is a fact about the stored row, and
           * putting it in the draft would make `dirty` fire when another
           * surface saved something.
           */
          version: selected.version,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        console.error('costume save refused', body.error);
        setError(costumeErrorMessage(body.error, 'save'));
        return;
      }
      setCostumes((current) => current.map((c) => (c.id === body.id ? body : c)));
      setDraft(draftFrom(body));
    } catch (cause) {
      console.error('costume save failed', cause);
      setError(costumeErrorMessage(null, 'save'));
    } finally {
      setBusy(false);
    }
  }, [selected, draft]);

  const remove = useCallback(async () => {
    if (selectedId === null) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/costumes/${selectedId}`, { method: 'DELETE' });
      if (!response.ok && response.status !== 204) {
        setError(costumeErrorMessage(null, 'delete'));
        return;
      }
      const remaining = costumes.filter((c) => c.id !== selectedId);
      setCostumes(remaining);
      const next = remaining[0] ?? null;
      setSelectedId(next?.id ?? null);
      setDraft(next === null ? null : draftFrom(next));
    } catch (cause) {
      console.error('costume delete failed', cause);
      setError(costumeErrorMessage(null, 'delete'));
    } finally {
      setBusy(false);
    }
  }, [selectedId, costumes]);

  return (
    <section className="editor" data-testid="costume-editor">
      <header className="editor__head">
        <div>
          <h2 className="section__title">Costumes</h2>
          <p className="section__detail">
            Looks for {characterName}. A variation is its own entry — duplicate one to start
            from it.
          </p>
        </div>
        <button
          type="button"
          className="button button--primary"
          data-testid="new-costume"
          disabled={busy}
          onClick={() => void create({ name: `Look ${costumes.length + 1}` })}
        >
          + New costume
        </button>
      </header>

      {error !== null ? (
        <div className="editor__error" data-testid="editor-error">{error}</div>
      ) : null}

      {/*
        THE LOOKS RUN ACROSS, NOT DOWN.
        They were a column, which spent a third of the editor's width on a list
        of names and left the specification and its fields sharing the rest. A
        look is picked once and then filled in for a long time, so the list is
        the part that can afford to be a strip. The column it vacated is now
        the reference panel's.
      */}
      {linkRefused ? (
        <p className="editor__empty" data-testid="costume-link-note">
          The link named a costume that is not {characterName}’s. Choose one of theirs below.
        </p>
      ) : null}
      {costumes.length === 0 ? (
        <p className="editor__empty" data-testid="no-costumes">
          No costumes yet. Start one from scratch, or from a preset below.
        </p>
      ) : (
        <nav className="editor__looks" aria-label="Costumes" data-testid="costume-looks">
          {costumes.map((costume) => (
            <button
              key={costume.id}
              type="button"
              className={`editor__item${costume.id === selectedId ? ' is-active' : ''}`}
              onClick={() => pick(costume)}
              data-testid="costume-item"
            >
              <span className="editor__item-name">{costume.name}</span>
              {costume.variationLabel !== null ? (
                <span className="editor__item-variation">{costume.variationLabel}</span>
              ) : null}
              <span className={`editor__item-status is-${costume.status}`}>
                {costume.status}
              </span>
            </button>
          ))}
        </nav>
      )}

      <div className="editor__panes">
        <aside className="editor__list" aria-label="Starting points and references">
          <div className="editor__presets">
            <div className="editor__presets-label">START FROM</div>
            {COSTUME_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="chip"
                disabled={busy}
                data-testid={`preset-${preset.label.toLowerCase()}`}
                onClick={() => void create({
                  name: `${characterName} — ${preset.label}`,
                  variationLabel: preset.variationLabel,
                  config: {
                    ...EMPTY_COSTUME_CONFIG,
                    fabric: { material: preset.fabric, custom: null },
                    components: {
                      ...EMPTY_COSTUME_CONFIG.components,
                      ...preset.components,
                    },
                  },
                })}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* THE PICTURE THE LOOK IS BEING BUILT FROM, in the space under the
              presets. Reads the character's boards; holds nothing of its own.
              See CostumeReferences for why there is no second uploader. */}
          <CostumeReferences characterId={characterId} characterName={characterName} />
        </aside>

        {draft === null ? (
          <div className="editor__blank" data-testid="editor-blank">
            <p>Select a costume, or create one, to start editing.</p>
          </div>
        ) : (
          <>
            <div className="editor__preview" data-testid="costume-preview">
              <div className="preview__eyebrow">SPECIFICATION</div>
              <h3 className="preview__name">{draft.name || 'Untitled look'}</h3>
              {draft.variationLabel !== '' ? (
                <div className="preview__variation">{draft.variationLabel}</div>
              ) : null}

              <div className="preview__colors">
                {COLOR_ROLES.map((role) => {
                  const hex = draft.config.colors[role.key];
                  return (
                    <div key={role.key} className="preview__color">
                      <span
                        className={`preview__chip${hex === null ? ' is-empty' : ''}`}
                        style={hex === null ? undefined : { background: hex }}
                        data-testid={`preview-${role.key}`}
                      />
                      <span className="preview__color-label">{role.label}</span>
                      {/* The hex is shown, not just the colour. A swatch alone
                          cannot be written on a purchase order. */}
                      <span className="preview__color-hex">{hex ?? 'not set'}</span>
                    </div>
                  );
                })}
              </div>

              <dl className="preview__facts">
                <div className="preview__fact">
                  <dt>Fabric</dt>
                  <dd>
                    {draft.config.fabric.material === null ? (
                      <span className="preview__unset">not set</span>
                    ) : draft.config.fabric.material === FABRIC_OTHER ? (
                      draft.config.fabric.custom ?? 'Other'
                    ) : draft.config.fabric.material}
                  </dd>
                </div>
                {COMPONENT_SLOTS.map((slot) => (
                  <div key={slot.key} className="preview__fact">
                    <dt>{slot.label}</dt>
                    <dd>
                      {draft.config.components[slot.key] ?? (
                        <span className="preview__unset">not set</span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>

              {draft.config.accessories.length > 0 ? (
                <div className="preview__accessories">
                  {draft.config.accessories.map((item) => (
                    <span key={item} className="preview__accessory">{item}</span>
                  ))}
                </div>
              ) : null}

              {/*
                * THE DESIGN IS PART OF THE SPECIFICATION.
                *
                * A design saved in the Embroidery Studio was stored on this
                * costume and then appeared nowhere on it, so the costume a
                * supervisor reads gave no sign the work existed. This reads
                * the design off `config.embroidery` — the same row the studio
                * wrote, not a second copy — and says what is on the garment in
                * the studio's own words.
                *
                * IT USED TO SAY ONLY THAT, and the reason has expired twice over.
                * The note here recorded that the artwork could not be drawn
                * because its bytes lived "under a key with no download route",
                * which was true when it was written and stopped being true: the
                * single-costume read mints a presigned `artworkUrl`, which is
                * what lets the studio reopen a saved design at all.
                *
                * So it is drawn in BOTH places, and they are not duplicates.
                * `CostumeDesignPreview` below renders it with the studio's own
                * renderer, here, where a designer is editing the costume. The
                * SHEET is the printable page a supervisor is handed — the whole
                * costume, garments and measurements together. The words are kept
                * beside the picture because they are what a person quotes in a
                * fitting room.
                */}
              {/* THE OUTPUT. Everything this editor and the studio put on the
                  costume, on one printable page — the thing a supervisor is
                  handed. Per costume, by id, never by position. */}
              {selectedId !== null ? (
                <a
                  className="preview__sheet-link"
                  data-testid="preview-sheet-link"
                  href={hrefFor('costume', selectedId, { parent: characterId })}
                >
                  Open the costume sheet →
                </a>
              ) : null}
              {/* NO DESIGN YET: the same door, said as the next step rather
                  than a description of nothing. Exactly one studio link per
                  costume, whichever state it is in. */}
              {draft.config.embroidery === null && selectedId !== null ? (
                <a
                  className="preview__embroidery-link"
                  data-testid="preview-embroidery-link"
                  href={`/embroidery?character=${characterId}&costume=${selectedId}`}
                >
                  Add embroidery in the Embroidery Studio →
                </a>
              ) : null}
              {/* `selectedId` is required, not incidental: the frame reads the
                  costume by id to reach its presigned artwork. */}
              {draft.config.embroidery !== null && selectedId !== null ? (
                <div className="preview__embroidery" data-testid="preview-embroidery">
                  <span className="preview__embroidery-head">EMBROIDERY</span>
                  <CostumeDesignPreview
                    costumeId={selectedId}
                    design={draft.config.embroidery}
                  />
                  <span className="preview__embroidery-body">
                    {describeDesign(draft.config.embroidery)}
                  </span>
                  <a
                    className="preview__embroidery-link"
                    data-testid="preview-embroidery-link"
                    href={`/embroidery?character=${characterId}&costume=${selectedId ?? ''}`}
                  >
                    Open in Embroidery Studio
                  </a>
                </div>
              ) : null}
            </div>

            <div className="editor__controls">
              <label className="field field--wide" htmlFor="costume-name">
                <span className="field__label">Name</span>
                <span className="field__wrap">
                  <input
                    id="costume-name"
                    className="field__input"
                    data-testid="costume-name"
                    value={draft.name}
                    onChange={(e) => edit({ name: e.target.value })}
                  />
                </span>
              </label>

              <label className="field field--wide" htmlFor="costume-variation">
                <span className="field__label">Variation</span>
                <span className="field__wrap">
                  <input
                    id="costume-variation"
                    className="field__input"
                    value={draft.variationLabel}
                    placeholder="Casual, Formal, Act III…"
                    onChange={(e) => edit({ variationLabel: e.target.value })}
                  />
                </span>
              </label>

              <label className="field field--wide" htmlFor="costume-scene">
                <span className="field__label">Scene</span>
                <span className="field__wrap">
                  <select
                    id="costume-scene"
                    className="field__input"
                    data-testid="costume-scene"
                    value={draft.sceneId ?? ''}
                    onChange={(e) => edit({ sceneId: e.target.value === '' ? null : e.target.value })}
                  >
                    {/* A costume with no scene is a legitimate general look,
                        not an unfilled field. */}
                    <option value="">No specific scene</option>
                    {/* Valued on the scene KEY the costume stores, so a saved
                        link is shown as itself (lib/costume-scene.ts). */}
                    {costumeSceneOptions(appearances, selected?.sceneId ?? null).map((o) => (
                      <option key={o.key} value={o.key}>{o.label}</option>
                    ))}
                  </select>
                </span>
              </label>

              <div className="control-group">
                <div className="control-group__label">COLOURS</div>
                {COLOR_ROLES.map((role) => (
                  <div key={role.key} className="swatch-row">
                    <span className="swatch-row__label">{role.label}</span>
                    <div className="swatch-row__swatches">
                      {COLOR_SWATCHES.map((swatch) => (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.name}
                          aria-label={`${role.label}: ${swatch.name}`}
                          aria-pressed={draft.config.colors[role.key] === swatch.hex}
                          className={`swatch${
                            draft.config.colors[role.key] === swatch.hex ? ' is-active' : ''}`}
                          style={{ background: swatch.hex }}
                          onClick={() => editConfig({
                            colors: { ...draft.config.colors, [role.key]: swatch.hex },
                          })}
                        />
                      ))}
                      <input
                        type="color"
                        className="swatch swatch--custom"
                        aria-label={`${role.label}: custom colour`}
                        /* `<input type="color">` takes a literal hex and
                           cannot take var(), so this one genuinely has to be
                           a value rather than a reference — but it does not
                           have to be a SECOND copy of the paper ground. */
                        value={draft.config.colors[role.key] ?? COLOR.ground}
                        onChange={(e) => editConfig({
                          colors: { ...draft.config.colors, [role.key]: e.target.value },
                        })}
                      />
                      <button
                        type="button"
                        className="swatch-row__clear"
                        onClick={() => editConfig({
                          colors: { ...draft.config.colors, [role.key]: null },
                        })}
                      >
                        clear
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="control-group">
                <div className="control-group__label">FABRIC</div>
                <div className="chip-row">
                  {FABRIC_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`chip${
                        draft.config.fabric.material === option ? ' is-active' : ''}`}
                      aria-pressed={draft.config.fabric.material === option}
                      data-testid={`fabric-${option.toLowerCase()}`}
                      onClick={() => editConfig({
                        fabric: {
                          material: draft.config.fabric.material === option ? null : option,
                          custom: option === FABRIC_OTHER ? draft.config.fabric.custom : null,
                        },
                      })}
                    >
                      {option}
                    </button>
                  ))}
                </div>
                {/* Only when "Other" is chosen. A costume department works in
                    fabrics no fixed list anticipates. */}
                {draft.config.fabric.material === FABRIC_OTHER ? (
                  <label className="field field--wide" htmlFor="fabric-custom">
                    <span className="field__label">Which material</span>
                    <span className="field__wrap">
                      <input
                        id="fabric-custom"
                        className="field__input"
                        data-testid="fabric-custom"
                        value={draft.config.fabric.custom ?? ''}
                        placeholder="Khadi, tussar, technical shell…"
                        onChange={(e) => editConfig({
                          fabric: { material: FABRIC_OTHER, custom: e.target.value },
                        })}
                      />
                    </span>
                  </label>
                ) : null}
              </div>

              <div className="control-group">
                <div className="control-group__label">COMPONENTS</div>
                {COMPONENT_SLOTS.map((slot) => (
                  <label key={slot.key} className="field field--wide" htmlFor={`slot-${slot.key}`}>
                    <span className="field__label">{slot.label}</span>
                    <span className="field__wrap">
                      <input
                        id={`slot-${slot.key}`}
                        className="field__input"
                        data-testid={`slot-${slot.key}`}
                        value={draft.config.components[slot.key] ?? ''}
                        placeholder={slot.placeholder}
                        onChange={(e) => editConfig({
                          components: {
                            ...draft.config.components,
                            [slot.key]: e.target.value === '' ? null : e.target.value,
                          },
                        })}
                      />
                    </span>
                  </label>
                ))}
              </div>

              <AccessoryEditor
                accessories={draft.config.accessories}
                onChange={(accessories) => editConfig({ accessories })}
              />

              <div className="control-group">
                <div className="control-group__label">STATUS</div>
                <div className="chip-row">
                  {(['draft', 'approved'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      className={`chip${draft.status === status ? ' is-active' : ''}`}
                      aria-pressed={draft.status === status}
                      onClick={() => edit({ status })}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              <footer className="editor__foot">
                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => void save()}
                  disabled={!dirty || busy || draft.name.trim() === ''}
                  data-testid="save-costume"
                >
                  {busy ? 'Saving…' : 'Save costume'}
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => selected !== null && setDraft(draftFrom(selected))}
                  disabled={!dirty || busy}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  disabled={busy}
                  data-testid="duplicate-costume"
                  onClick={() => void create({
                    name: `${draft.name} (copy)`,
                    variationLabel: draft.variationLabel,
                    sceneId: draft.sceneId,
                    config: draft.config,
                  })}
                >
                  Duplicate
                </button>
                <ConfirmAction
                  label="Delete"
                  confirmLabel="Delete costume"
                  consequence="This deletes the costume and its notes for this character. It cannot be undone."
                  className="button button--danger"
                  onConfirm={() => void remove()}
                  disabled={busy}
                  testid="delete-costume"
                />
                {dirty ? (
                  <span className="measure__status" data-testid="costume-unsaved">
                    Unsaved changes
                  </span>
                ) : null}
              </footer>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function AccessoryEditor({
  accessories, onChange,
}: {
  accessories: string[];
  onChange: (accessories: string[]) => void;
}) {
  const [entry, setEntry] = useState('');

  const add = () => {
    const value = entry.trim();
    // Duplicates are rejected silently rather than accumulating: the list is
    // rendered by value, so two "Belt"s would collide as React keys anyway.
    if (value === '' || accessories.includes(value)) return;
    onChange([...accessories, value]);
    setEntry('');
  };

  return (
    <div className="control-group">
      <div className="control-group__label">ACCESSORIES</div>
      <div className="accessory-row">
        <input
          className="field__input"
          value={entry}
          placeholder="Cap, gloves, pocket watch…"
          data-testid="accessory-input"
          onChange={(e) => setEntry(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button
          type="button"
          className="button button--ghost"
          data-testid="add-accessory"
          onClick={add}
        >
          Add
        </button>
      </div>
      <div className="chip-row">
        {accessories.map((item) => (
          <button
            key={item}
            type="button"
            className="chip chip--removable"
            title="Remove"
            onClick={() => onChange(accessories.filter((a) => a !== item))}
          >
            {item} <span aria-hidden="true">×</span>
          </button>
        ))}
      </div>
    </div>
  );
}
