'use client';

/**
 * Designer Home's Create section (design 6844–7193): Made to Measure, the
 * Measurements Library, Design & Styling, and the Tech Pack Creator.
 *
 * ── PEOPLE ARE THREE KINDS, NAMED BY IDENTITY ──
 *
 * A character of this production, an actor, or a personal client — each
 * addressed as `<kind>:<id>`, never by position in a list. A personal client
 * has measurements only through an actor record they are linked to; the
 * screen says so and offers the link rather than inventing a fourth store.
 *
 * ── THE STYLING PREVIEW IS 2D AND SAYS SO ──
 *
 * An image laid over a flat garment shape at an opacity, or a print tiled
 * inside it. That is what it is; the page says "2D preview — not a 3D render".
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { PRODUCT_TYPE_LABEL, WEARABLE_TYPES, merchGarmentDataUrl, type MerchProductType, type WearableType } from '../lib/merch-garments';
import { BODY_KIND_READING, BUILD_KIND, drawBody, type DrawnView, type FigureBuild } from '../lib/body-figure';
import { boxStyle, garmentBox, sideBox } from '../lib/tryon';
import { addedBy } from '../lib/tailors';
import { arrange, moveBy, moveOnto } from '../lib/pin-order';
import { MEASUREMENT_FIELDS, fromInput, toDisplay, unitLabel, type MeasurementUnit } from '../lib/units';
import { COLOR } from '../lib/tokens';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { BodyFigure } from './body/BodyFigure';
import { ConfirmAction } from './ConfirmAction';
import { FluentIcon } from './FluentIcon';
import { Monogram } from './Monogram';
import { SectionHead } from './SectionHead';
import { TOAST_EVENT } from './Toast';
import { hrefFor } from '../lib/entities';

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
const errorOf = async (r: Response, fallback: string): Promise<string> =>
  ((await r.json().catch(() => ({}))) as { error?: string }).error ?? fallback;
const day = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

async function getJson<T>(url: string): Promise<T | null> {
  const r = await fetch(url).catch(() => null);
  return r === null || !r.ok ? null : (await r.json()) as T;
}

/* ── people ─────────────────────────────────────────────────────────────── */

type Kind = 'character' | 'performer' | 'client';
interface PersonRow { key: string; kind: Kind; id: string; name: string; performerId: string | null }

function usePeople(): { people: PersonRow[] | null; failed: boolean; reload: () => Promise<void> } {
  const [people, setPeople] = useState<PersonRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const [c, p, k] = await Promise.all([
      getJson<{ characters?: { id: string; canonicalName: string }[] }>('/api/characters'),
      getJson<{ performers?: { id: string; name: string }[] }>('/api/performers'),
      getJson<{ items?: { id: string; name: string; performerId: string | null }[] }>('/api/personal-clients'),
    ]);
    if (c === null || p === null || k === null) { setFailed(true); return; }
    setPeople([
      ...(c.characters ?? []).map((x) => ({ key: `character:${x.id}`, kind: 'character' as const, id: x.id, name: x.canonicalName, performerId: null })),
      ...(p.performers ?? []).map((x) => ({ key: `performer:${x.id}`, kind: 'performer' as const, id: x.id, name: x.name, performerId: null })),
      ...(k.items ?? []).map((x) => ({ key: `client:${x.id}`, kind: 'client' as const, id: x.id, name: x.name, performerId: x.performerId })),
    ]);
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { people, failed, reload };
}

const GROUPS: readonly [Kind, string][] = [['character', 'Characters in this production'], ['performer', 'Actors'], ['client', 'Personal clients']];

function PeopleList({ people, selected, onSelect, testid, afterClients = null }: {
  people: PersonRow[]; selected: string | null; onSelect: (key: string) => void; testid: string;
  /** Under the personal clients — Made to measure's "+ Add client" (preview36 8470). */
  afterClients?: React.ReactNode;
}): React.ReactElement {
  return (
    <nav className="dcreate__people" aria-label="People" data-testid={`${testid}-people`}>
      {GROUPS.map(([kind, label]) => {
        const rows = people.filter((p) => p.kind === kind);
        return (
          <div key={kind} className="dcreate__group">
            <p className="dhome__label">{label} <span className="tlib__chip-count">{rows.length}</span></p>
            {rows.length === 0 ? <p className="tprof__muted">None yet.</p> : rows.map((p) => (
              <button key={p.key} type="button" className={`dcreate__person${selected === p.key ? ' is-current' : ''}`}
                aria-pressed={selected === p.key} data-testid={`${testid}-person`} data-person={p.key} onClick={() => onSelect(p.key)}>
                <Monogram name={p.name} size="sm" /> <span>{p.name}</span>
              </button>
            ))}
            {kind === 'client' ? afterClients : null}
          </div>
        );
      })}
    </nav>
  );
}

/**
 * "+ Add client" on the Made to measure board (preview36 8470). A personal
 * client is the Clients page's own record (`/api/personal-clients`); this is
 * the shortest way to one — a name — and the new client is opened at once.
 * Everything else about them is edited on Clients.
 */
function AddClient({ onAdded }: { onAdded: (id: string) => Promise<void> }): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (name.trim() === '') { setError('Give the client a name.'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/personal-clients', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: name.trim() }),
      });
      if (!r.ok) { setError(await errorOf(r, 'Not added.')); return; }
      const item = ((await r.json()) as { item: { id: string } }).item;
      setName(''); setError(null); setOpen(false); toast('Client added');
      await onAdded(item.id);
    } finally { setBusy(false); }
  };
  if (!open) {
    return (
      <button type="button" className="button button--primary button--sm dstudio-addclient" data-testid="m2m-add-client" onClick={() => setOpen(true)}>
        + Add client
      </button>
    );
  }
  return (
    <form className="dstudio-addclient__form" data-testid="m2m-add-client-form" onSubmit={(e) => { void add(e); }}>
      <input className="phx__input" value={name} maxLength={120} aria-label="Client name" placeholder="Client name"
        data-testid="m2m-add-client-name" onChange={(e) => setName(e.target.value)} />
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      <div className="tlib__actions">
        <button type="submit" className="button button--primary button--sm" disabled={busy} data-testid="m2m-add-client-save">Add</button>
        <button type="button" className="button button--ghost button--sm" onClick={() => { setOpen(false); setError(null); }}>Cancel</button>
      </div>
    </form>
  );
}

/** Whose measurement sheet a person reads: their own, or (a client) the linked actor's. */
function sheetQuery(p: PersonRow): string | null {
  if (p.kind === 'character') return `character=${p.id}`;
  if (p.kind === 'performer') return `performer=${p.id}`;
  return p.performerId === null ? null : `performer=${p.performerId}`;
}

interface Sheet {
  kind: 'character' | 'performer'; id: string; name: string; context: string;
  measurements: (Record<string, number | string | null> & { updatedAt: string; preferredUnit: MeasurementUnit }) | null;
}

function useSheet(person: PersonRow | null): { sheet: Sheet | null | undefined; reload: () => Promise<void> } {
  const [sheet, setSheet] = useState<Sheet | null | undefined>(undefined);
  const q = person === null ? null : sheetQuery(person);
  const reload = useCallback(async () => {
    if (q === null) { setSheet(null); return; }
    setSheet(undefined);
    const b = await getJson<{ sheet: Sheet }>(`/api/measurement-sheet?${q}`);
    setSheet(b?.sheet ?? null);
  }, [q]);
  useEffect(() => { void reload(); }, [reload]);
  return { sheet, reload };
}

/* ── reference images ───────────────────────────────────────────────────── */

interface RefItem { id: string; title: string; imageUrl: string | null; createdAt: string; createdBy: string }
interface BoardImage { id: string; url: string | null; contentHash: string; mediaType: string; available: boolean }
interface Board { id: string; name: string; characterId: string | null; subjectKind: string; images: BoardImage[]; imagesTotal: number }

/** One pinned reference, whichever kind of person it belongs to. */
interface Pin { id: string; url: string | null; title: string; caption: string; removable: boolean }

/**
 * PINNED REFERENCES, ARRANGED (preview36 8441–8485: "Pinned references for
 * … — drag to reorder").
 *
 * An actor's or a client's pins are the reference images saved here, so they
 * can be removed here. A character's pins are its moodboard images (0106), so
 * they are arranged here and removed on Mood board, where they live.
 *
 * The order is saved as the pins' IDS (0135; `lib/pin-order.ts`): a drag names
 * the pin dropped and the pin it landed on, and "Earlier" / "Later" — the same
 * move from the keyboard — name the pin they move. A saved order that could
 * not be read is not an empty one, so arranging waits for a reload rather than
 * writing over it.
 */
function References({ person }: { person: PersonRow }): React.ReactElement {
  const [refs, setRefs] = useState<RefItem[] | null>(null);
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [order, setOrder] = useState<string[] | 'unread' | null>(null);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  /* The dragged pin, read by the drop: a ref, so it is current within one gesture. */
  const draggingRef = useRef<string | null>(null);
  const base = person.kind === 'performer' ? `/api/actor-refs/${person.id}/references` : person.kind === 'client' ? `/api/personal-clients/${person.id}/references` : null;
  const orderUrl = `/api/made-to-measure/${person.kind}/${person.id}/order`;

  const load = useCallback(async () => {
    const saved = getJson<{ order: string[] }>(orderUrl).then((o) => o?.order ?? 'unread' as const);
    if (base === null) {
      const [b, o] = await Promise.all([getJson<{ moodboards: Board[] }>('/api/moodboards'), saved]);
      setBoards((b?.moodboards ?? []).filter((x) => x.characterId === person.id));
      setOrder(o);
      return;
    }
    const [b, o] = await Promise.all([getJson<{ items: RefItem[] }>(base), saved]);
    setRefs(b?.items ?? []);
    setOrder(o);
  }, [base, person.id, orderUrl]);
  useEffect(() => { setRefs(null); setBoards(null); setOrder(null); void load(); }, [load]);

  const add = async (file: File): Promise<void> => {
    if (base === null) return;
    if (title.trim() === '') { setError('Give the reference a title first.'); return; }
    setBusy(true);
    try {
      const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
      if ('error' in up) { setError(up.error); return; }
      const r = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: title.trim(), ...up }) });
      if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
      setTitle(''); setError(null); toast('Reference added');
      await load();
    } finally { setBusy(false); }
  };

  const pins: Pin[] | null = base === null
    ? (boards === null ? null : boards.flatMap((b) => b.images.filter((i) => i.available && i.url !== null)
      .map((i) => ({ id: i.id, url: i.url, title: b.name, caption: `From ${b.name}`, removable: false }))))
    : (refs === null ? null : refs.map((r) => ({ id: r.id, url: r.imageUrl, title: r.title, caption: addedBy(r.createdBy, r.createdAt), removable: true })));
  const shown = pins === null || order === null ? null : arrange(pins, order === 'unread' ? [] : order);
  const ids = (shown ?? []).map((p) => p.id);
  const canArrange = order !== null && order !== 'unread' && !busy;

  /**
   * Save the whole arrangement, as ids, shown at once. Saves go ONE AT A TIME,
   * in the order they were made: each carries the whole arrangement, so two in
   * flight could land in the wrong order and keep the older one. A refused
   * save re-reads what the server holds rather than guessing what to put back.
   */
  const saving = useRef<Promise<void>>(Promise.resolve());
  const arrangeAs = (next: string[]): void => {
    if (!canArrange || next.join(' ') === ids.join(' ')) return;
    setOrder(next);
    saving.current = saving.current.then(async () => {
      const r = await fetch(orderUrl, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pinIds: next }) });
      if (r.ok) { setError(null); return; }
      setError(await errorOf(r, 'The order was not saved.'));
      await load();
    }).catch(async () => {
      setError('The order was not saved.');
      await load();
    });
  };
  const remove = async (id: string): Promise<void> => {
    const r = await fetch(`/api/library-items/${id}`, { method: 'DELETE' });
    if (!r.ok) { setError(await errorOf(r, 'Not removed.')); return; }
    toast('Pin removed');
    await load();
  };

  return (
    <section className="tprof__panel" data-testid="references">
      <h3 className="tprof__panel-title">Pinned references for {person.name}</h3>
      <p className="tprof__muted">
        {base === null ? <>From this character&rsquo;s moodboards — drag to reorder.</> : 'Drag to reorder.'}
      </p>
      {base === null ? null : (
        <div className="tlib__form-row">
          <input className="phx__input" placeholder="Title, e.g. Front, relaxed" value={title} maxLength={120} aria-label="Reference title"
            data-testid="references-title" onChange={(e) => setTitle(e.target.value)} />
          <label className="button button--ghost button--sm">
            + Add pin
            <input type="file" accept={IMAGE_TYPES.join(',')} className="visually-hidden" disabled={busy} data-testid="references-file"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void add(f); }} />
          </label>
        </div>
      )}
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      {order === 'unread' ? <p className="tlib__error" role="alert" data-testid="pins-order-unread">The saved order could not be read — reload to arrange these pins.</p> : null}
      {shown === null ? <p className="tprof__muted" aria-busy="true">Loading…</p>
        : shown.length === 0 ? (
          base === null
            ? <p className="tlib__empty" data-testid="references-empty">No moodboard images for this character yet. <Link href="/moodboards">Open Moodboards</Link></p>
            : <p className="tlib__empty" data-testid="references-empty">No reference images yet.</p>
        ) : (
          <ul className="dcreate__refs dstudio-pins" data-testid="pins" data-order={ids.join(' ')}>
            {shown.map((p) => (
              <li
                key={p.id}
                className={`dstudio-pin${dragging === p.id ? ' is-dragging' : ''}`}
                data-testid="reference"
                data-pin={p.id}
                draggable={canArrange}
                onDragStart={(e) => { draggingRef.current = p.id; setDragging(p.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); }}
                onDragEnd={() => { draggingRef.current = null; setDragging(null); }}
                onDragOver={(e) => { if (draggingRef.current !== null) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }}
                onDrop={(e) => {
                  const moved = draggingRef.current;
                  draggingRef.current = null; setDragging(null);
                  if (moved === null) return;
                  e.preventDefault();
                  arrangeAs(moveOnto(ids, moved, p.id));
                }}
              >
                {p.url === null ? <Monogram name={p.title} /> : <img src={p.url} alt={p.caption} draggable={false} />}
                <span className="tprof__muted" id={`pin-${p.id}`}>{p.removable ? `${p.title} · ${p.caption}` : p.caption}</span>
                <div className="dstudio-pin__actions">
                  <button type="button" className="button button--ghost button--sm" aria-describedby={`pin-${p.id}`}
                    disabled={!canArrange || ids[0] === p.id} data-testid={`pin-earlier-${p.id}`}
                    onClick={() => arrangeAs(moveBy(ids, p.id, -1))}>Earlier</button>
                  <button type="button" className="button button--ghost button--sm" aria-describedby={`pin-${p.id}`}
                    disabled={!canArrange || ids[ids.length - 1] === p.id} data-testid={`pin-later-${p.id}`}
                    onClick={() => arrangeAs(moveBy(ids, p.id, 1))}>Later</button>
                  {p.removable ? (
                    <ConfirmAction label="Remove" confirmLabel="Remove pin" consequence="This reference image is deleted."
                      testid={`pin-remove-${p.id}`} className="button button--ghost button--sm" onConfirm={() => { void remove(p.id); }} />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

/* ── the measurement grid ───────────────────────────────────────────────── */

function MeasurementCard({ sheet }: { sheet: Sheet }): React.ReactElement {
  const m = sheet.measurements;
  if (m === null) return <p className="tlib__empty" data-testid="sheet-empty">Never measured.</p>;
  const unit = m.preferredUnit;
  return (
    <dl className="dcreate__grid" data-testid="sheet-values">
      {MEASUREMENT_FIELDS.map((f) => {
        const v = m[f.key] as number | null;
        return (
          <div key={f.key} data-field={f.key}>
            <dt>{f.label}</dt>
            <dd>{v === null ? <span className="tprof__muted">—</span> : `${toDisplay(v, unit, f.kind)} ${unitLabel(f.kind, unit)}`}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function MadeToMeasure(): React.ReactElement {
  const { people, failed, reload } = usePeople();
  const [selected, setSelected] = useState<string | null>(null);
  const person = people?.find((p) => p.key === selected) ?? null;
  const { sheet } = useSheet(person);
  if (failed) return <p className="tlib__error" role="alert">Could not load people. Reload to try again.</p>;
  if (people === null) return <p className="tprof__muted" aria-busy="true">Loading…</p>;
  /* preview36's board (`dw-m2m`): one panel — its title and line, the Clients card on the left, the pinned references on the right. */
  return (
    <section className="dstudio-m2m" data-testid="m2m">
      <SectionHead title="Made to Measure Board" testid="m2m-head"
        line="Pin measurement references, inspirations, and silhouettes for each client." />
      <div className="dcreate__split">
        <div className="dstudio-m2m__clients">
          <h3 className="dstudio-m2m__title">Clients</h3>
          <PeopleList people={people} selected={selected} onSelect={setSelected} testid="m2m"
            afterClients={<AddClient onAdded={async (id) => { await reload(); setSelected(`client:${id}`); }} />} />
        </div>
        <div className="dhome__stack">
          {person === null ? <p className="tlib__empty" data-testid="m2m-pick">Pick a client to see their pinned references and measurements.</p> : (
            <>
              <References person={person} />
              <section className="tprof__panel" data-testid="m2m-sheet">
                <h3 className="tprof__panel-title">{person.name} — measurements</h3>
                {person.kind === 'client' && person.performerId === null
                  ? <p className="tprof__muted" data-testid="m2m-unlinked">A personal client keeps measurements through an actor record. Link one on the <Link href="/designer/measurements">Measurements Library</Link>.</p>
                  : sheet === undefined ? <p className="tprof__muted" aria-busy="true">Loading…</p>
                    : sheet === null ? <p className="tlib__error">Could not read this sheet.</p> : <MeasurementCard sheet={sheet} />}
              </section>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/* ── Measurements Library ───────────────────────────────────────────────── */

export function MeasurementsLibrary(): React.ReactElement {
  const { people, failed, reload: reloadPeople } = usePeople();
  const [selected, setSelected] = useState<string | null>(null);
  const person = people?.find((p) => p.key === selected) ?? null;
  const { sheet, reload } = useSheet(person);
  const [unit, setUnit] = useState<MeasurementUnit>('cm');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [vendor, setVendor] = useState('');
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [performers, setPerformers] = useState<{ id: string; name: string }[]>([]);
  const [link, setLink] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  useEffect(() => {
    void getJson<{ vendors?: { id: string; name: string; retiredAt: string | null }[] }>('/api/vendors').then((b) => setVendors((b?.vendors ?? []).filter((v) => v.retiredAt === null)));
    void getJson<{ categories?: { id: string; name: string }[] }>('/api/measurement-categories').then((b) => setCategories(b?.categories ?? []));
  }, []);
  useEffect(() => { setPerformers((people ?? []).filter((p) => p.kind === 'performer').map((p) => ({ id: p.id, name: p.name }))); }, [people]);

  // The draft follows the sheet that loaded, in the unit it was saved in.
  useEffect(() => {
    if (sheet === undefined) return;
    const m = sheet?.measurements ?? null;
    const u = m?.preferredUnit ?? 'cm';
    setUnit(u);
    const d: Record<string, string> = {};
    for (const f of MEASUREMENT_FIELDS) d[f.key] = m === null ? '' : toDisplay((m[f.key] as number | null) ?? null, u, f.kind);
    setDraft(d);
  }, [sheet]);

  const target = sheet === null || sheet === undefined ? null : sheet;
  const save = async (): Promise<void> => {
    if (target === null) return;
    const body: Record<string, unknown> = { preferredUnit: unit };
    for (const f of MEASUREMENT_FIELDS) {
      const raw = draft[f.key] ?? '';
      const value = raw.trim() === '' ? null : fromInput(raw, unit, f.kind);
      // A typed value that is not a number is refused, never saved as blank.
      if (raw.trim() !== '' && value === null) { setError(`${f.label} is not a number.`); return; }
      body[f.key] = value;
    }
    const m = target.measurements;
    for (const k of ['bodyType', 'shoeSize', 'notes']) body[k] = m?.[k] ?? null;
    const url = target.kind === 'character' ? `/api/characters/${target.id}/measurements` : `/api/performers/${target.id}/measurements`;
    const r = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setError(null); toast('Measurements saved');
    await reload();
  };
  const share = async (): Promise<void> => {
    if (target === null || vendor === '') return;
    const r = await fetch(`/api/tailors/${vendor}/documents/measurement-sheet`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ [target.kind]: target.id }),
    });
    if (!r.ok) { setError(await errorOf(r, 'Not shared.')); return; }
    const name = vendors.find((v) => v.id === vendor)?.name ?? 'the workshop';
    toast(((await r.json()) as { alreadyShared: boolean }).alreadyShared ? `Already on ${name}’s Measurement Guide` : `Shared with ${name}`);
  };
  const linkClient = async (): Promise<void> => {
    if (person === null || link === '') return;
    const r = await fetch(`/api/personal-clients/${person.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ performerId: link }) });
    if (!r.ok) { setError(await errorOf(r, 'Not linked.')); return; }
    toast('Linked'); await reloadPeople();
  };

  if (failed) return <p className="tlib__error" role="alert">Could not load people. Reload to try again.</p>;
  if (people === null) return <p className="tprof__muted" aria-busy="true">Loading…</p>;
  return (
    <div className="dcreate__split" data-testid="mlib" data-hydrated={hydrated ? 'true' : 'false'}>
      {/* preview36's "Measurement Profiles" card (`dw-mlib`): its navy head over the people. */}
      <div className="dstudio-mlib__profiles">
        <h3 className="dstudio-mlib__head">Measurement Profiles</h3>
        <PeopleList people={people} selected={selected} onSelect={(k) => { setSelected(k); setError(null); }} testid="mlib" />
      </div>
      <div className="dhome__stack">
        {categories.length === 0 ? null : (
          <div className="tlib__chips" aria-label="Spec categories" data-testid="mlib-categories">
            {categories.map((c) => <Link key={c.id} className="tlib__chip" href="/measurements/specs">{c.name}</Link>)}
          </div>
        )}
        {person === null ? <p className="tlib__empty" data-testid="mlib-pick">Pick a person to see and edit their measurements.</p> : (
          <>
            <section className="tprof__panel" data-testid="mlib-person">
              <div className="dcreate__head">
                <Monogram name={person.name} size="lg" />
                <div>
                  <h3 className="tprof__panel-title">{person.name}</h3>
                  <p className="tprof__muted" data-testid="mlib-updated">
                    {target?.measurements === null || target === null ? 'Never measured' : `Last updated ${day(target.measurements.updatedAt)}`}
                    {target === null ? '' : ` · ${target.context}`}
                  </p>
                </div>
              </div>
              {person.kind === 'client' && person.performerId === null ? (
                <div className="tlib__form-row" data-testid="mlib-link">
                  <p className="tprof__muted">A personal client keeps measurements through an actor record. Link one:</p>
                  <select className="pid__select" aria-label="Actor record" value={link} data-testid="mlib-link-select" onChange={(e) => setLink(e.target.value)}>
                    <option value="">Choose an actor…</option>
                    {performers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <button type="button" className="button button--ghost button--sm" disabled={link === ''} data-testid="mlib-link-save" onClick={() => { void linkClient(); }}>Link</button>
                </div>
              ) : target === null ? null : (
                <>
                  <div className="tlib__actions">
                    <Link className="button button--ghost button--sm" href={`/designer/measurements/sheet?${target.kind}=${target.id}`} data-testid="mlib-export">Export PDF</Link>
                    <select className="pid__select" aria-label="Workshop to share with" value={vendor} data-testid="mlib-share-vendor" onChange={(e) => setVendor(e.target.value)}>
                      <option value="">Share with tailor…</option>
                      {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                    <button type="button" className="button button--ghost button--sm" disabled={vendor === ''} data-testid="mlib-share" onClick={() => { void share(); }}>Share</button>
                    <button type="button" className="button button--ghost button--sm" data-testid="mlib-new-draft"
                      onClick={() => setDraft(Object.fromEntries(MEASUREMENT_FIELDS.map((f) => [f.key, ''])))}>+ New draft</button>
                  </div>
                  <div className="tlib__form-row">
                    <label>Unit{' '}
                      <select className="pid__select" value={unit} data-testid="mlib-unit" onChange={(e) => {
                        const next = e.target.value as MeasurementUnit;
                        setDraft((d) => Object.fromEntries(MEASUREMENT_FIELDS.map((f) => {
                          const raw = d[f.key] ?? '';
                          return [f.key, raw.trim() === '' ? '' : toDisplay(fromInput(raw, unit, f.kind), next, f.kind)];
                        })));
                        setUnit(next);
                      }}>
                        <option value="cm">Centimetres</option>
                        <option value="in">Inches</option>
                      </select>
                    </label>
                  </div>
                  <div className="dcreate__fields">
                    {MEASUREMENT_FIELDS.map((f) => (
                      <label key={f.key} className="dcreate__field">
                        <span>{f.label} ({unitLabel(f.kind, unit)})</span>
                        <input className="phx__input" inputMode="decimal" value={draft[f.key] ?? ''} data-testid={`mlib-field-${f.key}`}
                          onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
                      </label>
                    ))}
                  </div>
                  {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
                  <div className="tlib__dialog-actions">
                    <button type="button" className="button button--primary button--sm" data-testid="mlib-save" onClick={() => { void save(); }}>
                      Save to {target.kind === 'character' ? 'the character' : 'the actor record'}
                    </button>
                  </div>
                </>
              )}
            </section>
            <References person={person} />
          </>
        )}
      </div>
    </div>
  );
}

/* ── Design & Styling ───────────────────────────────────────────────────── */

interface StylingItem {
  id: string; title: string; stylingMode: 'tryon' | 'print'; garment: MerchProductType; colourHex: string | null;
  opacityPct: number | null; imageUrl: string | null; createdAt: string; createdBy: string;
}

function GarmentPreview({ garment, hex, image, opacity, tiled, testid }: {
  garment: MerchProductType; hex: string; image: string | null; opacity: number; tiled: boolean; testid: string;
}): React.ReactElement {
  const [shape, setShape] = useState('');
  useEffect(() => { setShape(merchGarmentDataUrl(garment, hex, 'front')); }, [garment, hex]);
  const mask = shape === '' ? undefined : `url("${shape}")`;
  return (
    <figure className="dcreate__preview" data-testid={testid} data-garment={garment}>
      {shape === '' ? null : <img className="dcreate__garment" src={shape} alt={`${PRODUCT_TYPE_LABEL[garment]} shape`} />}
      {image === null || mask === undefined ? null : (
        <span className="dcreate__layer" aria-hidden="true" data-testid={`${testid}-layer`} style={{
          backgroundImage: `url("${image}")`, backgroundRepeat: tiled ? 'repeat' : 'no-repeat',
          backgroundSize: tiled ? '25%' : 'cover', backgroundPosition: 'center', opacity: opacity / 100,
          WebkitMaskImage: mask, maskImage: mask, WebkitMaskSize: 'contain', maskSize: 'contain',
          WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center',
        }} />
      )}
      <figcaption className="tprof__muted">2D preview — not a 3D render</figcaption>
    </figure>
  );
}

/** The builds a person can be drawn on, as the Body view names them (D48: the build is chosen, never guessed). */
const BUILDS: readonly [FigureBuild, string][] = [['woman', 'Woman'], ['man', 'Man'], ['child', 'Child']];

/** The three sides the figure is drawn from — `drawBody`'s own views. */
const TRYON_VIEWS: readonly [DrawnView, string][] = [['front', 'Front'], ['side', 'Side'], ['back', 'Back']];

/**
 * THE TRY-ON, ON A PERSON, FROM THREE SIDES (preview36 8571–8600, "3D Design &
 * Styling"; the designer's pages as preview36, 24 November 2026).
 *
 * The garment and the picture laid on it, exactly as the flat preview draws
 * them, placed over the croquis's own body figure — `drawBody` and
 * `BodyFigure`, reused through their exports and props, never edited or
 * redrawn — and turned to the front, the side or the back with `drawBody`'s
 * own views. Where the garment sits is `lib/tryon.ts`: hung from the drawn
 * shoulders (or the hand, for a bag), front and back; edge-on from the side.
 * The back shows the template's own back. The body is a standard build, not
 * a measured person, and the caption says what the turn is: a 2D figure
 * drawn from three sides, not a 3D render.
 *
 * A mood board picture can be dragged onto the figure (the design's "drag to
 * canvas"); clicking it in the list does the same from the keyboard.
 */
function TryOnFigure({ garment, hex, image, opacity, build, dragged, onDrop }: {
  garment: WearableType; hex: string; image: string | null; opacity: number; build: FigureBuild;
  /** The mood board picture being dragged from this screen's list, by id — set on its drag start, read by the drop. */
  dragged: React.MutableRefObject<string | null>;
  onDrop: (imageId: string) => void;
}): React.ReactElement {
  const [view, setView] = useState<DrawnView>('front');
  const [shape, setShape] = useState('');
  useEffect(() => { setShape(merchGarmentDataUrl(garment, hex, view === 'back' ? 'back' : 'front')); }, [garment, hex, view]);
  const front = useMemo(() => drawBody({ numbers: {}, build, view: 'front' }), [build]);
  const body = useMemo(() => (view === 'front' ? front : drawBody({ numbers: {}, build, view })), [front, build, view]);
  const place = boxStyle(view === 'side' ? sideBox(garment, front.figure, body.figure) : garmentBox(garment, body.figure), body.viewBox);
  const [, , vw = 200, vh = 250] = body.viewBox.split(/\s+/).map(Number);
  const mask = shape === '' ? undefined : `url("${shape}")`;
  /* Edge-on, the drawing is narrowed, not cropped: it fills its box. */
  const fit = view === 'side' ? '100% 100%' : 'contain';
  const viewLabel = TRYON_VIEWS.find(([v]) => v === view)?.[1] ?? 'Front';
  return (
    <figure className="dstudio-tryon" data-testid="styling-preview" data-garment={garment} data-build={build} data-view={view}>
      <div className="dstudio-tryon__views" role="radiogroup" aria-label="Turn the figure">
        {TRYON_VIEWS.map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} className={`dstudio-tryon__view${view === v ? ' is-on' : ''}`}
            data-testid={`styling-view-${v}`} onClick={() => setView(v)}>{label}</button>
        ))}
      </div>
      <div
        className="dstudio-tryon__stage"
        style={{ aspectRatio: `${vw} / ${vh}` }}
        data-testid="styling-tryon-stage"
        onDragOver={(e) => { if (dragged.current !== null) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
        onDrop={(e) => {
          const id = dragged.current;
          dragged.current = null;
          if (id === null) return;
          e.preventDefault();
          onDrop(id);
        }}
      >
        <BodyFigure body={body} unit="cm" size="mini" />
        <span className={`dstudio-tryon__garment${view === 'side' ? ' is-side' : ''}`} style={place} data-testid="styling-tryon-garment">
          {shape === '' ? null : <img className="dcreate__garment" src={shape} alt={`${PRODUCT_TYPE_LABEL[garment]} on the figure, ${viewLabel.toLowerCase()} view`} />}
          {image === null || mask === undefined ? null : (
            <span className="dcreate__layer" aria-hidden="true" data-testid="styling-preview-layer" style={{
              backgroundImage: `url("${image}")`, backgroundRepeat: 'no-repeat', backgroundSize: 'cover', backgroundPosition: 'center',
              opacity: opacity / 100,
              WebkitMaskImage: mask, maskImage: mask, WebkitMaskSize: fit, maskSize: fit,
              WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center',
            }} />
          )}
        </span>
      </div>
      <figcaption className="tprof__muted" data-testid="styling-three-sides">
        Drawn from three sides — front, side and back: a 2D figure turned to each view, not a 3D render, on a standard {BODY_KIND_READING[BUILD_KIND[build]]} build.
      </figcaption>
    </figure>
  );
}

type Source = { kind: 'board'; image: BoardImage } | { kind: 'upload'; file: File; url: string };

export function Styling(): React.ReactElement {
  const [tab, setTab] = useState<'tryon' | 'print'>('tryon');
  const [images, setImages] = useState<(BoardImage & { board: string })[]>([]);
  const [palette, setPalette] = useState<{ word: string; hex: string }[]>([]);
  const [saved, setSaved] = useState<StylingItem[] | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [product, setProduct] = useState<string | null>(null);
  const [garment, setGarment] = useState<WearableType>('tshirt');
  const [build, setBuild] = useState<FigureBuild>('woman');
  const [hex, setHex] = useState<string>(COLOR.accent);
  const [opacity, setOpacity] = useState(80);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  /* The mood board picture being dragged onto the try-on figure, by id: only a picture from this list is accepted. */
  const dragged = useRef<string | null>(null);

  const load = useCallback(async () => {
    const s = await getJson<{ items: StylingItem[] }>('/api/styling');
    setSaved(s?.items ?? []);
  }, []);
  useEffect(() => {
    void load();
    void getJson<{ moodboards: Board[] }>('/api/moodboards').then((b) => setImages((b?.moodboards ?? [])
      .flatMap((x) => x.images.filter((i) => i.available && i.url !== null).map((i) => ({ ...i, board: x.name })))));
    void getJson<{ palette: { colours: { word: string; hex: string | null }[] } | null }>('/api/project-palette').then((b) =>
      setPalette((b?.palette?.colours ?? []).filter((c): c is { word: string; hex: string } => c.hex !== null)));
    const made = urls.current;
    return () => { for (const u of made) URL.revokeObjectURL(u); };
  }, [load]);

  const local = (file: File): string => { const u = URL.createObjectURL(file); urls.current.push(u); return u; };
  const preview = source === null ? null : source.kind === 'board' ? source.image.url : source.url;

  const save = async (): Promise<void> => {
    if (source === null) { setError(tab === 'tryon' ? 'Pick a moodboard image or upload one.' : 'Upload the print.'); return; }
    if (title.trim() === '') { setError('Give the save a title.'); return; }
    setBusy(true);
    try {
      let image: { sha256: string; mediaType: string };
      if (source.kind === 'board') image = { sha256: source.image.contentHash, mediaType: source.image.mediaType };
      else {
        const up = await uploadFile(source.file, IMAGE_TYPES, MAX_IMAGE_BYTES);
        if ('error' in up) { setError(up.error); return; }
        image = up;
      }
      const r = await fetch('/api/styling', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), stylingMode: tab, garment, ...image,
          ...(tab === 'tryon' ? { colourHex: hex, opacityPct: opacity } : {}) }),
      });
      if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
      const item = ((await r.json()) as { item: StylingItem }).item;
      setLastSaved(item.id); setTitle(''); setError(null); toast('Saved to 3D Design & Styling');
      await load();
    } finally { setBusy(false); }
  };
  const remove = async (id: string): Promise<void> => {
    const r = await fetch(`/api/library-items/${id}`, { method: 'DELETE' });
    if (!r.ok) { setError(await errorOf(r, 'Not deleted.')); return; }
    toast('Deleted'); await load();
  };

  return (
    <div className="dhome__stack" data-testid="styling">
      {/* preview36's head: "3D Design & Styling Workspace", and its line — the try-on's figure is drawn from three sides. */}
      <SectionHead title="3D Design & Styling Workspace" testid="styling-head"
        line="Drag designs from your mood board · combine prints on products · try them on a figure drawn from three sides." />
      <nav className="dbill__tabs" aria-label="Styling">
        {([['tryon', 'Virtual Try-On', 't-shirt'], ['print', 'Prints & Patterns', 'scissors']] as const).map(([k, label, icon]) => (
          <button key={k} type="button" className={`dhome__tab${tab === k ? ' is-current' : ''}`} aria-pressed={tab === k}
            data-testid={`styling-tab-${k}`} onClick={() => { setTab(k); setSource(null); setLastSaved(null); }}><FluentIcon name={icon} size={16} /> {label}</button>
        ))}
      </nav>
      <div className="dcreate__split">
        <section className="tprof__panel" data-testid={`styling-${tab}`}>
          {tab === 'tryon' ? (
            <>
              <h3 className="tprof__panel-title">Image</h3>
              {images.length === 0 ? <p className="tprof__muted">No moodboard images in this production yet — upload one.</p> : (
                <ul className="dcreate__picks">
                  {images.map((i) => (
                    <li key={i.id}>
                      <button type="button" className={`dcreate__pick${source?.kind === 'board' && source.image.id === i.id ? ' is-current' : ''}`}
                        aria-pressed={source?.kind === 'board' && source.image.id === i.id} data-testid="styling-board-image" data-image={i.id}
                        draggable onDragStart={(e) => { dragged.current = i.id; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', i.board); }}
                        onDragEnd={() => { dragged.current = null; }}
                        onClick={() => setSource({ kind: 'board', image: i })}>
                        <img src={i.url ?? ''} alt={`From ${i.board}`} draggable={false} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <>
              <h3 className="tprof__panel-title">Product photo and print</h3>
              <label className="dcreate__field"><span>Product photo — shown beside the preview, not saved</span>
                <input type="file" accept={IMAGE_TYPES.join(',')} data-testid="styling-product"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f !== undefined) setProduct(local(f)); }} />
              </label>
            </>
          )}
          <label className="dcreate__field"><span>{tab === 'tryon' ? 'Or upload an image' : 'Print'}</span>
            <input type="file" accept={IMAGE_TYPES.join(',')} data-testid="styling-upload"
              onChange={(e) => { const f = e.target.files?.[0]; if (f !== undefined) setSource({ kind: 'upload', file: f, url: local(f) }); }} />
          </label>
          <label className="dcreate__field"><span>Garment shape</span>
            <select className="pid__select" value={garment} data-testid="styling-garment" onChange={(e) => setGarment(e.target.value as WearableType)}>
              {WEARABLE_TYPES.map((t) => <option key={t} value={t}>{PRODUCT_TYPE_LABEL[t]}</option>)}
            </select>
          </label>
          {tab === 'tryon' ? (
            <label className="dcreate__field"><span>Build</span>
              <select className="pid__select" value={build} data-testid="styling-build" onChange={(e) => setBuild(e.target.value as FigureBuild)}>
                {BUILDS.map(([b, label]) => <option key={b} value={b}>{label}</option>)}
              </select>
            </label>
          ) : null}
          {tab === 'tryon' ? (
            <>
              <div className="dcreate__field">
                <span>Colour {palette.length === 0 ? '— no production palette yet' : 'from the production palette'}</span>
                <div className="tlib__chips">
                  {palette.map((c) => (
                    <button key={c.word} type="button" className={`dcreate__swatch${hex === c.hex.toLowerCase() ? ' is-current' : ''}`}
                      aria-pressed={hex === c.hex.toLowerCase()} aria-label={c.word} title={c.word} data-testid="styling-swatch"
                      style={{ background: c.hex }} onClick={() => setHex(c.hex.toLowerCase())} />
                  ))}
                  <input type="color" aria-label="Pick any colour" value={hex} data-testid="styling-colour" onChange={(e) => setHex(e.target.value.toLowerCase())} />
                </div>
              </div>
              <label className="dcreate__field"><span>Opacity {opacity}%</span>
                <input type="range" min={5} max={100} value={opacity} data-testid="styling-opacity" onChange={(e) => setOpacity(Number(e.target.value))} />
              </label>
            </>
          ) : null}
          <input className="phx__input" placeholder="Title, e.g. Lead hoodie, oxblood" value={title} maxLength={120} aria-label="Title"
            data-testid="styling-title" onChange={(e) => setTitle(e.target.value)} />
          {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
          <div className="tlib__dialog-actions">
            <button type="button" className="button button--primary button--sm" disabled={busy} data-testid="styling-save" onClick={() => { void save(); }}>Save</button>
            {lastSaved === null ? null : (
              <Link className="button button--ghost button--sm" href={`/designer/tech-packs?design=${lastSaved}`} data-testid="styling-send">Send to tech pack</Link>
            )}
          </div>
        </section>
        <div className="dhome__stack">
          {tab === 'tryon' ? (
            <TryOnFigure garment={garment} hex={hex} image={preview} opacity={opacity} build={build} dragged={dragged}
              onDrop={(id) => { const picked = images.find((i) => i.id === id); if (picked !== undefined) setSource({ kind: 'board', image: picked }); }} />
          ) : (
            <GarmentPreview garment={garment} hex={COLOR.surface} image={preview} opacity={100} tiled testid="styling-preview" />
          )}
          {tab === 'print' && product !== null ? <img className="dcreate__product" src={product} alt="Product photo" data-testid="styling-product-preview" /> : null}
        </div>
      </div>
      <section className="tprof__panel" data-testid="styling-saved">
        <h3 className="tprof__panel-title">Saved <span className="tprof__pill">{saved?.length ?? 0}</span></h3>
        {saved === null ? <p className="tprof__muted" aria-busy="true">Loading…</p>
          : saved.length === 0 ? <p className="tlib__empty" data-testid="styling-saved-empty">Nothing saved yet.</p> : (
            <ul className="dcreate__refs">
              {saved.map((s) => (
                <li key={s.id} data-testid="styling-item" data-item={s.id}>
                  <GarmentPreview garment={s.garment} hex={s.colourHex ?? COLOR.surface} image={s.imageUrl} opacity={s.opacityPct ?? 100}
                    tiled={s.stylingMode === 'print'} testid={`styling-item-preview-${s.id}`} />
                  <span>{s.title}</span>
                  <span className="tprof__muted">{s.stylingMode === 'tryon' ? 'Try-on' : 'Print'} · {addedBy(s.createdBy, s.createdAt)}</span>
                  <div className="tlib__actions">
                    <Link className="button button--ghost button--sm" href={`/designer/tech-packs?design=${s.id}`}>Send to tech pack</Link>
                    <ConfirmAction label="Delete" confirmLabel="Delete save" consequence="This styling save is deleted." testid={`styling-delete-${s.id}`}
                      onConfirm={() => { void remove(s.id); }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}

/* ── Tech Pack Creator ──────────────────────────────────────────────────── */

export interface TechPack {
  id: string; title: string; category: string | null; quantity: number; fabricSpec: string | null; targetOn: string | null;
  notes: string | null; priority: 'standard' | 'priority' | 'urgent'; status: 'draft' | 'sent' | 'in_review' | 'done';
  assignedTo: string | null; assignedName: string | null; characterId: string | null; characterName: string | null;
  sentAt: string | null; createdAt: string; createdBy: string;
  items: { id: string; moodboardImageId: string | null; libraryItemId: string | null; label: string; imageUrl: string | null }[];
}
export const PACK_STATUS = { draft: 'Draft', sent: 'Sent', in_review: 'In review', done: 'Done' } as const;
export const PACK_PRIORITY = { standard: 'Standard', priority: 'Priority', urgent: 'Urgent' } as const;
const NEXT_STEP: Partial<Record<TechPack['status'], [TechPack['status'], string]>> = {
  sent: ['in_review', 'Mark in review'], in_review: ['done', 'Mark done'],
};

interface Design { key: string; ref: { moodboardImageId: string } | { libraryItemId: string }; url: string; label: string }

/** Who a send reached, as the API answers it: exactly the people a bell notification was written for. */
export interface Told { audience: 'assignee' | 'admins'; people: { id: string; name: string }[] }

/**
 * The confirmation after a send, naming who was told (preview36: "Tech Pack
 * request sent to Admin!"). Nobody told is said in words, never left as a
 * "sent" that implies somebody knows.
 */
export function toldLine(told: Told): string {
  const names = told.people.map((p) => p.name).join(', ');
  if (told.audience === 'assignee') {
    return told.people.length === 0 ? 'Tech pack sent. It is assigned to you, so nobody else was told.' : `Tech pack sent — ${names} was told.`;
  }
  return told.people.length === 0
    ? 'Tech pack sent, but nobody was told: the studio has no other owner or admin. Assign it to someone.'
    : `Tech pack sent — the studio’s ${told.people.length === 1 ? 'admin' : 'admins'} ${told.people.length === 1 ? 'was' : 'were'} told: ${names}.`;
}

export function TechPacks({ preselect }: { preselect: string | null }): React.ReactElement {
  const [designs, setDesigns] = useState<Design[] | null>(null);
  const [packs, setPacks] = useState<TechPack[] | null>(null);
  const [members, setMembers] = useState<{ id: string; displayName: string }[]>([]);
  const [characters, setCharacters] = useState<{ id: string; canonicalName: string }[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set(preselect === null ? [] : [`lib:${preselect}`]));
  const blank = { title: '', category: '', quantity: '1', fabricSpec: '', targetOn: '', notes: '', characterId: '', assignedTo: '', priority: 'standard' };
  const [form, setForm] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const loadPacks = useCallback(async () => {
    const b = await getJson<{ packs: TechPack[] }>('/api/project-tech-packs');
    setPacks(b?.packs ?? []);
  }, []);
  useEffect(() => {
    void loadPacks();
    void Promise.all([
      getJson<{ moodboards: Board[] }>('/api/moodboards'),
      getJson<{ items: StylingItem[] }>('/api/styling'),
    ]).then(([b, s]) => setDesigns([
      ...(s?.items ?? []).filter((i) => i.imageUrl !== null).map((i) => ({ key: `lib:${i.id}`, ref: { libraryItemId: i.id }, url: i.imageUrl ?? '', label: i.title })),
      ...(b?.moodboards ?? []).flatMap((x) => x.images.filter((i) => i.available && i.url !== null)
        .map((i) => ({ key: `img:${i.id}`, ref: { moodboardImageId: i.id }, url: i.url ?? '', label: `From ${x.name}` }))),
    ]));
    void getJson<{ members?: { id: string; displayName: string }[] } | { id: string; displayName: string }[]>('/api/org/members')
      .then((b) => setMembers(Array.isArray(b) ? b : b?.members ?? []));
    void getJson<{ characters?: { id: string; canonicalName: string }[] }>('/api/characters').then((b) => setCharacters(b?.characters ?? []));
  }, [loadPacks]);

  const toggle = (key: string): void => setChosen((c) => { const n = new Set(c); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const picked = useMemo(() => (designs ?? []).filter((d) => chosen.has(d.key)), [designs, chosen]);

  const submit = async (send: boolean): Promise<void> => {
    if (form.title.trim() === '') { setError('Give the request a title.'); return; }
    const quantity = Number(form.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) { setError('Quantity must be a whole number, 1 or more.'); return; }
    const r = await fetch('/api/project-tech-packs', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: form.title.trim(), category: form.category.trim() || null, quantity, fabricSpec: form.fabricSpec.trim() || null,
        targetOn: form.targetOn || null, notes: form.notes.trim() || null, priority: form.priority,
        assignedTo: form.assignedTo || null, characterId: form.characterId || null, items: picked.map((d) => d.ref), send,
      }),
    });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    const sent = ((await r.json()) as { told?: Told }).told;
    const line = sent === undefined ? null : toldLine(sent);
    setForm(blank); setChosen(new Set()); setError(null); setTold(line); toast(line ?? 'Saved as a draft');
    await loadPacks();
  };
  const move = async (p: TechPack, status: TechPack['status']): Promise<void> => {
    const r = await fetch(`/api/tech-packs/${p.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }) });
    if (!r.ok) { setError(await errorOf(r, 'Not changed.')); return; }
    const sent = ((await r.json()) as { told?: Told }).told;
    if (sent !== undefined) { const line = toldLine(sent); setTold(line); toast(line); }
    setError(null); await loadPacks();
  };
  const remove = async (p: TechPack): Promise<void> => {
    const r = await fetch(`/api/tech-packs/${p.id}`, { method: 'DELETE' });
    if (!r.ok) { setError(await errorOf(r, 'Not deleted.')); return; }
    toast('Deleted'); await loadPacks();
  };
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="dhome__stack" data-testid="tech-packs" data-hydrated={hydrated ? 'true' : 'false'}>
      {/* preview36's head (`dw-techpack`). With nobody assigned, a sent pack reaches the studio's admins (preview36's "to Admin"). */}
      <SectionHead title="Tech Pack Creator" testid="tech-head"
        line="Select designs from your library, fill in specs, and send a Tech Pack request — to the person you assign, or to the studio's admins." />
      <div className="dcreate__split dcreate__split--wide">
        <div className="dhome__stack">
          <section className="tprof__panel dstudio-pack__designs" data-testid="tech-designs">
            <h3 className="tprof__panel-title">Select Designs from Library <span className="tprof__pill">{picked.length} chosen</span></h3>
            {designs === null ? <p className="tprof__muted" aria-busy="true">Loading…</p>
              : designs.length === 0 ? <p className="tlib__empty" data-testid="tech-designs-empty">No designs yet — save one in <Link href="/designer/styling">3D Design &amp; Styling</Link> or add images to a moodboard.</p> : (
                <ul className="dcreate__picks">
                  {designs.map((d) => (
                    <li key={d.key}>
                      <button type="button" className={`dcreate__pick${chosen.has(d.key) ? ' is-current' : ''}`} aria-pressed={chosen.has(d.key)}
                        data-testid="tech-design" data-design={d.key} onClick={() => toggle(d.key)}>
                        <img src={d.url} alt={d.label} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </section>
          <section className="tprof__panel" data-testid="tech-form">
            <h3 className="tprof__panel-title">Specification</h3>
            <div className="dcreate__fields">
              <label className="dcreate__field"><span>Title</span><input className="phx__input" value={form.title} maxLength={200} data-testid="tech-title" onChange={set('title')} /></label>
              <label className="dcreate__field"><span>Category</span><input className="phx__input" value={form.category} maxLength={80} placeholder="e.g. Outerwear" data-testid="tech-category" onChange={set('category')} /></label>
              <label className="dcreate__field"><span>Quantity</span><input className="phx__input" type="number" min={1} value={form.quantity} data-testid="tech-quantity" onChange={set('quantity')} /></label>
              <label className="dcreate__field"><span>Target date</span><input className="phx__input" type="date" value={form.targetOn} data-testid="tech-target" onChange={set('targetOn')} /></label>
              <label className="dcreate__field"><span>Fabric</span><input className="phx__input" value={form.fabricSpec} maxLength={500} placeholder="e.g. Wool melton, 600gsm" data-testid="tech-fabric" onChange={set('fabricSpec')} /></label>
              <label className="dcreate__field"><span>For character (prints their measurements)</span>
                <select className="pid__select" value={form.characterId} data-testid="tech-character" onChange={set('characterId')}>
                  <option value="">None</option>
                  {characters.map((c) => <option key={c.id} value={c.id}>{c.canonicalName}</option>)}
                </select>
              </label>
            </div>
            <label className="dcreate__field"><span>Notes</span><textarea className="phx__input" rows={3} value={form.notes} maxLength={4000} data-testid="tech-notes" onChange={set('notes')} /></label>
          </section>
        </div>
        <aside className="tprof__panel" data-testid="tech-summary">
          <h3 className="tprof__panel-title">Request Summary</h3>
          {/* preview36's summary rows: what is chosen, what it is called, how many, by when. */}
          <dl className="dstudio-pack__summary" data-testid="tech-summary-line">
            <div><dt>Designs selected</dt><dd>{picked.length}</dd></div>
            <div><dt>Style name</dt><dd>{form.title.trim() === '' ? 'Untitled' : form.title.trim()}</dd></div>
            <div><dt>Qty</dt><dd>{form.quantity === '' ? '—' : `${form.quantity} piece${form.quantity === '1' ? '' : 's'}`}</dd></div>
            <div><dt>Target date</dt><dd>{form.targetOn === '' ? 'Not set' : form.targetOn}</dd></div>
          </dl>
          <label className="dcreate__field"><span>Assign to</span>
            <select className="pid__select" value={form.assignedTo} data-testid="tech-assign" onChange={set('assignedTo')}>
              <option value="">Nobody yet</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>
          </label>
          <fieldset className="dcreate__field">
            <legend>Priority</legend>
            {(Object.keys(PACK_PRIORITY) as (keyof typeof PACK_PRIORITY)[]).map((k) => (
              <label key={k}><input type="radio" name="priority" value={k} checked={form.priority === k} data-testid={`tech-priority-${k}`} onChange={set('priority')} /> {PACK_PRIORITY[k]}</label>
            ))}
          </fieldset>
          {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
          <div className="dstudio-pack__acts">
            <button type="button" className="button button--primary" data-testid="tech-send" onClick={() => { void submit(true); }}>Send Tech Pack Request</button>
            <button type="button" className="button button--ghost" data-testid="tech-draft" onClick={() => { void submit(false); }}>Save as Draft</button>
          </div>
          {told === null ? null : <p className="tprof__muted" role="status" data-testid="tech-told">{told}</p>}
          <h3 className="tprof__panel-title dstudio-pack__past">Past requests</h3>
          {packs === null ? <p className="tprof__muted" aria-busy="true">Loading…</p>
            : packs.length === 0 ? <p className="tlib__empty" data-testid="tech-packs-empty">No requests yet.</p> : (
              <ul className="dhome__activity">
                {packs.map((p) => {
                  const next = NEXT_STEP[p.status];
                  return (
                    <li key={p.id} className="dhome__event" data-testid="tech-pack" data-pack={p.id} data-status={p.status}>
                      <span className="dhome__event-what">
                        {p.title} <span className="tprof__pill" data-testid={`tech-pack-status-${p.id}`}>{PACK_STATUS[p.status]}</span>
                        {p.priority === 'standard' ? null : <span className="tprof__pill">{PACK_PRIORITY[p.priority]}</span>}
                        <br /><span className="tprof__muted">{p.items.length} design{p.items.length === 1 ? '' : 's'}{p.assignedName === null ? '' : ` · ${p.assignedName}`} · {addedBy(p.createdBy, p.createdAt)}</span>
                      </span>
                      <span className="tlib__actions">
                        <Link className="button button--ghost button--sm" href={hrefFor('tech-pack', p.id)} data-testid={`tech-pack-print-${p.id}`}>Print</Link>
                        {p.status === 'draft' ? <button type="button" className="button button--ghost button--sm" data-testid={`tech-pack-send-${p.id}`} onClick={() => { void move(p, 'sent'); }}>Send</button> : null}
                        {next === undefined ? null : <button type="button" className="button button--ghost button--sm" data-testid={`tech-pack-next-${p.id}`} onClick={() => { void move(p, next[0]); }}>{next[1]}</button>}
                        {p.status === 'draft' ? <ConfirmAction label="Delete" confirmLabel="Delete draft" consequence="This draft request is deleted." testid={`tech-pack-delete-${p.id}`} onConfirm={() => { void remove(p); }} /> : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
        </aside>
      </div>
    </div>
  );
}
