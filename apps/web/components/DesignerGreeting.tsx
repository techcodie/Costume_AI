'use client';

/**
 * "Good morning, <name>" — by the viewer's own clock, so it is computed in the
 * browser; the server does not know the viewer's time zone. Before hydration it
 * says "Hello", which is never wrong. (The quick note that lived beside it is
 * on Designer House's AI Research tab now, with the notes it adds to.)
 */
import { useEffect, useState } from 'react';

export function DesignerGreeting({ name }: { name: string }): React.ReactElement {
  const [part, setPart] = useState<string | null>(null);
  useEffect(() => {
    const h = new Date().getHours();
    setPart(h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');
  }, []);
  return <h2 className="dhome__greet" data-testid="designer-greeting">{part ?? 'Hello'}, <em>{name}</em></h2>;
}
