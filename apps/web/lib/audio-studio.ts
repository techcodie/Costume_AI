/**
 * AUDIO TRANSCRIPTIONS' reading of a transcript (sir's prototype's marker chips and reel bar).
 *
 * Every mark is a word rule over the lines as they stand, and the screen says so: no model reads the recording for this.
 * A speaker is the name a person put at the start of a line ("Meera: …"); no voice is told apart from another.
 */
export interface AudioLine { id: string; at: string; text: string }

export const MARKS = [
  { key: 'speakers', label: 'Speakers', color: '#7aa7f7', glyph: '', match: null },
  { key: 'votes', label: 'Votes', color: '#b18cf0', glyph: 'V', match: /in favou?r|\bvot(e|es|ed|ing)\b|\bapprov(e|es)\b/i },
  { key: 'budgets', label: 'Budgets', color: '#e0b030', glyph: '₹', match: /budget|rupees|₹|\bcost\b|\d[\d,]{3,}/i },
  { key: 'decisions', label: 'Decisions', color: '#4fb894', glyph: '✓', match: /decid|agreed|approved|decision|that is settled/i },
  { key: 'actions', label: 'Actions', color: '#f08a5d', glyph: '→', match: /action|i will|will send|to confirm|handling/i },
  { key: 'dates', label: 'Dates', color: '#4fb3d9', glyph: 'D', match: /\b(\d{1,2} (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i },
  { key: 'questions', label: 'Questions', color: '#8b95e8', glyph: '?', match: /\?/ },
  { key: 'all', label: 'Everything', color: '#f2683c', glyph: '', match: null },
] as const;
export type MarkKey = (typeof MARKS)[number]['key'];
export const SPEAKER_COLORS = ['#7aa7f7', '#e9a77c', '#4fb894', '#b18cf0', '#aeb4c4'] as const;

export const tagsOf = (text: string): MarkKey[] => MARKS.filter((m) => m.match !== null && m.match.test(text)).map((m) => m.key);

/** "Meera: the fitting is fixed" → speaker Meera and what was said. A time such as "10:30" is not a name. */
export function spoken(text: string): { speaker: string | null; said: string } {
  const m = /^\s*(\p{L}[\p{L}\p{N} .'-]{0,23}):\s+(.*)$/u.exec(text);
  return m === null ? { speaker: null, said: text } : { speaker: m[1] ?? null, said: m[2] ?? '' };
}
export const speakersOf = (lines: readonly AudioLine[]): string[] => [...new Set(lines.map((l) => spoken(l.text).speaker).filter((s): s is string => s !== null))];
export const renameSpeaker = <L extends AudioLine>(lines: readonly L[], from: string, to: string): L[] =>
  lines.map((l) => { const s = spoken(l.text); return s.speaker === from ? { ...l, text: `${to}: ${s.said}` } : l; });

/** "1:05" or "1:02:05" in seconds; null for a line with no time. */
export function secondsAt(at: string): number | null {
  if (!/^\d{1,3}(:\d{2}){1,2}$/.test(at.trim())) return null;
  return at.trim().split(':').reduce((t, p) => t * 60 + Number(p), 0);
}

/** How many lines each chip marks; speakers counts the names. */
export function countMarks(lines: readonly AudioLine[]): Record<MarkKey, number> {
  const tags = lines.map((l) => tagsOf(l.text));
  const n = (k: MarkKey): number => tags.filter((t) => t.includes(k)).length;
  return { speakers: speakersOf(lines).length, votes: n('votes'), budgets: n('budgets'), decisions: n('decisions'), actions: n('actions'), dates: n('dates'), questions: n('questions'), all: tags.filter((t) => t.length > 0).length };
}

/** The reel bar's answer: the lines that match, never a sentence made up about them. */
export function findInLines(question: string, lines: readonly AudioLine[]): { answer: string; hits: AudioLine[] } {
  const q = question.toLowerCase();
  const asked: [RegExp, MarkKey][] = [[/decision|decide/, 'decisions'], [/action|to ?do|task/, 'actions'], [/budget|cost|money|rupee/, 'budgets'], [/vote|favou?r/, 'votes'], [/date|deadline|when/, 'dates'], [/question/, 'questions']];
  const kind = asked.find(([re]) => re.test(q))?.[1];
  if (kind !== undefined) {
    const hits = lines.filter((l) => tagsOf(l.text).includes(kind));
    const label = MARKS.find((m) => m.key === kind)?.label ?? kind;
    return { answer: hits.length === 0 ? `No line is marked ${label}.` : `${label}: ${hits.length} line${hits.length === 1 ? '' : 's'}.`, hits };
  }
  const words = q.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3);
  const hits = lines.map((l) => ({ l, k: words.filter((w) => l.text.toLowerCase().includes(w)).length })).filter((x) => x.k > 0).sort((a, b) => b.k - a.k).slice(0, 5).map((x) => x.l);
  return { answer: hits.length === 0 ? 'No line has those words. Try a word that was spoken, or ask about decisions, actions, budgets or dates.' : 'These lines have those words:', hits };
}

/* The sample's own lines, shown on screen only and never saved. */
export const SAMPLE_LINES: AudioLine[] = [
  ['0:00', 'Chair: Good morning. Let us start the weekly costume meeting with the shoot schedule.'],
  ['0:09', 'Member: Wardrobe for the wedding sequence is ready. We still need two sherwanis in ivory by 14 January.'],
  ['0:20', 'Tailor: The dupattas come on 12 January, I have confirmed it.'],
  ['0:28', 'Chair: What about the budget for the rain scene? Do we have spare sets?'],
  ['0:36', 'Member: The budget for the rain scene is 85,000 rupees, and we need three identical looks.'],
  ['0:46', 'Chair: Let us approve it. All in favour of the budget?'],
  ['0:52', 'Member: In favour.'],
  ['0:55', 'Chair: Decision made. The budget is approved.'],
  ['1:02', 'Chair: Meera will send the revised cost sheet to the producer by Friday.'],
  ['1:10', 'Tailor: Can we move the actor fitting to Tuesday?'],
  ['1:16', 'Member: Yes, we agreed to fix the fitting for Tuesday at ten.'],
].map(([at, text], i) => ({ id: `sample-${i}`, at: at ?? '', text: text ?? '' }));
