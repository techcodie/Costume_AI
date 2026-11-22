'use client';

/**
 * SIZE UNIVERSE · YOUR CAST'S SIZES (D21; Update 5, Prompt 13f).
 *
 * Every character's recorded sizes, read from their measurements across
 * every production (`GET /v1/size-universe/cast`), filterable by production,
 * each linking to the character. A character with nothing recorded reads "Not
 * measured yet" — never a blank that looks like a zero, never a size borrowed
 * from anywhere. The sizes are shown in centimetres, as they are kept.
 *
 * A failed read says so. A role whose token cannot read the cast (a guest,
 * D32) is told the list is the costume team's.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { hrefFor } from '../lib/entities';

interface CastRow {
  id: string; name: string; projectId: string; measured: boolean;
  heightCm: number | null; chestCm: number | null; waistCm: number | null; hipsCm: number | null;
  shoeSize: string | null; bodyType: string | null;
}
type Read = { state: 'loading' } | { state: 'refused' } | { state: 'failed' } | { state: 'ok'; productions: { id: string; title: string }[]; characters: CastRow[] };

const cm = (v: number | null): string => (v === null ? '—' : `${v} cm`);

export function SizeUniverseCast(): React.ReactElement {
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const [only, setOnly] = useState('');
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const r = await fetch('/api/size-universe/cast', { cache: 'no-store' });
        const body = await r.json().catch(() => null) as { productions?: { id: string; title: string }[]; characters?: CastRow[] } | null;
        if (!live) return;
        if (r.status === 403) { setRead({ state: 'refused' }); return; }
        setRead(r.ok && Array.isArray(body?.characters) && Array.isArray(body?.productions)
          ? { state: 'ok', productions: body.productions, characters: body.characters } : { state: 'failed' });
      } catch {
        if (live) setRead({ state: 'failed' });
      }
    })();
    return () => { live = false; };
  }, []);

  if (read.state === 'loading') return <p className="know__hint" aria-live="polite">Reading your cast’s sizes…</p>;
  if (read.state === 'refused') return <p className="know__hint" data-testid="size-cast-refused">Your cast’s sizes are kept for the costume team.</p>;
  if (read.state === 'failed') return <p className="tprof__error" role="alert" data-testid="size-cast-unread">Your cast’s sizes could not be read. Nothing here is guessed; reload to try again.</p>;
  const titleOf = new Map(read.productions.map((p) => [p.id, p.title]));
  const shown = read.characters.filter((c) => only === '' || c.projectId === only);
  return (
    <div className="suv__cast" data-testid="size-cast">
      <label className="gig__field suv__filter"><span>Production</span>
        <select className="phx__input" value={only} onChange={(e) => setOnly(e.target.value)} data-testid="size-cast-filter">
          <option value="">Every production</option>
          {read.productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
      </label>
      {read.characters.length === 0 ? (
        <p className="prj__empty" data-testid="size-cast-none">No characters yet: they come from each production’s script, as the parser reads it.</p>
      ) : shown.length === 0 ? (
        <p className="know__hint" data-testid="size-cast-none-here">This production has no characters yet.</p>
      ) : (
        <div className="suv__table-wrap">
          <table className="suv__table" data-testid="size-cast-table" data-count={shown.length}>
            <thead>
              <tr><th scope="col">Character</th><th scope="col">Production</th><th scope="col">Height</th><th scope="col">Chest</th><th scope="col">Waist</th><th scope="col">Hips</th><th scope="col">Shoe</th><th scope="col">Body type</th></tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} data-testid="size-cast-row" data-character={c.id} data-measured={c.measured ? 'true' : 'false'}>
                  <th scope="row"><Link href={hrefFor('character', c.id)} data-testid="size-cast-link">{c.name}</Link></th>
                  <td>{titleOf.get(c.projectId) ?? 'A production'}</td>
                  {c.measured ? (
                    <>
                      <td>{cm(c.heightCm)}</td><td>{cm(c.chestCm)}</td><td>{cm(c.waistCm)}</td><td>{cm(c.hipsCm)}</td>
                      <td>{c.shoeSize ?? '—'}</td><td>{c.bodyType ?? '—'}</td>
                    </>
                  ) : <td colSpan={6} className="suv__unmeasured" data-testid="size-cast-unmeasured">Not measured yet</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
