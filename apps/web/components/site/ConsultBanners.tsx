'use client';

/**
 * SIR'S CONSULT US BANNERS (0169; his CMS, Menus and pages → Banners: "Banners
 * shown on the Consult us page, one full-width card at a time"). The ones an
 * admin switched on, in his order, each in its own tint. They turn every six
 * seconds, and stay put while the pointer or the keyboard is on them, and
 * under reduced motion; the dots choose one.
 */
import { useEffect, useState } from 'react';

import type { SiteBanner } from '../../lib/site-server';
import { cx } from '../cms/format';

const EVERY_MS = 6000;

export function ConsultBanners({ banners }: { banners: readonly SiteBanner[] }): React.ReactElement | null {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (banners.length < 2 || held || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const t = window.setInterval(() => setAt((i) => (i + 1) % banners.length), EVERY_MS);
    return () => window.clearInterval(t);
  }, [banners.length, held]);
  const b = banners[at % Math.max(banners.length, 1)];
  if (b === undefined) return null;
  return (
    <section className={cx('site bnr')} aria-label="From the CostumeAI team" data-testid="consult-banners"
      onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div key={b.id} className={cx('bnr-c')} style={{ '--cms-tint': b.tint } as React.CSSProperties} data-testid="consult-banner" data-banner={b.id}>
        <b>{b.title}</b>
        {b.text === '' ? null : <p>{b.text}</p>}
      </div>
      {banners.length > 1 ? (
        <div className={cx('bnr-dots')}>
          {banners.map((x, i) => (
            <button key={x.id} type="button" aria-label={`Banner ${i + 1} of ${banners.length}: ${x.title}`} aria-current={i === at % banners.length}
              onClick={() => setAt(i)} data-testid="consult-banner-dot" />
          ))}
        </div>
      ) : null}
    </section>
  );
}
