'use client';

/**
 * SIR'S COMPONENTS (`VIEWS.components`, `cForm`): "Garments, embroideries,
 * prints, accessories, fabrics". A tile per group (his first four with any
 * components, in his order), his table, Add component, his card editor,
 * Publish / Unpublish, Delete; his page bar and Table | Cards toggle above.
 *
 * A published component shows on the user's Components page for its group,
 * beside the studio's own pictures. Saves counts the people who saved it
 * there.
 */
import { send, useRead } from '../api';
import { Chip, Empty, Note, Nmt } from '../bits';
import { CardEditor } from '../CardEditor';
import { CardsView } from '../CardsView';
import { Kpi } from '../charts';
import { CmsTable } from '../CmsTable';
import { useCms } from '../CmsShell';
import { ERAS, GROUPS, uploadCmsImage, type ComponentRow } from '../content';
import { colAt, cx, fmt, hue } from '../format';
import { ConfirmBox, FormModal, useLayer } from '../layer';
import { PageBar } from '../PageBar';

export function ComponentsPage(): React.ReactElement {
  const [load, reload] = useRead<{ rows: ComponentRow[] }>('/api/admin/cms/components');
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const done = (): void => { reload(); refreshCounts(); };

  if (load.state === 'loading') return <><PageBar title="Components" /><div className={cx('card')}><Empty>Reading the components…</Empty></div></>;
  if (load.state === 'refused') return <><PageBar title="Components" /><Note>{load.error}</Note></>;
  const rows = load.value.rows;

  const edit = (r: ComponentRow): void => open(
    <CardEditor kind="comp" item={{ ...r, region: r.region ?? '' }} style={r.card} cardImgUrl={r.cardImgUrl} itemImgUrl={r.imgUrl} onSaved={done} />,
  );
  const setStatus = async (id: string, status: string, said: string): Promise<void> => {
    const r = await send('/api/admin/cms/components/status', 'POST', { ids: [id], status });
    if (r.error !== null) { toast(r.error); return; }
    toast(said);
    done();
  };
  const add = (): void => open(
    <FormModal title="Add component" sub="Appears in the Components library" testId="cms-component-form"
      fields={[
        { k: 'name', l: 'Name', half: true }, { k: 'cat', l: 'Group', t: 'select', o: GROUPS, half: true },
        { k: 'era', l: 'Era', t: 'select', o: ERAS, half: true }, { k: 'region', l: 'Region', half: true },
        { k: 'status', l: 'Status', t: 'select', o: ['Published', 'Draft'], half: true }, { k: 'img', l: 'Reference image', t: 'file' },
      ]}
      vals={{ cat: 'Garments', era: 'Regional', status: 'Draft' }}
      save={async (o) => {
        if (String(o['name'] ?? '').trim() === '') return 'Add a name';
        let image: string | null = null;
        if (o['img'] instanceof File) {
          const up = await uploadCmsImage(o['img'], 'component');
          if (up.error !== null) return up.error;
          image = up.sha;
        }
        const r = await send('/api/admin/cms/components', 'POST', { name: o['name'], cat: o['cat'], era: o['era'], region: o['region'], status: o['status'], image });
        if (r.error !== null) return r.error;
        toast('Saved');
        done();
        return null;
      }} />,
  );
  const remove = (r: ComponentRow): void => open(
    <ConfirmBox msg={`Delete "${r.name}"? This removes it from the Studio.`} label="Delete" onYes={async () => {
      const x = await send(`/api/admin/cms/components/${r.id}`, 'DELETE');
      if (x.error !== null) return x.error;
      toast('Deleted');
      done();
      return null;
    }} />,
  );

  /* His `by(DB.comp, c => c.cat)`, sliced to four: the groups that have components, in his order. */
  const tiles = GROUPS.map((g, i) => ({ g, i, all: rows.filter((c) => c.cat === g) })).filter((t) => t.all.length > 0).slice(0, 4);
  const table = (
    <>
      {tiles.length > 0 ? (
        <div className={cx('bento')} style={{ marginBottom: 14 }}>
          {tiles.map((t) => (
            <div key={t.g} className={cx('c3')}>
              <Kpi l={t.g} v={fmt(t.all.length)} d={`${fmt(t.all.filter((c) => c.status === 'Published').length)} published`} k={colAt(t.i)} ico="layers" testId={`kpi-group-${t.g}`} />
            </div>
          ))}
        </div>
      ) : null}
      <div className={cx('card')} data-card>
        <CmsTable<ComponentRow> id="cp" name="components" rows={rows} size={12}
          filters={[{ k: 'cat', l: 'Group' }, { k: 'era', l: 'Era' }, { k: 'region', l: 'Region' }, { k: 'status', l: 'Status' }]}
          search={['name', 'ref', 'region']} add="Add component" onAdd={add}
          cols={[
            { k: 'name', l: 'Component', f: (r) => <Nmt n={r.name} s={r.ref} tint={colAt(hue(r.id))} img={r.imgUrl} /> },
            { k: 'cat', l: 'Group', f: (r) => <span className={cx('chip ch-v')}>{r.cat}</span> },
            { k: 'era', l: 'Era' },
            { k: 'region', l: 'Region', f: (r) => r.region ?? '-' },
            { k: 'imgs', l: 'Images', a: 'right' },
            { k: 'saves', l: 'Saves', a: 'right', f: (r) => fmt(r.saves) },
            { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
          ]}
          onRow={edit}
          actions={[
            { l: 'Edit card', i: 'pen', fn: edit },
            { l: 'Publish', c: 'ok', fn: (r) => void setStatus(r.id, 'Published', 'Published'), if: (r) => r.status !== 'Published' },
            { l: 'Unpublish', fn: (r) => void setStatus(r.id, 'Draft', 'Moved to draft'), if: (r) => r.status === 'Published' },
            { l: 'Delete', c: 'no', i: 'trash', ico: true, fn: remove },
          ]} />
      </div>
    </>
  );

  return (
    <div data-testid="cms-page-components">
      <PageBar title="Components" />
      <CardsView view="components" kind="comp" rows={rows} table={table} onOpen={edit} />
    </div>
  );
}
