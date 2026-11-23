/**
 * A SHIPPING LABEL, PRINTED — A6, centred on an A4 sheet (preview25's "Print
 * label"; Update 3, Prompt 3b).
 *
 * THE AWB IS THE COURIER'S, OR IT IS NOT PRINTED. Until the courier has issued
 * one, the label says who will assign it. There is no barcode: the design drew
 * one from the clock, and a barcode of digits that are not a real AWB is a
 * picture of a claim.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../../measurements/specs/[id]/print/PrintButtonClient';
import { ApiUnreachable, NoSessionPrint } from '../../../../../../components/StatePanels';
import { apiFetch, readSession } from '../../../../../../lib/proxy';
import { dayText } from '../../../../../../lib/tailor-requests';
import { hrefFor } from '../../../../../../lib/entities';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Shipping label — print' };

interface Shipment {
  id: string; courierName: string | null; trackingRef: string | null; status: string; toLabel: string;
  lengthCm: number | null; widthCm: number | null; heightCm: number | null; weightKg: number | null;
  pickupOn: string | null; pickupSlot: string | null; pickupAddress: string | null; deliverAddress: string | null;
  vendorName: string | null;
}

export default async function ShippingLabel({ params }: { params: Promise<{ id: string; shipmentId: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this label" />;
  const { id, shipmentId } = await params;
  let s: Shipment | undefined;
  try {
    const r = await apiFetch<{ shipments?: Shipment[] }>(session, `/v1/projects/${session.projectId}/shipments?vendorId=${encodeURIComponent(id)}`);
    if (!r.ok) throw new Error(String(r.status));
    // By id only: a label prints the shipment it was asked for, never "the first one".
    s = (r.body.shipments ?? []).find((x) => x.id === shipmentId);
  } catch {
    return <main className="print-sheet"><ApiUnreachable what="this label" /></main>;
  }
  if (s === undefined) {
    return <main className="print-sheet"><p data-testid="label-missing">No shipment by that id from this workshop in this production.</p></main>;
  }
  const box = s.lengthCm === null || s.widthCm === null || s.heightCm === null ? null : `${s.lengthCm} × ${s.widthCm} × ${s.heightCm} cm`;
  return (
    <main className="print-sheet tshp__print" data-testid="label-print">
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref={hrefFor('vendor', id, { view: 'shipping' })} backLabel="Back to Shipping" /></div>
      <article className="tshp__a6">
        <header className="tshp__a6-head">
          <b>{s.courierName ?? 'No courier assigned'}</b>
          <span data-testid="label-awb">{s.trackingRef === null ? `AWB to be assigned by ${s.courierName ?? 'the courier'}` : `AWB ${s.trackingRef}`}</span>
        </header>
        <div className="tshp__a6-body">
          <div><small>From</small><p>{s.vendorName ?? 'The workshop'}</p>{s.pickupAddress === null ? null : <p>{s.pickupAddress}</p>}</div>
          <div><small>To</small><p>{s.deliverAddress ?? s.toLabel}</p></div>
        </div>
        <footer className="tshp__a6-foot">
          <span>{box ?? 'Box not recorded'}{s.weightKg === null ? '' : ` · ${s.weightKg} kg`}</span>
          <span>Pickup {s.pickupOn === null ? 'date to be confirmed' : dayText(s.pickupOn)}{s.pickupSlot === null ? '' : ` · ${s.pickupSlot}`}</span>
        </footer>
      </article>
      <p className="print-sheet__footer no-print">The courier&rsquo;s system is not connected; this label is a preview of what was recorded.</p>
    </main>
  );
}
