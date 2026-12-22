/**
 * WHAT A SPOKEN SENTENCE ASKS THE CORNER TO DO — the client's point of 22 December (a voice you talk to like a person,
 * which does things on spoken command) and his assistant v2's tab 08, "Human assistant": "She understands: say that
 * again · slower · faster · stop · put it in a PDF · read the summary · what did I ask · take me to … · talk to your
 * team · book a demo · switch to chat".
 *
 * Deterministic: words matched against words, no model. The voice loop (lib/useTalk.ts) asks this first; anything
 * that is not a command is asked of the library as a question, exactly as it was said.
 *
 *   open     "open video analysis", "go to budget", "take me to mood boards", "video analysis kholo",
 *            "budget pe le chalo", "वीडियो एनालिसिस खोलो": a verb, then a place the person can see in the menus. The
 *            place is matched by its NAME, never by its position in a list; two different places that match equally
 *            well are said back to the person to choose between, never picked for them.
 *   stop     "stop", "wait", "bas", "ruko": she stops listening and waits ("I will wait. Tell me when you are
 *            ready."). Over an answer being read, "stop" only stops the reading: lib/assistant-talk.ts bargesIn.
 *   chat     "switch to chat", "back to chat", "close", "bye": the voice ends and the chat is as it was.
 *   repeat   "say that again", "read that again", "phir se": the last thing she said, again.
 *   slower, faster   "slower", "speak a bit faster", "dheere bolo", "jaldi bolo".
 *   report   "put it in a PDF", "make a report", "pdf bana do": the chat as a PDF, on the screen.
 *   summary  "read the summary", "in short", "summary sunao": the last answer's first passage.
 *   history  "what did I ask", "maine kya poocha": her questions so far, the last three.
 *   team, demo   "talk to your team", "book a demo", "team se baat karao": the contact page, for the team or a demo.
 *   help     "what can I do here", "help": the page's opening line and its quick questions, read aloud.
 *   hello, thanks, confused   said back kindly; "I am confused" offers the team.
 *   ask      anything else, as it was said. A verb with no place after it ("show me silk sarees") is a question too.
 *
 * A command is the WHOLE sentence (with "please", "can you" and the like around it), never a word inside one:
 * "what is the slowest drying fabric" and "stop stitching at the hem" are questions.
 *
 * No React and no browser here; unit/assistant-commands.test.ts holds it.
 */

/** A place the corner can open: a menu item the person can see, or one of the assistant's own menus. */
export interface Place { name: string; href: string }

export type VoiceCommand =
  | { kind: 'open'; place: Place }
  /** More than one place matched as well as the best: said back, so the person says which. */
  | { kind: 'choose'; places: Place[] }
  | { kind: 'stop' }
  | { kind: 'chat' }
  | { kind: 'help' }
  | { kind: 'repeat' }
  | { kind: 'slower' }
  | { kind: 'faster' }
  | { kind: 'report' }
  | { kind: 'summary' }
  | { kind: 'history' }
  | { kind: 'team' }
  | { kind: 'demo' }
  | { kind: 'hello' }
  | { kind: 'thanks' }
  | { kind: 'confused' }
  | { kind: 'ask'; question: string };

/** The commands that are one fixed sentence: everything but open, choose and ask. */
export type SimpleCommand = Exclude<VoiceCommand, { kind: 'open' } | { kind: 'choose' } | { kind: 'ask' }>['kind'];

/** A sentence's words: lower case, punctuation gone, Devanagari's vowel signs kept with their letters. */
function wordsOf(text: string): string[] {
  return text.toLowerCase().normalize('NFC').replace(/[’`]/g, "'").replace(/[^\p{L}\p{M}\p{N}\s']/gu, ' ')
    .split(/\s+/).map((w) => w.replace(/^'+|'+$/g, '')).filter((w) => w !== '');
}

/** Politeness and sounds around anything said ("okay please …", "… na"): never part of what is asked for. */
const POLITE = new Set([
  'ok', 'okay', 'please', 'pls', 'plz', 'kindly', 'hey', 'hi', 'hello', 'um', 'umm', 'uh', 'hmm', 'so', 'now', 'just', 'na', 'naa',
  'ji', 'जी', 'ना', 'yaar', 'bhai', 'arre', 'acha', 'achha', 'accha',
]);

/** And a request's own words around a place ("can you …", "I want to …", "… for me", "… kar do"). */
const AROUND = new Set([...POLITE, 
  'ok', 'okay', 'please', 'pls', 'kindly', 'hey', 'hi', 'um', 'uh', 'hmm', 'so', 'now', 'just', 'quickly', 'jaldi', 'zara', 'ज़रा',
  'can', 'could', 'would', 'will', 'you', 'u', 'i', 'want', 'wanna', 'to', 'like', "i'd", 'id', 'let', "let's", 'lets', 'me', 'us',
  'for', 'thoda', 'ek', 'baar', 'kar', 'do', 'dijiye', 'de',
]);

/** Words inside a place's phrase that name no place ("the", "page", "my", "section"). */
const FILLER = new Set([
  'the', 'a', 'an', 'my', 'our', 'your', 'this', 'that', 'page', 'pages', 'section', 'tab', 'screen', 'menu', 'area', 'part', 'tool',
  'wala', 'waala', 'wali', 'waali', 'vala', 'ka', 'ki', 'ke', 'mein', 'me', 'में', 'का', 'की', 'के', 'पेज', 'वाला',
]);

/** Said in front of a place: English. Longest first, so "take me to" wins over "take". */
const LEADS: readonly string[][] = [
  ['take', 'me', 'to'], ['take', 'me', 'into'], ['bring', 'me', 'to'], ['bring', 'up'], ['navigate', 'to'], ['go', 'to'], ['go', 'into'],
  ['switch', 'to'], ['jump', 'to'], ['move', 'to'], ['head', 'to'], ['show', 'me'], ['take', 'me'], ['open', 'up'],
  ['open'], ['show'], ['launch'], ['visit'], ['goto'], ['load'],
].sort((a, b) => b.length - a.length);

/** Said after a place: Hindi and Hinglish, as a person in Mumbai says them. Longest first. */
const TAILS: readonly string[][] = [
  ['pe', 'le', 'chalo'], ['par', 'le', 'chalo'], ['mein', 'le', 'chalo'], ['pe', 'chalo'], ['par', 'chalo'], ['pe', 'jao'], ['par', 'jao'],
  ['pe', 'jaao'], ['mein', 'jao'], ['le', 'chalo'], ['khol', 'do'], ['khol', 'dijiye'], ['open', 'karo'], ['open', 'kar', 'do'], ['open', 'kijiye'],
  ['kholo'], ['kholiye'], ['kholna'], ['khol'], ['dikhao'], ['dikhaiye'], ['dikha', 'do'], ['chalo'], ['open'],
  ['पर', 'ले', 'चलो'], ['पे', 'ले', 'चलो'], ['पर', 'चलो'], ['पे', 'चलो'], ['पर', 'जाओ'], ['ले', 'चलो'], ['खोल', 'दो'],
  ['खोलो'], ['खोलिए'], ['खोलिये'], ['दिखाओ'], ['दिखाइए'], ['चलो'], ['ओपन', 'करो'], ['ओपन'],
].sort((a, b) => b.length - a.length);

/** Every `prefix + core` sentence: "speak slower", "talk slower", "slower". */
const each = (prefixes: readonly string[], cores: readonly string[]): string[] => prefixes.flatMap((p) => cores.map((c) => `${p}${c}`));

/** Whole sentences, after "please" and the like are taken off: she stops listening and waits. */
const STOPS = new Set([
  'stop', 'stop it', 'stop talking', 'stop listening', 'stop now', 'quiet', 'be quiet', 'pause', 'wait', 'hold on', 'one moment',
  'one second', 'one minute', 'enough', 'no more', "that's enough", 'thats enough',
  'bas', 'bas karo', 'bas kar', 'ruko', 'ruk jao', 'ek minute', 'ek second', 'chup', 'chup karo',
  'रुको', 'रुक जाओ', 'बस', 'बस करो', 'चुप', 'स्टॉप',
]);

/** Back to the chat: the voice ends. */
const CHATS = new Set([
  'switch to chat', 'back to chat', 'go back to chat', 'go back', 'chat mode', 'text mode', 'switch to text', 'switch to typing',
  'type instead', "i'll type", 'ill type', 'i will type', 'close', 'close it', 'close voice', 'close the voice', 'end', 'end talk',
  'end voice', 'end the voice', 'stop voice', 'stop the voice', 'voice off', 'exit', 'quit', 'bye', 'goodbye', 'good bye', 'bye bye',
  "that's all", 'thats all', 'that is all', "that's it", 'thats it', 'chat pe wapas', 'chat par wapas', 'chat pe chalo', 'voice band karo',
  'band karo', 'band kar do', 'बंद करो', 'अलविदा',
]);

const REPEATS = new Set([
  'repeat', 'repeat that', 'repeat it', 'repeat again', 'say that again', 'say it again', 'read that again', 'read it again',
  'read again', 'again', 'once more', 'one more time', 'come again', 'pardon', 'sorry', 'what did you say', 'what was that',
  'phir se', 'fir se', 'phir se bolo', 'fir se bolo', 'dobara', 'dobara bolo', 'ek baar aur', 'phir se padho', 'fir se padho',
  'फिर से', 'फिर से बोलो', 'दोबारा', 'दोबारा बोलो',
]);

const SLOWERS = new Set([
  ...each(['', 'speak ', 'talk ', 'read ', 'say it ', 'go '], ['slower', 'more slowly', 'slowly', 'a bit slower', 'a little slower', 'a bit more slowly', 'a little more slowly']),
  'slow', 'slow down', 'slow it down', 'too fast', "you're too fast", 'you are too fast',
  'dheere', 'dheere bolo', 'thoda dheere', 'thoda dheere bolo', 'aaram se', 'aaram se bolo', 'aram se bolo', 'धीरे', 'धीरे बोलो', 'थोड़ा धीरे',
]);

const FASTERS = new Set([
  ...each(['', 'speak ', 'talk ', 'read ', 'say it ', 'go '], ['faster', 'quicker', 'more quickly', 'a bit faster', 'a little faster', 'a bit quicker']),
  'speed up', 'speed it up', 'too slow', "you're too slow", 'you are too slow',
  'jaldi bolo', 'jaldi jaldi bolo', 'tez bolo', 'thoda tez', 'thoda tez bolo', 'thoda jaldi', 'thoda jaldi bolo', 'तेज़ बोलो', 'तेज बोलो', 'जल्दी बोलो',
]);

const REPORTS = new Set([
  ...each(['put it ', 'put that ', 'put this ', 'put the answer ', 'save it ', 'save that ', 'save this ', 'save the chat '], ['in a pdf', 'in pdf', 'as a pdf', 'as pdf', 'into a pdf']),
  ...each(['make ', 'make me ', 'give me ', 'prepare ', 'create ', 'download ', 'send me '], ['a pdf', 'a report', 'a pdf report', 'the pdf', 'the report', 'pdf']),
  'pdf', 'a pdf', 'pdf report', 'report', 'make it a pdf', 'save as pdf', 'print it', 'print this',
  'pdf bana do', 'pdf banao', 'pdf bana dijiye', 'pdf de do', 'report bana do', 'report banao', 'report bana dijiye', 'पीडीएफ बना दो', 'रिपोर्ट बना दो',
]);

const SUMMARIES = new Set([
  ...each(['read ', 'tell me ', 'give me ', 'say '], ['the summary', 'a summary', 'the short version', 'a short version']),
  'summary', 'the summary', 'summarise', 'summarize', 'summarise it', 'summarize it', 'summarise that', 'summarize that', 'short version',
  'the short version', 'in short', 'in brief', 'sum it up', 'briefly',
  'summary sunao', 'summary batao', 'short mein batao', 'short me batao', 'saar batao', 'saransh', 'सारांश', 'सारांश बताओ', 'छोटे में बताओ',
]);

const HISTORIES = new Set([
  'what did i ask', 'what have i asked', 'what did i ask so far', 'what have i asked so far', 'what did i ask you', 'what were my questions',
  'what was my question', 'what was my last question', 'my questions', 'my history', 'history', 'show history', 'show my questions',
  'maine kya poocha', 'maine kya pucha', 'maine kya poocha tha', 'maine kya pucha tha', 'mera sawal kya tha', 'मैंने क्या पूछा', 'मैंने क्या पूछा था',
]);

const TEAMS = new Set([
  ...each(['talk to ', 'speak to ', 'speak with ', 'talk with ', 'connect me to ', 'connect me with ', 'put me through to ', 'contact '],
    ['your team', 'the team', 'team', 'someone', 'a person', 'a human', 'a real person', 'an agent', 'somebody']),
  'team', 'human', 'a human', 'agent', 'call me', 'please call me', 'call me back',
  'team se baat karao', 'team se baat karni hai', 'team se baat karna hai', 'team se baat', 'kisi se baat karao', 'kisi insaan se baat karao',
  'insaan se baat karao', 'टीम से बात कराओ', 'टीम से बात करनी है',
]);

const DEMOS = new Set([
  ...each(['book ', 'schedule ', 'get ', 'give me ', 'show me ', 'arrange '], ['a demo', 'demo', 'a call', 'a demo call']),
  'demo', 'a demo', 'i want a demo', 'demo please', 'demo book karo', 'demo book kar do', 'demo chahiye', 'demo dikhao', 'डेमो बुक करो', 'डेमो चाहिए',
]);

const HELPS = new Set([
  'help', 'help me', 'what can i do', 'what can i do here', 'what can i do on this page', 'what can you do', 'what can you do here',
  'what is this page', "what's this page", 'whats this page', 'where am i', 'what is here', "what's here", 'what do i do here',
  'what should i do here', 'how does this page work', 'what can i ask', 'what can i ask here', 'what do you understand',
  'yahan kya kar sakte hai', 'yahan kya kar sakte hain', 'yaha kya kar sakte hai', 'yahan kya hai', 'yeh kya page hai', 'ye kya page hai',
  'madad', 'madad karo', 'help karo', 'यहाँ क्या कर सकते हैं', 'मदद', 'मदद करो',
]);

const THANKS = new Set([
  'thanks', 'thank you', 'thank you so much', 'thanks a lot', 'many thanks', 'thank you very much', 'thanks so much', 'great thanks',
  'shukriya', 'dhanyavad', 'dhanyavaad', 'dhanyawad', 'thank u', 'धन्यवाद', 'शुक्रिया',
]);

/** Said alone: a hello. */
const HELLOS = new Set(['hi', 'hello', 'hey', 'namaste', 'namaskar', 'hii', 'helo', 'good morning', 'good afternoon', 'good evening', 'नमस्ते', 'नमस्कार']);

const CONFUSED = new Set([
  'confused', 'i am confused', "i'm confused", 'im confused', 'i am a bit confused', "i'm a bit confused", "i don't understand", 'i dont understand',
  'i do not understand', "i'm lost", 'i am lost', 'im lost', 'lost', "i'm stuck", 'i am stuck', 'stuck', 'not sure', "i'm not sure",
  'i am not sure', 'samajh nahi aaya', 'samajh nahi aa raha', 'kuch samajh nahi aaya', 'mujhe samajh nahi aaya', 'समझ नहीं आया', 'समझ नही आया',
]);

/** Each fixed command, by its set: the first that holds the sentence wins. */
const FIXED: readonly [SimpleCommand, ReadonlySet<string>][] = [
  ['stop', STOPS], ['chat', CHATS], ['repeat', REPEATS], ['slower', SLOWERS], ['faster', FASTERS], ['report', REPORTS],
  ['summary', SUMMARIES], ['history', HISTORIES], ['team', TEAMS], ['demo', DEMOS], ['help', HELPS], ['thanks', THANKS],
  ['confused', CONFUSED],
];

/** `words` without the words of `set` at either end. */
function trimmed(words: readonly string[], set: ReadonlySet<string> = AROUND): string[] {
  let a = 0;
  let b = words.length;
  while (a < b && set.has(words[a] ?? '')) a += 1;
  while (b > a && set.has(words[b - 1] ?? '')) b -= 1;
  return words.slice(a, b);
}

const startsWith = (words: readonly string[], run: readonly string[]): boolean => run.every((w, i) => words[i] === w);
const endsWith = (words: readonly string[], run: readonly string[]): boolean => {
  const at = words.length - run.length;
  return at >= 0 && run.every((w, i) => words[at + i] === w);
};

/** A place's words for matching: fillers gone, "&" and "and" gone, each word without a plural s. */
function placeWords(words: readonly string[]): string[] {
  return words.filter((w) => !FILLER.has(w) && w !== 'and' && w !== 'n' && w !== 'aur')
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

/** Two words the same, or one the start of the other at four letters or more ("budget" and "budgeting"). */
const sameWord = (a: string, b: string): boolean => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/**
 * How well what was said names a place, 0 for not at all:
 *   100  the same words run together ("mood boards" and "Moodboards", "video analysis" and "Video Analysis")
 *    90  every word said is one of the place's, and every one of the place's was said ("budget" and "Budgeting")
 *    60  every word said is one of the place's; the place has more ("mood board" and "Pinterest mood board")
 *    50  every one of the place's words was said, with one word more ("open the video analysis tool for me")
 */
export function placeScore(said: readonly string[], place: Place): number {
  const s = placeWords(said);
  const p = placeWords(wordsOf(place.name));
  if (s.length === 0 || p.length === 0) return 0;
  if (s.join('') === p.join('')) return 100;
  const saidAll = s.every((w) => p.some((x) => sameWord(w, x)));
  const placeAll = p.every((x) => s.some((w) => sameWord(w, x)));
  if (saidAll && placeAll) return 90;
  if (saidAll) return 60;
  if (placeAll && s.length - p.length <= 1) return 50;
  return 0;
}

/** The place `said` names: the best score, or the places tied for it when they go to different addresses. */
export function placeFor(said: readonly string[], places: readonly Place[]): VoiceCommand | null {
  let best = 0;
  let found: Place[] = [];
  for (const place of places) {
    const score = placeScore(said, place);
    if (score === 0 || score < best) continue;
    if (score > best) { best = score; found = []; }
    found.push(place);
  }
  if (found.length === 0) return null;
  // The same address under two names (the side menu and the Menu bar both list Mood board) is one place.
  const byHref = new Map<string, Place>();
  for (const p of found) if (!byHref.has(p.href)) byHref.set(p.href, p);
  const distinct = [...byHref.values()];
  const [only] = distinct;
  if (distinct.length === 1 && only !== undefined) return { kind: 'open', place: only };
  return { kind: 'choose', places: distinct.slice(0, 4) };
}

/** What `said` asks for. `places` are the menus the person can see now, and the assistant's own. */
export function commandOf(said: string, places: readonly Place[]): VoiceCommand {
  const question = said.trim();
  const all = wordsOf(question);
  if (all.length > 0 && all.length <= 3 && all.every((w) => HELLOS.has(w) || POLITE.has(w)) && all.some((w) => HELLOS.has(w))) {
    return { kind: 'hello' };
  }
  if (all.length === 2 && HELLOS.has(all.join(' '))) return { kind: 'hello' };
  const words = trimmed(all, POLITE);
  const whole = words.join(' ');
  if (whole === '') return { kind: 'ask', question };
  // A request's own words around a command ("can you speak slower", "I want to talk to someone", "… for me").
  const around = trimmed(words).join(' ');
  for (const [kind, set] of FIXED) {
    if (set.has(whole) || (kind !== 'help' && around !== '' && set.has(around))) return { kind } as VoiceCommand;
  }

  // "Can you take me to…", "I want to open…": the request's own words, then the verb.
  const asked = trimmed(words);
  const lead = LEADS.find((l) => startsWith(asked, l) && asked.length > l.length);
  if (lead !== undefined) {
    const found = placeFor(trimmed(asked.slice(lead.length)), places);
    if (found !== null) return found;
  }
  const tail = TAILS.find((t) => endsWith(words, t) && words.length > t.length);
  if (tail !== undefined) {
    const found = placeFor(trimmed(words.slice(0, words.length - tail.length)), places);
    if (found !== null) return found;
  }
  return { kind: 'ask', question };
}

/* ── what the corner says back ────────────────────────────────────────────────────────────────────────────────── */

export function chooseLine(places: readonly Place[]): string {
  const names = places.map((p) => p.name);
  const list = names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1] ?? ''}`;
  return `I found more than one: ${list}. Say open, and the one you want.`;
}


/** "What can I do here": the page's opening line, then its quick questions. */
export function helpLine(opening: string, quick: readonly string[]): string {
  const first = opening.trim() === '' ? 'Ask me anything about costumes, sizes or scenes.' : opening.trim();
  const ends = /[.!?…।]$/.test(first) ? first : `${first}.`;
  if (quick.length === 0) return `${ends} You can also say open, and a menu's name, to go there.`;
  const asks = quick.map((q) => q.trim()).filter((q) => q !== '');
  return `${ends} You could ask: ${asks.join(' ')} Or say open, and a menu's name, to go there.`;
}
