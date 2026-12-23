'use client';

/**
 * WEBSITES (0242; sir's RAG blueprint §11, and his call of 22 December 2026: "it should not be restricted to one
 * website… only the link and the content change"). The same chatbot for any website: add it by its name and
 * address, read its site map into menus, set it up in the other tabs with it picked above them, publish it as
 * version 1, 2, …, and put one line on its pages. Its own server may ask it too, with its secret key.
 *
 * The secret key is shown once, when it is made: the server keeps only its fingerprint. The embed line and the
 * examples name the website by its public id, which says nothing about it.
 *
 * Site-map rows are keyed by the server's `key` (one per link), never by position or by the path being typed; each
 * is compared with the website's menus by its link and its path, so the same list read again later says what is new,
 * what is unchanged and what is gone (his tab 12 will build on exactly that).
 */
import { useEffect, useId, useState } from 'react';

import type {
  AssistantMenusImported, AssistantPublished, AssistantSiteMap, AssistantSiteMapPick, AssistantSiteMapRow, AssistantVersion, AssistantWebsite,
  AssistantWebsiteEdit, AssistantWebsiteInput, AssistantWebsiteKeyed,
} from '../../../lib/assistant-contract';
import { getJson, send } from '../api';
import { Btn, Chip, Note, Sw } from '../bits';
import { cx, dS, fmt } from '../format';
import { ConfirmBox, Modal, useLayer } from '../layer';
import { ChatPrefsCards } from './ChatPrefsCards';
import { VoiceNotesCard } from './VoiceNotesCard';
import { atWebsite, byPosition, embedLine, originsText, PATH, readOrigins, siteApi } from './model';
import { type TabProps, type Write } from './parts';

const SITES = `${PATH}/websites`;

/** A heading in his style, without a number: his file numbers its own tabs, and this is not one of them. */
function Head({ t, line }: { t: string; line: string }): React.ReactElement {
  return <div className={cx('as-hb')}><h2>{t}</h2><span>{line}</span></div>;
}

function copyText(text: string, toast: (m: string) => void, done: string): void {
  void navigator.clipboard.writeText(text).then(() => toast(done), () => toast('Copy was blocked here'));
}

/** The secret key, shown this once, with the two calls a website's server makes, ready to paste. */
function KeyShown({ website, keyValue, app }: { website: AssistantWebsite; keyValue: string; app: string }): React.ReactElement {
  const { close, toast } = useLayer();
  const api = siteApi(app, website.publicId);
  const examples = curlExamples(api, keyValue);
  return (
    <Modal title={`${website.name}: its secret key`} sub="Shown this once. Only its fingerprint is kept, so it cannot be shown again; make a new one if it is lost." testId="cms-as-site-key"
      foot={<><Btn onClick={() => copyText(keyValue, toast, 'Key copied')} testId="cms-as-site-key-copy">Copy the key</Btn><Btn c="vi" onClick={close}>I have kept it</Btn></>}>
      <pre className={cx('as-text')} data-testid="cms-as-site-key-value">{keyValue}</pre>
      <p className={cx('sub')} style={{ marginTop: 8 }}>Keep it on the website’s server. Never put it in a web page: the embed line needs no key.</p>
      <div className={cx('as-lab')}>Try it from a terminal</div>
      <pre className={cx('as-text')} data-testid="cms-as-site-curl">{examples}</pre>
    </Modal>
  );
}

/** The website's two calls, as a terminal would make them. */
function curlExamples(api: string, key: string): string {
  return [
    `curl -s -H 'Authorization: Bearer ${key}' '${api}/settings?path=/'`,
    '',
    `curl -s -H 'Authorization: Bearer ${key}' -H 'content-type: application/json' \\`,
    `  -d '{"question":"What do you sell?","session":"visitor-1"}' '${api}/messages'`,
  ].join('\n');
}

/** A new website: its name, address, the origins allowed to show it, and its contact page. */
function AddWebsite({ write, onAdded }: { write: Write; onAdded: (w: AssistantWebsiteKeyed) => void }): React.ReactElement {
  const { toast } = useLayer();
  const id = useId();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [origins, setOrigins] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async (): Promise<void> => {
    if (name.trim() === '') { toast('Give the website a name'); return; }
    if (address.trim() === '') { toast('Give the website its address, such as https://shop.example.com'); return; }
    const c = contact.trim();
    if (c !== '' && !c.startsWith('/')) { toast('The contact page is a page of that website, starting with /.'); return; }
    const body: AssistantWebsiteInput = { name: name.trim(), address: address.trim(), origins: readOrigins(origins), ...(c === '' ? {} : { contactHref: c }) };
    setBusy(true);
    const r = await write<AssistantWebsiteKeyed>('/websites', 'POST', body);
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'The website was not added.'); return; }
    setName(''); setAddress(''); setOrigins(''); setContact('');
    onAdded(r.value);
  };
  return (
    <div className={cx('card as-t1')} data-card data-testid="cms-as-site-add">
      <h3>Add a website</h3>
      <label className={cx('fl')} htmlFor={`${id}-n`}>Name</label>
      <input id={`${id}-n`} type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Sample shop" data-f="name" />
      <label className={cx('fl')} htmlFor={`${id}-a`}>Address</label>
      <input id={`${id}-a`} type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="https://shop.example.com" data-f="address" />
      <label className={cx('fl')} htmlFor={`${id}-o`}>Origins allowed to show the chat, one a line (its address alone when empty)</label>
      <textarea id={`${id}-o`} rows={2} value={origins} onChange={(e) => setOrigins(e.target.value)} placeholder="https://shop.example.com" data-f="origins" />
      <label className={cx('fl')} htmlFor={`${id}-c`}>Its contact page, for “Talk to our team” (optional)</label>
      <input id={`${id}-c`} type="text" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="/contact" data-f="contact" />
      <div className={cx('row')} style={{ marginTop: 10 }}>
        <Btn c="vi" onClick={() => void add()} disabled={busy} testId="cms-as-site-add-go">Add website</Btn>
      </div>
      <p className={cx('sub')} style={{ marginTop: 6 }}>It starts with one lane, a home page opening and an empty library of its own. Nothing is shown on it until it is published.</p>
    </div>
  );
}

/** The picked website's own details: name, address, origins, on or paused, and its questions a day. */
function Details({ w, app, write, remove: removeIt }: { w: AssistantWebsite; app: string; write: Write; remove: () => Promise<string | null> }): React.ReactElement {
  const { open, toast } = useLayer();
  const id = useId();
  const saved = { name: w.name, address: w.address ?? '', origins: originsText(w.origins), paused: w.status === 'paused', limit: String(w.dailyLimit) };
  const [d, setD] = useState<typeof saved | null>(null);
  const [busy, setBusy] = useState(false);
  const v = d ?? saved;
  const dirty = d !== null && (Object.keys(saved) as (keyof typeof saved)[]).some((k) => d[k] !== saved[k]);
  const save = async (): Promise<void> => {
    const limit = Number(v.limit.trim());
    if (!Number.isInteger(limit) || limit < 1 || limit > 1_000_000) { toast('Questions a day is a whole number from 1 to 1,000,000.'); return; }
    const body: AssistantWebsiteEdit = {
      name: v.name.trim(), address: w.home ? null : v.address.trim(), origins: readOrigins(v.origins), status: v.paused ? 'paused' : 'active', dailyLimit: limit,
    };
    setBusy(true);
    const r = await write<AssistantWebsite>(`/websites/${w.id}`, 'PUT', body);
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    setD(null);
    toast('Website saved');
  };
  const remove = (): void => open(
    <ConfirmBox msg={`Remove ${w.name}? Its menus, lanes, page openings, settings and published versions go with it, and its embed line stops at once.`} label="Remove website"
      onYes={async () => {
        const error = await removeIt();
        if (error !== null) return error;
        toast('Website removed');
        return null;
      }} />,
  );
  const set = (k: keyof typeof saved, x: string | boolean): void => setD({ ...v, [k]: x });
  return (
    <div className={cx('card')} data-card data-testid="cms-as-site-details">
      <h3>{w.name}</h3>
      <label className={cx('fl')} htmlFor={`${id}-n`}>Name</label>
      <input id={`${id}-n`} type="text" value={v.name} onChange={(e) => set('name', e.target.value)} data-f="name" />
      <label className={cx('fl')} htmlFor={`${id}-a`}>Address</label>
      {w.home
        ? <p className={cx('sub')} id={`${id}-a`}>{app} (this app)</p>
        : <input id={`${id}-a`} type="text" value={v.address} onChange={(e) => set('address', e.target.value)} data-f="address" />}
      <label className={cx('fl')} htmlFor={`${id}-o`}>Origins allowed to show the chat, one a line</label>
      <textarea id={`${id}-o`} rows={3} value={v.origins} onChange={(e) => set('origins', e.target.value)} data-f="origins"
        placeholder={w.home ? 'None: this app’s own chat corner needs none' : ''} />
      <label className={cx('fl')} htmlFor={`${id}-l`}>Questions answered a day, for the embed line and the API together</label>
      <input id={`${id}-l`} type="text" inputMode="numeric" value={v.limit} onChange={(e) => set('limit', e.target.value)} data-f="limit" />
      <p className={cx('sub')}>{fmt(w.usedToday)} asked today (the day turns at midnight UTC).</p>
      <div style={{ marginTop: 8 }}>
        <Sw on={!v.paused} onChange={(on) => set('paused', !on)} label={v.paused ? 'Paused: the embed line and the API refuse it' : 'On'} />
      </div>
      <div className={cx('row')} style={{ marginTop: 12, gap: 8 }}>
        <Btn c={dirty ? 'vi' : 'g'} onClick={() => void save()} disabled={!dirty || busy} testId="cms-as-site-save">Save website</Btn>
        {dirty ? <Chip t="Unsaved changes" tone="a" /> : null}
        <span className={cx('sp')} />
        {w.home ? null : <Btn c="no sm" onClick={remove} testId="cms-as-site-remove">Remove website</Btn>}
      </div>
    </div>
  );
}

/** Publish as the next version, and every version published, each as its JSON. */
function Publish({ w, versions, changed, write }: {
  w: AssistantWebsite; versions: { version: number; publishedAt: string; digest: string }[]; changed: boolean; write: Write;
}): React.ReactElement {
  const { toast } = useLayer();
  const [busy, setBusy] = useState(false);
  const publish = async (): Promise<void> => {
    setBusy(true);
    const r = await write<AssistantPublished>(`/websites/${w.id}/publish`, 'POST');
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'Nothing was published.'); return; }
    toast(`Version ${r.value.version} published`);
  };
  const download = async (n: number): Promise<void> => {
    const l = await getJson<AssistantVersion>(`${SITES}/${w.id}/versions/${n}`);
    if (l.state !== 'ok') { toast(l.state === 'refused' ? l.error : 'The version could not be read.'); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(l.value, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${w.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'website'}-version-${n}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const latest = versions[0];
  return (
    <div className={cx('card as-t3')} data-card data-testid="cms-as-site-publish">
      <h3>Publish</h3>
      <p className={cx('sub')}>
        {w.home ? 'This app’s own chat corner reads the tabs as they are saved. A version is what the embed line and the API serve elsewhere. ' : ''}
        Publishing freezes this website’s settings, bot messages, menus, lanes and page openings as the next version. Its library stays live: a note added later is answered at once.
      </p>
      <div className={cx('row')} style={{ gap: 8, marginTop: 8 }}>
        <Btn c={changed ? 'vi' : 'g'} onClick={() => void publish()} disabled={busy || !changed} testId="cms-as-site-publish-go">
          Publish version {(latest?.version ?? 0) + 1}
        </Btn>
        <span data-testid="cms-as-site-state">
          {latest === undefined ? <Chip t="Nothing published yet" tone="a" /> : changed ? <Chip t={`Changed since version ${latest.version}`} tone="a" /> : <Chip t={`Version ${latest.version} is live`} tone="g" />}
        </span>
      </div>
      {versions.length === 0 ? null : (
        <div className={cx('tw')} style={{ marginTop: 10 }}>
          <table>
            <thead><tr><th>Version</th><th>Published</th><th>Fingerprint</th><th><span className={cx('as-sr')}>JSON</span></th></tr></thead>
            <tbody>
              {versions.map((x) => (
                <tr key={x.version} data-testid="cms-as-site-version" data-version={x.version}>
                  <td>{x.version}</td><td>{dS(x.publishedAt)}</td><td><code>{x.digest.slice(0, 12)}</code></td>
                  <td><Btn c="g sm" onClick={() => void download(x.version)}>Download JSON</Btn></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** The embed line, the key, and the API's address: everything a website needs to use it. */
function UseIt({ w, app, write, onKey }: { w: AssistantWebsite; app: string; write: Write; onKey: (k: AssistantWebsiteKeyed) => void }): React.ReactElement {
  const { open, toast } = useLayer();
  const line = embedLine(app, w.publicId);
  const api = siteApi(app, w.publicId);
  const rekey = (): void => open(
    <ConfirmBox msg={`Make a new secret key for ${w.name}? The key it has now stops working at once, on every server that uses it.`} label="Make a new key"
      onYes={async () => {
        const r = await write<AssistantWebsiteKeyed>(`/websites/${w.id}/key`, 'POST');
        if (r.error !== null || r.value === null) return r.error ?? 'No key was made.';
        onKey(r.value);
        return null;
      }} />,
  );
  return (
    <div className={cx('card as-t2')} data-card data-testid="cms-as-site-use">
      <h3>Put it on the website</h3>
      <div className={cx('as-lab')}>The embed line, for any page of {w.name}</div>
      <pre className={cx('as-text')} data-testid="cms-as-site-embed">{line}</pre>
      <div className={cx('row')} style={{ gap: 8, marginTop: 6 }}>
        <Btn c="g sm" onClick={() => copyText(line, toast, 'Embed line copied')} testId="cms-as-site-embed-copy">Copy the embed line</Btn>
      </div>
      <p className={cx('sub')} style={{ marginTop: 6 }}>
        It shows only on the origins listed for this website{w.origins.length === 0 ? ' (none yet)' : `: ${w.origins.join(', ')}`}, and only once a version is published.
      </p>
      <div className={cx('as-lab')}>Its server, through the API</div>
      <p className={cx('sub')}>Settings: <code>GET {api}/settings?path=/</code><br />A question: <code>POST {api}/messages</code> with <code>{'{"question": "…"}'}</code></p>
      <p className={cx('sub')} style={{ marginTop: 6 }} data-testid="cms-as-site-key-hint">
        {w.keyHint === null ? 'No secret key yet.' : `Secret key ending …${w.keyHint}, made ${w.keyMadeAt === null ? '' : dS(w.keyMadeAt)}.`} A server sends it as <code>Authorization: Bearer …</code>.
      </p>
      <div className={cx('row')} style={{ gap: 8, marginTop: 6 }}>
        <Btn c="g sm" onClick={rekey} testId="cms-as-site-rekey">{w.keyHint === null ? 'Make a secret key' : 'Make a new key'}</Btn>
      </div>
    </div>
  );
}

/** One row of a site map as it is being ticked: its own path, keywords and lane, keyed by the server's row key. */
interface RowPick { on: boolean; path: string; keywords: string; laneId: string }

function SiteMap({ w, s, write }: { w: AssistantWebsite; s: TabProps['s']; write: Write }): React.ReactElement {
  const { toast } = useLayer();
  const id = useId();
  const [text, setText] = useState('');
  const [read, setRead] = useState<AssistantSiteMap | null>(null);
  const [picks, setPicks] = useState<Record<string, RowPick>>({});
  const [busy, setBusy] = useState<'read' | 'fetch' | 'import' | null>(null);
  const lanes = byPosition(s.lanes);
  const firstLane = lanes.find((l) => !l.everything)?.id ?? '';

  const shown = (m: AssistantSiteMap): void => {
    setRead(m);
    setPicks(Object.fromEntries(m.rows.map((r) => [r.key, { on: r.status === 'new' && r.suggest === 'tick', path: r.path, keywords: r.keywords, laneId: firstLane }])));
  };
  const readIt = async (fetchIt: boolean): Promise<void> => {
    if (!fetchIt && text.trim() === '') { toast('Paste a sitemap.xml, a list of addresses or a menu outline first'); return; }
    setBusy(fetchIt ? 'fetch' : 'read');
    const r = fetchIt
      ? await send<AssistantSiteMap>(`${SITES}/${w.id}/sitemap/fetch`, 'POST')
      : await send<AssistantSiteMap>(`${SITES}/${w.id}/sitemap`, 'POST', { text });
    setBusy(null);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'The site map could not be read.'); return; }
    shown(r.value);
  };
  const ticked = read === null ? [] : read.rows.filter((r) => picks[r.key]?.on === true);
  const importIt = async (): Promise<void> => {
    if (read === null || ticked.length === 0) { toast('Tick the rows to add as menus first'); return; }
    const rows: AssistantSiteMapPick[] = ticked.map((r) => {
      const p = picks[r.key];
      return { path: (p?.path ?? r.path).trim(), keywords: (p?.keywords ?? r.keywords).trim(), href: r.href, laneId: p?.laneId === '' || p === undefined ? null : p.laneId };
    });
    setBusy('import');
    const r = await write<AssistantMenusImported>(`/websites/${w.id}/menus/import`, 'POST', { rows });
    setBusy(null);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'No menu was added.'); return; }
    toast(`${fmt(r.value.added)} menu${r.value.added === 1 ? '' : 's'} added, ${fmt(r.value.existing)} already there, ${fmt(r.value.laned)} put on a lane`);
    setRead(null);
    setPicks({});
  };
  const pick = (row: AssistantSiteMapRow, change: Partial<RowPick>): void => {
    setPicks((all) => {
      const was = all[row.key] ?? { on: false, path: row.path, keywords: row.keywords, laneId: firstLane };
      return { ...all, [row.key]: { ...was, ...change } };
    });
  };
  const STATUS: Record<AssistantSiteMapRow['status'], [string, 'g' | 'a' | 'b']> = { new: ['New', 'b'], unchanged: ['Already a menu', 'g'], changed: ['A menu has its link or its name', 'a'] };

  return (
    <div className={cx('card')} data-card data-testid="cms-as-sitemap">
      <h3>Read its site map into menus</h3>
      <p className={cx('sub')}>Paste its sitemap.xml, a list of its addresses, or a menu outline (“Group › Page | /link”, one a line). Or let the server fetch {w.home ? 'this app’s' : `${w.address ?? ''}’s`} sitemap.xml.</p>
      <label className={cx('as-sr')} htmlFor={`${id}-t`}>Site map</label>
      <textarea id={`${id}-t`} rows={5} value={text} onChange={(e) => setText(e.target.value)} data-testid="cms-as-sitemap-text"
        placeholder={'https://shop.example.com/sneakers\nShop › Delivery | /delivery'} style={{ marginTop: 8 }} />
      <div className={cx('row')} style={{ gap: 8, marginTop: 8 }}>
        <Btn c="vi" onClick={() => void readIt(false)} disabled={busy !== null} testId="cms-as-sitemap-read">{busy === 'read' ? 'Reading…' : 'Read it'}</Btn>
        {w.home ? null : <Btn onClick={() => void readIt(true)} disabled={busy !== null} testId="cms-as-sitemap-fetch">{busy === 'fetch' ? 'Fetching…' : 'Fetch sitemap.xml'}</Btn>}
      </div>
      {read === null ? null : (
        <div style={{ marginTop: 12 }} data-testid="cms-as-sitemap-result" data-kind={read.kind}>
          <p className={cx('sub')}>
            {read.fetched === undefined ? '' : `Fetched from ${read.fetched}. `}
            {fmt(read.rows.length)} page{read.rows.length === 1 ? '' : 's'} found{read.truncated ? ' (the first 500)' : ''}. New pages that look like a page to link to are ticked; an account page, a basket or a policy is not.
          </p>
          {read.sitemaps.length === 0 ? null : (
            <Note>This is a sitemap index. It names {fmt(read.sitemaps.length)} other site map{read.sitemaps.length === 1 ? '' : 's'}: {read.sitemaps.join(', ')}. Paste one of them, or fetch to read the first few.</Note>
          )}
          {read.rows.length === 0 ? null : (
            <div className={cx('tw as-lib')} style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th><span className={cx('as-sr')}>Add</span></th><th>Menu path</th><th>Keywords</th><th>Link</th><th>Lane</th><th>Now</th></tr></thead>
                <tbody>
                  {read.rows.map((r) => {
                    const p = picks[r.key] ?? { on: false, path: r.path, keywords: r.keywords, laneId: firstLane };
                    const fresh = r.status === 'new';
                    return (
                      <tr key={r.key} data-testid="cms-as-sitemap-row" data-href={r.href} data-status={r.status}>
                        <td><input type="checkbox" className={cx('ck')} checked={p.on} disabled={!fresh} aria-label={`Add ${r.href} as a menu`}
                          onChange={(e) => pick(r, { on: e.target.checked })} data-f="on" /></td>
                        <td><input type="text" aria-label={`Menu path for ${r.href}`} value={p.path} disabled={!fresh} onChange={(e) => pick(r, { path: e.target.value })} style={{ minWidth: 160 }} data-f="path" /></td>
                        <td><input type="text" aria-label={`Keywords for ${r.href}`} value={p.keywords} disabled={!fresh} onChange={(e) => pick(r, { keywords: e.target.value })} style={{ minWidth: 150 }} data-f="keywords" /></td>
                        <td><code>{r.href}</code>{r.why === null ? null : <div className={cx('sub')}>{r.why}</div>}</td>
                        <td>
                          <select aria-label={`Lane for ${r.href}`} value={p.laneId} disabled={!fresh} onChange={(e) => pick(r, { laneId: e.target.value })} style={{ width: 'auto' }} data-f="lane">
                            <option value="">No lane</option>
                            {lanes.filter((l) => !l.everything).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                          </select>
                        </td>
                        <td><Chip t={STATUS[r.status][0]} tone={STATUS[r.status][1]} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {read.gone.length === 0 ? null : (
            <div style={{ marginTop: 8 }} data-testid="cms-as-sitemap-gone">
              <div className={cx('as-lab')}>Menus this list does not name</div>
              {read.gone.map((g) => <div key={g.id} className={cx('as-fl')} data-menu={g.id}><b>{g.path}</b><span className={cx('sub')}>{g.href}</span></div>)}
              <p className={cx('sub')}>Nothing is removed here. Remove a menu in Menus and links if the page has gone.</p>
            </div>
          )}
          {read.refused.length === 0 ? null : (
            <details style={{ marginTop: 8 }}>
              <summary className={cx('sub')}>{fmt(read.refused.length)} line{read.refused.length === 1 ? '' : 's'} left out</summary>
              {read.refused.map((x, i) => <div key={`${i}:${x.text}`} className={cx('sub')}>{x.text}: {x.why}</div>)}
            </details>
          )}
          <div className={cx('row')} style={{ gap: 8, marginTop: 10 }}>
            <Btn c="vi" onClick={() => void importIt()} disabled={busy !== null || ticked.length === 0} testId="cms-as-sitemap-import">
              Add {fmt(ticked.length)} ticked as menu{ticked.length === 1 ? '' : 's'}
            </Btn>
          </div>
        </div>
      )}
    </div>
  );
}

export function WebsitesTab({ s, write, pick }: TabProps & { pick: (id: string) => void }): React.ReactElement {
  const { open } = useLayer();
  const w = s.website;
  const app = s.appAddress;
  const showKey = (k: AssistantWebsiteKeyed): void => open(<KeyShown website={k.website} keyValue={k.key} app={app} />);
  /* Removed: this app's website is picked, rather than reading again a website that is no longer there. */
  const remove = async (): Promise<string | null> => {
    const r = await send(atWebsite(`${SITES}/${w.id}`, w.id), 'DELETE');
    if (r.error !== null) return r.error;
    const home = s.websites.find((x) => x.home);
    if (home !== undefined) pick(home.id);
    return null;
  };
  /* A website just added is picked once the page has read it, so every tab below shows it. */
  const [added, setAdded] = useState<string | null>(null);
  useEffect(() => {
    if (added !== null && s.websites.some((x) => x.id === added)) { pick(added); setAdded(null); }
  }, [added, s.websites, pick]);
  return (
    <>
      <Head t="Websites" line="One chatbot for many websites: only the address and the content change" />
      <div className={cx('card')} data-card>
        <div className={cx('tw')}>
          <table>
            <thead><tr><th>Website</th><th>Address</th><th>Shown on</th><th>Live</th><th>Today</th><th><span className={cx('as-sr')}>Pick</span></th></tr></thead>
            <tbody>
              {byPosition(s.websites).map((x) => (
                <tr key={x.id} data-testid="cms-as-site" data-site={x.id} aria-current={x.id === w.id ? 'true' : undefined}>
                  <td><b>{x.name}</b>{x.home ? <div className={cx('sub')}>this app</div> : null}</td>
                  <td>{x.address ?? app}</td>
                  <td>{x.origins.length === 0 ? <span className={cx('sub')}>{x.home ? 'this app' : 'nowhere yet'}</span> : x.origins.join(', ')}</td>
                  <td>{x.status === 'paused' ? <Chip t="Paused" tone="r" /> : x.version === null ? <Chip t="Not published" tone="a" /> : <Chip t={`Version ${x.version}`} tone="g" />}</td>
                  <td>{fmt(x.usedToday)} of {fmt(x.dailyLimit)}</td>
                  <td>{x.id === w.id ? <Chip t="Picked" tone="v" /> : <Btn c="g sm" onClick={() => pick(x.id)} testId="cms-as-site-pick">Pick</Btn>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className={cx('as-g2')} style={{ marginTop: 14 }}>
        <Details key={w.id} w={w} app={app} write={write} remove={remove} />
        <AddWebsite write={write} onAdded={(k) => { showKey(k); setAdded(k.website.id); }} />
      </div>
      <div className={cx('as-g2')} style={{ marginTop: 14 }}>
        <Publish w={w} versions={w.versions} changed={w.changed} write={write} />
        <UseIt w={w} app={app} write={write} onKey={showKey} />
      </div>
      <div style={{ marginTop: 14 }}>
        <ChatPrefsCards key={w.id} websiteId={w.id} home={w.home} write={write} />
      </div>
      <div style={{ marginTop: 14 }}>
        <VoiceNotesCard key={w.id} websiteId={w.id} home={w.home} write={write} />
      </div>
      <div style={{ marginTop: 14 }}>
        <SiteMap key={w.id} w={w} s={s} write={write} />
      </div>
    </>
  );
}
