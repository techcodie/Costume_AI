'use client';

/**
 * A MOMENT, AS THE READER'S DAY — "14 Nov 2026" in the timezone of the browser
 * reading it.
 *
 * A timestamp is an instant, and which calendar day it fell on depends on where
 * the reader is. A server would print the SERVER's day — UTC on a hosted box —
 * which is the wrong date for anyone east of Greenwich between their midnight
 * and UTC's. So the day is worked out in the browser after it loads, and the
 * element is blank until then rather than briefly wrong. (A `YYYY-MM-DD` due
 * date is a day already and needs none of this: `dayText`.)
 *
 * `iso` null is "now" — the day a sheet is printed.
 */
import { useEffect, useState } from 'react';

export function ReaderDay({ iso, testId }: { iso: string | null; testId?: string }): React.ReactElement {
  const [text, setText] = useState('');
  useEffect(() => {
    const at = iso === null ? new Date() : new Date(iso);
    setText(Number.isNaN(at.getTime()) ? '' : at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }));
  }, [iso]);
  return <time dateTime={iso ?? undefined} data-testid={testId} data-ready={text === '' ? 'false' : 'true'}>{text}</time>;
}
