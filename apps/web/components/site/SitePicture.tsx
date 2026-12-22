'use client';

/**
 * A CMS picture as a PUBLIC page draws it: dropped, not drawn broken, when its address does not answer with a
 * picture (a reference-only picture since 0237, or one the CMS never recorded: lib/site-picture.ts). The CMS's own
 * editors pass `whenGone`, a placeholder saying the site leaves it out, so an admin sees a place to fix and not a
 * broken picture.
 */
import { useEffect, useRef, useState } from 'react';

import { pictureFailed, shownPicture } from '../../lib/site-picture';

type Props = Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'onError'> & { src: string; alt: string; whenGone?: React.ReactElement };

export function SitePicture({ src, alt, whenGone, ...rest }: Props): React.ReactElement | null {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // A server-drawn page's picture can fail before React is listening; it is caught when the page comes alive.
  useEffect(() => {
    const img = ref.current;
    if (img !== null && pictureFailed(img)) setFailed(src);
  }, [src]);
  const shown = shownPicture(src, failed);
  if (shown === null) return whenGone ?? null;
  // eslint-disable-next-line @next/next/no-img-element -- a picture the CMS stored, by its own path
  return <img ref={ref} src={shown} alt={alt} {...rest} onError={() => setFailed(shown)} />;
}
