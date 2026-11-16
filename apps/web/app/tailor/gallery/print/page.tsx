/**
 * MY GALLERY, PRINTED (A4) — the desk's "Download PDF catalogue" (Update 3,
 * Prompt 4b; preview25 `printGallery`). The same sheet a production prints from
 * the workshop's profile (`CataloguePrintSheet`), read as the workshop.
 *
 * No navigation, as every print surface; without a workshop session it refuses
 * in words rather than printing an empty sheet.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../measurements/specs/[id]/print/PrintButtonClient';
import { CataloguePrintSheet } from '../../../../components/CataloguePrintSheet';
import { DeskPrintFailed, DeskPrintGate } from '../../../../components/TailorShell';
import type { DeskMe } from '../../../../lib/desk';
import { deskFetch, readTailorSession } from '../../../../lib/tailor-session';
import type { Catalogue } from '../../../../lib/tailors';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'My Gallery — print' };

export default async function DeskGalleryPrint(): Promise<React.ReactElement> {
  const session = await readTailorSession();
  if (session === null) return <DeskPrintGate what="this gallery" closed={false} />;
  let data: Catalogue;
  let demo: boolean;
  try {
    const [gallery, me] = await Promise.all([deskFetch<Catalogue>(session, '/gallery'), deskFetch<DeskMe>(session, '/me')]);
    if (gallery.status === 401 || me.status === 401) return <DeskPrintGate what="this gallery" closed />;
    if (!gallery.ok || !me.ok) return <DeskPrintFailed what="this gallery" />;
    data = gallery.body;
    demo = me.body.demo;
  } catch {
    return <DeskPrintFailed what="this gallery" />;
  }
  return (
    <main className="print-sheet" data-testid="catalogue-print">
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref="/tailor/gallery" backLabel="Back to My Gallery" /></div>
      <CataloguePrintSheet data={data} demo={demo} />
    </main>
  );
}
