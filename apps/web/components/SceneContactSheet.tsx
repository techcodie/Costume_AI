/**
 * THE CONTACT SHEET ON PAPER — every frame the strip holds, in rows, none cut.
 *
 * The strip on screen is virtualised: it mounts the dozen frames in view. So
 * printing the page printed those dozen, cut at the paper's edge, between the
 * sidebar and the menus — the output came out broken in exactly the way the
 * frames were built to stop. This is the print copy. It is mounted only while
 * the browser prints (`beforeprint` → `afterprint`, as components/ScriptBook.tsx
 * does for the script), so the screen keeps one copy of each frame and a count
 * of frames means one thing. And it is drawn by the SAME SceneCard the strip
 * uses, so paper and screen cannot disagree about a scene.
 *
 * Each frame is an inline block the strip's own width: a row of them is never
 * split across a page, so no frame is cut, and the paper decides how many
 * stand in a row.
 *
 * What a tooltip says on screen, paper cannot: the sheet writes down the
 * meaning of every mark it carries (`printLegend`), and says so when it is not
 * every frame (`printScope`).
 */
'use client';

import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';

import type { Scene } from '../lib/api';
import { printLegend, printScope } from '../lib/scene-frame';
import { SceneCard } from './SceneCard';

export interface ContactSheetProps {
  /** The frames to print: what the strip shows, in its order. */
  scenes: Scene[];
  /** Every frame the script has, added ones included — the "of" in "12 of 66". */
  total: number;
  /** The script's file name, or null for a script stored without one. */
  filename: string | null;
  showNumbers: boolean;
  /** The counts the sheet bar shows: the script's scenes, those added by hand, and the places. */
  counts: { scenes: number; added: number; places: number };
  /** The character the strip is narrowed to, by name, or null. */
  narrowedTo: string | null;
  /** What the find box holds. */
  query: string;
}

const nothing = (): void => {};

export function SceneContactSheet({
  scenes, total, filename, showNumbers, counts, narrowedTo, query,
}: ContactSheetProps): React.ReactElement {
  const scope = printScope(scenes.length, total, narrowedTo, query);
  const legend = printLegend(scenes, showNumbers);
  const added = scenes.some((s) => s.origin === 'added');
  return (
    /* Sir's page classes, so the frames keep their look outside the page they were drawn for. */
    <div className="ss-root ss-own ss-scene strip-print" data-testid="strip-print" data-total={scenes.length}>
      <header className="strip-print__head">
        {/* No name is said as none, never filled in with one. */}
        <h1 className="strip-print__title">{filename ?? 'A script stored without a file name'}</h1>
        <p className="strip-print__counts" data-testid="print-counts">
          Contact sheet · {counts.scenes} {counts.scenes === 1 ? 'scene' : 'scenes'}
          {counts.added > 0 ? ` + ${counts.added} added by hand` : ''}
          {counts.places > 0 ? ` · ${counts.places} ${counts.places === 1 ? 'location' : 'locations'}` : ''}
        </p>
        {scope !== null ? <p className="strip-print__scope" data-testid="print-scope">{scope}</p> : null}
        <p className="strip-print__source" data-testid="print-source">
          Headings, numbers, pages, lengths and who speaks are the parser’s reading of the script
          {added ? ', except in a frame marked ADDED, which a person added' : ''}. Nothing on this
          sheet was written by a model.
        </p>
        {legend.length > 0 ? (
          <dl className="strip-print__legend" data-testid="print-legend">
            {legend.map((entry) => (
              <div key={entry.mark} className="strip-print__mark" data-mark={entry.mark}>
                <dt>{entry.mark}</dt>
                <dd>{entry.means}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </header>
      <div className="strip-print__grid">
        {scenes.map((scene) => (
          <div key={scene.id} className="strip-print__cell" data-testid="print-frame" data-scene={scene.id}>
            <SceneCard scene={scene} selected={false} onSelect={nothing} showNumbers={showNumbers} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The sheet, mounted into the document's body while the browser prints and
 * not otherwise. `flushSync`, because the browser lays the paper out as soon
 * as `beforeprint` returns: an update React has not committed by then prints
 * the screen instead.
 */
export function PrintableContactSheet(props: ContactSheetProps): React.ReactElement | null {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = (): void => { flushSync(() => setPrinting(true)); };
    const after = (): void => { setPrinting(false); };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  return printing ? createPortal(<SceneContactSheet {...props} />, document.body) : null;
}
