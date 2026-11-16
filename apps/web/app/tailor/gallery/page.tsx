/**
 * The desk's MY GALLERY (Update 3, Prompt 4b; preview25 `galleryHTML`): the
 * workshop's own catalogue, which every production that works with it sees on
 * the workshop's profile. One component on both sides (`TailorCatalogue`).
 */
import type { Metadata } from 'next';

import { TailorCatalogue } from '../../../components/TailorCatalogue';
import { TailorShell } from '../../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'My Gallery — Tailor Desk' };

export default function DeskGalleryPage(): React.ReactElement {
  return (
    <TailorShell tab="gallery">
      {(me) => <TailorCatalogue vendorId={me.workshop.id} vendorName={me.workshop.name} side="workshop" />}
    </TailorShell>
  );
}
