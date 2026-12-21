'use client';

/**
 * His Scene analysis: the scene sheet and his four-step strategy.
 *
 * Two kinds of fact sit side by side and are never mixed: what the PARSER read from the script (the
 * scene's label, slug, INT/EXT, time of day, length, who is in it and how many lines each speaks — read
 * only), and what the DESIGNER decides (light, set colour, tension, action, dialogue override, emotion,
 * intent, focal character, story beat, what happens, the takeaway) — each saved as it is set. The model's
 * read of the mood is shown as the model's.
 */
import { SR_COLOUR, SR_PIXAR } from '../../lib/scene-research-content';
import { anyCorrected, scriptTimeWords, shownHeading, shownIntExt, shownTime } from '../../lib/heading-correction';
import { NO_HEADING, unreadFact } from '../../lib/scene-frame';
import { CorrectedMark, FactWithMark } from '../CorrectedMark';
import { sceneOrigin, type DialogueLevel, type EmotionKey, type IntentKey } from '../../lib/scene-research';
import { useSr } from './SrContext';
import { ColourField, SceneFrame, SelectField, Swatch, TextField, Unset, dialogueOf, dialogueWords, eighthsText } from './SrParts';

const TEN = Array.from({ length: 11 }, (_, i) => [i, String(i)] as const);
const LEVELS: readonly DialogueLevel[] = ['silent', 'light', 'medium', 'heavy'];

function ScriptFacts(): React.ReactElement {
  const { data, scene } = useSr();
  const len = eighthsText(scene.eighths);
  const rule = [...data.vocab.dialogueRule].sort((a, b) => a.minLines - b.minLines);
  return (
    <div className="sr-card" style={{ background: SR_COLOUR.white, marginBottom: 12 }} data-testid="sr-script-facts">
      <div className="sr-cap" style={{ marginBottom: 6 }}>
        {anyCorrected([scene]) ? 'From the script — as the parser read it, with a heading corrected by hand marked' : 'From the script — as the parser read it'}
      </div>
      <div className="sr-grid sr-g3" style={{ gap: 8 }}>
        <div><div className="sr-cap">Scene</div><b data-testid="sr-fact-label">{scene.label}</b></div>
        <div><div className="sr-cap">INT / EXT</div>{shownIntExt(scene).value === null
          ? <Unset what={unreadFact({ origin: sceneOrigin(scene.key) })} />
          : <FactWithMark shown={shownIntExt(scene)} empty="" testId="sr-int-ext-corrected" />}</div>
        <div><div className="sr-cap">Time</div>{shownTime(scene).value === null
          ? <Unset what={unreadFact({ origin: sceneOrigin(scene.key) })} />
          : <FactWithMark shown={shownTime(scene)} script={scriptTimeWords(scene)} empty="" testId="sr-fact-time-corrected" />}</div>
        <div style={{ gridColumn: 'span 2' }}><div className="sr-cap">Heading</div>{shownHeading(scene).value === '' ? <Unset what={NO_HEADING} /> : shownHeading(scene).value}
          {shownHeading(scene).corrected ? <> <CorrectedMark script={shownHeading(scene).script} full testId="sr-heading-corrected" /></> : null}</div>
        <div><div className="sr-cap">Length</div>{len ?? <Unset what="not measured" />}</div>
      </div>
      <div className="sr-cap" style={{ margin: '10px 0 4px' }}>In the scene</div>
      <div data-testid="sr-cast">
        {scene.characters.map((c) => (
          <span key={c.id} className="sr-chip" data-testid="sr-cast-member" data-character={c.id}>
            {c.name} · {c.speaking ? `${c.lines} line${c.lines === 1 ? '' : 's'}` : 'present, no lines'}
          </span>
        ))}
        {scene.characters.length === 0 ? <span className="sr-note">Nobody the parser could name.</span> : null}
      </div>
      <p className="sr-note" style={{ margin: '8px 0 0' }} data-testid="sr-dialogue-by-script">
        {scene.dialogueFromScript === null ? <>Dialogue: <Unset what="not in the script" /> — this scene was added by hand; set its dialogue below.</> : (
          <>
            Dialogue: {scene.dialogueLines} line{scene.dialogueLines === 1 ? '' : 's'}
            {scene.dialogueLines > scene.characters.reduce((n, c) => n + c.lines, 0) ? ' (includes voices heard, not seen)' : ''}
            {' '}— <b>{scene.dialogueFromScript}</b>, by the script ({rule.map((r) => `${r.minLines}+ ${r.level}`).join(' · ')}).
          </>
        )}
      </p>
      <p className="sr-note" style={{ margin: '4px 0 0' }} data-testid="sr-model-mood">
        {scene.mood === null ? 'The model has not read this scene’s mood.'
          : scene.mood.declined ? 'The model read this scene and named no mood.'
            : <>The model read it as <b>{scene.mood.label}</b> — a suggestion; the emotion below is yours.</>}
      </p>
    </div>
  );
}

export function SceneSheet(): React.ReactElement {
  const { data, scene, analysis, saveScene, character, costumeIn, emotion, intent } = useSr();
  const k = scene.key;
  const dl = dialogueOf(scene);
  const focal = scene.input.focalCharacterId;
  const e = emotion(scene.input.emotion);
  const sal = analysis?.saliency ?? [];
  return (
    <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1.1fr) minmax(0,1fr)', gap: 16 }}>
      <div>
        <ScriptFacts />
        <div className="sr-card" data-testid="sr-sheet">
          <div className="sr-row"><h3>Scene sheet · {scene.label}</h3><span className="sr-sp" />{scene.input.intent === null ? null : <span className="sr-chip sr-och">{intent(scene.input.intent)}</span>}</div>
          <div className="sr-grid sr-g3">
            <TextField key={`${k}-light`} label="Light" value={scene.input.light} testid="sr-field-light" placeholder="e.g. low-key lamp light" onSave={(v) => saveScene(k, { light: v })} />
            <ColourField key={`${k}-bg`} label="Set colour" value={scene.input.setColour} testid="sr-field-setColour" onSave={(v) => saveScene(k, { setColour: v })} />
            <SelectField label="Story beat (Pixar)" value={scene.input.pixarStage} testid="sr-field-pixar"
              options={SR_PIXAR.map((p, i) => [i + 1, `${i + 1} · ${p[1]}`] as const)} onSave={(v) => saveScene(k, { pixarStage: v })} />
          </div>
          <div className="sr-grid sr-g3">
            <SelectField label="Tension (0–10)" value={scene.input.tension} options={TEN} testid="sr-field-tension" onSave={(v) => saveScene(k, { tension: v })} />
            <SelectField label="Physical action (0–10)" value={scene.input.action} options={TEN} testid="sr-field-action" onSave={(v) => saveScene(k, { action: v })} />
            <SelectField label="Dialogue" value={scene.input.dialogue} testid="sr-field-dialogue" unsetLabel={scene.dialogueFromScript === null ? 'not set (not in the script)' : `by the script: ${scene.dialogueFromScript}`}
              options={LEVELS.map((l) => [l, l] as const)} onSave={(v) => saveScene(k, { dialogue: v })} />
          </div>
          <div className="sr-grid sr-g3">
            <SelectField label="Dominant emotion" value={scene.input.emotion} testid="sr-field-emotion"
              options={data.vocab.emotions.map((x) => [x.key, x.label] as const)} onSave={(v) => saveScene(k, { emotion: v as EmotionKey | null })} />
            <SelectField label="Scene intent" value={scene.input.intent} testid="sr-field-intent"
              options={data.vocab.intents.map((x) => [x.key, x.label] as const)} onSave={(v) => saveScene(k, { intent: v as IntentKey | null })} />
            <SelectField label="Focal character" value={scene.input.focalCharacterId} testid="sr-field-focal"
              options={scene.characters.map((c) => [c.id, c.name] as const)} onSave={(v) => saveScene(k, { focalCharacterId: v })} />
          </div>
          <TextField key={`${k}-drama`} label="What happens" rows={2} value={scene.input.drama} testid="sr-field-drama" onSave={(v) => saveScene(k, { drama: v })} />
          <TextField key={`${k}-takeaway`} label="What the audience should take away" rows={2} value={scene.input.takeaway} testid="sr-field-takeaway" onSave={(v) => saveScene(k, { takeaway: v })} />
        </div>
      </div>
      <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
        <div className="sr-card sr-h"><SceneFrame scene={scene} analysis={analysis} heat />
          <div className="sr-note" style={{ marginTop: 6 }}>Live preview of the team&rsquo;s costumes against this set. An outline: no colour set on that costume yet.</div></div>
        <div className="sr-card">
          <h3>Scene analysis strategy</h3>
          <div className="sr-cap" style={{ margin: '8px 0 4px' }}>1 · Read the scene</div>
          <div className="sr-note" data-testid="sr-read">
            {intent(scene.input.intent) ?? 'Intent not set'} at tension {scene.input.tension ?? '— (not set)'}/10, {dialogueWords(dl)},
            {' '}{scene.characters.length} on screen, mood &ldquo;{e?.label ?? 'not set'}&rdquo;.
            {' '}The audience is {dl.level === 'heavy' || dl.level === 'medium' ? 'mostly reading faces' : scene.input.action !== null && scene.input.action >= 6 ? 'tracking movement' : 'reading the whole frame'}.
          </div>
          <div className="sr-cap" style={{ margin: '10px 0 4px' }}>2 · Decide the garment jobs</div>
          {(analysis?.jobs ?? []).map((j) => (
            <div key={j.title} className="sr-chk"><div className="sr-ic" style={{ background: 'var(--sr-pri)' }}>✓</div><div><b>{j.title}</b><div className="sr-note">{j.why}</div></div><span /></div>
          ))}
          <div className="sr-cap" style={{ margin: '10px 0 4px' }}>3 · Attention hierarchy</div>
          <div data-testid="sr-hierarchy">
            {sal.map((x, i) => {
              const c = costumeIn(scene, x.characterId);
              return (
                <div key={x.characterId} className="sr-row" style={{ margin: '3px 0' }} data-testid="sr-hierarchy-row" data-character={x.characterId}>
                  <span className="sr-mono" style={{ width: 16 }}>{i + 1}</span><Swatch hex={c?.attrs.colour ?? null} />
                  <span style={{ width: 110, fontSize: 12 }}>{character(x.characterId)?.name ?? ''}</span>
                  <div style={{ flex: 1, height: 7, background: 'var(--sr-shade2)', borderRadius: 4 }}><div style={{ width: `${Math.round(x.score * 100)}%`, height: 7, background: 'var(--sr-pri)', borderRadius: 4 }} /></div>
                  {i === 0 && focal !== null && x.characterId !== focal ? <span className="sr-chip sr-bad">steals focus</span> : null}
                </div>
              );
            })}
            {sal.length === 0 ? <div className="sr-empty">No order yet: it needs the costumes&rsquo; colours and the set colour.</div> : null}
          </div>
          <div className="sr-note" style={{ marginTop: 6 }}>The top of this list should be the focal character{focal === null ? ' (not set yet)' : ''}. If it is not, the wrong person is winning the frame.</div>
          <div className="sr-cap" style={{ margin: '10px 0 4px' }}>4 · Mood target for the focal garment</div>
          <div className="sr-row"><Swatch hex={e?.colour ?? null} size={34} />
            <div className="sr-note">{e === undefined ? 'Set the dominant emotion to see its mood colour.' : `${e.label}: the mood the focal garment aims for. Adjusted for contrast in the Garment strategy tab.`}</div></div>
        </div>
      </div>
    </div>
  );
}
