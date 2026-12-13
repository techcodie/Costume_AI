'use client';

/**
 * SIR'S AUDIENCES AND LISTS (Costume CMS, 14 December: VIEWS.mkaud). His
 * three figures, the saved audiences, the imported CSV lists and the tags,
 * each with its Delete, and "Import a CSV list". Every figure is counted by
 * the database (app.cms_mk_audiences, 0215): a saved audience's number is the
 * people its filter finds today, not when it was saved.
 */
import { useState } from 'react';

import { send, useRead } from '../api';
import { Btn, Empty, Note } from '../bits';
import { cx, fmt } from '../format';
import { ConfirmBox, useLayer } from '../layer';
import { ImportCsv } from '../marketing/Audience';
import { asSpec, type Audiences } from '../marketing/model';

export function MarketingAudiences(): React.ReactElement {
  const { open, toast } = useLayer();
  const [load, reload] = useRead<Audiences>('/api/admin/cms/marketing/audiences');
  const [tag, setTag] = useState('');

  const del = (what: string, path: string, done: string): void => {
    open(<ConfirmBox msg={what} label="Delete" onYes={async () => {
      const r = await send(path, 'DELETE');
      if (r.error !== null) return r.error;
      toast(done);
      reload();
      return null;
    }} />);
  };
  const addTag = async (): Promise<void> => {
    const v = tag.trim();
    if (v === '') return;
    const r = await send('/api/admin/cms/marketing/tags', 'POST', { name: v });
    if (r.error !== null) { toast(r.error); return; }
    setTag('');
    reload();
  };

  if (load.state === 'loading') return <Empty>Reading audiences…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const a = load.value;

  return (
    <div className={cx('card')} data-card data-testid="mk-aud">
      <div className={cx('row')} style={{ marginBottom: 12, gap: 8 }}>
        <h3 style={{ margin: 0, font: '700 17px var(--cms-fb)' }}>Audiences and lists</h3>
        <span className={cx('sp')} />
        <Btn c="vi" onClick={() => open(<ImportCsv onDone={() => reload()} />)} testId="mk-aud-import">Import a CSV list</Btn>
      </div>
      <div className={cx('mkk')} data-testid="mk-aud-figures">
        <div className={cx('mkkc')}><small>Can be mailed</small><b data-testid="mk-aud-subscribed">{fmt(a.subscribed)}</b><em>subscribed contacts</em></div>
        <div className={cx('mkkc')}><small>Not subscribed</small><b data-testid="mk-aud-not">{fmt(a.notSubscribed)}</b><em>welcome emails only</em></div>
        <div className={cx('mkkc')}><small>Imported</small><b data-testid="mk-aud-imported">{fmt(a.imported)}</b><em>{a.lists.length} list{a.lists.length === 1 ? '' : 's'} from CSV</em></div>
      </div>
      {a.unsubscribed > 0 ? <p className={cx('sub')} style={{ marginTop: -6 }}>{fmt(a.unsubscribed)} {a.unsubscribed === 1 ? 'address has' : 'addresses have'} unsubscribed and never get a newsletter or offer.</p> : null}

      <h4 className={cx('ch')}>Saved audiences</h4>
      {a.segs.length > 0 ? (
        <div className={cx('mkcards')}>
          {a.segs.map((s) => (
            <div key={s.id} className={cx('mkcard')} data-testid="mk-seg" data-seg={s.id}>
              <b>{s.name}</b><div className={cx('mkn')}>{fmt(s.n)}</div><small>{asSpec(s.spec).groups.join(', ') || 'Imported lists only'}</small>
              <div className={cx('row')} style={{ marginTop: 8, gap: 6 }}><Btn c="g sm" onClick={() => del(`Delete the audience "${s.name}"? Nobody is removed; only the saved filter goes.`, `/api/admin/cms/marketing/audiences/${s.id}`, 'Audience deleted')}>Delete</Btn></div>
            </div>
          ))}
        </div>
      ) : <p className={cx('sub')}>Nothing saved yet. Build a filter in a campaign and choose &quot;Save as an audience&quot;.</p>}

      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Imported lists</h4>
      {a.lists.length > 0 ? (
        <div className={cx('mkcards')}>
          {a.lists.map((l) => (
            <div key={l.id} className={cx('mkcard')} data-testid="mk-list" data-list={l.id}>
              <b>{l.name}</b><div className={cx('mkn')}>{fmt(l.n)}</div><small>{l.sample.join(', ')}{l.n > 2 ? '…' : ''}</small>
              <div className={cx('row')} style={{ marginTop: 8, gap: 6 }}><Btn c="g sm" onClick={() => del(`Delete the list "${l.name}"? A contact only this list brought, never mailed, is removed with it; registered people, other lists, tags and unsubscribes are kept.`, `/api/admin/cms/marketing/lists/${l.id}`, 'List deleted')}>Delete</Btn></div>
            </div>
          ))}
        </div>
      ) : <p className={cx('sub')}>No imported lists. Import a CSV with name, email, phone and city columns.</p>}

      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Tags</h4>
      <div className={cx('mkcs')} data-testid="mk-tags">
        {a.tags.map((t) => (
          <span key={t.name} className={cx('cmtag')} data-testid="mk-tag" data-tag={t.name}>{t.name} · {fmt(t.n)}
            <i role="button" tabIndex={0} title="Remove tag" aria-label={`Remove tag ${t.name}`}
              onClick={() => del(`Remove the tag "${t.name}" from everyone?`, `/api/admin/cms/marketing/tags/${encodeURIComponent(t.name)}`, 'Tag removed')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); del(`Remove the tag "${t.name}" from everyone?`, `/api/admin/cms/marketing/tags/${encodeURIComponent(t.name)}`, 'Tag removed'); } }}>×</i>
          </span>
        ))}
        <input className={cx('mkti')} placeholder="New tag, press Enter" aria-label="New tag" value={tag} onChange={(e) => setTag(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addTag(); } }} data-testid="mk-tag-add" />
      </div>
    </div>
  );
}
