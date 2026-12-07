'use client';

/**
 * SIR'S MEASUREMENTS LIBRARY (`VIEWS.measure`, `meForm`): "Every body
 * measurement users can record, and how to take it". His page bar, four
 * tiles, his table, Add measurement, Edit, Delete. His 22 definitions are
 * seeded (0167), word for word.
 *
 * What is published is the how-to-measure guide users read where they record
 * measurements (the Measurements library and Made to measure).
 */
import { send, useRead } from '../api';
import { Chip, Empty, Note, Nm } from '../bits';
import { Kpi } from '../charts';
import { CmsTable } from '../CmsTable';
import { useCms } from '../CmsShell';
import { MG, uploadCmsImage, type MeasurementRow } from '../content';
import { cx, fmt } from '../format';
import { ConfirmBox, FormModal, useLayer } from '../layer';
import { PageBar } from '../PageBar';

export function MeasurePage(): React.ReactElement {
  const [load, reload] = useRead<{ rows: MeasurementRow[] }>('/api/admin/cms/measurements');
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const done = (): void => { reload(); refreshCounts(); };

  if (load.state === 'loading') return <><PageBar title="Measurements library" /><div className={cx('card')}><Empty>Reading the measurements…</Empty></div></>;
  if (load.state === 'refused') return <><PageBar title="Measurements library" /><Note>{load.error}</Note></>;
  const rows = load.value.rows;

  const form = (r?: MeasurementRow): void => open(
    <FormModal title={r ? 'Edit measurement' : 'Add measurement'} sub={r ? r.ref : 'Appears in Measurements library and Made to measure'} testId="cms-measure-form"
      fields={[
        { k: 'name', l: 'Measurement name', half: true }, { k: 'group', l: 'Body area', t: 'select', o: MG, half: true },
        { k: 'unit', l: 'Unit', t: 'select', o: ['cm', 'in'], half: true }, { k: 'status', l: 'Status', t: 'select', o: ['Published', 'Draft'], half: true },
        // His "Required when a client profile is created". What it does today is mark the measurement Required in the users' guide.
        { k: 'req', l: 'Required for client profiles (marked Required in the guide)', t: 'toggle' },
        { k: 'how', l: 'How to measure (shown to users)', t: 'textarea' },
        { k: 'img', l: 'Guide image', t: 'file' },
      ]}
      vals={r ? { name: r.name, group: r.group, unit: r.unit, status: r.status, req: r.req, how: r.how, img: r.img } : { group: MG[0], unit: 'cm', status: 'Draft', req: false, how: '' }}
      save={async (o) => {
        if (String(o['name'] ?? '').trim() === '') return 'Add a name';
        let image: string | null = null;
        if (o['img'] instanceof File) {
          const up = await uploadCmsImage(o['img'], 'measurement');
          if (up.error !== null) return up.error;
          image = up.sha;
        }
        const body = { name: o['name'], group: o['group'], unit: o['unit'], status: o['status'], req: o['req'] === true, how: o['how'], image };
        const x = r ? await send(`/api/admin/cms/measurements/${r.id}`, 'PUT', body) : await send('/api/admin/cms/measurements', 'POST', body);
        if (x.error !== null) return x.error;
        toast('Saved');
        done();
        return null;
      }} />,
  );
  const remove = (r: MeasurementRow): void => open(
    <ConfirmBox msg={`Delete "${r.name}"?`} label="Delete" onYes={async () => {
      const x = await send(`/api/admin/cms/measurements/${r.id}`, 'DELETE');
      if (x.error !== null) return x.error;
      toast('Deleted');
      done();
      return null;
    }} />,
  );

  return (
    <div data-testid="cms-page-measure">
      <PageBar title="Measurements library" />
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Measurements" v={fmt(rows.length)} d={`${fmt(rows.filter((m) => m.status === 'Published').length)} published`} k="#8b6cf0" ico="ruler" testId="kpi-measurements" /></div>
        <div className={cx('c3')}><Kpi l="Required fields" v={fmt(rows.filter((m) => m.req).length)} d="for client profiles" k="#d98a1d" ico="check" testId="kpi-required" /></div>
        <div className={cx('c3')}><Kpi l="With guide image" v={fmt(rows.filter((m) => m.img !== null).length)} d="upload more" k="#1f9a7b" ico="image" testId="kpi-guide-images" /></div>
        <div className={cx('c3')}><Kpi l="Body areas" v={fmt(MG.length)} d="groups" k="#e0527a" ico="layers" testId="kpi-areas" /></div>
      </div>
      <div className={cx('card')} data-card>
        <CmsTable<MeasurementRow> id="me" name="measurements" rows={rows} size={12}
          filters={[{ k: 'group', l: 'Body area' }, { k: 'status', l: 'Status' }, { k: 'unit', l: 'Unit' }]}
          search={['name', 'how']} add="Add measurement" onAdd={() => form()}
          cols={[
            { k: 'name', l: 'Measurement', f: (r) => <Nm n={r.name} s={r.ref} /> },
            { k: 'group', l: 'Body area', f: (r) => <span className={cx('chip ch-v')}>{r.group}</span> },
            { k: 'unit', l: 'Unit' },
            { k: 'req', l: 'Required', f: (r) => (r.req ? 'Yes' : 'No'), v: (r) => (r.req ? 'Yes' : 'No') },
            { k: 'how', l: 'How to measure', f: (r) => <span className={cx('sub')} style={{ whiteSpace: 'normal', display: 'block', maxWidth: 360 }}>{r.how}</span> },
            { k: 'img', l: 'Image', f: (r) => (r.img !== null ? <span className={cx('chip ch-g')}>Added</span> : <span className={cx('chip ch-a')}>None</span>), v: (r) => (r.img !== null ? 'Added' : 'None') },
            { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
          ]}
          onRow={(r) => form(r)}
          actions={[
            { l: 'Edit', i: 'pen', fn: (r) => form(r) },
            { l: 'Delete', c: 'no', fn: remove },
          ]} />
      </div>
    </div>
  );
}
