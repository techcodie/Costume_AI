'use client';

/**
 * ✎ EDIT SCENE — sir's 10 December form, for the heading facts.
 *
 * Inside / outside, location and time of day, corrected as a LOGGED correction
 * (`correct_heading`): the parse keeps what it read, the correction sits beside
 * it, every screen that shows the heading marks it "corrected" with the
 * script's words, and the page's Undo takes it back. Story day is shown, not
 * typed — it has its own three corrections under the heading, and a second way
 * to say the same thing would be two answers to one question.
 *
 * Not here, on purpose: the scene's text, number and cast. They are the
 * script's and the parser's; add and merge on the strip change boundaries.
 *
 * Standalone: it takes the scene's id and key and the values to show, and
 * reports a save through `onSaved`. The page that mounts it owns the log and
 * the reload, as it does for every other edit.
 */
import { useId, useMemo, useState } from 'react';

import {
  INT_EXT_CHOICES, TIME_CHOICES, editScenePayload, initialValues, isUnchanged, placesIn, restorePayload,
  saveHeadingCorrection, scriptValues, validateEditScene,
  type EditField, type EditScenePayload, type EditSceneScript, type EditSceneValues,
} from '../lib/edit-scene';
import type { Scene } from '../lib/api';
import { correctionOf } from '../lib/heading-correction';
import { frameLabel } from '../lib/scene-frame';
import { breakdownKeyOf } from '../lib/scene-keys';

export interface EditSceneFormProps {
  scriptId: string;
  /** The id on screen. The API turns it into the key it stores. */
  sceneId: string;
  /** The scene's derived key (p:/m:/a:) — its identity across a re-parse. */
  sceneKey: string;
  /** How the scene is labelled on this page: "12", "#3". */
  label: string;
  /** What the boxes start with: the scene's heading as shown now. */
  current: EditSceneValues;
  /** What the script says for each, whatever is corrected. */
  script: EditSceneScript;
  /** True when a person has already corrected this heading. Offers "Use the script's heading". */
  corrected: boolean;
  /** The story day this scene falls in, from the page's derivation, or null. */
  storyDay: number | null;
  /** Places already in this script, offered as the location is typed. */
  locations: readonly string[];
  onSaved: (out: unknown, payload: EditScenePayload) => Promise<void> | void;
  onCancel: () => void;
  /** For tests. */
  fetcher?: typeof fetch;
}

const NOT_READ = 'not read from the script';

export function EditSceneForm({
  scriptId, sceneId, sceneKey, label, current, script, corrected, storyDay, locations, onSaved, onCancel, fetcher,
}: EditSceneFormProps): React.ReactElement {
  const id = useId();
  const [values, setValues] = useState<EditSceneValues>(current);
  const [error, setError] = useState<{ field: EditField | null; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fieldId = (field: EditField): string => `${id}-${field}`;
  const errorId = `${id}-error`;
  const invalid = (field: EditField) => (error?.field === field
    ? { 'aria-invalid': true as const, 'aria-describedby': errorId }
    : {});

  const send = async (payload: EditScenePayload): Promise<void> => {
    setBusy(true);
    setError(null);
    const saved = await saveHeadingCorrection(scriptId, payload, fetcher);
    if (!saved.ok) {
      setBusy(false);
      setError({ field: saved.field, message: saved.message });
      return;
    }
    try {
      await onSaved(saved.out, payload);
    } catch (failure) {
      setBusy(false);
      setError({
        field: null,
        message: `Saved — but the page could not reload: ${failure instanceof Error ? failure.message : String(failure)}. Reload to see it.`,
      });
      return;
    }
    setBusy(false);
    onCancel();
  };

  const submit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const refused = validateEditScene(values, script);
    if (refused !== null) { setError(refused); return; }
    if (isUnchanged(values, current)) {
      setError({ field: null, message: 'Nothing has changed. Change a box, or cancel to close.' });
      return;
    }
    void send(editScenePayload(sceneId, values));
  };

  const timeChoices: readonly string[] = values.timeOfDay !== '' && !(TIME_CHOICES as readonly string[]).includes(values.timeOfDay)
    ? [values.timeOfDay, ...TIME_CHOICES]
    : TIME_CHOICES;

  return (
    <form
      className="scene-edit"
      data-testid="edit-scene-form"
      data-scene-key={sceneKey}
      aria-labelledby={`${id}-title`}
      onSubmit={submit}
      noValidate
    >
      <div className="scene-edit__head">
        <div>
          <h3 className="scene-edit__title" id={`${id}-title`}>Edit scene {label}</h3>
          <p className="scene-edit__lede">
            Correct the heading where the script reader got it wrong. The script is not changed: your
            correction is kept beside it, marked <b>corrected</b> wherever this heading shows, and Undo
            takes it back.
          </p>
        </div>
        <div className="scene-edit__actions">
          <button type="button" className="button button--ghost button--sm" data-testid="edit-scene-cancel" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="button button--sm" data-testid="edit-scene-save" disabled={busy}>
            {busy ? 'Saving…' : 'Save scene'}
          </button>
        </div>
      </div>

      {error !== null ? (
        <p className="scene-edit__error" id={errorId} role="alert" data-testid="edit-scene-error">{error.message}</p>
      ) : null}

      <div className="scene-edit__grid">
        <div className="scene-edit__field">
          <label htmlFor={fieldId('intExt')}>Inside / outside</label>
          <select
            id={fieldId('intExt')}
            data-testid="edit-scene-int-ext"
            value={values.intExt}
            disabled={busy}
            onChange={(e) => setValues({ ...values, intExt: e.target.value })}
            {...invalid('intExt')}
          >
            {script.intExt === null ? <option value="">—</option> : null}
            {INT_EXT_CHOICES.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
          </select>
          <small className="scene-edit__script">Script: {script.intExt ?? NOT_READ}</small>
        </div>

        <div className="scene-edit__field scene-edit__field--wide">
          <label htmlFor={fieldId('location')}>Location</label>
          <input
            id={fieldId('location')}
            data-testid="edit-scene-location"
            value={values.location}
            maxLength={200}
            autoComplete="off"
            list={`${id}-places`}
            disabled={busy}
            onChange={(e) => setValues({ ...values, location: e.target.value })}
            {...invalid('location')}
          />
          <datalist id={`${id}-places`}>
            {locations.map((place) => <option key={place} value={place} />)}
          </datalist>
          <small className="scene-edit__script">Script: {script.location ?? NOT_READ}</small>
        </div>

        <div className="scene-edit__field">
          <label htmlFor={fieldId('timeOfDay')}>Time of day</label>
          <select
            id={fieldId('timeOfDay')}
            data-testid="edit-scene-time"
            value={values.timeOfDay}
            disabled={busy}
            onChange={(e) => setValues({ ...values, timeOfDay: e.target.value })}
            {...invalid('timeOfDay')}
          >
            {script.timeOfDay === null ? <option value="">—</option> : null}
            {timeChoices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
          </select>
          <small className="scene-edit__script">Script: {script.timeOfDay ?? NOT_READ}</small>
        </div>

        <div className="scene-edit__field">
          <span className="scene-edit__label">Story day</span>
          <output className="scene-edit__day" data-testid="edit-scene-story-day">
            {storyDay === null ? 'none worked out' : `Day ${storyDay}`}
          </output>
          <small className="scene-edit__script">
            Worked out from the script&apos;s times of day. Say a new day starts here with the story-day
            question under the heading.
          </small>
        </div>
      </div>

      <p className="scene-edit__note">
        The scene&apos;s text, its number and its cast come from the script and are not edited here. To
        change where a scene starts or ends, merge or add scenes on the strip.
      </p>

      {corrected ? (
        <button
          type="button"
          className="button button--ghost button--sm"
          data-testid="edit-scene-restore"
          disabled={busy}
          onClick={() => { void send(restorePayload(sceneId, script)); }}
        >
          Use the script&apos;s heading
        </button>
      ) : null}
    </form>
  );
}

/**
 * THE MOUNT: the "✎ Edit scene" button and, when open, the form for this
 * scene. Everything it needs comes from the scene itself, so the page that
 * places it adds one element and owns only the save's aftermath.
 */
export function EditSceneControl({
  scriptId, scene, scenes, hasSceneNumbers, storyDay, onSaved,
}: {
  scriptId: string;
  scene: Scene;
  /** The breakdown on screen, for the places the location box offers. */
  scenes: readonly Scene[];
  hasSceneNumbers: boolean;
  storyDay: number | null;
  onSaved: (out: unknown, payload: EditScenePayload) => Promise<void> | void;
}): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  const formId = useId();
  const locations = useMemo(() => placesIn(scenes), [scenes]);
  /* An added scene is not in the script and an omitted one has no heading: nothing to correct. */
  if (scene.origin === 'added' || scene.omitted) return null;
  const label = frameLabel(scene, hasSceneNumbers);
  return (
    <div className="scene-edit__bar">
      <button
        type="button"
        className="button button--ghost button--sm"
        data-testid="edit-scene-open"
        aria-expanded={open}
        aria-controls={open ? formId : undefined}
        onClick={() => setOpen((was) => !was)}
      >
        <span aria-hidden="true">✎ </span>Edit scene
      </button>
      {open ? (
        <div id={formId}>
          <EditSceneForm
            key={scene.id}
            scriptId={scriptId}
            sceneId={scene.id}
            sceneKey={breakdownKeyOf(scene)}
            label={label.missing ? '' : label.text}
            current={initialValues(scene)}
            script={scriptValues(scene)}
            corrected={correctionOf(scene) !== null}
            storyDay={storyDay}
            locations={locations}
            onSaved={onSaved}
            onCancel={() => setOpen(false)}
          />
        </div>
      ) : null}
    </div>
  );
}
