/**
 * Turning a law library document into a file: sir's export glue (his `exportDoc`), shared by the five tabs and by the
 * reviewer's Design reviews drawer.
 *
 *   PDF and Word   every picture the document names is fetched first, its size read from the JPEG itself, then the
 *                  file is written in the browser and downloaded.
 *   HTML           the document's markup with each picture inlined as a data URL, so the viewer (a sandboxed frame
 *                  with no origin, which sends no cookie) shows it, and the downloaded .html works on its own.
 *
 * A picture that cannot be read refuses the export in words: a dossier silently missing its front view would be a
 * confident falsehood (the writers refuse a named picture that was not handed over, and so does this).
 */
import { imageKeys, type LawDoc } from './docs';
import { DOCX_MIME, PDF_MIME, browserMeasure, download, fileName, jpegInfo, toDocx, toHtml, toPdf, type ExportImage } from './export';

export type LawExportFormat = 'pdf' | 'docx' | 'html';

export type LawExportResult =
  | { readonly kind: 'downloaded'; readonly name: string }
  | { readonly kind: 'html'; readonly title: string; readonly html: string; readonly name: string }
  | { readonly kind: 'failed'; readonly message: string };

async function readPictures(doc: LawDoc, src: (key: string) => string): Promise<Map<string, ExportImage> | string> {
  const pictures = new Map<string, ExportImage>();
  for (const key of imageKeys(doc)) {
    let bytes: Uint8Array;
    try {
      const r = await fetch(src(key), { credentials: 'same-origin' });
      if (!r.ok) return `A picture in this document could not be read (${r.status}). Try again, or remove it and add it again.`;
      bytes = new Uint8Array(await r.arrayBuffer());
    } catch {
      return 'A picture in this document could not be read. Check the connection and try again.';
    }
    const info = jpegInfo(bytes);
    if (info === null) return 'A picture in this document is not a JPEG the file can carry. Remove it and add it again.';
    pictures.set(key, { bytes, w: info.w, h: info.h });
  }
  return pictures;
}

function dataUrl(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/jpeg;base64,${btoa(s)}`;
}

/** Writes `doc` as `format`. `src` gives a picture's address by its key (its sha256). */
export async function exportLawDoc(doc: LawDoc, format: LawExportFormat, src: (key: string) => string): Promise<LawExportResult> {
  const pictures = await readPictures(doc, src);
  if (typeof pictures === 'string') return { kind: 'failed', message: pictures };
  try {
    if (format === 'html') {
      const html = toHtml(doc, (key) => {
        const p = pictures.get(key);
        return p === undefined ? '' : dataUrl(p.bytes);
      });
      return { kind: 'html', title: doc.title, html, name: fileName(doc, 'html') };
    }
    const name = fileName(doc, format);
    if (format === 'pdf') download(toPdf(doc, pictures, browserMeasure()), name, PDF_MIME);
    else download(toDocx(doc, pictures), name, DOCX_MIME);
    return { kind: 'downloaded', name };
  } catch (error) {
    return { kind: 'failed', message: error instanceof Error && error.message !== '' ? `The file could not be built: ${error.message}` : 'The file could not be built.' };
  }
}
