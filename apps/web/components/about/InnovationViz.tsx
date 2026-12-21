'use client';
/**
 * THE TEACHER'S SIXTEEN INNOVATION VISUALS (his `VIZ`, "CostumeAI Studio 30th
 * november.html"): one small moving picture beside each idea — a prompt being
 * typed, a script being split, a tee being recoloured.
 *
 * His markup and his motion, with what he labels "sample" taken out where it
 * reads as a measurement: no image counts, no credit balance, no "48 scenes
 * detected", no "97% budget used", no fabric prices, sizes in centimetres,
 * embroidery hours, merchandise quantities or "~75% match", and none of his
 * photographs. What remains illustrates the idea without claiming a figure.
 * Under `prefers-reduced-motion` each one shows its finished state, still.
 *
 * And each says only what the app does (checked 8 December 2026): a
 * transcript has timestamps but no speakers and no scenes, and a YouTube
 * transcript is typed or pasted; a book is cited by page, not chapter; the
 * customiser's tools are the studio's own, with the production's palette and
 * no named presets; a board has no letterhead; image research starts from a
 * reference and markers, not three steps; there is no fixed approval chain.
 */
import { Fragment, useEffect, useState } from 'react';

import { PC_TYPES } from '../../lib/pc';
import { LENS_SAMPLE, RESEARCH_OUTPUTS, VIZ_COLOUR } from '../../lib/about';

const still = (): boolean => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const cssVar = (name: string, value: string | number): React.CSSProperties => ({ [name]: value } as React.CSSProperties);

/** A step that advances every `ms` through `n` states; still, it rests on the last. */
function useStep(n: number, ms: number): number {
  const [k, setK] = useState(n - 1);
  useEffect(() => {
    if (still()) return;
    setK(0);
    const t = window.setInterval(() => setK((x) => (x + 1) % n), ms);
    return () => window.clearInterval(t);
  }, [n, ms]);
  return k;
}

/**
 * Types each line in turn, then holds it; still, the first line whole.
 *
 * The effect restarts on the lines' TEXT, never on the array's identity. It sets state as it starts, so an array
 * built during render (`xs.map(...)` at the call site) restarted it on every render: it re-rendered forever, typed
 * nothing, and kept React too busy to ever finish a page change. Every link on Innovations, ✕ Close included, did
 * nothing (sir, 9 December 2026: "it further doesn't get closed").
 */
function useTyped(lines: readonly string[], speed: number, hold: number): { text: string; line: number; done: boolean } {
  const [state, setState] = useState({ line: 0, chars: lines[0]?.length ?? 0 });
  const text = JSON.stringify(lines);
  useEffect(() => {
    if (still()) return;
    const all = JSON.parse(text) as string[];
    let line = 0, chars = 0;
    let timer = 0;
    const tick = (): void => {
      const full = all[line] ?? '';
      if (chars < full.length) { chars += 1; setState({ line, chars }); timer = window.setTimeout(tick, speed); return; }
      timer = window.setTimeout(() => { line = (line + 1) % all.length; chars = 0; setState({ line, chars }); tick(); }, hold);
    };
    setState({ line: 0, chars: 0 });
    timer = window.setTimeout(tick, speed);
    return () => window.clearTimeout(timer);
  }, [text, speed, hold]);
  const full = lines[state.line] ?? '';
  return { text: full.slice(0, state.chars), line: state.line, done: state.chars >= full.length };
}

const AI_PROMPTS = ['Mughal-era wedding sherwani, ivory and gold, 6 looks…', 'Rain-soaked 1960s street scene, cotton sarees…', 'Futuristic stage costumes for a concert tour…'];
function Research(): React.ReactElement {
  const t = useTyped(AI_PROMPTS, 34, 3600);
  return (
    <div className="sv-vz">
      <div className="sv-in-pb"><span className="sv-mic">🎙</span><span className="sv-tt">{t.text}</span><i className="sv-cur" /></div>
      <div className="sv-in-chips">{RESEARCH_OUTPUTS.map((o) => <span key={o} className={t.done ? 'sv-on' : undefined}>{o}</span>)}</div>
      {/* What research searches: the studio's own books, notes and links. */}
      <div className="sv-in-cards">
        {['From your books', 'From your notes', 'From your links'].map((c, i) => (
          <div key={c} className={`sv-rc${t.done ? ' sv-in' : ''}`} style={cssVar('--sv-c', VIZ_COLOUR.researchCards[i] ?? VIZ_COLOUR.ink)}><b>{c}</b><i /></div>
        ))}
      </div>
    </div>
  );
}

/* Timestamped lines and nothing more: the transcription finds no speakers and no scenes. */
const TR_LINES: Readonly<Record<'Video' | 'Audio', readonly string[]>> = {
  Video: ['00:02 · “Can it be ready by Friday?”', '00:09 · “Only if the zari comes in time.”', '00:15 · “Then the faded sherwani it is.”', '00:21 · “Let me see it in the light.”'],
  Audio: ['00:04 · “Let’s start the fitting”', '00:19 · “Add the zari border”', '00:33 · “Needs two more days”', '00:51 · “That’s the look”'],
};
function Transcription(): React.ReactElement {
  const modes = ['Video', 'Audio', 'YouTube'] as const;
  const auto = useStep(3, 6200);
  const [picked, setPicked] = useState<number | null>(null);
  const m = modes[picked ?? auto] ?? 'Video';
  return (
    <div className="sv-vz">
      <div className="sv-in-tabs">{modes.map((x, i) => <button key={x} type="button" className={x === m ? 'sv-on' : undefined} onClick={() => setPicked(i)}>{x}</button>)}</div>
      <div className="sv-in-tp">
        {m === 'YouTube' ? (
          <>
            <div className="sv-in-url"><span>▶</span><span>youtube.com/watch?v=••••••••</span></div>
            <div className="sv-in-lines"><p style={cssVar('--sv-i', 0)}>00:42 · “Wear the old brocade”</p><p style={cssVar('--sv-i', 1)}>01:15 · “Not red, maroon”</p></div>
            <div className="sv-in-done sv-on">Transcript typed or pasted beside the player ✓</div>
          </>
        ) : (
          <>
            {m === 'Audio' ? <div className="sv-in-wave">{Array.from({ length: 34 }, (_, i) => <i key={i} style={cssVar('--sv-i', i)} />)}</div> : null}
            <div className="sv-in-lines">{TR_LINES[m].map((x, i) => <p key={x} style={cssVar('--sv-i', i)}>{x}</p>)}</div>
            <div className="sv-in-done sv-on">Transcribed with timestamps ✓</div>
          </>
        )}
      </div>
    </div>
  );
}

function SceneLenses(): React.ReactElement {
  const keys = ['Characters', 'Locations', 'Days'] as const;
  const auto = useStep(3, 4800);
  const [picked, setPicked] = useState<number | null>(null);
  const k = keys[picked ?? auto] ?? 'Characters';
  const lens = LENS_SAMPLE[k];
  const colours = VIZ_COLOUR.lenses[k];
  return (
    <div className="sv-vz">
      <div className="sv-in-tabs">{keys.map((x, i) => <button key={x} type="button" className={x === k ? 'sv-on' : undefined} onClick={() => setPicked(i)}>{x}</button>)}</div>
      <div className="sv-in-sum"><em>A sample script, seen three ways</em></div>
      <div className="sv-in-sc">
        {lens.scenes.map((c, i) => <i key={i} style={{ ...cssVar('--sv-i', i), background: colours[c] }} title={lens.names[c]}>{String(i + 1).padStart(2, '0')}</i>)}
      </div>
      <div className="sv-in-bars">
        {lens.names.map((n, i) => <div key={n}><span>{n}</span><em><b style={{ ...cssVar('--sv-c', colours[i] ?? VIZ_COLOUR.ink), width: '100%' }} /></em></div>)}
      </div>
    </div>
  );
}

/* A YouTube video's transcript is typed or pasted beside its player: YouTube's terms do not allow downloading it. */
function YouTubeScript(): React.ReactElement {
  const k = useStep(5, 1300);
  const lines = ['00:02 · “Wear the old brocade”', '00:41 · “Not red, maroon”', '01:27 · “Add a dupatta”', '02:10 · “Keep it for the wedding”'];
  return (
    <div className="sv-vz">
      <div className="sv-in-url"><span>▶</span><span>youtube.com/watch?v=••••••••</span></div>
      <div className="sv-in-prog"><i style={{ width: `${(k / 4) * 100}%` }} /></div>
      <div className="sv-in-lines">{lines.slice(0, k).map((x) => <p key={x} style={cssVar('--sv-i', 0)}>{x}</p>)}</div>
      <div className={`sv-in-done${k === 4 ? ' sv-on' : ''}`}>Transcript kept beside the video</div>
    </div>
  );
}

/* A passage is cited by its page (or its part, where a book has none), never by a chapter. */
const BOOK_Q: readonly (readonly [string, readonly string[]])[] = [
  ['How was an angarkha constructed?', ['Costume history', 'Textile traditions', 'Period tailoring']],
  ['Victorian bustle silhouette references', ['Costume history', 'Dress and society', 'Period tailoring']],
  ['Dyeing methods for natural indigo', ['Textile traditions', 'Craft of dyeing', 'Costume history']],
];
const BOOK_LINES = BOOK_Q.map((q) => q[0]);
function Books(): React.ReactElement {
  const t = useTyped(BOOK_LINES, 36, 4300);
  const rows = BOOK_Q[t.line]?.[1] ?? [];
  return (
    <div className="sv-vz">
      <div className="sv-in-pb"><span className="sv-mic">🔎</span><span className="sv-tt">{t.text}</span><i className="sv-cur" /></div>
      <div className="sv-in-res">
        {t.done ? rows.map((r, i) => <div key={r} style={cssVar('--sv-c', VIZ_COLOUR.bookRows[i] ?? VIZ_COLOUR.ink)}><span>📖</span><b>{r}</b><small>passage · page cited</small></div>) : null}
      </div>
    </div>
  );
}

/* The Image workspace: a reference picture, numbered markers with notes, and your words, composed into the whole prompt. */
function ImagePipeline(): React.ReactElement {
  const k = useStep(5, 1500);
  const text = ['Reference: an ivory wedding sherwani', '+ Marker 1: gold zari on the collar', '+ Your words: in raw silk, for a night scene'];
  const icons = ['👗', '🧥', '🧵', '👘', '🎭', '🥻'];
  return (
    <div className="sv-vz">
      <div className="sv-in-pipe">
        {['Reference picture', 'Markers and notes', 'Your words'].map((t, i) => (
          <Fragment key={t}>{i > 0 ? <em /> : null}<span className={i < k ? 'sv-on' : undefined}><b>{i + 1}</b>{t}</span></Fragment>
        ))}
      </div>
      <div className="sv-in-prompt">{k === 0 ? 'The whole prompt will appear here…' : text.slice(0, Math.min(3, k)).join('\n')}</div>
      <div className="sv-in-mas">
        {VIZ_COLOUR.tiles.map((c, i) => <i key={i} className={k >= 4 ? 'sv-in' : undefined} style={{ ...cssVar('--sv-i', i), background: `linear-gradient(160deg,${c[0]},${c[1]})` }}>{icons[i]}</i>)}
      </div>
    </div>
  );
}

function Budgeting(): React.ReactElement {
  const pl = [60, 85, 120, 70, 95], ac = [54, 80, 128, 62, 88], H = 170, m = 140;
  return (
    <div className="sv-vz">
      <svg viewBox={`0 0 440 ${H + 34}`} role="img" aria-label="Planned against actual, scene by scene: one scene runs over its plan">
        {[0, 50, 100, 150].map((v) => { const y = H - (v / m) * H; return <line key={v} x1="30" x2="440" y1={y} y2={y} stroke={VIZ_COLOUR.planned} strokeDasharray="3 5" />; })}
        {pl.map((p, i) => {
          const x = 46 + i * 78, h1 = (p / m) * H, h2 = ((ac[i] ?? 0) / m) * H, over = (ac[i] ?? 0) > p;
          return (
            <g key={i}>
              <rect className="sv-bar" style={{ transitionDelay: `${i * 0.1}s` }} x={x} y={H - h1} width="26" height={h1} rx="5" fill={VIZ_COLOUR.planned} />
              <rect className="sv-bar" style={{ transitionDelay: `${i * 0.1 + 0.15}s` }} x={x + 30} y={H - h2} width="26" height={h2} rx="5" fill={over ? VIZ_COLOUR.over : VIZ_COLOUR.actual} />
            </g>
          );
        })}
      </svg>
      <div className="sv-lg">
        <span><i style={{ background: VIZ_COLOUR.planned }} />Planned</span><span><i style={{ background: VIZ_COLOUR.actual }} />Actual</span><span><i style={{ background: VIZ_COLOUR.over }} />Over plan</span>
      </div>
      <div className="sv-in-kp"><div className="sv-al">⚠ Over budget shows while you plan, before the bill arrives</div></div>
      <p className="sv-in-note">A sample, to show the idea: no figures.</p>
    </div>
  );
}

function Chain({ steps, ms }: { steps: readonly string[]; ms: number }): React.ReactElement {
  const k = useStep(steps.length + 1, ms);
  return (
    <div className="sv-in-chain">
      {steps.map((t, i) => (
        <Fragment key={t}>{i > 0 ? <em /> : null}<span className={i < k ? 'sv-on' : i === k ? 'sv-cur' : undefined}><b>{i + 1}</b>{t}</span></Fragment>
      ))}
    </div>
  );
}

function Team(): React.ReactElement {
  const pos: readonly (readonly [number, number])[] = [[220, 28], [220, 92], [70, 176], [220, 176], [370, 176]];
  return (
    <div className="sv-vz">
      <svg viewBox="0 0 440 250" className="sv-in-org" role="img" aria-label="Production house, costume designer, then assistant designers, tailors and wardrobe crew">
        <g fill="none" stroke={VIZ_COLOUR.orgLine} strokeWidth="2" strokeDasharray="5 5" className="sv-flow">
          <path d="M220 46V78M220 108V132M220 132H70V158M220 132H220V158M220 132H370V158M70 196V214M220 196V214M370 196V214" />
        </g>
        {VIZ_COLOUR.org.map((n, i) => {
          const [x, y] = pos[i] ?? [0, 0];
          return (
            <g key={n[0]} className="sv-nd" style={cssVar('--sv-c', n[1])}>
              <rect x={x - 62} y={y - 18} width="124" height="36" rx="10" fill={VIZ_COLOUR.white} stroke={n[1]} strokeWidth="2" />
              <circle cx={x - 44} cy={y} r="7" fill={n[1]} />
              <text x={x - 30} y={y + 4} fontSize="11" fontWeight="700" fill={VIZ_COLOUR.ink} fontFamily="Inter">{n[0]}</text>
            </g>
          );
        })}
        <text x="220" y="236" textAnchor="middle" fontSize="10" fill={VIZ_COLOUR.orgLine} fontFamily="JetBrains Mono">members per project, and who reports to whom</text>
      </svg>
      <Chain steps={['Draft', 'Up for review', 'Notes', 'Approved']} ms={1300} />
    </div>
  );
}

function MoodBoard(): React.ReactElement {
  const k = useStep(6, 1500);
  return (
    <div className="sv-vz">
      <div className="sv-mb-r">
        <div className="sv-mb-b"><div className="sv-ph"><i>P</i>Board · Period drama</div><div className="sv-gr">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} data-bt={i} className={k >= 1 && i === 1 ? 'sv-sel' : undefined} />)}</div></div>
        <div className="sv-mb-a">➜</div>
        <div className={`sv-mb-c${k >= 2 ? ' sv-on' : ''}`}>
          <span className="sv-gm">🧥</span>
          {[['26%', '34%', 'Heavier wool', '34%', '30%'], ['64%', '26%', 'Deep navy', '20%', '12%'], ['44%', '70%', 'Gold trim on cuffs', '30%', '76%']].map((p, i) => (
            <Fragment key={p[2]}>
              <b className={`sv-pn${k >= 3 ? ' sv-on' : ''}`} style={{ left: p[0], top: p[1] }}>{i + 1}</b>
              <em className={`sv-rm${k >= 3 ? ' sv-on' : ''}`} style={{ left: p[3], top: p[4] }}>{p[2]}</em>
            </Fragment>
          ))}
        </div>
        <div className="sv-mb-a">➜</div>
        <div className={`sv-mb-o${k >= 4 ? ' sv-on' : ''}`}><div className="sv-gen"><i style={{ width: k >= 4 ? '100%' : '0' }} /></div><span className="sv-ok">🧥✨</span><small>Look ready</small></div>
      </div>
      <div className="sv-mb-p">{k >= 3 ? 'Officer coat · heavy wool · deep navy · gold trim on cuffs' : 'Prompt compiles from your remarks…'}</div>
      <div className="sv-mb-t">
        {['Production', 'Character', 'Costume', 'Scene'].map((x) => <span key={x} className={k >= 5 ? 'sv-on' : undefined}>{x}</span>)}
        <div className={`sv-doc${k >= 5 ? ' sv-on' : ''}`}><b>CostumeAI</b><i /><i /><i /><small>Kept on the character’s board</small></div>
      </div>
    </div>
  );
}

/* The studio's own tools (components/studio/pins.ts): Colour from the production's palette, Pattern, Fabric words, Embroidery stitches and threads, Shape and Note. */
function Customiser(): React.ReactElement {
  const auto = useStep(6, 3000);
  const [picked, setPicked] = useState<number | null>(null);
  const cur = picked ?? auto;
  const tools = ['🎨 Colour', '🔷 Pattern', '🧵 Fabric', '✨ Embroidery', '✂ Shape', '📝 Note'];
  const panel = [
    <>
      <div className="sv-sw">{VIZ_COLOUR.swatches.map((c, i) => <i key={c} style={{ background: c, ...cssVar('--sv-i', i) }} />)}</div>
      <small>Your production’s palette</small>
    </>,
    <>{['Stripe', 'Check', 'Paisley'].map((x, i) => <div key={x} className="sv-md" style={cssVar('--sv-i', i)}>🔷 {x}</div>)}</>,
    <div className="sv-fb">{['Wool', 'Twill', 'Velvet', 'Brocade'].map((x, i) => <div key={x} style={cssVar('--sv-i', i)}><b>{x}</b></div>)}</div>,
    <>{['Flat', 'Satin', '3D Puff'].map((x, i) => <div key={x} className={`sv-em${i === 1 ? ' sv-on' : ''}`} style={cssVar('--sv-i', i)}><b>{x}</b></div>)}</>,
    <>{['Sleeve: shorter', 'Neckline: deeper', 'Collar: mandarin'].map((x, i) => <div key={x} className="sv-md" style={cssVar('--sv-i', i)}>✂ {x}</div>)}</>,
    <div className="sv-nt">“Break the line of the shoulder with a gold edge. Keep it military, not ceremonial.”</div>,
  ];
  return (
    <div className="sv-vz">
      <div className="sv-cu-t">{tools.map((x, i) => <button key={x} type="button" className={i === cur ? 'sv-on' : undefined} onClick={() => setPicked(i)}>{x}</button>)}</div>
      <div className="sv-cu-w">
        <div className="sv-cu-c"><span>🧥</span><b className="sv-pn" style={{ left: '30%', top: '30%' }}>🎨</b><b className="sv-pn" style={{ left: '62%', top: '24%' }}>🧵</b><b className="sv-pn" style={{ left: '46%', top: '68%' }}>✂</b></div>
        <div className="sv-cu-p">{panel[cur]}</div>
      </div>
    </div>
  );
}

function Merchandise(): React.ReactElement {
  const k = useStep(4, 2200);
  const c = VIZ_COLOUR.tee[k] ?? VIZ_COLOUR.tee[0];
  const [body, sleeve, collar] = c;
  const patch = k === 1 || k === 2, print = k === 2 || k === 3;
  return (
    <div className="sv-vz">
      <div className="sv-ms-w">
        <svg viewBox="0 0 200 190" className="sv-ms-tee" role="img" aria-label="A tee recoloured part by part, with embroidery and a print">
          <path d="M60 30L20 56l16 36 22-12z M140 30l40 26-16 36-22-12z" fill={sleeve} stroke={VIZ_COLOUR.ink} strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M60 30c14 8 66 8 80 0l2 8v122H58V38z" fill={body} stroke={VIZ_COLOUR.ink} strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M82 28c10 14 26 14 36 0" fill="none" stroke={collar} strokeWidth="7" strokeLinecap="round" />
          <rect x="108" y="78" width="24" height="26" rx="4" fill={VIZ_COLOUR.white} fillOpacity=".25" stroke={VIZ_COLOUR.ink} strokeWidth="2" />
          <g style={{ opacity: patch ? 1 : 0, transition: '.5s', transformOrigin: '78px 100px' }}>
            <circle cx="78" cy="100" r="15" fill={VIZ_COLOUR.patch} stroke={VIZ_COLOUR.white} strokeWidth="2" strokeDasharray="3 3" />
            <text x="78" y="106" textAnchor="middle" fontSize="16" fill={VIZ_COLOUR.white}>★</text>
          </g>
          <text x="100" y="146" textAnchor="middle" fontSize="12" fontWeight="700" fill={VIZ_COLOUR.white} fontFamily="Antonio" letterSpacing="2" style={{ opacity: print ? 1 : 0, transition: '.5s' }}>CAPTAIN</text>
        </svg>
        <div className="sv-ms-s">
          <div className="sv-ms-l"><span>Body</span><i style={{ background: body }} /></div>
          <div className="sv-ms-l"><span>Sleeves</span><i style={{ background: sleeve }} /></div>
          <div className="sv-ms-l"><span>Collar</span><i style={{ background: collar }} /></div>
          <div className="sv-ms-l"><span>Embroidery</span><i style={{ background: patch ? VIZ_COLOUR.patch : VIZ_COLOUR.teeOff }} /></div>
          <div className="sv-ms-l"><span>Print</span><i style={{ background: print ? VIZ_COLOUR.white : VIZ_COLOUR.teeOff }} /></div>
        </div>
      </div>
    </div>
  );
}

const REGISTER_NOTES = [
  'Choose “Production House” in Register — studios and producers get projects, designer hierarchy and look reviews.',
  'Pick a content type; the setup questions adapt to it.',
  'Add the costume designer, assistants and crew to the project team.',
  'Looks go up for review; the designer, director or producer approves, and everyone sees the status.',
];
function ContentTypes(): React.ReactElement {
  const k = useStep(4, 2400);
  /* His marquee runs the list twice so it loops; the second run is hidden from a screen reader. */
  const run = (again: boolean): React.ReactElement[] => PC_TYPES.map((t) => <span key={`${again ? 'b' : 'a'}-${t.key}`} aria-hidden={again ? true : undefined}><b>{t.icon}</b>{t.label}</span>);
  return (
    <div className="sv-vz">
      <div className="sv-ct-m" role="marquee" aria-label="Content types"><div>{run(false)}{run(true)}</div></div>
      <div className="sv-in-chain" style={{ marginTop: 18 }}>
        {['Register as Production House', 'Create project', 'Add the team', 'Looks to review'].map((t, i) => (
          <span key={t} className={i < k ? 'sv-on' : i === k ? 'sv-cur' : undefined}><b>{i + 1}</b>{t}</span>
        ))}
      </div>
      <div className="sv-ct-n">{REGISTER_NOTES[k]}</div>
    </div>
  );
}

function ContentStudio(): React.ReactElement {
  return (
    <div className="sv-vzx">
      <div className="sv-vzx-ty">{PC_TYPES.slice(0, 10).map((t, i) => <span key={t.key} style={cssVar('--sv-i', i)}>{t.label}</span>)}</div>
      <div className="sv-vzx-fl"><div><b>Scenes</b><small>found</small></div><i>→</i><div><b>Characters</b><small>named</small></div><i>→</i><div><b>Looks</b><small>to plan</small></div></div>
    </div>
  );
}

function SceneStudio(): React.ReactElement {
  return (
    <div className="sv-vzx">
      <div className="sv-vzx-ch">{['Scene', 'Who is in it', 'Story day', 'Look', 'Continuity'].map((x) => <span key={x}>{x}</span>)}</div>
      <Chain steps={['Scene', 'Characters', 'Looks', 'Costume flow']} ms={1500} />
    </div>
  );
}

function CastPanel(): React.ReactElement {
  return <div className="sv-vz"><Chain steps={['Designer puts up the look', 'Look reaches the cast panel', 'Actor leaves notes', 'Designer, director or producer approves']} ms={1400} /></div>;
}

function Approvals(): React.ReactElement {
  return <div className="sv-vz"><Chain steps={['Draft', 'Up for review', 'Notes pinned on the picture', 'Designer, director or producer approves', 'Every round kept']} ms={1300} /></div>;
}

const VIZ: Readonly<Record<string, () => React.ReactElement>> = {
  cs: ContentStudio, ss: SceneStudio, ai: Research, mb: MoodBoard, cu: Customiser, ms: Merchandise, tr: Transcription, sp: SceneLenses,
  yt: YouTubeScript, bk: Books, im: ImagePipeline, bd: Budgeting, tm: Team, ct: ContentTypes, ca: CastPanel, ap: Approvals,
};

export function InnovationViz({ id }: { id: string }): React.ReactElement | null {
  const V = VIZ[id];
  return V === undefined ? null : <V />;
}
