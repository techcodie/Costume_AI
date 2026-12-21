'use client';

/**
 * SIR'S MARKETING OVERVIEW (Costume CMS, 14 December: VIEWS.mkov). His
 * figures, his quick buttons, and the recent campaigns, all read from the
 * database (app.cms_mk_overview, 0215).
 *
 * Where it departs from his file: his third figure is the average open and
 * click rate, and nothing here can know it (no tracking picture, no rewritten
 * links), so that figure says what IS known: mails taken by the mail server,
 * and mails still waiting.
 */
import { useRouter } from 'next/navigation';

import { useRead } from '../api';
import { Btn, Empty, Note } from '../bits';
import { cx, fmt } from '../format';
import { Pill } from './MarketingEmail';
import { handOver, presetOf, TY, WC, type Campaign, type CampaignType } from '../marketing/model';

interface Overview {
  subscribed: number; notSubscribed: number; unsubscribed: number; emailsSent: number; emailsWaiting: number;
  campaignsSent: number; welcomesOn: number; recent: Campaign[];
}

export function MarketingOverview(): React.ReactElement {
  const router = useRouter();
  const [load] = useRead<Overview>('/api/admin/cms/marketing/overview');
  const quick = (type: CampaignType): void => {
    handOver({ kind: 'compose', seed: {
      id: null, type, wcat: type === 'welcome' ? 'joining' : null, name: '', subject: '', pre: '', html: '', design: null, tpl: null,
      audience: presetOf(type, type === 'welcome' ? 'joining' : null),
    } });
    router.push('/admin/mkemail');
  };

  if (load.state === 'loading') return <Empty>Reading marketing…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const o = load.value;
  return (
    <div className={cx('card')} data-card data-testid="mk-ov">
      <div className={cx('mkk')}>
        <div className={cx('mkkc')}><small>Subscribed contacts</small><b data-testid="mk-ov-subscribed">{fmt(o.subscribed)}</b><em>{fmt(o.notSubscribed)} not subscribed</em></div>
        <div className={cx('mkkc')}><small>Emails sent</small><b data-testid="mk-ov-sent">{fmt(o.emailsSent)}</b><em>{fmt(o.campaignsSent)} campaign{o.campaignsSent === 1 ? '' : 's'}{o.welcomesOn > 0 ? ` · ${fmt(o.welcomesOn)} welcome${o.welcomesOn === 1 ? '' : 's'} on` : ''}</em></div>
        <div className={cx('mkkc')}><small>Waiting to go out</small><b data-testid="mk-ov-waiting">{fmt(o.emailsWaiting)}</b><em>Opens and clicks are not tracked</em></div>
      </div>
      <div className={cx('row')} style={{ gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        <Btn c="vi" onClick={() => quick('newsletter')} testId="mk-q-newsletter">+ Newsletter</Btn>
        <Btn c="vi" onClick={() => quick('promo')} testId="mk-q-promo">+ Promotional offer</Btn>
        <Btn c="vi" onClick={() => quick('welcome')} testId="mk-q-welcome">+ Welcome email</Btn>
        <Btn onClick={() => router.push('/admin/mkwa')}>+ WhatsApp campaign</Btn>
      </div>
      <h4 className={cx('ch')}>Recent campaigns</h4>
      {o.recent.length === 0 ? <Empty>No campaigns yet. Start one with the buttons above.</Empty> : (
        <div className={cx('lst')} data-testid="mk-ov-recent">
          {o.recent.map((c) => (
            <div key={c.id} className={cx('li')} style={{ padding: '9px 12px' }} data-testid="mk-ov-row" data-campaign={c.id}>
              <b>{c.name}</b>
              <small style={{ color: 'var(--cms-faint)', marginLeft: 8 }}>{TY[c.type] ?? c.type}{c.wcat !== null ? ` · ${WC[c.wcat].replace('People ', '')}` : ''}{c.ch === 'email' && c.status !== 'Draft' && c.status !== 'Off' ? ` · ${fmt(c.messages)} people` : ''}</small>
              <span className={cx('sp')} /><Pill s={c.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
