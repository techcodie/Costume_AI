'use client';

/**
 * LIBRARYGRID — one client component for "a list of things with a name, a few
 * fields and maybe an image", talking to a `library.ts` route on the API.
 *
 * It owns the states every such list must have: loading, a failed read said as
 * a failure (never as empty), an empty state with a line drawing, one sentence
 * on what goes here and the button that adds the first one; a create form from
 * a field spec with the moodboard upload sequence behind any image; delete
 * behind ConfirmAction; who added each item and when; Export CSV of exactly
 * what is on screen.
 *
 * Identity, never position: React keys and `data-item` are the row id.
 *
 * ── A HEAD, A SELECT AND A BADGE, WHEN A SCREEN ASKS (preview36's Closet) ──
 *
 * Three optional props draw preview36's "Personal Closet" screen without
 * changing any other list: `heading` puts a title with the REAL count (the
 * items read, said only once read) and one line above the grid, with the
 * controls on its right; `filter.select` makes the filter a select ("All
 * categories") in place of the chips; `badge` prints one field's label over
 * the picture, and moves who added the item and Delete into a foot under it.
 * Absent, the list draws exactly as before.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';

import { addedBy, downloadCsv } from '../lib/tailors';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { ConfirmAction } from './ConfirmAction';
import { LineArt } from './LineArt';
import { Monogram } from './Monogram';

export interface GridField {
  key: string;
  label: string;
  /** `tags` is typed comma-separated and sent as a list; `url` is an https:// link. */
  kind: 'text' | 'textarea' | 'int' | 'enum' | 'tags' | 'url';
  required?: boolean;
  max?: number;
  options?: readonly { value: string; label: string }[];
}

export interface GridItem {
  id: string;
  createdAt: string | null;
  createdBy: string;
  imageUrl?: string | null;
  [key: string]: unknown;
}

export function LibraryGrid({
  listUrl, itemBase, noun, fields, image = false, layout = 'grid', empty, testid,
  metaKeys, limit, exportName, search = false, filter, linkKey, monogram = false, extraBody, itemAction, startAdding = false,
  heading, badge, addLabel,
}: {
  listUrl: string;
  /** PATCH/DELETE go to `${itemBase}/${id}`. A string, so a server page can render this. */
  itemBase: string;
  /** Singular, for buttons and messages: "piece", "client". */
  noun: string;
  fields: readonly GridField[];
  image?: boolean;
  layout?: 'grid' | 'masonry' | 'list';
  empty: { line: string; lineArt: string };
  testid: string;
  /** Fields joined with " · " for the line under the title. */
  metaKeys?: readonly string[];
  /** Show the first N, with "View all N" to show the rest. */
  limit?: number;
  exportName?: string;
  /** A search box over every text field shown. */
  search?: boolean;
  /**
   * Chips over one field's values, each with its real count; `noneLabel` names the items with no value.
   * With `select`, a select in their place: `all` is its first option, `label` its accessible name, and an
   * option's `icon` is drawn before its label there.
   */
  filter?: {
    key: string; options: readonly { value: string; label: string; icon?: string }[]; noneLabel?: string;
    select?: { all: string; label: string };
  };
  /** A field holding an https link, rendered as "Open ↗" in a new tab. */
  linkKey?: string;
  /** With no image, show the title's Monogram rather than a line drawing. */
  monogram?: boolean;
  /** Constant fields sent with every create (e.g. the production an item belongs to). */
  extraBody?: Record<string, string | number | boolean | null>;
  /** One more action per item, beside Delete (Students: Share to class). Additive; absent renders nothing. */
  itemAction?: (item: GridItem) => React.ReactNode;
  /** Open with the add form showing (a page's own "+ Add …" in its head, Clients'). Additive; the default is closed, as before. */
  startAdding?: boolean;
  /** A title with the real count and one line above the grid, the controls on its right. Absent: the bar, as before. */
  heading?: { title: string; line: string };
  /** One field printed over the picture by its label; who added it and Delete move into a foot. */
  badge?: { key: string; labels: Readonly<Record<string, string>> };
  /** The add button's words; absent, "+ Add <noun>". */
  addLabel?: string;
}): React.ReactElement {
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [items, setItems] = useState<GridItem[]>([]);
  const [adding, setAdding] = useState(startAdding);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<string>('all');
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async (): Promise<void> => {
    try {
      const r = await fetch(listUrl);
      if (!r.ok) { setPhase('failed'); return; }
      const body = await r.json() as { items: GridItem[] };
      setItems(body.items ?? []);
      setPhase('ready');
    } catch {
      setPhase('failed');
    }
  }, [listUrl]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    const payload: Record<string, unknown> = { ...(extraBody ?? {}) };
    for (const f of fields) {
      // An untouched select still shows its first option; that is what gets saved.
      const raw = (draft[f.key] ?? (f.kind === 'enum' ? f.options?.[0]?.value ?? '' : '')).trim();
      if (f.required === true && raw === '') { setError(`${f.label} is required.`); return; }
      if (raw === '') continue;
      if (f.kind === 'int') {
        const n = Number(raw);
        if (!Number.isInteger(n)) { setError(`${f.label} must be a whole number.`); return; }
        payload[f.key] = n;
      } else if (f.kind === 'tags') {
        payload[f.key] = raw.split(',').map((t) => t.trim()).filter((t) => t !== '');
      } else {
        payload[f.key] = raw;
      }
    }
    setBusy(true);
    try {
      if (image && file !== null) {
        const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
        if ('error' in up) { setError(up.error); return; }
        payload['sha256'] = up.sha256;
        payload['mediaType'] = up.mediaType;
      }
      const r = await fetch(listUrl, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: string };
        setError(body.error ?? `The ${noun} was not saved (${r.status}).`);
        return;
      }
      setDraft({});
      setFile(null);
      setAdding(false);
      await load();
    } catch {
      setError('The request could not be sent. Nothing was saved — check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string): Promise<void> => {
    const r = await fetch(`${itemBase}/${id}`, { method: 'DELETE' });
    if (r.ok) await load();
    else setError(`The ${noun} was not deleted (${r.status}). Reload and try again.`);
  };

  const counts = useMemo(() => {
    if (filter === undefined) return {} as Record<string, number>;
    const out: Record<string, number> = { all: items.length, none: items.filter((i) => i[filter.key] === null || i[filter.key] === undefined).length };
    for (const o of filter.options) out[o.value] = items.filter((i) => i[filter.key] === o.value).length;
    return out;
  }, [items, filter]);
  const matching = items.filter((it) => {
    if (filter !== undefined && chip !== 'all') {
      const v = it[filter.key];
      if (chip === 'none' ? v !== null && v !== undefined : v !== chip) return false;
    }
    if (query.trim() === '') return true;
    const q = query.trim().toLowerCase();
    return fields.some((f) => {
      const v = it[f.key];
      return (Array.isArray(v) ? v.join(' ') : String(v ?? '')).toLowerCase().includes(q);
    });
  });
  const shown = limit === undefined || showAll ? matching : matching.slice(0, limit);
  const titleKey = fields[0]?.key ?? 'title';

  const exportCsv = (): void => downloadCsv(exportName ?? `${noun}s.csv`,
    [...fields.map((f) => f.label), 'Added by', 'Added on'],
    shown.map((it) => [...fields.map((f) => {
      const v = it[f.key];
      return Array.isArray(v) ? v.join('; ') : (v as string | number | null) ?? null;
    }), it.createdBy, it.createdAt]));

  const searchBox = search ? (
    <input type="search" className="phx__input libgrid__search" placeholder={`Search ${noun}s…`} value={query}
      aria-label={`Search ${noun}s`} data-testid={`${testid}-search`} onChange={(e) => setQuery(e.target.value)} />
  ) : null;
  const exportButton = phase === 'ready' && items.length > 0 && exportName !== undefined ? (
    <button type="button" className="button button--ghost button--sm" onClick={exportCsv} data-testid={`${testid}-export`}>
      Export CSV
    </button>
  ) : null;
  const addButton = (
    <button
      type="button" className={heading === undefined ? 'button button--sm' : 'button button--primary button--sm'}
      data-testid={`${testid}-add`} disabled={!hydrated}
      onClick={() => { setAdding((v) => !v); setError(null); }}
    >
      {adding ? 'Close' : addLabel ?? `+ Add ${noun}`}
    </button>
  );
  /* The filter as preview36's select: every option, whatever its count, as the design lists them. */
  const filterSelect = filter?.select === undefined ? null : (
    <select className="phx__input libgrid__filter" aria-label={filter.select.label} value={chip}
      data-testid={`${testid}-filter`} onChange={(e) => setChip(e.target.value)}>
      <option value="all">{filter.select.all}</option>
      {filter.options.map((o) => <option key={o.value} value={o.value}>{o.icon === undefined ? o.label : `${o.icon} ${o.label}`}</option>)}
      {filter.noneLabel === undefined || ((counts['none'] ?? 0) === 0 && chip !== 'none') ? null : <option value="none">{filter.noneLabel}</option>}
    </select>
  );

  return (
    <div className={`libgrid libgrid--${layout}${heading === undefined ? '' : ' libgrid--headed'}`} data-testid={testid} data-hydrated={hydrated ? 'true' : 'false'}>
      {heading === undefined ? (
        <div className="libgrid__bar">
          {searchBox}
          {filterSelect}
          {exportButton}
          {addButton}
        </div>
      ) : (
        <div className="libgrid__head">
          <div className="libgrid__head-text">
            <h3 className="libgrid__heading">
              {heading.title}
              {phase === 'ready' ? (
                <span className="libgrid__count" data-testid={`${testid}-count`}>{items.length} {items.length === 1 ? noun : `${noun}s`}</span>
              ) : null}
            </h3>
            <p className="libgrid__line">{heading.line}</p>
          </div>
          <div className="libgrid__controls">
            {searchBox}
            {filterSelect}
            {exportButton}
            {addButton}
          </div>
        </div>
      )}

      {filter === undefined || filter.select !== undefined || phase !== 'ready' || items.length === 0 ? null : (
        <div className="tlib__chips" role="group" aria-label="Filter">
          <button type="button" className="tlib__chip" aria-pressed={chip === 'all'} data-testid={`${testid}-chip-all`} onClick={() => setChip('all')}>
            All <span className="tlib__chip-count">{counts['all']}</span>
          </button>
          {filter.options.filter((o) => (counts[o.value] ?? 0) > 0 || chip === o.value).map((o) => (
            <button key={o.value} type="button" className="tlib__chip" aria-pressed={chip === o.value}
              data-testid={`${testid}-chip-${o.value}`} onClick={() => setChip(o.value)}>
              {o.label} <span className="tlib__chip-count">{counts[o.value] ?? 0}</span>
            </button>
          ))}
          {filter.noneLabel === undefined || (counts['none'] ?? 0) === 0 ? null : (
            <button type="button" className="tlib__chip" aria-pressed={chip === 'none'} data-testid={`${testid}-chip-none`} onClick={() => setChip('none')}>
              {filter.noneLabel} <span className="tlib__chip-count">{counts['none']}</span>
            </button>
          )}
        </div>
      )}
      {adding ? (
        <form className="libgrid__form" onSubmit={(e) => { void submit(e); }} data-testid={`${testid}-form`}>
          {fields.map((f) => (
            <label key={f.key} className="libgrid__field">
              <span className="phx__label">{f.label}{f.required === true ? '' : ' (optional)'}</span>
              {f.kind === 'textarea' ? (
                <textarea className="phx__input" rows={3} maxLength={f.max} value={draft[f.key] ?? ''}
                  data-testid={`${testid}-field-${f.key}`}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
              ) : f.kind === 'enum' ? (
                <select className="pid__select" value={draft[f.key] ?? f.options?.[0]?.value ?? ''}
                  data-testid={`${testid}-field-${f.key}`}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}>
                  {(f.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <input className="phx__input" inputMode={f.kind === 'int' ? 'numeric' : undefined} maxLength={f.max}
                  value={draft[f.key] ?? ''} data-testid={`${testid}-field-${f.key}`}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
              )}
            </label>
          ))}
          {image ? (
            <label className="libgrid__field">
              <span className="phx__label">Image (optional) — PNG, JPEG, WEBP or GIF</span>
              <input type="file" accept={IMAGE_TYPES.join(',')} disabled={!hydrated}
                data-testid={`${testid}-file`} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          ) : null}
          <button type="submit" className="button button--sm" disabled={busy} data-testid={`${testid}-save`}>
            {busy ? 'Saving…' : `Save ${noun}`}
          </button>
        </form>
      ) : null}

      {error === null ? null : <p className="libgrid__error" role="alert" data-testid={`${testid}-error`}>{error}</p>}
      {phase === 'loading' ? <p className="libgrid__state">Reading…</p> : null}
      {phase === 'failed' ? (
        <p className="libgrid__error" role="alert" data-testid={`${testid}-failed`}>
          This list could not be read. That is a failed request, not an empty list — reload to try again.
        </p>
      ) : null}
      {phase === 'ready' && items.length === 0 ? (
        <div className="libgrid__empty" data-testid={`${testid}-empty`}>
          <LineArt name={empty.lineArt} />
          <p>{empty.line}</p>
        </div>
      ) : null}

      <ul className="libgrid__items">
        {shown.map((it) => {
          const title = String(it[titleKey] ?? '');
          const parts = (metaKeys ?? []).map((k) => (Array.isArray(it[k]) ? (it[k] as string[]).join(', ') : it[k]))
            .filter((v) => v !== null && v !== undefined && v !== '');
          const line = parts.length === 0 ? null : parts.join(' · ');
          const badgeValue = badge === undefined ? undefined : it[badge.key];
          const badgeLabel = badge === undefined || typeof badgeValue !== 'string' ? null : badge.labels[badgeValue] ?? null;
          const actions = (
            <>
              {itemAction === undefined ? null : itemAction(it)}
              <ConfirmAction
                label="Delete" confirmLabel={`Delete ${noun}`}
                consequence={`This removes “${title}”. It cannot be undone.`}
                onConfirm={() => { void remove(it.id); }}
                testid={`${testid}-delete-${it.id}`}
                className="button button--ghost button--small"
              />
            </>
          );
          return (
            <li key={it.id} className="libgrid__item" data-testid={`${testid}-item`} data-item={it.id}>
              {image ? (
                <div className="libgrid__image">
                  {typeof it.imageUrl === 'string'
                    ? <img src={it.imageUrl} alt={title} />
                    : monogram ? <Monogram name={title} size="fill" /> : <LineArt name={empty.lineArt} label={title} />}
                  {badgeLabel === null ? null : <span className="libgrid__badge" data-testid={`${testid}-badge`}>{badgeLabel}</span>}
                </div>
              ) : monogram ? <Monogram name={title} size="md" /> : null}
              <div className="libgrid__text">
                <b className="libgrid__title">{title}</b>
                {line === null ? null : <span className="libgrid__meta">{line}</span>}
                {linkKey !== undefined && typeof it[linkKey] === 'string' ? (
                  <a className="libgrid__link" href={it[linkKey] as string} target="_blank" rel="noopener noreferrer"
                    data-testid={`${testid}-open-${it.id}`}>Open ↗</a>
                ) : null}
                {badge === undefined ? <span className="libgrid__who">{addedBy(it.createdBy, it.createdAt)}</span> : null}
              </div>
              {badge === undefined ? actions : (
                /* preview36's dashed foot under the words: who added the piece, and its one action. */
                <div className="libgrid__foot">
                  <span className="libgrid__who">{addedBy(it.createdBy, it.createdAt)}</span>
                  {actions}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {limit !== undefined && items.length > limit ? (
        <button type="button" className="button button--ghost button--sm libgrid__all" onClick={() => setShowAll((v) => !v)}
          data-testid={`${testid}-all`}>
          {showAll ? 'Show fewer' : `View all ${items.length} ${noun}s →`}
        </button>
      ) : null}
    </div>
  );
}
