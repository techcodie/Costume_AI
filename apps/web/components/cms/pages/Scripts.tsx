'use client';

/**
 * SIR'S 14 DECEMBER SCRIPTS PAGE (`VIEWS.scripts`, `scrDrawer`): every script
 * any studio uploaded to a production, with what the parser found in it, and
 * its original file to open or download. Read from app.cms_scripts() (0205).
 *
 * Where this departs from his file, and why:
 *   - His Language filter and field are not drawn: the parser does not detect
 *     a script's language, and a guessed one would be a claim.
 *   - A version is the script's place in upload order within its production
 *     (v1 the first upload). The page says so, where the numbers are.
 *   - Needs review is a parse that finished with warnings or was cut short;
 *     Mark reviewed records that an admin looked. His Re-run breakdown is not
 *     a button: a breakdown is re-run by the studio, and the drawer says so.
 *   - Download hands the browser a five-minute link to the stored original;
 *     a script typed into the app has none, and the drawer says that instead.
 */
import { useMemo } from 'react';

import { getJson, send, useRead } from '../api';
import { Btn, Chip, Kv, Nm, Note } from '../bits';
import { Kpi } from '../charts';
import { useCms } from '../CmsShell';
import { CmsTable, type Col } from '../CmsTable';
import { ago, cx, dS, fmt } from '../format';
import { Drawer, useLayer } from '../layer';
import { Reading } from './commerce-common';
import { ProjectDrawer, type Project } from './ProjectsNotepad';

export interface Script {
  id: string; pid: string; project: string; house: string; by: string | null; file: string; fmt: string;
  pages: number | null; bytes: number | null; ver: number; versions: number; latest: boolean; at: string;
  scenes: number | null; chars: number; songs: number; looks: number; status: string;
  warnings: number; truncated: boolean; reviewedAt: string | null; hasFile: boolean; archived: boolean;
}
interface ScriptsData { projects: number; scripts: Script[] }

export const SCRIPTS_PATH = '/api/admin/cms/scripts';
const short = (id: string): string => id.slice(0, 8);
const size = (b: number | null): string => (b === null ? '-' : b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Download: a five-minute link to the stored original, opened by the browser. */
async function download(s: Script, toast: (m: string) => void): Promise<void> {
  const r = await getJson<{ url: string; name: string }>(`${SCRIPTS_PATH}/${s.id}/file`);
  if (r.state !== 'ok') { toast(r.state === 'refused' ? r.error : 'The file could not be read.'); return; }
  const a = document.createElement('a');
  a.href = r.value.url;
  a.download = r.value.name;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast(`Opening ${r.value.name}`);
}

export function ScriptDrawer({ s, all, changed }: { s: Script; all: readonly Script[]; changed: () => void }): React.ReactElement {
  const layer = useLayer();
  const versions = all.filter((x) => x.pid === s.pid).sort((a, b) => b.ver - a.ver);
  const review = async (): Promise<void> => {
    const r = await send(`${SCRIPTS_PATH}/${s.id}/review`, 'POST', {});
    if (r.error !== null) { layer.toast(r.error); return; }
    layer.toast('Breakdown marked reviewed');
    changed();
    layer.close();
  };
  const openProject = async (): Promise<void> => {
    const r = await getJson<{ projects: Project[] }>('/api/admin/cms/projects');
    const p = r.state === 'ok' ? r.value.projects.find((x) => x.id === s.pid) : undefined;
    if (p === undefined) { layer.toast(s.archived ? 'This production is archived, so it is not on Projects and characters.' : r.state === 'refused' ? r.error : 'That production could not be found.'); return; }
    layer.open(<ProjectDrawer p={p} changed={changed} />);
  };
  return (
    <Drawer title={s.file} sub={`${short(s.id)} · ${s.project}`} testId="script-drawer"
      foot={<>
        <Btn onClick={() => void openProject()} testId="script-open-project">Open project</Btn>
        {s.status === 'Needs review' ? <Btn onClick={() => void review()} testId="script-review">Mark reviewed</Btn> : null}
        <Btn c="vi" disabled={!s.hasFile} onClick={() => void download(s, layer.toast)} testId="script-download">Download</Btn>
      </>}>
      <div className={cx('row')} style={{ gap: 8, marginBottom: 10 }}>
        <Chip t={s.status} /><span className={cx('chip ch-v')}>v{s.ver}{s.latest ? ' · latest' : ''}</span>
        <span className={cx('cmp h')} style={{ marginLeft: 'auto' }}>Confidential: admin team only</span>
      </div>
      <Kv a={[['Project', s.project], ['Production house', s.house], ['Uploaded by', s.by ?? 'Not recorded'], ['Uploaded', dS(s.at)],
        ['Format', s.fmt], ['Pages', s.pages ?? '-'], ['Size', size(s.bytes)], ['Version', `v${s.ver} of ${s.versions}`]]} />
      {s.status === 'Needs review' ? (
        <p className={cx('sub')} style={{ margin: '10px 0 0' }}>
          {s.truncated ? 'The parse stopped at a size limit, so this breakdown is incomplete.' : `The parser finished with ${fmt(s.warnings)} ${s.warnings === 1 ? 'warning' : 'warnings'}, so this breakdown is less certain.`} Open it in the studio’s Scene Studio before marking it reviewed.
        </p>
      ) : null}
      {s.status === 'Failed' ? <p className={cx('sub')} style={{ margin: '10px 0 0' }}>The parser could not read this file. The studio can upload it again.</p> : null}
      {!s.hasFile ? <p className={cx('sub')} style={{ margin: '10px 0 0' }}>No original file was stored for this script, so there is nothing to download.</p> : null}
      <h4 className={cx('ch')} style={{ marginTop: 14 }}>What the breakdown found</h4>
      <Kv a={[['Scenes', s.scenes ?? '-'], ['Characters', s.chars], ['Songs', s.songs], ['Looks planned', s.looks]]} />
      <h4 className={cx('ch')} style={{ marginTop: 14 }}>Versions of this script<small>in upload order</small></h4>
      <div className={cx('lst')} data-testid="script-versions">
        {versions.map((x) => (
          <div key={x.id} className={cx('li')} style={{ padding: '10px 12px' }} data-script={x.id}>
            <b>v{x.ver}</b>
            <div style={{ flex: 1, marginLeft: 10 }}><b style={{ fontWeight: 600 }}>{x.file}</b><small>{dS(x.at)} · {x.pages ?? '-'} pages</small></div>
            <Chip t={x.status} />
          </div>
        ))}
      </div>
      <p className={cx('sub')} style={{ margin: '12px 0 0' }}>A breakdown is re-run by the studio, from its own Scene Studio.</p>
    </Drawer>
  );
}

/** Sir's "Scripts uploaded" section of the project drawer. */
export function ProjectScripts({ pid, changed }: { pid: string; changed: () => void }): React.ReactElement {
  const layer = useLayer();
  const [load] = useRead<ScriptsData>(SCRIPTS_PATH);
  if (load.state !== 'ok') return <div className={cx('empty')} style={{ padding: 14 }}>{load.state === 'refused' ? load.error : 'Reading…'}</div>;
  const all = load.value.scripts;
  const mine = all.filter((s) => s.pid === pid).sort((a, b) => b.ver - a.ver);
  if (mine.length === 0) return <div className={cx('empty')} style={{ padding: 14 }}>No script uploaded for this project yet.</div>;
  return (
    <div className={cx('lst')} data-testid="project-scripts">
      {mine.map((s) => (
        <button key={s.id} type="button" className={cx('li')} style={{ padding: '10px 12px', cursor: 'pointer', width: '100%', textAlign: 'left', border: 0 }}
          data-scrid={s.id} onClick={() => layer.open(<ScriptDrawer s={s} all={all} changed={changed} />)}>
          <b>v{s.ver}</b>
          <div style={{ flex: 1, marginLeft: 10 }}><b style={{ fontWeight: 600 }}>{s.file}</b><small>{dS(s.at)} · {s.pages ?? '-'} pages · {s.fmt}</small></div>
          <Chip t={s.status} />
        </button>
      ))}
    </div>
  );
}

export function ScriptsPage(): React.ReactElement {
  const [load, reload] = useRead<ScriptsData>(SCRIPTS_PATH);
  return <Reading load={load}>{(d) => <Scripts d={d} reload={reload} />}</Reading>;
}

function Scripts({ d, reload }: { d: ScriptsData; reload: () => void }): React.ReactElement {
  const layer = useLayer();
  const { refreshCounts } = useCms();
  const changed = (): void => { reload(); refreshCounts(); };
  const A = d.scripts;
  const L = useMemo(() => A.filter((s) => s.latest), [A]);
  const count = (st: string): number => L.filter((s) => s.status === st).length;
  const withScript = L.filter((s) => !s.archived).length;
  const now = Date.now();
  const open = (s: Script): void => layer.open(<ScriptDrawer s={s} all={A} changed={changed} />);
  const cols: Col<Script>[] = [
    { k: 'file', l: 'Script', f: (s) => <Nm n={s.file} s={`${short(s.id)} · ${s.project}`} /> },
    { k: 'house', l: 'Production house', f: (s) => <span className={cx('tdw')}>{s.house}</span> },
    { k: 'fmt', l: 'Format' },
    { k: 'pages', l: 'Pages', a: 'right', f: (s) => (s.pages === null ? '-' : fmt(s.pages)), v: (s) => s.pages ?? -1 },
    { k: 'ver', l: 'Version', f: (s) => `v${s.ver}${s.latest ? '' : ' (old)'}` },
    { k: 'at', l: 'Uploaded', f: (s) => ago(s.at, now), v: (s) => Date.parse(s.at) },
    { k: 'status', l: 'Status', f: (s) => <Chip t={s.status} /> },
  ];
  return (
    <>
      <Note>Scripts are confidential. Only the admin team can open them here, and outside the studio that uploaded a script nobody else sees it. Versions are numbered in the order they were uploaded to each production.</Note>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Scripts uploaded" v={fmt(A.length)} d={`${fmt(L.length)} ${L.length === 1 ? 'project' : 'projects'} with a script`} k="#8b6cf0" ico="note" testId="kpi-scripts" /></div>
        <div className={cx('c3')}><Kpi l="Breakdown ready" v={fmt(count('Breakdown ready'))} d="latest versions" k="#1f9a7b" ico="check" testId="kpi-ready" /></div>
        <div className={cx('c3')}><Kpi l="Need attention" v={fmt(count('Needs review') + count('Processing'))} d="review or processing" k="#d98a1b" ico="alert" testId="kpi-attention" /></div>
        <div className={cx('c3')}><Kpi l="Projects without a script" v={fmt(Math.max(0, d.projects - withScript))} d="nothing uploaded yet" k="#c33" ico="film" testId="kpi-without" /></div>
      </div>
      <div className={cx('card')} data-card>
        <CmsTable<Script> id="scr" name="scripts" rows={A} cols={cols}
          filters={[{ k: 'status', l: 'Status' }, { k: 'fmt', l: 'Format' }, { k: 'house', l: 'House' }]}
          search={['project', 'file', 'house', 'id']} onRow={open}
          actions={[{ l: 'View', i: 'eye', fn: open }, { l: 'Download', if: (s) => s.hasFile, fn: (s) => void download(s, layer.toast) }]} />
      </div>
    </>
  );
}
