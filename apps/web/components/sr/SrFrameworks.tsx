'use client';

/**
 * His Frameworks: Pixar's six beats, the Hero's Journey and three acts (each stage's scenes are where the
 * designer put them — a Pixar beat set on a scene, or where Crisis / Act II begins), his Story Building
 * System, the Who · What · Why statement for the scene, and "read the story forward, read the ending
 * backward" with the engine's clue table.
 */
import { useEffect, useRef, useState } from 'react';

import type { SceneKey, SrScene, SrStory } from '../../lib/scene-research';
import { SR_ACTS, SR_COLOUR, SR_HERO, SR_PIXAR, SR_STAGE_QUESTIONS, SR_SYSTEM } from '../../lib/scene-research-content';
import { useSr } from './SrContext';
import { SelectField, Swatch, TextField, Unset } from './SrParts';

type Fw = 'pixar' | 'hero' | 'acts' | 'sys' | 'who';
const FWS: readonly [Fw, string][] = [['pixar', 'Pixar 6-part'], ['hero', 'Hero\'s Journey'], ['acts', 'Three acts'], ['sys', 'Story Building System'], ['who', 'Who · What · Why']];

interface Stage { title: string; sub: string; job: string; scenes: SrScene[]; start: { set: boolean; field: 'crisis' | 'quest' | 'conquest' | 'act2' | 'act3' | null } }

/** Stages whose scenes run from where each stage begins to where the next set one begins. An unset start is said, not guessed. */
function ranged(scenes: SrScene[], defs: readonly (readonly [string, string, string])[], starts: readonly (SceneKey | null)[], fields: readonly (Stage['start']['field'])[]): Stage[] {
  const at = starts.map((k, i) => (i === 0 ? 0 : k === null ? -1 : scenes.findIndex((s) => s.key === k)));
  return defs.map((d, i) => {
    const from = at[i] ?? -1;
    const nextSet = at.slice(i + 1).find((x) => x > from);
    const to = from < 0 ? from : nextSet ?? scenes.length;
    return { title: d[0], sub: d[1], job: d[2], scenes: from < 0 ? [] : scenes.slice(from, to), start: { set: from >= 0, field: fields[i] ?? null } };
  });
}

function StageCards({ stages, stage, setStage }: { stages: Stage[]; stage: number; setStage: (i: number) => void }): React.ReactElement {
  const { costumeIn } = useSr();
  return (
    <div className="sr-grid" style={{ gridTemplateColumns: `repeat(${stages.length > 4 ? 3 : stages.length},minmax(0,1fr))` }}>
      {stages.map((s, i) => {
        const tensions = s.scenes.map((x) => x.input.tension).filter((t): t is number => t !== null);
        return (
          <div key={s.title} className={`sr-stg${stage === i ? ' sr-on' : ''}`} role="button" tabIndex={0} onClick={() => setStage(i)}
            onKeyDown={(e) => { if (e.key === 'Enter') setStage(i); }} data-testid="sr-stage" data-stage={i} data-count={s.scenes.length}>
            <div className="sr-row"><span className="sr-mono" style={{ color: 'var(--sr-och)', fontSize: 11 }}>{String(i + 1).padStart(2, '0')}</span>
              <b style={{ font: '600 17px Antonio', letterSpacing: '.04em' }}>{s.title}</b><span className="sr-sp" /><span className="sr-chip">{s.sub}</span></div>
            <div style={{ display: 'flex', gap: 3, margin: '10px 0' }}>
              {s.scenes.map((x) => {
                const f = x.input.focalCharacterId;
                const c = f === null ? undefined : costumeIn(x, f);
                return <Swatch key={x.key} hex={c?.attrs.colour ?? null} size={22} title={`Scene ${x.label}`} />;
              })}
              {s.scenes.length === 0 ? <span className="sr-note">{s.start.set ? 'no scenes' : 'set where it begins'}</span> : null}
            </div>
            <div className="sr-note">
              {s.scenes.length === 0 ? '—' : `Scenes ${s.scenes[0]?.label ?? ''}${s.scenes.length > 1 ? `–${s.scenes[s.scenes.length - 1]?.label ?? ''}` : ''}`}
              {' · avg tension '}{tensions.length === 0 ? '—' : (tensions.reduce((a, b) => a + b, 0) / tensions.length).toFixed(1)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StageDetail({ s }: { s: Stage }): React.ReactElement {
  const { go, costumeIn, character, emotion } = useSr();
  return (
    <div className="sr-card" style={{ marginTop: 14 }} data-testid="sr-stage-detail">
      <div className="sr-row"><h3>{s.title} · what the garment should do</h3></div>
      <p style={{ margin: '8px 0 12px', fontSize: 14 }}>{s.job}</p>
      <div className="sr-grid sr-g2">
        <div>
          <div className="sr-cap" style={{ marginBottom: 6 }}>Scenes in this stage (click to open)</div>
          {s.scenes.map((x) => {
            const f = x.input.focalCharacterId; const c = f === null ? undefined : costumeIn(x, f);
            return (
              <div key={x.key} className="sr-chk sr-hv" role="button" tabIndex={0} style={{ cursor: 'pointer', gridTemplateColumns: '34px 1fr auto' }}
                onClick={() => go('scene', x.key)} onKeyDown={(e) => { if (e.key === 'Enter') go('scene', x.key); }}>
                <Swatch hex={c?.attrs.colour ?? null} size={30} />
                <div><b>Scene {x.label}</b> · {x.input.takeaway ?? <Unset what="takeaway not set" />}
                  <div className="sr-note">{f === null ? 'focal character not set' : `${character(f)?.name ?? ''} wears ${c?.name ?? 'no costume made yet'}`}
                    {' · tension '}{x.input.tension ?? '—'}/10 · {emotion(x.input.emotion)?.label ?? 'emotion not set'}</div></div>
                <span className="sr-mono" style={{ color: 'var(--sr-pri)' }}>→</span>
              </div>
            );
          })}
          {s.scenes.length === 0 ? <div className="sr-empty">No scenes in this stage yet.</div> : null}
        </div>
        <div>
          <div className="sr-cap" style={{ marginBottom: 6 }}>Designer&rsquo;s questions for this stage</div>
          {SR_STAGE_QUESTIONS.map((q) => (
            <div key={q} className="sr-chk sr-hv"><div className="sr-ic" style={{ background: 'var(--sr-pri)' }}>?</div><div>{q}</div><span /></div>
          ))}
        </div>
      </div>
    </div>
  );
}

function System(): React.ReactElement {
  const { data, saveStory, readOnly } = useSr();
  const sys = data.story.system;
  const latest = useRef(sys);
  useEffect(() => { latest.current = sys; }, [sys]);
  const answers = SR_SYSTEM.map((_, i) => sys.answers[i] ?? null);
  const firstNo = answers.findIndex((a) => a === 'no');
  const done = answers.filter((a) => a === 'yes').length;
  const save = (next: SrStory['system']): void => { latest.current = next; saveStory({ system: next }); };
  const noteAt = firstNo >= 0 ? firstNo : 0;
  return (
    <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1.1fr) minmax(0,1fr)', gap: 16 }}>
      <div className="sr-card">
        <div className="sr-row"><h3>Story Building System · designer&rsquo;s diagnostic</h3><span className="sr-sp" /><span className="sr-chip sr-ok" data-testid="sr-sys-done">{done}/7 ready</span></div>
        <div className="sr-note" style={{ margin: '6px 0 10px' }}>Answer in order. The first &ldquo;No&rdquo; is where to start.</div>
        {SR_SYSTEM.map((s, i) => (
          <div key={s[0]} className="sr-chk sr-hv" style={{ gridTemplateColumns: '30px 1fr auto', ...(firstNo === i ? { boxShadow: 'inset 3px 0 0 var(--sr-bad)', background: 'var(--sr-hov)' } : {}) }}>
            <span className="sr-mono" style={{ color: 'var(--sr-och)' }}>{String(i + 1).padStart(2, '0')}</span>
            <div><b>{s[0]}</b><div style={{ fontSize: 12.5 }}>{s[1]}</div></div>
            <div className="sr-seg" role="group" aria-label={s[0]}>
              {(['yes', 'no'] as const).map((v) => (
                <button key={v} type="button" className={answers[i] === v ? 'sr-on' : ''} aria-pressed={answers[i] === v} disabled={readOnly} data-testid={`sr-sys-${i}-${v}`}
                  onClick={() => {
                    const cur = latest.current;
                    const a = SR_SYSTEM.map((_, j) => cur.answers[j] ?? null); a[i] = answers[i] === v ? null : v;
                    save({ answers: a, notes: SR_SYSTEM.map((_, j) => cur.notes[j] ?? null) });
                  }}>{v === 'yes' ? 'Yes' : 'No'}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="sr-card">
        <h3>{firstNo >= 0 ? `Start here: ${SR_SYSTEM[firstNo]?.[0] ?? ''}` : done === 7 ? 'All seven are in place' : 'Answer the seven in order'}</h3>
        {firstNo >= 0 ? <><p style={{ margin: '10px 0 4px', fontSize: 14 }}><b>{SR_SYSTEM[firstNo]?.[2]}</b></p><div className="sr-note">{SR_SYSTEM[firstNo]?.[3]}</div></>
          : <p className="sr-note" style={{ marginTop: 10 }}>Move on to the Scene analysis and Garment strategy tabs.</p>}
        <TextField key={noteAt} label={`Your notes for ${SR_SYSTEM[noteAt]?.[0] ?? ''}`} rows={5} value={sys.notes[noteAt] ?? null} testid="sr-sys-note"
          placeholder="Write it here. It is kept with the production."
          onSave={(v) => {
            const cur = latest.current;
            const notes = SR_SYSTEM.map((_, j) => cur.notes[j] ?? null); notes[noteAt] = v;
            save({ answers: SR_SYSTEM.map((_, j) => cur.answers[j] ?? null), notes });
          }} />
      </div>
    </div>
  );
}

function Statement(): React.ReactElement {
  const { scene, analysis, saveScene, character } = useSr();
  const st = scene.input.statement;
  const latest = useRef(st);
  useEffect(() => { latest.current = scene.input.statement; }, [scene.key, scene.input.statement]);
  const save = (field: 'who' | 'what' | 'why', v: string | null): void => {
    latest.current = { ...latest.current, [field]: v };
    saveScene(scene.key, { statement: latest.current });
  };
  const focal = character(scene.input.focalCharacterId);
  const word = (v: string | null, colour: string): React.ReactElement => (v === null ? <Unset what="…" /> : <b style={{ color: colour }}>{v}</b>);
  return (
    <div className="sr-card" data-testid="sr-statement">
      <h3>Costume statement · Scene {scene.label}</h3>
      <div className="sr-note" style={{ margin: '6px 0 12px' }}>Who is on screen, what they wear, and what the audience should feel because of it.</div>
      <div className="sr-grid sr-g3">
        <TextField key={`${scene.key}-who`} label="Who" rows={2} value={st.who} testid="sr-stmt-who" placeholder={focal === undefined ? 'e.g. the focal character' : `e.g. ${focal.name}`} onSave={(v) => save('who', v)} />
        <TextField key={`${scene.key}-what`} label="What they wear" rows={2} value={st.what} testid="sr-stmt-what" placeholder="e.g. the look and its colour" onSave={(v) => save('what', v)} />
        <TextField key={`${scene.key}-why`} label="So the audience will" rows={2} value={st.why} testid="sr-stmt-why" placeholder="e.g. feel what the scene is for" onSave={(v) => save('why', v)} />
      </div>
      <div className="sr-card" style={{ background: SR_COLOUR.white, marginTop: 6 }}>
        <div className="sr-cap">The sentence</div>
        <p style={{ font: '500 18px Inter', margin: '6px 0 0', lineHeight: 1.5 }} data-testid="sr-stmt-sentence">
          I dress {word(st.who, SR_COLOUR.pri)} in {word(st.what, SR_COLOUR.och)} so that the audience will {word(st.why, SR_COLOUR.teal)}.
        </p>
      </div>
      <div className="sr-cap" style={{ margin: '14px 0 6px' }}>This scene&rsquo;s garment jobs</div>
      {(analysis?.jobs ?? []).map((j) => <span key={j.title} className="sr-chip sr-pri" title={j.why}>{j.title}</span>)}
    </div>
  );
}

function Assembly(): React.ReactElement {
  const { data, go, emotion } = useSr();
  const S = data.scenes; const n = S.length;
  const W = 960; const H = 210; const pl = 40;
  const cw = n > 1 ? (W - 2 * pl) / (n - 1) : 0;
  const X = (i: number): number => pl + i * cw;
  const y = (s: SrScene): number => (s.input.tension === null ? 150 : 120 - s.input.tension * 7);
  const idx = (k: SceneKey | null): number => (k === null ? -1 : S.findIndex((s) => s.key === k));
  const hi = idx(data.story.hingeKey); const ei0 = idx(data.story.endingKey); const ei = ei0 < 0 ? n - 1 : ei0;
  const focalLook = (s: SrScene): string | null => {
    const f = s.input.focalCharacterId; if (f === null) return null;
    return s.looks.find((l) => l.characterId === f)?.costumeId ?? null;
  };
  const changed = (i: number): boolean => {
    const a = S[i]; const b = S[i - 1];
    if (a === undefined) return false;
    if (i === 0) return true;
    const la = focalLook(a); const lb = b === undefined ? null : focalLook(b);
    return la !== null && la !== lb;
  };
  return (
    <svg className="sr-chart" viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }} data-testid="sr-assembly">
      <text x={pl} y="16">FIELD · every scene a dot (hollow and low: tension not set) → CHOSEN · ringed where the focal look changes → ROUTE · dashed where it changes → HINGE ◆ → ENDING ■, later scenes grey</text>
      {S.slice(0, ei).map((s, i) => {
        const next = S[i + 1]; if (next === undefined) return null;
        const dash = changed(i + 1);
        return <line key={s.key} x1={X(i)} y1={y(s)} x2={X(i + 1)} y2={y(next)} stroke={SR_COLOUR.ink} strokeWidth="2" strokeDasharray={dash ? '6 5' : undefined} opacity={dash ? 0.55 : 1} />;
      })}
      {S.map((s, i) => {
        const late = i > ei; const e = emotion(s.input.emotion);
        return (
          <g key={s.key} style={{ cursor: 'pointer' }} onClick={() => go('frameworks', s.key)}>
            <circle cx={X(i)} cy={y(s)} r={late ? 4 : 6} fill={late || s.input.tension === null ? SR_COLOUR.white : e?.colour ?? SR_COLOUR.hollow} stroke={late ? SR_COLOUR.hollow : s.input.tension === null ? SR_COLOUR.hollow : SR_COLOUR.white} strokeWidth="2" />
            {!late && changed(i) ? <circle cx={X(i)} cy={y(s)} r="11" fill="none" stroke={SR_COLOUR.ink} strokeWidth="1.3" /> : null}
            <text x={X(i)} y="190" textAnchor="middle">{s.label}</text>
          </g>
        );
      })}
      {hi >= 0 && S[hi] !== undefined ? <path d={`M${X(hi)} ${y(S[hi] as SrScene) - 24} l9 -10 l-9 -10 l-9 10z`} fill={SR_COLOUR.och} /> : null}
      {ei0 >= 0 && S[ei0] !== undefined ? <rect x={X(ei0) - 8} y={y(S[ei0] as SrScene) - 32} width="16" height="16" fill={SR_COLOUR.ink} /> : null}
    </svg>
  );
}

function ReadBackward(): React.ReactElement {
  const { data, saveStory, character } = useSr();
  const opts = data.scenes.map((s) => [s.key, `Scene ${s.label}`] as const);
  const film = data.analysis.film;
  const label = (k: SceneKey | null): string => data.scenes.find((s) => s.key === k)?.label ?? '—';
  const chip = (st: string | undefined): string => (st === 'clue' ? 'sr-ok' : st === 'setup' ? 'sr-och' : '');
  return (
    <div className="sr-card" style={{ marginTop: 22 }}>
      <div><h3>Read the story forward · read the ending backward</h3><div className="sr-sub" style={{ marginTop: 4 }}>Which garment detail is a clue depends on where the story ends.</div></div>
      <div style={{ margin: '10px 0' }}><Assembly /></div>
      <div className="sr-grid sr-g3" style={{ alignItems: 'end' }}>
        <SelectField label="Hinge scene ◆" value={data.story.hingeKey} options={opts} testid="sr-hinge" onSave={(v) => saveStory({ hingeKey: v })} />
        <SelectField label="Ending scene ■" value={data.story.endingKey} options={opts} testid="sr-ending" onSave={(v) => saveStory({ endingKey: v })} />
        <SelectField label="Move the ending to" value={data.story.altEndingKey} options={opts} testid="sr-alt-ending" onSave={(v) => saveStory({ altEndingKey: v })} />
      </div>
      {film.clues === null
        ? <p className="sr-empty" data-testid="sr-clues-unset">Set the hinge and the ending to read which details are clues.</p>
        : (
          <table className="sr-tbl" style={{ marginTop: 12 }} data-testid="sr-clues">
            <thead><tr><th>Garment detail (motif)</th><th>Owner</th><th>Scenes before the hinge</th><th>Ending at scene {label(data.story.endingKey)}</th><th>Ending at scene {label(data.story.altEndingKey)}</th></tr></thead>
            <tbody>
              {film.clues.map((a) => {
                const b = film.cluesAlt?.find((x) => x.motif === a.motif);
                return (
                  <tr key={a.motif} data-testid="sr-clue" data-motif={a.motif} data-status={a.status}>
                    <td><b>{a.motif}</b></td><td>{character(a.ownerId)?.name ?? ''}</td><td className="sr-mono">{a.setups}</td>
                    <td><span className={`sr-chip ${chip(a.status)}`}>{a.status}</span></td>
                    <td>{b === undefined ? <Unset what={data.story.altEndingKey === null ? 'set a what-if ending' : '—'} /> : <><span className={`sr-chip ${chip(b.status)}`}>{b.status}</span>{b.status !== a.status ? <span className="sr-chip sr-bad">changes</span> : null}</>}</td>
                  </tr>
                );
              })}
              {film.clues.length === 0 ? <tr><td colSpan={5} className="sr-empty">No costume carries a planted detail (motif) yet — set one in the Garment strategy tab.</td></tr> : null}
            </tbody>
          </table>
        )}
      <div className="sr-note" style={{ marginTop: 8 }}><b>clue</b>: planted in two or more scenes before the hinge, then changed or removed by the ending. <b>setup</b>: planted but never paid off. <b>noise</b>: appears too rarely to read as meaning.</div>
      <p style={{ font: 'italic 500 16px Inter', margin: '14px 0 0', textAlign: 'center', color: 'var(--sr-pri)' }}>Which detail stops looking like a clue when you change the ending?</p>
    </div>
  );
}

export function Frameworks(): React.ReactElement {
  const { data, saveStory } = useSr();
  const [fw, setFw] = useState<Fw>('pixar');
  const [stage, setStage] = useState(0);
  const S = data.scenes;
  const opts = S.map((s) => [s.key, `Scene ${s.label}`] as const);
  let body: React.ReactElement;
  if (fw === 'pixar' || fw === 'hero' || fw === 'acts') {
    const stages: Stage[] = fw === 'pixar'
      ? SR_PIXAR.map((p, k) => ({ title: p[0], sub: p[1], job: p[3], scenes: S.filter((s) => s.input.pixarStage === k + 1), start: { set: true, field: null } }))
      : fw === 'hero'
        ? ranged(S, SR_HERO, [null, data.story.hero.crisis, data.story.hero.quest, data.story.hero.conquest], [null, 'crisis', 'quest', 'conquest'])
        : ranged(S, SR_ACTS, [null, data.story.acts.act2, data.story.acts.act3], [null, 'act2', 'act3']);
    const cur = stages[Math.min(stage, stages.length - 1)];
    body = (
      <>
        {fw === 'pixar' ? <p className="sr-note" style={{ marginTop: 0 }}>A scene joins a beat from its sheet (Scene analysis → Story beat).</p> : (
          <div className="sr-grid sr-g3" style={{ marginBottom: 10 }}>
            {fw === 'hero' ? (
              <>
                <SelectField label="Crisis begins at" value={data.story.hero.crisis} options={opts} testid="sr-hero-crisis" onSave={(v) => saveStory({ hero: { ...data.story.hero, crisis: v } })} />
                <SelectField label="Quest begins at" value={data.story.hero.quest} options={opts} testid="sr-hero-quest" onSave={(v) => saveStory({ hero: { ...data.story.hero, quest: v } })} />
                <SelectField label="Conquest begins at" value={data.story.hero.conquest} options={opts} testid="sr-hero-conquest" onSave={(v) => saveStory({ hero: { ...data.story.hero, conquest: v } })} />
              </>
            ) : (
              <>
                <SelectField label="Act II begins at" value={data.story.acts.act2} options={opts} testid="sr-act2" onSave={(v) => saveStory({ acts: { ...data.story.acts, act2: v } })} />
                <SelectField label="Act III begins at" value={data.story.acts.act3} options={opts} testid="sr-act3" onSave={(v) => saveStory({ acts: { ...data.story.acts, act3: v } })} />
              </>
            )}
          </div>
        )}
        <StageCards stages={stages} stage={stage} setStage={setStage} />
        {cur === undefined ? null : <StageDetail s={cur} />}
      </>
    );
  } else if (fw === 'sys') {
    body = <System />;
  } else {
    body = <Statement />;
  }
  return (
    <>
      <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 14 }}>
        <div className="sr-seg" role="group" aria-label="Framework">
          {FWS.map(([k, l]) => <button key={k} type="button" className={fw === k ? 'sr-on' : ''} aria-pressed={fw === k} onClick={() => { setFw(k); setStage(0); }} data-testid={`sr-fw-${k}`}>{l}</button>)}
        </div>
      </div>
      {body}
      <ReadBackward />
    </>
  );
}
