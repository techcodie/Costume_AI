/**
 * A picture shrunk in the browser before it is sent (sir's `resizeImg`, 16 December 2026), exactly as his page does
 * it: drawn on a white ground (a transparent PNG does not turn black), at most `max` pixels on its longer side and
 * never enlarged, and written as a JPEG at `quality`. The API keeps JPEGs only, and checks the width and height sent
 * against the JPEG's own (POST /v1/fashion-law/images), which are the canvas's.
 *
 * Browser only. A file the browser cannot read as a picture gives null.
 */

export interface ShrunkPicture { readonly dataUrl: string; readonly width: number; readonly height: number }

/** A dossier view: 900px, quality 0.8 (his `resizeImg(f, 900, .8)`). */
export const VIEW_PICTURE = { max: 900, quality: 0.8 } as const;
/** A matter's attached image: a 320px picture, quality 0.7 (his `resizeImg(f, 320, .7)`). */
export const MATTER_PICTURE = { max: 320, quality: 0.7 } as const;

export function shrinkPicture(file: Blob, size: { readonly max: number; readonly quality: number }): Promise<ShrunkPicture | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, size.max / Math.max(im.naturalWidth, im.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(im.naturalWidth * k));
      canvas.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = canvas.getContext('2d');
      if (g === null) { resolve(null); return; }
      g.fillStyle = '#fff';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(im, 0, 0, canvas.width, canvas.height);
      resolve({ dataUrl: canvas.toDataURL('image/jpeg', size.quality), width: canvas.width, height: canvas.height });
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    im.src = url;
  });
}
