'use client';

/**
 * His tab 06, Settings: the basics (bot name, seconds of silence, the Contact us address, the largest customer file,
 * extra topic words, and whether the assistant is on the site at all), the lanes and the menus each reads, and the
 * projects. Basics save with the messages as they are saved (the contract's one PUT takes both); each lane saves
 * on its own. "Copy settings as JSON" copies what the server holds, for developers.
 *
 * On puts the assistant in the chat corner only once the library has something to quote; until then members keep the
 * help guide, and the same line says so under the switch here and beside "Add the app's help guides" in Add data.
 */
import { useId, useState } from 'react';

import type { AssistantLane, AssistantLaneInput, AssistantMenu, AssistantProject } from '../../../lib/assistant-contract';
import { Btn, Note, Sw } from '../bits';
import { cx, fmt } from '../format';
import { ConfirmBox, Modal, useLayer } from '../layer';
import { byPosition, draftOf, emptyLibraryLine, settingsOf, type SettingsDraft } from './model';
import { Hb, Unsaved, type TabProps, type Write } from './parts';

interface LaneDraft { name: string; everything: boolean; menuIds: string[] }

const laneDraft = (l: AssistantLane): LaneDraft => ({ name: l.name, everything: l.everything, menuIds: l.menuIds });
const sameLane = (a: LaneDraft, b: LaneDraft): boolean =>
  a.name.trim() === b.name.trim() && a.everything === b.everything && a.menuIds.length === b.menuIds.length && a.menuIds.every((id) => b.menuIds.includes(id));

function laneInput(d: LaneDraft, menus: readonly AssistantMenu[]): { value: AssistantLaneInput } | { error: string } {
  const name = d.name.trim();
  if (name === '') return { error: 'Give the lane a name.' };
  const menuIds = d.everything ? [] : d.menuIds.filter((id) => menus.some((m) => m.id === id));
  if (!d.everything && menuIds.length === 0) return { error: 'Tick at least one menu for this lane, or let it read everything.' };
  return { value: { name, everything: d.everything, menuIds } };
}

/** A lane's name, whether it reads everything, and the menus it reads. Each box is a menu, keyed by the menu. */
function LaneFields({ d, set, menus }: { d: LaneDraft; set: (d: LaneDraft) => void; menus: readonly AssistantMenu[] }): React.ReactElement {
  const id = useId();
  return (
    <>
      <input type="text" aria-label="Lane name" value={d.name} onChange={(e) => set({ ...d, name: e.target.value })} data-f="name" />
      <label className={cx('as-ck')} htmlFor={`${id}-all`} style={{ marginTop: 6 }}>
        <input id={`${id}-all`} type="checkbox" className={cx('ck')} checked={d.everything} onChange={(e) => set({ ...d, everything: e.target.checked })} data-f="everything" />
        Reads every menu
      </label>
      {d.everything ? null : (
        <div style={{ marginTop: 4 }} data-testid="cms-as-lane-menus">
          {menus.length === 0 ? <p className={cx('sub')}>No menus yet. Add them in Menus and links.</p> : byPosition(menus).map((m) => (
            <label key={m.id} className={cx('as-ck')}>
              <input type="checkbox" className={cx('ck')} checked={d.menuIds.includes(m.id)} data-lane-menu={m.id}
                onChange={(e) => set({ ...d, menuIds: e.target.checked ? [...d.menuIds.filter((x) => x !== m.id), m.id] : d.menuIds.filter((x) => x !== m.id) })} />
              {m.path}
            </label>
          ))}
        </div>
      )}
    </>
  );
}

function LaneCard({ l, menus, write, last }: { l: AssistantLane; menus: readonly AssistantMenu[]; write: Write; last: boolean }): React.ReactElement {
  const { open, toast } = useLayer();
  const [d, setD] = useState<LaneDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const saved = laneDraft(l);
  const v = d ?? saved;
  const dirty = d !== null && !sameLane(d, saved);
  const save = async (): Promise<void> => {
    const x = laneInput(v, menus);
    if ('error' in x) { toast(x.error); return; }
    setBusy(true);
    const r = await write<AssistantLane>(`/lanes/${l.id}`, 'PUT', x.value);
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    setD(null);
    toast('Lane saved');
  };
  const remove = (): void => {
    if (last) { toast('Keep at least one lane'); return; }
    open(
      <ConfirmBox msg={`Remove the lane “${l.name}”? Customers stop seeing it at once.`} label="Remove lane"
        onYes={async () => {
          const r = await write(`/lanes/${l.id}`, 'DELETE');
          if (r.error !== null) return r.error;
          toast('Lane removed');
          return null;
        }} />,
    );
  };
  return (
    <div className={cx('as-pg')} data-testid="cms-as-lane" data-lane={l.id}>
      <div className={cx('row')} style={{ gap: 6, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}><LaneFields d={v} set={setD} menus={menus} /></div>
        <button type="button" className={cx('btn no sm')} aria-label="Remove lane" onClick={remove} data-testid="cms-as-lane-remove">×</button>
      </div>
      <div className={cx('row')} style={{ marginTop: 8, gap: 8 }}>
        <Btn c={dirty ? 'vi sm' : 'g sm'} onClick={() => void save()} disabled={!dirty || busy} testId="cms-as-lane-save">Save lane</Btn>
        <Unsaved on={dirty} />
      </div>
    </div>
  );
}

function AddLane({ menus, write }: { menus: readonly AssistantMenu[]; write: Write }): React.ReactElement {
  const { close, settle, toast } = useLayer();
  const [d, setD] = useState<LaneDraft>({ name: '', everything: false, menuIds: [] });
  const [busy, setBusy] = useState(false);
  const add = async (): Promise<void> => {
    const x = laneInput(d, menus);
    if ('error' in x) { toast(x.error); return; }
    setBusy(true);
    const finish = settle();
    const r = await write<AssistantLane>('/lanes', 'POST', x.value);
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    toast('Lane added');
    finish();
  };
  return (
    <Modal title="Add a lane" sub="Customers pick a lane; it reads only the menus ticked for it" testId="cms-as-lane-new"
      foot={<><Btn onClick={close}>Cancel</Btn><Btn c="vi" onClick={() => void add()} disabled={busy} testId="cms-as-lane-new-save">Add lane</Btn></>}>
      <LaneFields d={d} set={setD} menus={menus} />
    </Modal>
  );
}

export function SettingsTab({ s, write }: TabProps): React.ReactElement {
  const { open, toast } = useLayer();
  const id = useId();
  const [d, setD] = useState<SettingsDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [proj, setProj] = useState('');
  const unstocked = emptyLibraryLine(s);
  const saved = draftOf(s.settings);
  const v = d ?? saved;
  const dirty = d !== null && (Object.keys(saved) as (keyof SettingsDraft)[]).some((k) => d[k] !== saved[k]);
  const set = <K extends keyof SettingsDraft>(k: K, x: SettingsDraft[K]): void => setD({ ...v, [k]: x });
  const lanes = byPosition(s.lanes);

  const saveBasics = async (): Promise<void> => {
    const x = settingsOf(v);
    if ('error' in x) { toast(x.error); return; }
    setBusy(true);
    const r = await write<{ ok: true }>('/settings', 'PUT', { settings: x.value, messages: s.messages });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    setD(null);
    toast('Settings saved');
  };

  const addProject = async (): Promise<void> => {
    const name = proj.trim();
    if (name === '') { toast('Type a project name'); return; }
    if (s.projects.some((p) => p.name.toLowerCase() === name.toLowerCase())) { toast('That project exists'); return; }
    const r = await write<AssistantProject>('/projects', 'POST', { name });
    if (r.error !== null) { toast(r.error); return; }
    setProj('');
    toast('Project added');
  };

  const removeProject = (p: AssistantProject): void => {
    if (p.items > 0) { toast('Move or remove its items first'); return; }
    open(
      <ConfirmBox msg={`Remove the project “${p.name}”?`} label="Remove project"
        onYes={async () => {
          const r = await write(`/projects/${p.id}`, 'DELETE');
          if (r.error !== null) return r.error;
          toast('Project removed');
          return null;
        }} />,
    );
  };

  const copy = (): void => {
    const text = JSON.stringify(s, null, 2);
    void navigator.clipboard.writeText(text).then(() => toast('Settings copied'), () => toast('Copy was blocked here'));
  };

  const field = (k: 'bot' | 'idleSeconds' | 'contactHref' | 'maxFileMB' | 'topicWords', label: string, numeric?: boolean): React.ReactElement => (
    <div>
      <label className={cx('fl')} htmlFor={`${id}-${k}`}>{label}</label>
      <input id={`${id}-${k}`} type="text" value={v[k]} inputMode={numeric === true ? 'numeric' : undefined} onChange={(e) => set(k, e.target.value)} data-s={k} />
    </div>
  );

  return (
    <>
      <Hb n="06" t="Settings" line="Each part saves with its own button" />
      <div className={cx('as-g3')}>
        <div className={cx('card as-t1')} data-card data-testid="cms-as-basics">
          <h3>Basics</h3>
          {field('bot', 'Bot name')}
          {field('idleSeconds', 'Seconds of silence before the team or demo prompt', true)}
          {field('contactHref', 'Contact us page address')}
          {field('maxFileMB', 'Largest customer file (MB, at most 5)', true)}
          {field('topicWords', 'Extra topic words the bot accepts')}
          <p className={cx('sub')} style={{ marginTop: 6 }}>Questions with none of these words and no match in the library get the “Off topic” message.</p>
          <div className={cx('row')} style={{ marginTop: 10, gap: 8 }}>
            <Sw on={v.onSite} onChange={(x) => set('onSite', x)} label="Show the assistant on the site" />
            <span>Show the assistant on the site</span>
          </div>
          {/* The switch alone does not put the assistant in the corner: the same line Add data shows, from the saved state. */}
          {unstocked === null ? null : <Note><span data-testid="cms-as-unstocked-settings">{unstocked}</span></Note>}
          <div className={cx('row')} style={{ marginTop: 12, gap: 8 }}>
            <Btn c={dirty ? 'vi' : 'g'} onClick={() => void saveBasics()} disabled={!dirty || busy} testId="cms-as-basics-save">Save settings</Btn>
            <Unsaved on={dirty} />
          </div>
        </div>

        <div className={cx('card as-t3')} data-card data-testid="cms-as-lanes">
          <h3>Lanes</h3>
          <p style={{ fontSize: 13, margin: '0 0 6px' }}>Each lane reads only the menus ticked for it. “Ask anything” reads everything.</p>
          {lanes.length === 0 ? <p className={cx('sub')}>No lanes yet.</p> : lanes.map((l) => <LaneCard key={l.id} l={l} menus={s.menus} write={write} last={lanes.length <= 1} />)}
          <p style={{ marginTop: 8 }}><Btn onClick={() => open(<AddLane menus={s.menus} write={write} />)} testId="cms-as-lane-add">Add a lane</Btn></p>
        </div>

        <div className={cx('card as-t2')} data-card data-testid="cms-as-projects">
          <h3>Projects</h3>
          <p style={{ fontSize: 13, margin: '0 0 6px' }}>Every library item belongs to one project, so the same setup can serve another product later.</p>
          <div className={cx('lst')}>
            {s.projects.map((p) => (
              <div key={p.id} className={cx('li')} data-testid="cms-as-project" data-project={p.id}>
                <b style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{p.name}</b>
                <span className={cx('sub')}>{fmt(p.items)} item{p.items === 1 ? '' : 's'}</span>
                {s.projects.length > 1 ? <button type="button" className={cx('btn no sm')} aria-label={`Remove project ${p.name}`} onClick={() => removeProject(p)}>×</button> : null}
              </div>
            ))}
          </div>
          <div className={cx('row')} style={{ marginTop: 8, gap: 8 }}>
            <input type="text" aria-label="Project name" placeholder="Project name" value={proj} onChange={(e) => setProj(e.target.value)} style={{ flex: 1, minWidth: 0, width: 'auto' }} />
            <Btn onClick={() => void addProject()} testId="cms-as-project-add">Add</Btn>
          </div>
          <h4 className={cx('as-h4')}>For your developers</h4>
          <div className={cx('row')} style={{ gap: 8 }}>
            <Btn c="vi" i="copy" onClick={copy} testId="cms-as-copy-json">Copy settings as JSON</Btn>
          </div>
        </div>
      </div>
    </>
  );
}
