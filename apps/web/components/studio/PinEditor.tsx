/**
 * ONE PIN'S EDITOR: Part (the label), Change (the comment) and its type.
 *
 * A DRAFT (a pin just placed) is saved by "Save" and discarded by "Cancel".
 * An EXISTING pin saves as you type, through ONE `useAutosave` instance per
 * editor — and the studio keys this component by the pin's id, so two pins can
 * never share a hook. `use-autosave.ts`'s header explains why that matters: a
 * second edit REPLACES the first pending save, so a shared hook would lose a
 * pin's text to its neighbour's.
 *
 * Fields are local state seeded once, never re-synced from the server while
 * typing — the way a controlled field loses its second character.
 */
'use client';

import { useEffect, useId, useRef, useState } from 'react';

import type { AnnotationType } from '../../lib/api';
import { useAutosave } from '../../lib/use-autosave';
import { TYPE_LABEL, type Tool } from './pins';

export interface PinFields { type: AnnotationType; label: string; comment: string }

export function PinEditor({
  mode, initial, tool, number, onSaveDraft, onCancel, save, onClose, registerFlush, injectedComment,
  extraActions,
}: {
  mode: 'draft' | 'existing';
  initial: PinFields;
  tool: Tool;
  /** The pin's label number, or null for a draft. Display only. */
  number: number | null;
  onSaveDraft: (fields: PinFields) => Promise<string | null>;
  onCancel: () => void;
  /** Existing pins: PATCH these fields; rejects on failure. */
  save: (fields: Partial<PinFields>) => Promise<void>;
  /** Existing pins: the editor is closing; `before` and `after` let the studio record one undo step. */
  onClose: (before: PinFields, after: PinFields) => void;
  registerFlush: (flush: (() => void) | null) => void;
  /** A picker's text, with a nonce so the same text can be applied twice. */
  injectedComment: { text: string; nonce: number } | null;
  extraActions?: React.ReactNode;
}): React.ReactElement {
  const [fields, setFields] = useState<PinFields>(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const autosave = useAutosave<void>();
  const before = useRef(initial);
  const latest = useRef(fields);
  latest.current = fields;
  const partRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();

  useEffect(() => { partRef.current?.focus(); }, []);

  useEffect(() => {
    if (mode !== 'existing') return undefined;
    registerFlush(autosave.flush);
    return () => registerFlush(null);
  }, [mode, autosave.flush, registerFlush]);

  const schedule = (next: PinFields, now = false): void => {
    if (mode !== 'existing') return;
    if (next.label.trim() === '' || next.comment.trim() === '') {
      setProblem('Part and Change are both required.');
      return;
    }
    setProblem(null);
    const task = () => save({ type: next.type, label: next.label.trim(), comment: next.comment.trim() });
    if (now) autosave.triggerNow(task); else autosave.trigger(task);
  };

  const update = (patch: Partial<PinFields>, now = false): void => {
    const next = { ...latest.current, ...patch };
    setFields(next);
    schedule(next, now);
  };

  useEffect(() => {
    if (injectedComment === null) return;
    update({ comment: injectedComment.text }, true);
  }, [injectedComment?.nonce]); // only a NEW pick applies

  const close = (): void => {
    if (mode === 'existing') {
      autosave.flush();
      onClose(before.current, latest.current);
    } else {
      onCancel();
    }
  };

  const saveDraft = async (): Promise<void> => {
    if (fields.label.trim() === '' || fields.comment.trim() === '') {
      setProblem('Part and Change are both required.');
      return;
    }
    setSaving(true);
    const error = await onSaveDraft({ ...fields, label: fields.label.trim(), comment: fields.comment.trim() });
    setSaving(false);
    if (error !== null) setProblem(error);
  };

  const status = mode === 'draft' ? null
    : autosave.state === 'saving' || autosave.state === 'dirty' ? 'Saving…'
      : autosave.state === 'saved' ? 'Saved'
        : autosave.state === 'error' ? 'error' : null;

  return (
    <section className="studio__editor" data-testid="studio-pin-editor" data-mode={mode} aria-labelledby={titleId}>
      <h3 className="studio__editor-title" id={titleId}>
        {mode === 'draft' ? `New ${tool.label.toLowerCase()} pin` : `Pin ${number ?? ''}`}
      </h3>
      {tool.types.length > 1 ? (
        <label className="field">
          <span className="field__label">Type</span>
          <select
            className="field__input"
            data-testid="studio-pin-type"
            value={fields.type}
            onChange={(e) => update({ type: e.target.value as AnnotationType }, true)}
          >
            {tool.types.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </label>
      ) : null}
      <label className="field">
        <span className="field__label">Part</span>
        <input
          ref={partRef}
          className="field__input"
          data-testid="studio-pin-part"
          value={fields.label}
          maxLength={120}
          placeholder="Collar"
          onChange={(e) => update({ label: e.target.value })}
          onBlur={() => autosave.flush()}
        />
      </label>
      <label className="field">
        <span className="field__label">Change</span>
        <textarea
          className="field__input"
          data-testid="studio-pin-change"
          value={fields.comment}
          maxLength={1000}
          placeholder="Change to black and white stripes"
          onChange={(e) => update({ comment: e.target.value })}
          onBlur={() => autosave.flush()}
        />
      </label>
      {problem !== null ? <p className="field__problem" role="alert" data-testid="studio-pin-problem">{problem}</p> : null}
      {status === 'error' ? (
        <p className="studio__save-status is-error" role="alert" data-testid="studio-save-status">
          Couldn&apos;t save -{' '}
          <button type="button" className="button button--ghost" onClick={() => schedule(latest.current, true)}>Retry</button>
        </p>
      ) : status !== null ? (
        <p className="studio__save-status" role="status" data-testid="studio-save-status">{status}</p>
      ) : null}
      <div className="studio__editor-actions">
        {mode === 'draft' ? (
          <>
            <button type="button" className="button" data-testid="studio-pin-save" disabled={saving} onClick={() => void saveDraft()}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="button button--ghost" data-testid="studio-pin-cancel" onClick={onCancel}>Cancel</button>
          </>
        ) : (
          <button type="button" className="button" data-testid="studio-pin-done" onClick={close}>Done</button>
        )}
        {extraActions}
      </div>
    </section>
  );
}
