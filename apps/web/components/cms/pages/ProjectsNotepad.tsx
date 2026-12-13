'use client';

/**
 * SIR'S PROJECTS AND CHARACTERS (VIEWS.projects, prDrawer) and NOTEPAD USAGE
 * (VIEWS.notepad).
 *
 * Projects: every studio's productions, read now — type, genre, characters
 * the parser found, scenes in the latest script, songs, the budget the studio
 * wrote (in its own currency), stage, looks, pictures. A character's "first
 * scene" is the scene's printed number when the script prints one, and its
 * position (#n) when it does not (CLAUDE.md: a position is said to be one).
 *
 * Notepad: counts and sizes only — never a note's words. His Set limit is a
 * person's own ceiling, refused at their next new note.
 */
import { useMemo } from 'react';

import { send, useRead } from '../api';
import { Btn, Chip, Empty, Kv, Mini, Nm, Note } from '../bits';
import { CmsTable, type Col } from '../CmsTable';
import { Donut, HBars, Kpi, LineChart } from '../charts';
import { ago, by, colAt, cx, fmt, gb, sum } from '../format';
import { Drawer, FormModal, useLayer } from '../layer';
import { ProjectScripts } from './Scripts';

export interface Project {
  id: string; title: string; house: string; type: string; genre: string; chars: number; scenes: number; songs: number;
  budget: number | null; currency: string | null; stage: string; looks: number; images: number; updated: string;
}
interface ProjectDetail {
  locations: number; shootStart: string | null; shootEnd: string | null;
  characters: { id: string; n: string; scenes: number; first: string | null; firstIndex: number | null; looks: number }[];
}

const money = (minor: number | null, currency: string | null): string => {
  if (minor === null) return '-';
  const v = Math.round(minor / 100);
  return currency === null || currency === 'INR' ? `₹${fmt(v)}` : `${currency} ${fmt(v)}`;
};

export function ProjectDrawer({ p, changed }: { p: Project; changed: () => void }): React.ReactElement {
  const { close, toast } = useLayer();
  const [load] = useRead<ProjectDetail>(`/api/admin/cms/projects/${p.id}`);
  const next = async (): Promise<void> => {
    const r = await send<{ status: string }>(`/api/admin/cms/projects/${p.id}/next-stage`, 'POST', {});
    if (r.error !== null) { toast(r.error); return; }
    toast('Moved to the next stage');
    changed(); close();
  };
  const days = load.state === 'ok' && load.value.shootStart !== null && load.value.shootEnd !== null
    ? Math.round((Date.parse(load.value.shootEnd) - Date.parse(load.value.shootStart)) / 86_400_000) + 1 : null;
  return (
    <Drawer title={p.title} sub={p.house} foot={p.stage === 'Wrapped' ? undefined : <Btn i="refresh" onClick={() => void next()}>Move to next stage</Btn>}>
      <Mini a={[['Characters', p.chars], ['Scenes', p.scenes], ['Songs', p.songs]]} />
      <Kv a={[['Type', p.type], ['Genre', p.genre || '-'], ['Locations', load.state === 'ok' ? load.value.locations : '…'], ['Shoot days', days ?? '-'],
        ['Budget', money(p.budget, p.currency)], ['Stage', <Chip key="s" t={p.stage} />], ['Looks designed', p.looks], ['Images stored', p.images]]} />
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Characters<small>{load.state === 'ok' ? `${load.value.characters.length} of ${p.chars} shown` : ''}</small></h4>
      {load.state !== 'ok' ? <Empty>{load.state === 'refused' ? load.error : 'Reading…'}</Empty> : load.value.characters.length === 0 ? <Empty>No characters yet: no script has been read.</Empty> : (
        <div className={cx('tw')}><table><thead><tr><th>Character</th><th>Scenes</th><th>First scene</th><th>Looks</th></tr></thead>
          <tbody>{load.value.characters.map((c) => (
            <tr key={c.id}><td><b>{c.n}</b></td><td>{c.scenes}</td>
              <td>{c.first !== null ? `Scene ${c.first}` : c.firstIndex !== null ? `#${c.firstIndex + 1}` : '-'}</td><td>{c.looks}</td></tr>
          ))}</tbody></table></div>
      )}
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Scripts uploaded</h4>
      <ProjectScripts pid={p.id} changed={changed} />
    </Drawer>
  );
}

export function ProjectsPage(): React.ReactElement {
  const { open } = useLayer();
  const [load, reload] = useRead<{ projects: Project[] }>('/api/admin/cms/projects');
  const rows = useMemo(() => (load.state === 'ok' ? load.value.projects : []), [load]);
  const show = (p: Project): void => open(<ProjectDrawer p={p} changed={reload} />);
  const types = by(rows, (p) => p.type);
  const inr = rows.filter((p) => p.budget !== null && (p.currency === null || p.currency === 'INR'));
  const cols: Col<Project>[] = [
    { k: 'title', l: 'Project', f: (r) => <Nm n={r.title} s={r.house} /> }, { k: 'type', l: 'Type' },
    { k: 'chars', l: 'Chars', a: 'right' }, { k: 'scenes', l: 'Scenes', a: 'right' }, { k: 'songs', l: 'Songs', a: 'right' },
    { k: 'budget', l: 'Budget', a: 'right', f: (r) => money(r.budget, r.currency), v: (r) => r.budget ?? -1 },
    { k: 'stage', l: 'Stage', f: (r) => <Chip t={r.stage} /> },
  ];
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  return (
    <div className={cx('bento')} style={{ marginBottom: 14 }}>
      <div className={cx('c3')}><Kpi l="Projects" v={fmt(rows.length)} d={`${rows.filter((p) => /Shooting|Pre/.test(p.stage)).length} in production`} k="#8b6cf0" ico="film" /></div>
      <div className={cx('c3')}><Kpi l="Total characters" v={fmt(sum(rows, (p) => p.chars))} d={`avg ${rows.length > 0 ? (sum(rows, (p) => p.chars) / rows.length).toFixed(1) : '0'} per project`} k="#e0527a" ico="users" /></div>
      <div className={cx('c3')}><Kpi l="Scenes" v={fmt(sum(rows, (p) => p.scenes))} d={`${fmt(sum(rows, (p) => p.songs))} songs`} k="#1f9a7b" ico="film" /></div>
      <div className={cx('c3')}><Kpi l="Looks designed" v={fmt(sum(rows, (p) => p.looks))} d={`budgets ₹${fmt(Math.round(sum(inr, (p) => p.budget ?? 0) / 100))}`} k="#d98a1d" ico="palette" /></div>
      <div className={cx('card c4')} data-card><h3>By project type</h3>
        {rows.length === 0 ? <Empty>No productions yet.</Empty> : <HBars items={Object.entries(types).sort((x, y) => y[1] - x[1]).map(([l, v], i) => ({ l, v, c: colAt(i) }))} />}</div>
      <div className={cx('card c8')} data-card>
        <CmsTable<Project> id="pr" name="projects" rows={rows} cols={cols} size={9} search={['title', 'house', 'id', 'genre']}
          filters={[{ k: 'type', l: 'Type' }, { k: 'stage', l: 'Stage' }, { k: 'genre', l: 'Genre' }, { k: 'house', l: 'House' }]}
          onRow={show} actions={[{ l: 'View', i: 'eye', ico: true, fn: show }]} /></div>
    </div>
  );
}

interface NoteRow { id: string; name: string; role: string; notes: number; words: number; pinned: number; shared: number; bytes: number; last: string; limit: number | null }

export function NotepadPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const [load, reload] = useRead<{ users: number; people: NoteRow[]; daily: number[] }>('/api/admin/cms/notepad');
  const rows = useMemo(() => (load.state === 'ok' ? load.value.people : []), [load]);
  if (load.state === 'loading') return <Empty>Reading…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  const { users, daily } = load.value;
  const total = sum(rows, (r) => r.notes);
  const byRole = new Map<string, number>();
  for (const r of rows) byRole.set(r.role, (byRole.get(r.role) ?? 0) + r.notes);
  const now = Date.now();
  const cols: Col<NoteRow>[] = [
    { k: 'name', l: 'User', f: (r) => <Nm n={r.name} s={r.role} /> }, { k: 'role', l: 'Role' },
    { k: 'notes', l: 'Notes', a: 'right', f: (r) => (r.limit === null ? fmt(r.notes) : `${fmt(r.notes)} of ${fmt(r.limit)}`) },
    { k: 'words', l: 'Words', a: 'right', f: (r) => fmt(r.words) }, { k: 'pinned', l: 'Pinned', a: 'right' }, { k: 'shared', l: 'Shared', a: 'right' },
    { k: 'bytes', l: 'Size', a: 'right', f: (r) => `${Math.max(1, Math.round(r.bytes / 1024))} KB` },
    { k: 'last', l: 'Last used', f: (r) => ago(r.last, now), v: (r) => Date.parse(r.last) },
  ];
  return (
    <>
      <Note>Privacy: notes are private to their owners. This panel shows counts and sizes only, never note content.</Note>
      <div className={cx('bento')}>
        <div className={cx('c3')}><Kpi l="Notes saved" v={fmt(total)} d={`by ${rows.length} people`} k="#8b6cf0" ico="note" sp={daily.slice(-12)} /></div>
        <div className={cx('c3')}><Kpi l="People using Notepad" v={`${users > 0 ? Math.round((rows.length / users) * 100) : 0}%`} d="of all users" k="#1f9a7b" ico="users" /></div>
        <div className={cx('c3')}><Kpi l="Average per user" v={rows.length > 0 ? (total / rows.length).toFixed(1) : '0'} d="notes" k="#d98a1d" ico="chart" /></div>
        <div className={cx('c3')}><Kpi l="Space used" v={gb(sum(rows, (r) => r.bytes) / (1024 * 1024))} d="text only" k="#e0527a" ico="db" /></div>
        <div className={cx('card c8')} data-card><h3>Notes created per day<small>last 30 days</small></h3>
          <LineChart series={[{ n: 'Notes', c: '#8b6cf0', d: daily }]} labels={daily.map((_, i) => i + 1)} h={210} /></div>
        <div className={cx('card c4')} data-card><h3>Notes by role</h3>
          {byRole.size === 0 ? <Empty>No notes yet.</Empty> : <Donut items={[...byRole.entries()].map(([l, v], i) => ({ l, v, c: colAt(i) }))} u="notes" s={120} />}</div>
        <div className={cx('card c12')} data-card>
          <CmsTable<NoteRow> id="np" name="people" rows={rows} cols={cols} search={['name', 'role', 'id']} filters={[{ k: 'role', l: 'Role' }]}
            actions={[{ l: 'Set limit', fn: (r) => open(
              <FormModal title={`Notes limit for ${r.name}`} sub="Overrides the plan limit. 0 or empty removes it." fields={[{ k: 'n', l: 'Maximum notes', t: 'number' }]} vals={{ n: r.limit ?? 0 }}
                save={async (o) => {
                  const n = Number(o['n']);
                  const x = await send(`/api/admin/cms/notepad/${r.id}/limit`, 'PUT', { limit: n > 0 ? n : null });
                  if (x.error !== null) return x.error;
                  toast(n > 0 ? `Limit set to ${n}` : 'Limit removed'); reload();
                  return null;
                }} />) }]} />
          <p className={cx('sub')} style={{ marginTop: 8 }}>People with no notes are not listed.</p>
        </div>
      </div>
    </>
  );
}
