'use client';

/**
 * SIR'S "WHO GETS IT" (`mkxAudUI` and its buttons): the filter, the number of
 * people it names now (read from the server as the filter changes), See who,
 * Tag these people, Save as an audience, and Import a CSV list.
 *
 * Where it departs from his file, each said on screen:
 *   - Brands and Instagram brands are not groups: no email address is kept
 *     for either, so they could never be mailed.
 *   - "Registered by" is not a filter: who registered an account is not
 *     recorded.
 *   - An address that unsubscribed is never counted, whatever is chosen.
 */
import { useEffect, useState } from 'react';

import { send } from '../api';
import { Btn, Empty, Note, Sw } from '../bits';
import { cx, fmt } from '../format';
import { FormModal, Modal, useLayer } from '../layer';
import { usePlanNames } from '../plan-names';
import { csvLine, EMAIL, GROUPS, mapCsv, ROLES, saveFile, type Audiences, type CsvRow, type Spec } from './model';

interface Count { n: number; cities: string[]; unsubscribed: number }
interface Person { name: string; email: string; phone: string | null; city: string | null; grp: string }

function Chip({ on, label, onClick, testId }: { on: boolean; label: string; onClick: () => void; testId?: string }): React.ReactElement {
  return <button type="button" className={cx(on ? 'mkc on' : 'mkc')} aria-pressed={on} onClick={onClick} data-testid={testId}>{label}</button>;
}

const toggle = (a: string[], v: string): string[] => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);

/** The person count for a filter, as the server reads it now. */
export function useAudienceCount(spec: Spec | null): Count | null {
  const [c, setC] = useState<Count | null>(null);
  const key = spec === null ? '' : JSON.stringify(spec);
  useEffect(() => {
    if (key === '') return undefined;
    let live = true;
    const t = setTimeout(() => {
      void send<Count>('/api/admin/cms/marketing/audience/count', 'POST', { spec: JSON.parse(key) as Spec }).then((r) => { if (live && r.value !== null) setC(r.value); });
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [key]);
  return c;
}

export function Audience({ spec, onChange, opts, reloadOpts }: {
  spec: Spec; onChange: (s: Spec) => void; opts: Audiences | null; reloadOpts: () => void;
}): React.ReactElement {
  const { open, toast } = useLayer();
  const plans = usePlanNames();
  const count = useAudienceCount(spec);
  const set = (o: Partial<Spec>): void => onChange({ ...spec, ...o });
  const one = (f: 'joined' | 'plan' | 'sub' | 'act' | 'kyc', arr: [string, string][]): React.ReactElement[] =>
    arr.map(([v, l]) => <Chip key={v} on={spec[f] === v} label={l} onClick={() => set({ [f]: v })} testId={`mk-${f}-${v}`} />);
  const many = (f: 'groups' | 'roles' | 'cities' | 'tags', arr: readonly string[]): React.ReactElement[] =>
    arr.map((v) => <Chip key={v} on={spec[f].includes(v)} label={v} onClick={() => set({ [f]: toggle(spec[f], v) })} testId={`mk-${f}-${v}`} />);
  const n = count?.n ?? null;

  const seeWho = async (): Promise<void> => {
    const r = await send<{ n: number; people: Person[] }>('/api/admin/cms/marketing/audience/people', 'POST', { spec });
    if (r.value === null) { toast(r.error ?? 'Nobody could be read.'); return; }
    const v = r.value;
    const download = async (): Promise<void> => {
      const all = await send<{ people: Person[] }>('/api/admin/cms/marketing/audience/people', 'POST', { spec, all: true });
      if (all.value === null) { toast(all.error ?? 'The list could not be read.'); return; }
      saveFile(`audience-${new Date().toISOString().slice(0, 10)}.csv`, `﻿${[csvLine(['Name', 'Email', 'Phone', 'City', 'Group']), ...all.value.people.map((p) => csvLine([p.name, p.email, p.phone, p.city, p.grp]))].join('\r\n')}`, 'text/csv');
    };
    open(
      <Modal title="Who gets this" sub={`${fmt(v.n)} people. Showing the first 40.`} testId="mk-who"
        foot={<><Btn onClick={() => void download()}>Download this list</Btn><CloseBtn /></>}>
        <div className={cx('lst')} style={{ maxHeight: 340, overflow: 'auto' }}>
          {v.people.length === 0 ? <Empty>Nobody yet. Pick who to send to.</Empty> : v.people.map((p) => (
            <div key={p.email} className={cx('li')} style={{ padding: '7px 12px' }} data-testid="mk-who-row">
              <b>{p.name}</b><small style={{ color: 'var(--cms-faint)', marginLeft: 8 }}>{p.grp}{p.city ? ` · ${p.city}` : ''}</small><span className={cx('sp')} /><small>{p.email}</small>
            </div>
          ))}
        </div>
      </Modal>,
    );
  };

  const tagAll = (): void => {
    if (n === 0) { toast('Nobody to tag yet'); return; }
    const NEW = 'New tag…';
    open(<FormModal title={`Tag ${fmt(n ?? 0)} people`} sub="Tags help you find the same group again" label="Tag"
      fields={[{ k: 'tag', l: 'Tag', t: 'select', o: [...(opts?.tags ?? []).map((t) => t.name), NEW] }, { k: 'new', l: 'Name for a new tag (if you chose New tag)' }]}
      save={async (o) => {
        const tag = o['tag'] === NEW ? String(o['new'] ?? '').trim() : String(o['tag'] ?? '');
        if (tag === '') return 'Give the tag a name';
        const r = await send<{ tagged: number }>('/api/admin/cms/marketing/audience/tag', 'POST', { spec, tag });
        if (r.error !== null || r.value === null) return r.error ?? 'Nobody was tagged.';
        toast(`Tagged ${fmt(r.value.tagged)} people as ${tag}`);
        reloadOpts();
        return null;
      }} />);
  };

  const saveSeg = (): void => {
    open(<FormModal title="Save this audience" sub="Reuse it in any campaign" fields={[{ k: 'name', l: 'Name' }]}
      save={async (o) => {
        const name = String(o['name'] ?? '').trim();
        if (name === '') return 'Name the audience';
        const r = await send('/api/admin/cms/marketing/audiences', 'POST', { name, spec });
        if (r.error !== null) return r.error;
        toast('Audience saved');
        reloadOpts();
        return null;
      }} />);
  };

  const importList = (): void => {
    open(<ImportCsv onDone={(id) => { reloadOpts(); set({ lists: [...spec.lists, id] }); }} />);
  };

  const cities = count?.cities ?? [];
  return (
    <div data-testid="mk-audience">
      <div className={cx('mkrow')}><label className={cx('fl')}>Who to send to</label><div className={cx('mkcs')}>{many('groups', GROUPS)}
        <small>Brands and Instagram brands are not offered: no email address is kept for them.</small></div></div>
      {spec.groups.includes('Users') ? (
        <div className={cx('mkrow')}><label className={cx('fl')}>Kind of user</label><div className={cx('mkcs')}>{many('roles', ROLES)}<small>None picked means every kind</small></div></div>
      ) : null}
      <div className={cx('mkrow')}><label className={cx('fl')}>City</label><div className={cx('mkcs')}>{many('cities', cities)}
        <small>{cities.length === 0 ? 'Nobody has a city on their account yet' : 'None picked means every city'}</small></div></div>
      <div className={cx('mkg2')}>
        <div className={cx('mkrow')}><label className={cx('fl')}>Joined</label><div className={cx('mkcs')}>{one('joined', [['any', 'Any time'], ['w1', 'Last 7 days'], ['w2', 'Last 30 days'], ['w3', 'Last 90 days'], ['old', 'Older than 90 days']])}</div></div>
        <div className={cx('mkrow')}><label className={cx('fl')}>Membership</label><div className={cx('mkcs')}>{one('plan', [['any', 'Everyone'], ['paid', 'Paid members'], ['free', 'Free users'], ...plans.map((p): [string, string] => [p, p])])}</div></div>
        <div className={cx('mkrow')}><label className={cx('fl')}>Subscription</label><div className={cx('mkcs')}>{one('sub', [['any', 'Everyone'], ['sub', 'Subscribed'], ['non', 'Not subscribed']])}</div></div>
        <div className={cx('mkrow')}><label className={cx('fl')}>Activity</label><div className={cx('mkcs')}>{one('act', [['any', 'Any'], ['on', 'Active in last 30 days'], ['off', 'Quiet for 30+ days']])}</div></div>
        <div className={cx('mkrow')}><label className={cx('fl')}>KYC</label><div className={cx('mkcs')}>{one('kyc', [['any', 'Any'], ['Verified', 'Verified'], ['Pending', 'Pending'], ['Not submitted', 'Not submitted']])}</div></div>
        <div className={cx('mkrow')}><label className={cx('fl')}>Registered by</label><div className={cx('mkcs')}><small>Not offered: who registered each account is not recorded.</small></div></div>
      </div>
      <div className={cx('mkrow')}><label className={cx('fl')}>Tags</label><div className={cx('mkcs')}>{many('tags', (opts?.tags ?? []).map((t) => t.name))}
        <small>{(opts?.tags ?? []).length === 0 ? 'No tags yet. Add them in Audiences and lists.' : 'Only people with any of these tags'}</small></div></div>
      <div className={cx('mkrow')}><label className={cx('fl')}>Imported lists</label><div className={cx('mkcs')}>
        {(opts?.lists ?? []).map((l) => <Chip key={l.id} on={spec.lists.includes(l.id)} label={`${l.name} (${fmt(l.n)})`} onClick={() => set({ lists: toggle(spec.lists, l.id) })} testId={`mk-list-${l.id}`} />)}
        <Btn c="g sm" onClick={importList} testId="mk-import">Import a CSV list</Btn></div></div>
      <div className={cx('mkrow')}><div className={cx('row')} style={{ gap: 8, fontSize: 12.5, fontWeight: 600 }}>
        <Sw on={spec.skip} label="Leave out suspended and on-hold accounts" onChange={(v) => set({ skip: v })} />Leave out suspended and on-hold accounts</div></div>
      <div className={cx('mkcount')} data-testid="mk-count">
        <b data-testid="mk-count-n">{n === null ? '…' : fmt(n)}</b> {n === 1 ? 'person' : 'people'} will get this
        <span className={cx('sp')} />
        <Btn c="g sm" onClick={() => void seeWho()} testId="mk-see-who">See who</Btn>
        <Btn c="g sm" onClick={tagAll} testId="mk-tag-all">Tag these people</Btn>
        <Btn c="g sm" onClick={saveSeg} testId="mk-save-seg">Save as an audience</Btn>
      </div>
      {count !== null && count.unsubscribed > 0 ? <p className={cx('sub')} style={{ marginTop: 6 }}>{fmt(count.unsubscribed)} {count.unsubscribed === 1 ? 'address has' : 'addresses have'} unsubscribed and {count.unsubscribed === 1 ? 'is' : 'are'} never counted.</p> : null}
    </div>
  );
}

function CloseBtn(): React.ReactElement {
  const { close } = useLayer();
  return <Btn c="vi" onClick={close}>Done</Btn>;
}

/** His "Import a CSV list" dialog. The rows are read here for the summary; the server checks each again. */
export function ImportCsv({ onDone }: { onDone: (id: string) => void }): React.ReactElement {
  const { close, settle, toast } = useLayer();
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const m = mapCsv(text);
  const read = (f: File | undefined): void => {
    if (f === undefined) return;
    if (name === '') setName(f.name.replace(/\.\w+$/, ''));
    const r = new FileReader();
    r.onload = () => { if (typeof r.result === 'string') setText(r.result); };
    r.readAsText(f);
  };
  const go = async (): Promise<void> => {
    if (m.rows.length === 0) { toast('Add a CSV file or paste some rows'); return; }
    if (name.trim() === '') { toast('Name the list'); return; }
    setBusy(true);
    const finish = settle();
    const r = await send<{ id: string; rows: number; bad: number; dup: number; exist: number }>('/api/admin/cms/marketing/lists', 'POST', { name: name.trim(), source: 'csv', rows: m.rows });
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'Nothing was imported.'); return; }
    finish();
    toast(`${fmt(r.value.rows)} contacts imported${r.value.exist > 0 ? `, ${fmt(r.value.exist)} already on the platform` : ''}`);
    onDone(r.value.id);
  };
  const sampleCsv = (): void => saveFile('sample-contacts.csv', 'Name,Email,Phone,City\r\n', 'text/csv');
  return (
    <Modal title="Import a CSV list" sub="Columns: name, email, phone, city. The first row can be the headings." testId="mk-import-dialog"
      foot={<><Btn onClick={close}>Cancel</Btn><Btn onClick={sampleCsv}>Download a sample CSV</Btn><Btn c="vi" onClick={() => void go()} disabled={busy} testId="mk-import-go">Import</Btn></>}>
      <div className={cx('mkrow')}><label className={cx('fl')} htmlFor="mki_n">List name</label><input id="mki_n" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fashion week guests" /></div>
      <div className={cx('mkrow')}><label className={cx('fl')} htmlFor="mki_f">CSV file</label><input id="mki_f" type="file" accept=".csv,.txt,text/csv" onChange={(e) => read(e.target.files?.[0])} /></div>
      <div className={cx('mkrow')}><label className={cx('fl')} htmlFor="mki_t">Or paste the rows here</label>
        <textarea id="mki_t" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, email, phone, city — one person a line" data-testid="mk-import-text" /></div>
      {m.rows.length > 0 || m.bad > 0 ? (
        <div className={cx('mkimps')} data-testid="mk-import-summary">
          <b>{fmt(m.rows.length)}</b> good rows{m.bad > 0 ? <> · <span style={{ color: '#c0392b' }}>{fmt(m.bad)} with a bad email</span></> : null}{m.dup > 0 ? ` · ${fmt(m.dup)} repeated` : ''}
          <div className={cx('lst')} style={{ marginTop: 6 }}>
            {m.rows.slice(0, 4).map((r: CsvRow) => <div key={r.email} className={cx('li')} style={{ padding: '5px 10px' }}><b>{r.name || '–'}</b><small style={{ marginLeft: 8, color: 'var(--cms-faint)' }}>{r.email}{r.city ? ` · ${r.city}` : ''}</small></div>)}
          </div>
        </div>
      ) : null}
      <Note>An address that unsubscribed stays unsubscribed when it is imported again.</Note>
    </Modal>
  );
}

export const validEmail = (s: string): boolean => EMAIL.test(s.trim());
