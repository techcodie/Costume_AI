/**
 * The forty eval scenes, chosen deliberately.
 *
 * Not a random sample. Forty scenes drawn at random from this corpus would be
 * thirty-five two-handers in a room, and the eval would report a healthy score
 * while saying nothing about montages, crowds, voice-only characters or the
 * near-empty scenes that break naive extractors. Each entry carries the reason
 * it is here, and the reasons are the specification.
 */
export const SELECTION: { file: string; index: number; id: string; why: string }[] = [
  { file: 'text-scene-keyword.txt', index: 0, id: 'sk-chandni-day', why: 'Devanagari slug; open-air market by day — the crowd case, and the caseless-script case' },
  { file: 'text-scene-keyword.txt', index: 2, id: 'sk-rukmini-night', why: 'Devanagari slug; domestic interior at night, two-hander' },
  { file: 'text-scene-keyword.txt', index: 4, id: 'sk-chandni-night', why: 'Same Devanagari location as sk-chandni-day at night — continuity across a time change' },
  { file: 'text-scene-keyword.txt', index: 3, id: 'sk-police-night', why: 'scene_keyword style, institutional interior, authority costume' },
  { file: 'text-scene-keyword-hybrid.txt', index: 3, id: 'skh-chandni-night', why: 'Transliterated form of the same market; hybrid keyword+location header' },
  { file: 'text-scene-keyword-hybrid.txt', index: 0, id: 'skh-railway-day', why: 'Public transit interior — second crowd scene, different register' },
  { file: 'text-montage.txt', index: 1, id: 'montage-long-winter', why: 'MONTAGE: multiple implied locations and a time span in one scene, no speakers' },
  { file: 'text-intercut.txt', index: 0, id: 'intercut-war-room', why: 'INTERCUT: sceneKind intercut, cuts to a second location named in intercutWith' },
  { file: 'text-intercut.txt', index: 2, id: 'intercut-submarine', why: 'The other side of an intercut — same conversation, different costume world' },
  { file: 'text-omitted.txt', index: 2, id: 'omitted-slot', why: 'An OMITTED slot: a real numbered scene with almost no content' },
  { file: 'fdx-shooting-script.fdx', index: 7, id: 'omitted-bare', why: 'The extreme minimum — a 7-character scene. Tests that near-empty input yields honest emptiness, not invention' },
  { file: 'text-vo-os.txt', index: 0, id: 'vo-radio-night', why: 'V.O. character: speaks but is NOT physically present, so must not generate a costume' },
  { file: 'text-vo-os.txt', index: 2, id: 'vo-pier-dawn', why: 'Three cues, one FILTERED and one (O.C.) — three different kinds of presence on one page' },
  { file: 'text-vo-os.txt', index: 4, id: 'vo-analysis-night', why: 'The purest DELTA case in the set: the only speaking cue is a NARRATOR (V.O.), and the one person physically in the room says nothing' },
  { file: 'text-flashback.txt', index: 1, id: 'flashback-kitchen', why: 'FLASHBACK: period costume differs from the present-day scenes around it' },
  { file: 'text-flashback.txt', index: 0, id: 'flashback-solicitor', why: 'The present-day frame around the flashback — continuity pair with flashback-kitchen' },
  { file: 'pdf-orphaned-wraps.pdf', index: 0, id: 'weather-harbour-road', why: 'WEATHER: heavy rain, standing water — wet-costume and doubles implications' },
  { file: 'text-numbered.txt', index: 0, id: 'weather-frost-kitchen', why: 'WEATHER indoors: frost inside the window, a coat worn over a nightdress' },
  { file: 'pdf-orphaned-wraps.pdf', index: 2, id: 'weather-sea-wall', why: 'Weather aftermath at dawn — same storm, next morning' },
  { file: 'text-realistic-density.txt', index: 0, id: 'density-kitchen-dawn', why: 'Longest scene in the corpus (1056 chars) — the upper bound on body length' },
  { file: 'text-realistic-density.txt', index: 2, id: 'density-solicitor', why: 'Professional interior, dialogue-heavy, class distinction in costume' },
  { file: 'text-realistic-density.txt', index: 5, id: 'density-cooperative', why: 'Institutional office; a second professional register' },
  { file: 'text-realistic-density.txt', index: 6, id: 'density-yard-dusk', why: 'Exterior dusk, working clothes, transitional light' },
  { file: 'text-realistic-density.txt', index: 8, id: 'density-field-day', why: 'ACTION-HEAVY: no speaking characters at all, pure description' },
  { file: 'text-realistic-density.txt', index: 3, id: 'density-parlour-night', why: 'Domestic interior at night — the formal room of the same house' },
  { file: 'fdx-standard.fdx', index: 0, id: 'cw-war-room-night', why: 'DIALOGUE-HEAVY: three speakers, period military interior' },
  { file: 'fdx-standard.fdx', index: 8, id: 'cw-rooftop-dusk', why: 'Exterior dusk, two-hander, cold-weather exterior costume' },
  { file: 'fdx-standard.fdx', index: 13, id: 'cw-dubrov-office', why: 'PERIOD: a senior officer\'s office — rank and insignia matter to costume' },
  { file: 'fdx-standard.fdx', index: 19, id: 'cw-kremlin-dawn', why: 'Three speakers, exterior, formal period setting' },
  { file: 'fdx-standard.fdx', index: 4, id: 'cw-harbour-dawn', why: 'ACTION-HEAVY exterior with no speakers — background population is the whole answer' },
  { file: 'fdx-dual-dialogue.fdx', index: 0, id: 'cw-dual-war-room', why: 'DUAL DIALOGUE: two characters speaking simultaneously, three in the roster' },
  { file: 'fdx-shooting-script.fdx', index: 0, id: 'cw-trawler-wheelhouse', why: 'WEATHER at sea; working fishermen, wet-weather gear' },
  { file: 'fdx-shooting-script.fdx', index: 5, id: 'cw-rock-bank-dawn', why: 'Exterior dawn, single speaker, marine setting' },
  { file: 'text-long-locations.txt', index: 0, id: 'clinic-waiting-night', why: 'CROWD: a clinic waiting room — background count is the point' },
  { file: 'text-long-locations.txt', index: 3, id: 'hospital-admin-day', why: 'Institutional daytime interior; uniforms versus civilian dress' },
  { file: 'text-long-locations.txt', index: 4, id: 'clinic-waiting-dawn', why: 'Same waiting room, emptied at dawn — the crowd-scene control' },
  { file: 'text-custom-headers.txt', index: 0, id: 'custom-allotment', why: 'custom header style: a bare location line, outdoor manual work' },
  { file: 'text-custom-headers.txt', index: 4, id: 'custom-kitchen-end', why: 'ALMOST NO CONTENT: a closing beat with no speakers' },
  { file: 'text-omitted.txt', index: 0, id: 'foundry-pattern-day', why: 'Industrial interior — protective clothing, a distinct costume world' },
  { file: 'text-omitted.txt', index: 5, id: 'foundry-gate-night', why: 'Exterior night, no speakers, industrial exterior' },
];
