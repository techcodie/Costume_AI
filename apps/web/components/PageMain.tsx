'use client';

import { useEffect, useState } from 'react';

/**
 * THE PAGE'S <main>, AND WHETHER IT CAN ANSWER YET.
 *
 * Since Update 5's Prompt 15j every route streams in behind a skeleton, and
 * React 19.2 holds a streamed page back for a moment before it shows it — so a
 * document's load event no longer means the page has hydrated. A file chosen, a
 * key pressed or an option picked before React attaches its handlers goes
 * nowhere. `data-page-hydrated` says when the page can answer: "false" in the
 * server's HTML, "true" once this has mounted. Its own name, not the forms'
 * `data-hydrated` (AccountForm, SceneStudio, DesignerCreate): seventy-odd tests
 * find a form by a bare `[data-hydrated="true"]`, and a second element
 * carrying it would make every one of them ambiguous.
 *
 * The <main> keeps its id, class and tabIndex: the skip link lands here.
 */
export function PageMain({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }): React.ReactElement {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  return (
    <main className="sv-main" id="main" tabIndex={-1} style={style} data-page-hydrated={hydrated ? 'true' : 'false'}>
      {children}
    </main>
  );
}
