'use client';

/**
 * SIR'S EMAIL TEMPLATES (Costume CMS, 14 December: the later VIEWS.mktpl and
 * its edz* handlers). "+ Paste HTML", "+ Design an email", "Start a design
 * from" his layouts, and a card for each template with Use, Edit design (or
 * Open in designer) and View. Kept in marketing_templates (0215).
 *
 * Where it departs from his file: his eight ready-made templates are not
 * seeded, because seven of them promise things nobody has decided (a Pro
 * plan, a discount code, gigs that do not exist); only his Plain letter is.
 * A template can be deleted here; his file has no Delete.
 */
import { useRouter } from 'next/navigation';

import { send, useRead } from '../api';
import { Btn, Empty, Note } from '../bits';
import { cx } from '../format';
import { ConfirmBox, FormModal, Modal, useLayer } from '../layer';
import { STARTERS } from '../marketing/email-blocks';
import { handOver, presetOf, previewHtml, type CampaignType, type Template } from '../marketing/model';

const KIND: Record<string, string> = { newsletter: 'newsletter', promo: 'promo', welcome: 'welcome' };

export function MarketingTemplates(): React.ReactElement {
  const { open, toast } = useLayer();
  const router = useRouter();
  const [load, reload] = useRead<{ templates: Template[] }>('/api/admin/cms/marketing/templates');

  const design = (starter: string | null, o: { design?: unknown; name?: string; tid?: string | null } = {}): void => {
    handOver({ kind: 'design', seed: { design: o.design ?? null, name: o.name ?? 'Untitled email', tid: o.tid ?? null, ret: 'tpl', starter } });
    router.push('/admin/mkdesign');
  };
  const use = (t: Template): void => {
    const type: CampaignType = t.kind === 'promo' || t.kind === 'welcome' ? t.kind : 'newsletter';
    handOver({ kind: 'compose', seed: {
      id: null, type, wcat: type === 'welcome' ? 'joining' : null, name: '', subject: '', pre: '', html: t.html, design: t.design ?? null, tpl: t.id,
      audience: presetOf(type, type === 'welcome' ? 'joining' : null),
    } });
    router.push('/admin/mkemail');
  };
  const paste = (plain: string): void => {
    open(<FormModal title="New template" sub="Paste your own HTML or start from the plain letter" label="Save template" testId="mk-tpl-new"
      vals={{ kind: 'newsletter', html: plain }}
      fields={[{ k: 'name', l: 'Name' }, { k: 'kind', l: 'For', t: 'select', o: ['newsletter', 'promo', 'welcome'] }, { k: 'html', l: 'HTML', t: 'textarea' }]}
      save={async (o) => {
        const name = String(o['name'] ?? '').trim();
        if (name === '') return 'Give it a name';
        const r = await send('/api/admin/cms/marketing/templates', 'POST', { name, kind: String(o['kind'] ?? 'newsletter'), html: String(o['html'] ?? '') });
        if (r.error !== null) return r.error;
        toast('Template saved');
        reload();
        return null;
      }} />);
  };

  if (load.state === 'loading') return <Empty>Reading templates…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const tpls = load.value.templates;
  const plain = tpls.find((t) => t.name === 'Plain letter')?.html ?? tpls[tpls.length - 1]?.html ?? '';

  return (
    <div className={cx('card')} data-card data-testid="mk-templates">
      <div className={cx('row')} style={{ marginBottom: 12, gap: 8 }}>
        <h3 style={{ margin: 0, font: '700 17px var(--cms-fb)' }}>Email templates</h3>
        <span className={cx('sp')} />
        <Btn onClick={() => paste(plain)} testId="mk-tpl-paste">+ Paste HTML</Btn>
        <Btn c="vi" onClick={() => design('blank')} testId="mk-tpl-design">+ Design an email</Btn>
      </div>
      <div className={cx('row')} style={{ gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        <span className={cx('sub')}>Start a design from</span>
        {Object.entries(STARTERS).filter(([k]) => k !== 'blank').map(([k, l]) => <button key={k} type="button" className={cx('mkc')} onClick={() => design(k)}>{l}</button>)}
      </div>
      {tpls.length === 0 ? <Empty>No templates yet. Paste your own HTML, or design one with blocks.</Empty> : (
        <div className={cx('mkcards t')}>
          {tpls.map((t) => (
            <div key={t.id} className={cx('mkcard')} data-testid="mk-tpl-card" data-tpl={t.id}>
              <div className={cx('mkthumb')}><iframe title={`${t.name}, small preview`} sandbox="" tabIndex={-1} srcDoc={previewHtml(t.html)} /></div>
              <b>{t.name}</b>
              <small style={{ display: 'block', color: '#999', margin: '2px 0 8px' }}>{KIND[t.kind] ?? t.kind}{t.design !== null ? ' · designed' : ''}</small>
              <div className={cx('row')} style={{ gap: 6, flexWrap: 'wrap' }}>
                <Btn c="vi sm" onClick={() => use(t)} testId="mk-tpl-use">Use</Btn>
                {t.design !== null
                  ? <Btn c="g sm" onClick={() => design(null, { design: t.design, name: t.name, tid: t.id })} testId="mk-tpl-edit">Edit design</Btn>
                  : <Btn c="g sm" onClick={() => open(<ConfirmBox label="Start design"
                      msg="This template was written as HTML, so the designer cannot edit it block by block. Start a new design from a similar layout?"
                      onYes={async () => { design(t.kind === 'promo' ? 'promo' : t.kind === 'welcome' ? 'welcome' : 'news', { name: `${t.name} (designed)` }); return null; }} />)}>Open in designer</Btn>}
                <Btn c="g sm" onClick={() => open(<Modal title={t.name} sub={t.kind}><iframe title={t.name} className={cx('mkfr')} sandbox="" srcDoc={previewHtml(t.html)} /></Modal>)}>View</Btn>
                <Btn c="g sm" onClick={() => open(<ConfirmBox msg={`Delete the template "${t.name}"? Campaigns made from it keep their email.`} label="Delete"
                  onYes={async () => {
                    const r = await send(`/api/admin/cms/marketing/templates/${t.id}`, 'DELETE');
                    if (r.error !== null) return r.error;
                    toast('Deleted');
                    reload();
                    return null;
                  }} />)}>Delete</Btn>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
