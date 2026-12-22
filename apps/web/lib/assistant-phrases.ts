/**
 * EVERY SENTENCE THE HUMAN ASSISTANT TAKES AS A COMMAND — one table, so a new way of saying something is one line
 * here. Read by lib/assistant-commands.ts, which matches what was heard against it word for word, in code, before
 * anything is asked of the library: the client's point of 22 December ("it should follow every command very, very
 * properly").
 *
 * HOW A LINE IS WRITTEN HERE. Lower case, no punctuation, in the spelling of SPELLINGS' right-hand side ("phir", not
 * "fir"; "dheere", not "dhire"), because what was heard is put into that spelling before it is matched. Devanagari
 * is written without the nukta and with the anusvara (तेज, not तेज़; हां, not हाँ): heard text is folded the same way.
 * A phrase is matched as the WHOLE sentence, after the words in POLITE and the assistant's own name are taken off
 * either end — never as a word inside a longer sentence, so "what is the PDF size limit" stays a question.
 *
 * No logic here: data only.
 */

/** Every `prefix + core` sentence: "speak slower", "talk slower", "slower". */
const each = (prefixes: readonly string[], cores: readonly string[]): string[] => prefixes.flatMap((p) => cores.map((c) => `${p}${c}`));

/** The commands this table holds, by name: lib/assistant-commands.ts SimpleCommand. */
export type PhraseCommand =
  | 'stop' | 'chat' | 'repeat' | 'slower' | 'faster' | 'report' | 'summary' | 'history' | 'team' | 'demo' | 'help' | 'thanks' | 'confused';

/** Whole sentences for each command. The first command whose list holds the sentence wins, in this order. */
export const PHRASES: Readonly<Record<PhraseCommand, readonly string[]>> = {
  stop: [
    'stop', 'stop it', 'stop talking', 'stop speaking', 'stop listening', 'stop now', 'stop please', 'quiet', 'be quiet', 'pause', 'wait',
    'hold on', 'one moment', 'one second', 'one minute', 'enough', 'no more', "that's enough", 'thats enough', 'shut up',
    'bas', 'bas karo', 'bas kar', 'bas bas', 'ruko', 'ruk jao', 'ruk jaiye', 'rukiye', 'ek minute', 'ek second', 'chup', 'chup karo',
    'stop karo', 'stop kar do', 'band karo bolna',
    'रुको', 'रुक जाओ', 'रुकिए', 'बस', 'बस करो', 'चुप', 'चुप करो', 'स्टॉप', 'स्टॉप करो',
  ],
  chat: [
    'switch to chat', 'back to chat', 'go back to chat', 'go back', 'chat mode', 'text mode', 'switch to text', 'switch to typing',
    'type instead', "i'll type", 'ill type', 'i will type', 'close', 'close it', 'close voice', 'close the voice', 'close the chat', 'end', 'end talk',
    'end voice', 'end the voice', 'stop voice', 'stop the voice', 'voice off', 'exit', 'quit', 'bye', 'goodbye', 'good bye', 'bye bye',
    "that's all", 'thats all', 'that is all', "that's it", 'thats it',
    'chat pe wapas', 'chat par wapas', 'chat mein wapas', 'chat pe chalo', 'chat par chalo', 'text pe chalo', 'voice band karo',
    'band karo', 'band kar do', 'main type karunga', 'main type karungi', 'likh ke puchunga', 'likh ke puchungi',
    'चैट पर वापस', 'चैट पे वापस', 'बंद करो', 'अलविदा',
  ],
  repeat: [
    'repeat', 'repeat that', 'repeat it', 'repeat again', 'say that again', 'say it again', 'say again', 'read that again', 'read it again',
    'read again', 'again', 'once more', 'one more time', 'come again', 'pardon', 'sorry', 'what did you say', 'what was that',
    'can you repeat', 'repeat the answer', 'repeat your answer', 'say the answer again',
    'phir se', 'phir se bolo', 'phir se boliye', 'phir se padho', 'phir se sunao', 'dobara', 'dobara bolo', 'dobara boliye', 'dobara sunao',
    'ek baar aur', 'ek baar aur bolo', 'ek baar phir se', 'repeat karo', 'repeat kar do',
    'फिर से', 'फिर से बोलो', 'फिर से बोलिए', 'दोबारा', 'दोबारा बोलो', 'एक बार और', 'एक बार और बोलो',
  ],
  slower: [
    ...each(['', 'speak ', 'talk ', 'read ', 'say it ', 'go '], ['slower', 'more slowly', 'slowly', 'a bit slower', 'a little slower', 'a bit more slowly', 'a little more slowly']),
    'slow', 'slow down', 'slow it down', 'slow please', 'too fast', "you're too fast", 'you are too fast', 'you are speaking too fast',
    'dheere', 'dheere bolo', 'dheere boliye', 'dheere dheere bolo', 'thoda dheere', 'thoda dheere bolo', 'aaram se', 'aaram se bolo',
    'slow bolo', 'slow karo', 'thoda slow', 'thoda slow bolo',
    'धीरे', 'धीरे बोलो', 'धीरे बोलिए', 'थोड़ा धीरे', 'थोड़ा धीरे बोलो', 'स्लो', 'स्लो बोलो',
  ],
  faster: [
    ...each(['', 'speak ', 'talk ', 'read ', 'say it ', 'go '], ['faster', 'quicker', 'more quickly', 'a bit faster', 'a little faster', 'a bit quicker']),
    'speed up', 'speed it up', 'too slow', "you're too slow", 'you are too slow', 'you are speaking too slowly',
    'jaldi bolo', 'jaldi jaldi bolo', 'tez bolo', 'tez boliye', 'thoda tez', 'thoda tez bolo', 'thoda jaldi', 'thoda jaldi bolo',
    'fast bolo', 'fast karo', 'thoda fast', 'thoda fast bolo',
    'तेज बोलो', 'तेज बोलिए', 'थोड़ा तेज', 'थोड़ा तेज बोलो', 'जल्दी बोलो', 'फास्ट बोलो',
  ],
  report: [
    ...each(['put it ', 'put that ', 'put this ', 'put the answer ', 'put the chat ', 'save it ', 'save that ', 'save this ', 'save the chat '],
      ['in a pdf', 'in pdf', 'as a pdf', 'as pdf', 'into a pdf', 'in a report']),
    ...each(['make ', 'make me ', 'give me ', 'prepare ', 'create ', 'download ', 'send me '], ['a pdf', 'a report', 'a pdf report', 'the pdf', 'the report', 'pdf']),
    'pdf', 'a pdf', 'pdf report', 'report', 'make it a pdf', 'save as pdf', 'print it', 'print this', 'print the chat', 'open the pdf',
    'open a pdf', 'open pdf', 'show the pdf', 'show me the pdf',
    'pdf bana do', 'pdf banao', 'pdf bana dijiye', 'pdf de do', 'pdf mein do', 'pdf me do', 'pdf mein de do', 'pdf me de do', 'pdf mein daal do',
    'pdf me daal do', 'pdf chahiye', 'report bana do', 'report banao', 'report bana dijiye', 'report chahiye',
    'पीडीएफ बना दो', 'पीडीएफ में दो', 'पीडीएफ चाहिए', 'रिपोर्ट बना दो', 'रिपोर्ट चाहिए',
  ],
  summary: [
    ...each(['read ', 'tell me ', 'give me ', 'say '], ['the summary', 'a summary', 'the short version', 'a short version']),
    'summary', 'the summary', 'summarise', 'summarize', 'summarise it', 'summarize it', 'summarise that', 'summarize that', 'short version',
    'the short version', 'in short', 'in brief', 'sum it up', 'briefly', 'show the summary', 'show me the summary',
    'summary sunao', 'summary batao', 'summary bolo', 'short mein batao', 'short me batao', 'saar batao', 'saransh', 'saransh batao',
    'सारांश', 'सारांश बताओ', 'सारांश सुनाओ', 'समरी सुनाओ', 'समरी बताओ', 'छोटे में बताओ',
  ],
  history: [
    'what did i ask', 'what have i asked', 'what did i ask so far', 'what have i asked so far', 'what did i ask you', 'what were my questions',
    'what was my question', 'what was my last question', 'my questions', 'my history', 'history', 'show history', 'show my questions',
    'maine kya poocha', 'maine kya poocha tha', 'mera sawal kya tha', 'mere sawal kya the', 'maine kya kya poocha',
    'मैंने क्या पूछा', 'मैंने क्या पूछा था', 'मेरा सवाल क्या था',
  ],
  team: [
    ...each(['talk to ', 'speak to ', 'speak with ', 'talk with ', 'connect me to ', 'connect me with ', 'put me through to ', 'contact ', 'send this to '],
      ['your team', 'the team', 'team', 'someone', 'a person', 'a human', 'a real person', 'an agent', 'somebody']),
    'team', 'human', 'a human', 'agent', 'call me', 'please call me', 'call me back',
    'team se baat karao', 'team se baat karni hai', 'team se baat karna hai', 'team se baat', 'team ko bulao', 'kisi se baat karao',
    'kisi insaan se baat karao', 'insaan se baat karao',
    'टीम से बात कराओ', 'टीम से बात करनी है', 'टीम से बात करना है', 'किसी से बात कराओ',
  ],
  demo: [
    ...each(['book ', 'schedule ', 'get ', 'give me ', 'show me ', 'arrange '], ['a demo', 'demo', 'the demo', 'a call', 'a demo call']),
    'demo', 'a demo', 'i want a demo', 'demo please', 'demo book karo', 'demo book kar do', 'demo book karna hai', 'demo chahiye', 'demo dikhao',
    'डेमो बुक करो', 'डेमो चाहिए',
  ],
  help: [
    'help', 'help me', 'open help', 'what can i do', 'what can i do here', 'what can i do on this page', 'what can you do', 'what can you do here',
    'what is this page', "what's this page", 'whats this page', 'where am i', 'what is here', "what's here", 'what do i do here',
    'what should i do here', 'how does this page work', 'what can i ask', 'what can i ask here', 'what do you understand',
    'yahan kya kar sakte hai', 'yahan kya kar sakte hain', 'yahan kya hai', 'yeh kya page hai', 'ye kya page hai',
    'madad', 'madad karo', 'help karo', 'यहां क्या कर सकते हैं', 'मदद', 'मदद करो',
  ],
  thanks: [
    'thanks', 'thank you', 'thank you so much', 'thanks a lot', 'many thanks', 'thank you very much', 'thanks so much', 'great thanks',
    'shukriya', 'dhanyavad', 'thank u', 'धन्यवाद', 'शुक्रिया',
  ],
  confused: [
    'confused', 'i am confused', "i'm confused", 'im confused', 'i am a bit confused', "i'm a bit confused", "i don't understand", 'i dont understand',
    'i do not understand', "i'm lost", 'i am lost', 'im lost', 'lost', "i'm stuck", 'i am stuck', 'stuck', 'not sure', "i'm not sure",
    'i am not sure', 'samajh nahi aaya', 'samajh nahi aa raha', 'kuch samajh nahi aaya', 'mujhe samajh nahi aaya', 'समझ नहीं आया',
  ],
};

/** Said alone, a hello: never a question. */
export const HELLOS: readonly string[] = [
  'hi', 'hello', 'hey', 'namaste', 'namaskar', 'hii', 'helo', 'good morning', 'good afternoon', 'good evening', 'नमस्ते', 'नमस्कार',
];

/** Yes and no, after she asks before doing something that leaves the chat (the team, a demo). */
export const YES: readonly string[] = [
  'yes', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'yes please', 'go ahead', 'do it', 'please do', 'of course', 'correct', 'right',
  'haan', 'han', 'ha', 'haan ji', 'ji haan', 'ji', 'theek hai', 'thik hai', 'chalo', 'kar do', 'haan kar do',
  'हां', 'हा', 'जी', 'जी हां', 'हां जी', 'ठीक है', 'कर दो',
];
export const NO: readonly string[] = [
  'no', 'nope', 'no thanks', 'no thank you', 'not now', 'cancel', 'never mind', 'nevermind', 'leave it', 'not yet', 'dont', "don't",
  'nahi', 'nahin', 'na', 'mat karo', 'rehne do', 'abhi nahi', 'nahi chahiye',
  'नहीं', 'ना', 'मत करो', 'रहने दो', 'अभी नहीं',
];

/**
 * Politeness and sounds around anything said ("okay please …", "zara …", "… na"): taken off either end before a
 * sentence is matched, and never part of what is asked for.
 */
export const POLITE: readonly string[] = [
  'ok', 'okay', 'please', 'pls', 'plz', 'kindly', 'hey', 'hi', 'hello', 'um', 'umm', 'uh', 'hmm', 'so', 'now', 'just', 'na', 'naa',
  'ji', 'yaar', 'bhai', 'arre', 'acha', 'achha', 'zara', 'jara', 'abhi', 'जी', 'ना', 'जरा', 'अरे', 'प्लीज',
];

/** And a request's own words around a command or a place ("can you …", "I want to …", "… for me", "… kar do"). */
export const AROUND: readonly string[] = [
  ...POLITE, 'quickly', 'can', 'could', 'would', 'will', 'you', 'u', 'i', 'want', 'wanna', 'to', 'like', "i'd", 'id', 'let', "let's",
  'lets', 'me', 'us', 'for', 'thoda', 'ek', 'baar', 'kar', 'do', 'dijiye', 'de',
];

/** Her name as people hear and say it, besides the name her settings give her: taken off like "please". */
export const NAME_SOUNDS: readonly string[] = ['meera', 'mira', 'meeraa', 'meera ji', 'मीरा'];

/** Words inside a place's phrase that name no place ("the", "page", "my", "section"). */
export const FILLER: readonly string[] = [
  'the', 'a', 'an', 'my', 'our', 'your', 'this', 'that', 'page', 'pages', 'section', 'tab', 'screen', 'menu', 'area', 'part', 'tool',
  'wala', 'waala', 'wali', 'waali', 'vala', 'ka', 'ki', 'ke', 'mein', 'me', 'में', 'का', 'की', 'के', 'पेज', 'वाला',
];

/**
 * Said in front of a place. STRONG asks to go somewhere, so a place that is not in the menus is said to be not found;
 * WEAK ("show me …") is just as often a question ("show me silk sarees"), so a place not found makes it one.
 */
export const LEADS_STRONG: readonly string[] = [
  'take me to', 'take me into', 'bring me to', 'navigate to', 'go to', 'go into', 'jump to', 'move to', 'head to', 'take me', 'open up',
  'open', 'visit', 'goto',
];
export const LEADS_WEAK: readonly string[] = ['show me', 'bring up', 'switch to', 'show', 'launch', 'load'];

/** Said after a place: Hindi and Hinglish, as a person in Mumbai says them. Strong and weak as above. */
export const TAILS_STRONG: readonly string[] = [
  'pe le chalo', 'par le chalo', 'mein le chalo', 'pe chalo', 'par chalo', 'pe jao', 'par jao', 'mein jao', 'le chalo', 'khol do',
  'khol dijiye', 'open karo', 'open kar do', 'open kijiye', 'kholo', 'kholiye', 'kholna', 'khol', 'open',
  'पर ले चलो', 'पे ले चलो', 'पर चलो', 'पे चलो', 'पर जाओ', 'ले चलो', 'खोल दो', 'खोलो', 'खोलिए', 'खोलिये', 'ओपन करो', 'ओपन',
];
export const TAILS_WEAK: readonly string[] = ['dikhao', 'dikhaiye', 'dikha do', 'chalo', 'दिखाओ', 'दिखाइए', 'चलो'];

/**
 * How a word is heard, and how this table spells it. Speech services spell Hinglish several ways ("fir", "phir";
 * "dhire", "dheere"), and spell a letter-word out ("p d f"): each is put into the one spelling above.
 */
export const SPELLINGS: Readonly<Record<string, string>> = {
  fir: 'phir', phirse: 'phir se', firse: 'phir se', dubara: 'dobara', dobaara: 'dobara', dubaara: 'dobara',
  dhire: 'dheere', dheeray: 'dheere', dhere: 'dheere', aram: 'aaram', jaldee: 'jaldi', tej: 'tez',
  bat: 'baat', karwao: 'karao', karvao: 'karao', karwa: 'kara',
  pucha: 'poocha', puchha: 'poocha', poochha: 'poocha', sawaal: 'sawal', savaal: 'sawal', saval: 'sawal',
  summery: 'summary', sumary: 'summary', summry: 'summary', sunaao: 'sunao', bataao: 'batao', bataiye: 'batao',
  kholdo: 'khol do', bandkaro: 'band karo', thik: 'theek',
  hn: 'haan', haa: 'haan', haanji: 'haan ji', nahin: 'nahi', nai: 'nahi', nahee: 'nahi',
  dhanyavaad: 'dhanyavad', dhanyawad: 'dhanyavad', dhanyawaad: 'dhanyavad', shukriyaa: 'shukriya',
  pdfs: 'pdf', thankyou: 'thank you', okey: 'okay', okk: 'okay',
};
