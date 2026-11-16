/**
 * A REQUEST AS A JOB CARD (A4) — the sheet a workshop pins to the work on its
 * floor, printed from the request's page on either side of the Tailor Network.
 *
 * What is known is printed as it stands: the production, who sent it and when,
 * the due date, the status when printed, quantity and budget where given, the
 * brief, and each item the request is about. What happens on the floor is NOT
 * known here, so it is left blank for a pen — the stages, the fitting dates and
 * the hand-over. Nothing on the sheet is filled in for the page.
 *
 * The reference is the request's own id, shortened the way a pattern's code is
 * (`PT-<id8>`): it names this request and no other, so it can be read out over
 * the phone. The page around it owns the session and the toolbar.
 */
import { money } from '../lib/money';
import { ITEM_KIND_LABEL, STATUS_LABEL, dayText, senderText, type RequestDetail, type ResolvedItem } from '../lib/tailor-requests';
import { ReaderDay } from './ReaderDay';
import { SamplePrintNote } from './SamplePrintNote';

/** "JOB-245093CF": the first eight characters of the request's id. */
export function jobRef(requestId: string): string {
  return `JOB-${requestId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** The stages a garment passes through on a tailoring floor, ticked by hand. */
const STAGES = ['Cutting', 'Stitching', 'Trial / fitting', 'Alterations', 'Finishing', 'Pressing', 'Packed'] as const;

/** One item in words — the same words the request's page uses for it. */
function itemWords(item: ResolvedItem): { title: string; lines: string[] } {
  const kind = ITEM_KIND_LABEL[item.kind] ?? 'Item';
  if (item.missing) return { title: `This ${kind.toLowerCase()} no longer exists.`, lines: [] };
  const where = [item.scene, item.characterName].filter((x): x is string => x !== null).join(' · ');
  const extra = item.caption === null ? [] : [item.caption];
  if (item.costume !== undefined) {
    return {
      title: item.costume.label,
      lines: [...(item.costume.garments.length === 0 ? ['Not described yet — no garment list'] : [item.costume.garments.join(' · ')]), ...extra],
    };
  }
  if (item.pattern !== undefined) {
    return {
      title: `${item.pattern.code} · ${item.pattern.name}`,
      lines: [item.pattern.sizes === null ? 'Sizes not given' : `Sizes ${item.pattern.sizes}`, item.pattern.fileName, ...extra],
    };
  }
  if (item.inventory !== undefined) {
    return { title: item.inventory.name, lines: [`${item.inventory.quantity} ${item.inventory.unit}`, ...extra] };
  }
  if (item.material !== undefined) {
    const m = item.material;
    const qty = [m.quantity, m.unit].filter((x): x is string => x !== null).join(' ');
    return {
      title: m.title,
      lines: [[m.direction === 'send' ? 'We are sending' : 'To arrange', qty, m.supplier].filter((x): x is string => x !== null && x !== '').join(' · '), ...extra],
    };
  }
  if (item.budget !== undefined) {
    const b = item.budget;
    return {
      title: where === '' ? 'A budget line' : where,
      lines: [`${b.garments} × ${money(b.perGarmentMinor, b.currency)} = ${money(b.totalMinor, b.currency)}`, ...extra],
    };
  }
  if (item.shipment !== undefined) {
    const s = item.shipment;
    return {
      title: `${s.courierName ?? 'No courier'} · ${s.trackingRef === null ? `AWB to be assigned by ${s.courierName ?? 'the courier'}` : `AWB ${s.trackingRef}`}`,
      lines: [`Pickup ${s.pickupOn === null ? 'date to be confirmed' : dayText(s.pickupOn) ?? s.pickupOn}`, ...extra],
    };
  }
  if (item.guide !== undefined) {
    return {
      title: `${item.scene ?? (item.sceneKey === null ? 'All scenes' : 'A scene no longer in the breakdown')}${item.guide.shot === null ? '' : ` · ${item.guide.shot}`}`,
      lines: [`${item.guide.characters.join(', ')} · ${item.guide.values} value${item.guide.values === 1 ? '' : 's'}`, ...extra],
    };
  }
  if (item.image !== undefined) return { title: item.image.title ?? 'Image', lines: [...(where === '' ? [] : [where]), ...extra] };
  return { title: item.characterName ?? (where === '' ? kind : where), lines: extra };
}

export function JobCardSheet({ detail, demo }: { detail: RequestDetail; demo: boolean }): React.ReactElement {
  const r = detail.request;
  const where = [r.project.type, r.project.house].filter((x): x is string => x !== null).join(' · ');
  return (
    <>
      <SamplePrintNote demo={demo} />
      <header className="print-sheet__header jobcard__head">
        <div className="jobcard__head-text">
          <p className="print-sheet__org">{r.vendor.name} · Job card</p>
          <h1 className="print-sheet__title" data-testid="job-card-subject">{r.subject}</h1>
          <dl className="print-sheet__meta">
            <dt>Production</dt><dd data-testid="job-card-production">{r.project.title}{where === '' ? '' : ` — ${where}`}</dd>
            <dt>Sent by</dt><dd>{senderText(r)}{r.createdAt === null ? null : <>, <ReaderDay iso={r.createdAt} testId="job-card-sent" /></>}</dd>
            <dt>Due</dt><dd data-testid="job-card-due">{r.dueOn === null ? 'No due date' : dayText(r.dueOn)}</dd>
            <dt>Status</dt><dd data-testid="job-card-status">{STATUS_LABEL[r.status]} when printed, <ReaderDay iso={null} testId="job-card-printed" /></dd>
            {r.quantity === null ? null : <><dt>Quantity</dt><dd data-testid="job-card-quantity">×{r.quantity}</dd></>}
            {r.budget === null ? null : <><dt>Budget</dt><dd className="print-sheet__value" data-testid="job-card-budget">{money(r.budget.minor, r.budget.currency)}</dd></>}
          </dl>
        </div>
        <div className="jobcard__ref"><small>Ref</small><b data-testid="job-card-ref">{jobRef(r.id)}</b></div>
      </header>

      <section className="print-sheet__block">
        <h2 className="print-sheet__section-title">The brief</h2>
        {r.note === null
          ? <p className="print-sheet__unset" data-testid="job-card-brief">No note was written with this request.</p>
          : <p className="jobcard__brief" data-testid="job-card-brief">{r.note}</p>}
      </section>

      {detail.items.length === 0 ? null : (
        <section className="print-sheet__block">
          <h2 className="print-sheet__section-title">What it is about <span className="jobcard__n">{detail.items.length}</span></h2>
          <ul className="jobcard__items">
            {detail.items.map((it) => {
              const words = itemWords(it);
              const img = it.missing ? null : it.image?.url ?? null;
              return (
                <li key={it.id} data-testid="job-card-item" data-item={it.id}>
                  {img === null ? <span className="jobcard__kind">{ITEM_KIND_LABEL[it.kind] ?? 'Item'}</span> : <img src={img} alt="" />}
                  <div><b>{words.title}</b>{words.lines.map((l, i) => <small key={`${it.id}-${String(i)}`}>{l}</small>)}</div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="print-sheet__block">
        <h2 className="print-sheet__section-title">On the floor</h2>
        <table className="print-sheet__table jobcard__stages" data-testid="job-card-stages">
          <thead><tr><th>Stage</th><th>Done</th><th>Date</th><th>By</th><th>Notes</th></tr></thead>
          <tbody>
            {STAGES.map((s) => (
              <tr key={s}><td>{s}</td><td><span className="jobcard__box" aria-hidden="true" /></td><td /><td /><td /></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="print-sheet__block jobcard__fill">
        <div><span>First fitting</span></div>
        <div><span>Second fitting</span></div>
        <div><span>Final fitting</span></div>
        <div><span>Handed over by</span></div>
        <div><span>Received by</span></div>
        <div><span>Date</span></div>
      </section>

      <p className="print-sheet__footer">
        Printed from the request in the Tailor Network. The stages, dates and signatures are left for a pen — nothing on
        this card says they have happened.
      </p>
    </>
  );
}
