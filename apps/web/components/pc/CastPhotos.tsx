'use client';

/**
 * CAST PHOTOS IN ONE GO, on the Characters tab.
 *
 * A production's headshots arrive together — a zip from the casting director,
 * a folder from a shoot — one file per character, named after them. This
 * reads the zip, the folder or the photos, shows which file goes to which
 * character BEFORE anything is saved, and then saves each as that
 * character's profile photo through the same two calls the ✎ on a profile
 * makes (upload, then `PUT /v1/characters/:id/profile`).
 *
 * Nothing is guessed (see lib/cast-photos.ts): a file that does not name
 * exactly one character of the chosen production is listed with the reason
 * and used for nobody. A photo that would replace one already there starts
 * unticked. Every file is accounted for — saved, refused with the server's
 * reason, or never sent and why — and the count of each is on the screen.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import { CAST_MAX_BYTES, matchCastPhotos, productionNamed, sniffImageType, type CastFile, type CastRow } from '../../lib/cast-photos';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../../lib/upload';
import { readZip } from '../../lib/zip-read';
import { Avatar, type PcCharacter } from './CharacterCard';

interface Picked { file: CastFile; blob: File; thumb: string | null }
type Outcome = { ok: true } | { ok: false; why: string };

const isZip = (f: File): boolean => /\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed';
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

async function refusedBecause(r: Response): Promise<string> {
  const body = await r.json().catch(() => null) as { error?: string; detail?: string } | null;
  return body?.detail ?? body?.error ?? `the server answered ${r.status}`;
}

export function CastPhotos({ characters, productions, defaultProjectId, onClose }: {
  characters: PcCharacter[];
  /** [production id, title], as the Characters tab lists them. */
  productions: [string, string][];
  defaultProjectId: string;
  onClose: () => void;
}): React.ReactElement {
  const router = useRouter();
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [chosenFrom, setChosenFrom] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [notes, setNotes] = useState<{ id: string; text: string }[]>([]);
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);
  /** Ticks the person changed, by file id. Unchanged rows tick by the default: a new photo yes, a replacement no. */
  const [ticks, setTicks] = useState<Map<string, boolean>>(new Map());
  const [outcomes, setOutcomes] = useState<Map<string, Outcome>>(new Map());
  const [saving, setSaving] = useState<{ done: number; of: number } | null>(null);
  const seq = useRef(0);
  const thumbs = useRef<string[]>([]);
  useEffect(() => () => { for (const u of thumbs.current) URL.revokeObjectURL(u); }, []);

  const title = productions.find(([id]) => id === projectId)?.[1] ?? 'this production';
  const cast = useMemo(() => characters.filter((c) => c.projectId === projectId), [characters, projectId]);
  const byId = useMemo(() => new Map(characters.map((c) => [c.id, c])), [characters]);
  const rows = useMemo(
    () => matchCastPhotos(picked.map((p) => p.file), cast.map((c) => ({ id: c.id, name: c.name, normalized: c.normalized, actors: c.actors, hasPhoto: c.photoUrl !== null })), CAST_MAX_BYTES),
    [picked, cast],
  );
  const ticked = (r: CastRow): boolean => r.state === 'match' && (ticks.get(r.file.id) ?? !r.replaces);
  const toSave = rows.filter((r) => ticked(r) && outcomes.get(r.file.id)?.ok !== true);
  const matched = rows.filter((r) => r.state === 'match').length;
  const saved = [...outcomes.values()].filter((o) => o.ok).length;
  const failed = [...outcomes.values()].filter((o) => !o.ok).length;
  const without = cast.filter((c) => c.photoUrl === null && !rows.some((r) => r.state === 'match' && r.characterId === c.id && outcomes.get(r.file.id)?.ok === true));

  const add = async (list: File[]): Promise<void> => {
    if (list.length === 0) return;
    setReading(true);
    const out: Picked[] = [];
    const said: { id: string; text: string }[] = [];
    const sources: string[] = [];
    const mint = (): string => { seq.current += 1; return `file-${seq.current}`; };
    const thumbOf = (blob: Blob, type: string | null): string | null => {
      if (type === null) return null;
      const u = URL.createObjectURL(blob);
      thumbs.current.push(u);
      return u;
    };
    for (const f of list) {
      if (isZip(f)) {
        sources.push(f.name);
        const z = await readZip(await f.arrayBuffer());
        if ('error' in z) { said.push({ id: mint(), text: `${f.name}: ${z.error}` }); continue; }
        for (const s of z.skipped) said.push({ id: mint(), text: `${f.name} › ${s.name} ${s.reason}, so it was left out.` });
        for (const e of z.entries) {
          const type = sniffImageType(e.bytes.subarray(0, 16));
          const blob = new File([e.bytes], e.name.split('/').pop() ?? e.name, type === null ? {} : { type });
          out.push({ file: { id: mint(), path: e.name, size: e.bytes.length, type }, blob, thumb: thumbOf(blob, type) });
        }
        continue;
      }
      const path = f.webkitRelativePath !== '' ? f.webkitRelativePath : f.name;
      if ((path.split('/').pop() ?? path).startsWith('.')) continue; // .DS_Store and friends: nobody chose them
      if (path.includes('/')) sources.push(path.split('/')[0] ?? path);
      const type = sniffImageType(new Uint8Array(await f.slice(0, 16).arrayBuffer()));
      /* The stored type is what the bytes are, whatever the extension said. */
      const blob = type !== null && f.type !== type ? new File([f], f.name, { type }) : f;
      out.push({ file: { id: mint(), path, size: f.size, type }, blob, thumb: thumbOf(blob, type) });
    }
    const named = [...new Set(sources.map((s) => productionNamed(s, productions)).filter((x): x is string => x !== null))];
    if (named.length === 1 && named[0] !== undefined) {
      setProjectId(named[0]);
      setChosenFrom(sources.find((s) => productionNamed(s, productions) === named[0]) ?? null);
    }
    setPicked((p) => [...p, ...out]);
    setNotes((n) => [...n, ...said]);
    setReading(false);
  };

  const remove = (id: string): void => setPicked((p) => p.filter((x) => x.file.id !== id));
  const clear = (): void => { setPicked([]); setNotes([]); setTicks(new Map()); setOutcomes(new Map()); setChosenFrom(null); };

  const save = async (): Promise<void> => {
    const todo = toSave.filter((r): r is Extract<CastRow, { state: 'match' }> => r.state === 'match');
    if (todo.length === 0) return;
    setSaving({ done: 0, of: todo.length });
    const next = new Map(outcomes);
    let done = 0;
    for (const r of todo) {
      const blob = picked.find((p) => p.file.id === r.file.id)?.blob;
      if (blob === undefined) continue;
      const up = await uploadFile(blob, IMAGE_TYPES, MAX_IMAGE_BYTES, projectId);
      if ('error' in up) {
        next.set(r.file.id, { ok: false, why: up.error });
      } else {
        const res = await fetch(`/api/character-profile/${r.characterId}/profile`, {
          method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(up),
        }).catch(() => null);
        next.set(r.file.id, res === null ? { ok: false, why: 'the request could not be sent' } : res.ok ? { ok: true } : { ok: false, why: await refusedBecause(res) });
      }
      done += 1;
      setOutcomes(new Map(next));
      setSaving({ done, of: todo.length });
    }
    setSaving(null);
    router.refresh();
  };

  const status = (r: CastRow): React.ReactNode => {
    const o = outcomes.get(r.file.id);
    if (o !== undefined) return o.ok ? <span className="pc-cast-ok">Saved</span> : <span className="pc-cast-bad">Not saved: {o.why}</span>;
    switch (r.state) {
      case 'match': return r.replaces ? 'Replaces the photo already there' : 'New photo';
      case 'unmatched': return `No character called ${r.read} in ${title}`;
      case 'ambiguous': return `${r.read} names more than one character (${r.characterIds.map((id) => byId.get(id)?.name ?? '?').join(', ')}), so it is not used`;
      case 'duplicate': return `Another file is also for ${byId.get(r.characterId)?.name ?? 'this character'}. Neither is used — remove one.`;
      case 'not-image': return 'Not a PNG, JPEG, WebP or GIF picture';
      case 'too-large': return `Larger than ${Math.round(CAST_MAX_BYTES / 1024 / 1024)} MB`;
    }
  };

  return (
    <div className="pc-card pc-cast" data-testid="pc-cast-photos" data-project={projectId}>
      <div className="pc-row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 0', minWidth: 0 }}>
          <div className="pc-lab">Cast photos in one go</div>
          <p className="pc-mut" style={{ margin: '6px 0 0', fontSize: 13 }}>
            Drop a .zip, a folder or photos. Each photo goes to the character its file is named after — <span className="pc-mono">ALEXEI.png</span> goes to ALEXEI. A file named after the actor works too. Nothing is saved until you press Save.
          </p>
        </div>
        <button type="button" className="pc-ghost" onClick={onClose} aria-label="Close cast photos" data-testid="pc-cast-close">✕</button>
      </div>

      <div className="pc-row" style={{ marginTop: 12, gap: 10 }}>
        <label className="pc-mut" htmlFor="pc-cast-production" style={{ fontSize: 13 }}>Photos for</label>
        <select id="pc-cast-production" value={projectId} onChange={(e) => { setProjectId(e.target.value); setChosenFrom(null); setTicks(new Map()); }}
          disabled={saving !== null} data-testid="pc-cast-production">
          {productions.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
        </select>
        <span className="pc-mono pc-mut" style={{ fontSize: 12 }} data-testid="pc-cast-cast">{plural(cast.length, 'character')} · {cast.filter((c) => c.photoUrl !== null).length} with a photo</span>
        {chosenFrom === null ? null : <span className="pc-mut" style={{ fontSize: 12 }} data-testid="pc-cast-chosen-from">Chosen from the name “{chosenFrom}”</span>}
      </div>

      <div className={`pc-cast-drop${over ? ' pc-over' : ''}`} data-testid="pc-cast-drop"
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}>
        <span>{reading ? 'Reading…' : 'Drop a .zip or photos here'}</span>
        <label className="pc-btn" style={{ cursor: 'pointer' }}>Choose photos or a .zip
          <input type="file" multiple hidden accept="image/png,image/jpeg,image/webp,image/gif,.zip,application/zip"
            onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} data-testid="pc-cast-input" />
        </label>
        <label className="pc-btn pc-ghostb" style={{ cursor: 'pointer' }}>Choose a folder
          <input type="file" hidden multiple ref={(el) => { if (el !== null) el.setAttribute('webkitdirectory', ''); }}
            onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} data-testid="pc-cast-folder" />
        </label>
      </div>

      {notes.length === 0 ? null : (
        <ul className="pc-cast-notes" data-testid="pc-cast-notes">{notes.map((n) => <li key={n.id}>{n.text}</li>)}</ul>
      )}

      {rows.length === 0 ? null : (
        <>
          <div className="pc-mono pc-mut" style={{ fontSize: 12, margin: '12px 0 6px' }} data-testid="pc-cast-summary">
            {plural(rows.length, 'file')} · {matched} match a character of {title} · {rows.length - matched} not used
          </div>
          <div className="pc-cast-rows">
            {rows.map((r) => {
              const p = picked.find((x) => x.file.id === r.file.id);
              const who = r.state === 'match' || r.state === 'duplicate' ? byId.get(r.characterId) ?? null : null;
              return (
                <div key={r.file.id} className={`pc-cast-row pc-cast-${r.state}`} data-testid="pc-cast-row" data-file={r.file.path} data-state={r.state}
                  data-character={who?.id ?? ''} data-outcome={outcomes.get(r.file.id)?.ok === true ? 'saved' : outcomes.has(r.file.id) ? 'refused' : ''}>
                  {r.state === 'match' ? (
                    <input type="checkbox" checked={ticked(r)} disabled={saving !== null || outcomes.get(r.file.id)?.ok === true}
                      onChange={(e) => setTicks((t) => new Map(t).set(r.file.id, e.target.checked))}
                      aria-label={`Use ${r.file.path} as ${who?.name ?? 'the character'}’s photo`} data-testid="pc-cast-use" />
                  ) : <span className="pc-cast-nobox" aria-hidden="true" />}
                  <div className="pc-cast-thumb" style={p?.thumb ? { backgroundImage: `url(${p.thumb})` } : undefined} aria-hidden="true" />
                  <span className="pc-mono pc-cast-path">{r.file.path}</span>
                  <span aria-hidden="true" className="pc-mut">→</span>
                  {who === null ? <span className="pc-mut">—</span> : (
                    <span className="pc-row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                      <Avatar name={who.name} photoUrl={who.photoUrl} /><b>{who.name}</b>
                      {r.state === 'match' && r.by === 'actor' ? <small className="pc-mut">by the actor’s name</small> : null}
                    </span>
                  )}
                  <span className="pc-cast-why" data-testid="pc-cast-status">{status(r)}</span>
                  <button type="button" className="pc-ghost" onClick={() => remove(r.file.id)} disabled={saving !== null}
                    aria-label={`Remove ${r.file.path}`} data-testid="pc-cast-remove">✕</button>
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className="pc-row" style={{ marginTop: 14, gap: 10 }}>
        <button type="button" className="pc-btn" onClick={() => { void save(); }} disabled={saving !== null || toSave.length === 0} data-testid="pc-cast-save">
          {saving !== null ? `Saving ${saving.done} of ${saving.of}…` : toSave.length === 0 ? 'Nothing ticked to save' : `Save ${plural(toSave.length, 'photo')}`}
        </button>
        {picked.length === 0 ? null : <button type="button" className="pc-ghost" onClick={clear} disabled={saving !== null} data-testid="pc-cast-clear">Start again</button>}
        <span role="status" className="pc-mono pc-mut" style={{ fontSize: 12 }} data-testid="pc-cast-result">
          {outcomes.size === 0 ? '' : `${plural(saved, 'photo')} saved${failed > 0 ? ` · ${failed} not saved, reasons above` : ''}.`}
        </span>
      </div>
      {cast.length === 0 || picked.length === 0 ? null : (
        <p className="pc-mut" style={{ fontSize: 12.5, margin: '10px 0 0' }} data-testid="pc-cast-without">
          {without.length === 0 ? `Every character of ${title} has a photo.` : `Still without a photo in ${title}: ${without.map((c) => c.name).join(', ')}.`}
        </p>
      )}
    </div>
  );
}
