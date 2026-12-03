'use client';

/**
 * THE TEACHER'S SCENE RESEARCH ("Scene Research · Content Studio", 3 December 2026) — his top bar, his
 * seven tabs, his scene rail and the scene's heading, on the production's own scenes.
 *
 * The tab and the scene live in the address (?tab=&scene=<key>), so a shared link and a return to the
 * page open the same place. A scene is addressed by its key, never by where it sits in the list.
 */
import { useCallback, useState } from 'react';

import type { SceneKey, SceneResearch } from '../../lib/scene-research';
import { SR_COLOUR, SR_TABS, type SrTab } from '../../lib/scene-research-content';
import { SrProvider, useSr } from './SrContext';
import { Unset, placeOf } from './SrParts';
import { Overview } from './SrOverview';
import { Frameworks } from './SrFrameworks';
import { Brain } from './SrBrain';
import { SceneSheet } from './SrScene';
import { Garment } from './SrGarment';
import { ConceptMap } from './SrMap';
import { Library } from './SrLibrary';

function Rail(): React.ReactElement {
  const { data, scene, go, tab, emotion } = useSr();
  return (
    <div className="sr-rail" data-testid="sr-rail">
      <div className="sr-cap" style={{ margin: '0 0 8px 4px' }}>Scenes · {data.script?.filename ?? ''}</div>
      {data.scenes.map((s) => {
        const e = emotion(s.input.emotion);
        const t = s.input.tension;
        return (
          <div key={s.key} className={`sr-sc${scene.key === s.key ? ' sr-on' : ''}`} role="button" tabIndex={0}
            data-testid="sr-scene" data-scene={s.key} aria-current={scene.key === s.key ? 'true' : undefined}
            onClick={() => go(tab, s.key)} onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(tab, s.key); } }}>
            <div className="sr-n">{s.label}</div>
            <div style={{ minWidth: 0 }}>
              <div className="sr-t"><b>{placeOf(s.slug)}</b></div>
              <div className="sr-m">
                <span className="sr-dot" style={e === undefined ? { boxShadow: `inset 0 0 0 1px ${SR_COLOUR.hollow}` } : { background: e.colour }} />
                <span className="sr-mono" style={{ fontSize: 10, color: 'var(--sr-mut)' }}>{e?.label ?? 'emotion not set'}</span>
                <div className="sr-b" title={t === null ? 'Tension not set' : `Tension ${t}/10`}>
                  {t === null ? null : <i style={{ width: `${t * 10}%`, background: t >= 7 ? 'var(--sr-bad)' : 'var(--sr-pri)' }} />}
                </div>
                {data.story.hingeKey === s.key ? <span title="Hinge" style={{ color: 'var(--sr-och)' }}>◆</span> : null}
                {data.story.endingKey === s.key ? <span title="Ending">■</span> : null}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function View(): React.ReactElement {
  const { tab } = useSr();
  switch (tab) {
    case 'frameworks': return <Frameworks />;
    case 'brain': return <Brain />;
    case 'scene': return <SceneSheet />;
    case 'garment': return <Garment />;
    case 'map': return <ConceptMap />;
    case 'library': return <Library />;
    default: return <Overview />;
  }
}

function Page(): React.ReactElement {
  const { data, scene, tab, go, saveStory, readOnly, error, saving, emotion, intent } = useSr();
  const e = emotion(scene.input.emotion);
  const it = intent(scene.input.intent);
  return (
    <div className="sr-root sr-own" data-testid="sr-page" data-tab={tab} data-scene={scene.key} data-readonly={readOnly ? 'true' : 'false'} data-saving={saving ? 'true' : 'false'}>
      <div className="sr-top">
        <div className="sr-in2">
          <div className="sr-logo">Scene Research</div>
          <div>
            <h1 className="sr-ttl" style={{ fontSize: 22 }}>The brain of Content Studio</h1>
            <div className="sr-sub">Script scenes × story frameworks × psychology → garment decisions</div>
          </div>
          <span className="sr-sp" />
          <span className="sr-chip sr-och" title="Every brain number is a transparent planning heuristic built from published principles. It does not predict a viewer.">Planning heuristics, not predictions</span>
          <div className="sr-seg" title="Cultural colour layer" role="group" aria-label="Cultural colour layer">
            {([['global', 'Global'], ['india', 'India']] as const).map(([k, l]) => (
              <button key={k} type="button" className={data.story.culture === k ? 'sr-on' : ''} aria-pressed={data.story.culture === k}
                disabled={readOnly} onClick={() => saveStory({ culture: k })} data-testid={`sr-culture-${k}`}>{l}</button>
            ))}
          </div>
        </div>
        <div className="sr-in2" style={{ paddingTop: 0 }}>
          <nav className="sr-tabs" style={{ border: 0, margin: 0 }} aria-label="Scene Research">
            {SR_TABS.map(([k, l], i) => (
              <button key={k} type="button" className={`sr-tab${tab === k ? ' sr-on' : ''}`} aria-current={tab === k ? 'page' : undefined}
                onClick={() => go(k)} data-testid={`sr-tab-${k}`}><small>0{i + 1}</small>{l}</button>
            ))}
          </nav>
        </div>
      </div>
      <div className="sr-shell">
        <Rail />
        <div className="sr-main" style={{ minWidth: 0 }}>
          {readOnly ? <p className="sr-note" role="status" data-testid="sr-readonly" style={{ marginTop: 0 }}>This production is archived: Scene Research reads it and changes nothing.</p> : null}
          {error === null ? null : <p className="sr-note" role="alert" data-testid="sr-save-error" style={{ color: 'var(--sr-bad)', marginTop: 0 }}>{error}</p>}
          <div className="sr-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, font: '600 22px Antonio', letterSpacing: '.04em' }} data-testid="sr-scene-heading">SCENE {scene.label} · {scene.slug}</h2>
            {e === undefined ? <span className="sr-chip"><Unset what="emotion not set" /></span>
              : <span className="sr-chip" style={{ background: e.colour, color: SR_COLOUR.white }}>{e.label}</span>}
            {it === undefined ? <span className="sr-chip"><Unset what="intent not set" /></span> : <span className="sr-chip">{it}</span>}
            <span className="sr-sp" />
            <span className="sr-note">{scene.timeOfDay ?? 'time not in the script'}{scene.input.light === null ? '' : ` · ${scene.input.light}`}</span>
          </div>
          <View />
        </div>
      </div>
    </div>
  );
}

export function SceneResearchApp({ initial, tab: tab0, sceneKey: scene0 }: {
  initial: SceneResearch; tab: SrTab; sceneKey: SceneKey | null;
}): React.ReactElement {
  const first = initial.scenes[0];
  const known = (k: SceneKey | null): k is SceneKey => k !== null && initial.scenes.some((s) => s.key === k);
  const [place, setPlace] = useState<{ tab: SrTab; scene: SceneKey | null }>({ tab: tab0, scene: known(scene0) ? scene0 : first?.key ?? null });
  const onPlace = useCallback((tab: SrTab, scene: SceneKey) => {
    setPlace({ tab, scene });
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    url.searchParams.set('scene', scene);
    window.history.replaceState(window.history.state, '', url.href);
    window.scrollTo({ top: 0 });
  }, []);

  if (initial.script === null || place.scene === null) {
    return (
      <div className="sr-root sr-own" data-testid="sr-page" data-tab={place.tab}>
        <div className="sr-top"><div className="sr-in2">
          <div className="sr-logo">Scene Research</div>
          <div><h1 className="sr-ttl" style={{ fontSize: 22 }}>The brain of Content Studio</h1>
            <div className="sr-sub">Script scenes × story frameworks × psychology → garment decisions</div></div>
        </div></div>
        <div className="sr-shell" style={{ gridTemplateColumns: '1fr' }}>
          <div className="sr-card" data-testid="sr-empty">
            <h3>{initial.script === null ? 'No script yet' : 'No scenes in this script'}</h3>
            <p style={{ margin: '8px 0 12px' }}>
              Scene Research reads the production&rsquo;s own scenes, as the parser counts them, and the costumes the team makes for them.
              {initial.script === null ? ' Upload a script in Scene Studio and its scenes appear here.' : ' The parser found no scenes in the current draft.'}
            </p>
            <a className="sr-btn sr-p sr-a" href="/scene" data-testid="sr-empty-scene-studio">Open Scene Studio</a>
          </div>
        </div>
      </div>
    );
  }
  return (
    <SrProvider initial={initial} tab={place.tab} sceneKey={place.scene} onPlace={onPlace}>
      <Page />
    </SrProvider>
  );
}
