'use client';

/**
 * SIR'S PROPOSALS (`VIEWS.proposals`): read only. Every proposal a studio sent
 * to a production house, as Sent, Viewed (the house opened the production in
 * its portal while the proposal waited for it), Accepted or Declined. A draft
 * is the studio's own and is not listed. Read from app.cms_proposals() (0168).
 *
 * Where this departs from his file, and why: a proposal carries no price, so
 * there is no Value column and Accepted shows a count, not a sum of rupees.
 */
import { useRead } from '../api';
import { Chip, Nm } from '../bits';
import { Kpi } from '../charts';
import { CmsTable, type Col } from '../CmsTable';
import { ago, cx, fmt, pct } from '../format';
import { Reading } from './commerce-common';

interface Proposal { id: string; ref: string; title: string; from: string; fromOrg: string; to: string; at: string; status: string }

export function ProposalsPage(): React.ReactElement {
  const [load] = useRead<{ proposals: Proposal[] }>('/api/admin/cms/proposals');
  return <Reading load={load}>{(d) => <Proposals rows={d.proposals} />}</Reading>;
}

function Proposals({ rows }: { rows: Proposal[] }): React.ReactElement {
  const now = Date.now();
  const of = (s: string): number => rows.filter((r) => r.status === s).length;
  const cols: Col<Proposal>[] = [
    { k: 'title', l: 'Proposal', f: (r) => <Nm n={r.title} s={r.ref} /> },
    { k: 'from', l: 'From', f: (r) => <Nm n={r.from} s={r.fromOrg} /> },
    { k: 'to', l: 'To' },
    { k: 'at', l: 'Sent', f: (r) => ago(r.at, now) },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Sent" v={fmt(rows.length)} d="all time" k="#8b6cf0" ico="send" testId="kpi-sent" /></div>
        <div className={cx('c3')}><Kpi l="Accepted" v={fmt(of('Accepted'))} d={rows.length === 0 ? 'none sent yet' : `${pct(of('Accepted'), rows.length)}% of sent`} k="#1f9a7b" ico="check" testId="kpi-accepted" /></div>
        <div className={cx('c3')}><Kpi l="Viewed" v={fmt(of('Viewed'))} d="not yet answered" k="#d98a1d" ico="eye" testId="kpi-viewed" /></div>
        <div className={cx('c3')}><Kpi l="Declined" v={fmt(of('Declined'))} d="" k="#c33" ico="x" testId="kpi-declined" /></div>
      </div>
      <div className={cx('card')} data-card>
        <CmsTable<Proposal> id="po" name="proposals" rows={rows} cols={cols} filters={[{ k: 'status', l: 'Status' }]} search={['ref', 'from', 'to', 'title']} />
      </div>
    </>
  );
}
