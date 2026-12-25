/**
 * WHAT THE HUMAN ASSISTANT SAYS AND DOES WITH A COMMAND (lib/human-assistant.ts), AND HOW SHE OPENS A PAGE
 * (lib/assistant-navigate.ts) — the client's assistant v2, tab 08, held without a browser. tests/human-assistant.spec.ts
 * holds the same in a browser, spoken.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { VoiceCommand } from '../lib/assistant-commands';
import { markResume, openFromAssistant, RESUME_WINDOW_MS, setAssistantNavigator, takeResume } from '../lib/assistant-navigate';
import {
  fasterOf, fillName, HER, historyLine, HUMAN_DEFAULTS, readVoiceChoice, slowerOf, SPEED_MAX, SPEED_MIN, styleOf, turnFor, VOICE_CHOICE_KEY,
  writeVoiceChoice, type HumanContext,
} from '../lib/human-assistant';

const ctx = (more: Partial<HumanContext> = {}): HumanContext => ({
  settings: HUMAN_DEFAULTS, last: null, speed: 1, asked: [], lastAnswer: null, opening: 'Ask me about this page.',
  quick: ['How do I start?'], teamHref: '/about/us?type=team#contact', demoHref: '/about/us?type=demo#contact', ...more,
});
type Cmd = Exclude<VoiceCommand, { kind: 'ask' }>;
const simple = (kind: Exclude<Cmd['kind'], 'open' | 'choose' | 'noPlace'>): Cmd => ({ kind }) as Cmd;
const VIDEO = { name: 'Video Analysis', href: '/video-analysis' };

describe('her settings as his tab 08 ships them', () => {
  it('are his words and his numbers', () => {
    expect(HUMAN_DEFAULTS).toEqual({
      name: 'Meera',
      greeting: 'Hello, I am {name}. Take your time. Ask me anything, or tell me what you would like to do.',
      quietLine: 'Take your time. I am still here. I can say that again, make a PDF report, or connect you with our team.',
      lang: 'en-IN', voice: '', rate: 0.9, pitch: 1, pauseMs: 600, patienceSeconds: 12,
      mayOpen: true, mayReport: true, mayTeam: true, showText: true,
    });
    expect(fillName(HUMAN_DEFAULTS.greeting, 'Asha')).toBe('Hello, I am Asha. Take your time. Ask me anything, or tell me what you would like to do.');
  });

  it('slower and faster move her speed by 0.15, within 0.6 and 1.3, and her voice speaks at her rate times it', () => {
    expect(slowerOf(1)).toBe(0.85);
    expect(fasterOf(1)).toBe(1.15);
    let s = 1;
    for (let i = 0; i < 10; i += 1) s = slowerOf(s);
    expect(s).toBe(SPEED_MIN);
    for (let i = 0; i < 10; i += 1) s = fasterOf(s);
    expect(s).toBe(SPEED_MAX);
    expect(styleOf(HUMAN_DEFAULTS, 1)).toEqual({ lang: 'en-IN', voiceName: '', rate: 0.9, pitch: 1, pauseMs: 600 });
    expect(styleOf(HUMAN_DEFAULTS, 0.85).rate).toBe(0.77);
  });
});

describe('her line, and what follows it', () => {
  it('says that again: her last line, or that she has said nothing yet', () => {
    expect(turnFor(simple('repeat'), ctx({ last: 'Silk is hand washed.' }))).toEqual({ say: 'Silk is hand washed.', act: { kind: 'none' } });
    expect(turnFor(simple('repeat'), ctx()).say).toBe(HER.nothingYet);
  });

  it('slower and faster change her speed from where it is', () => {
    expect(turnFor(simple('slower'), ctx({ speed: 0.85 }))).toEqual({ say: HER.slower, act: { kind: 'speed', speed: 0.7 } });
    expect(turnFor(simple('faster'), ctx({ speed: 1 }))).toEqual({ say: HER.faster, act: { kind: 'speed', speed: 1.15 } });
  });

  it('stop: she waits; switch to chat: her panel closes', () => {
    expect(turnFor(simple('stop'), ctx())).toEqual({ say: 'I will wait. Tell me when you are ready.', act: { kind: 'wait' } });
    expect(turnFor(simple('chat'), ctx())).toEqual({ say: 'Back to chat.', act: { kind: 'close' } });
  });

  it('put it in a PDF: only after a question, and only while she may make reports', () => {
    expect(turnFor(simple('report'), ctx({ asked: ['What is a kurta?'] }))).toEqual({ say: HER.reportReady, act: { kind: 'report' } });
    expect(turnFor(simple('report'), ctx())).toEqual({ say: HER.askFirstReport, act: { kind: 'none' } });
    const no = { ...HUMAN_DEFAULTS, mayReport: false };
    expect(turnFor(simple('report'), ctx({ settings: no, asked: ['What is a kurta?'] }))).toEqual({ say: HER.noReports, act: { kind: 'none' } });
  });

  it('read the summary: the last answer’s first passage, as the library wrote it', () => {
    expect(turnFor(simple('summary'), ctx({ lastAnswer: 'A kurta is a long tunic.' })).say).toBe('Here is the short version. A kurta is a long tunic.');
    expect(turnFor(simple('summary'), ctx()).say).toBe(HER.askFirstSummary);
  });

  it('what did I ask: how many, and the last three, numbered, each once', () => {
    expect(historyLine([])).toBe('You have not asked anything yet in this chat.');
    expect(historyLine(['What is a kurta?'])).toBe('You asked 1 question so far. 1, What is a kurta.');
    expect(historyLine(['a?', 'b?', 'a?', 'c.', 'd'])).toBe('You asked 4 questions so far. 1, b. 2, c. 3, d.');
    expect(turnFor(simple('history'), ctx({ asked: ['What is a kurta?'] })).act).toEqual({ kind: 'none' });
  });

  it('take me to a place: opens it, unless she may not open menus, when she says where it is', () => {
    expect(turnFor({ kind: 'open', place: VIDEO }, ctx())).toEqual({ say: 'Opening Video Analysis for you.', act: { kind: 'go', href: '/video-analysis' } });
    expect(turnFor({ kind: 'open', place: VIDEO }, ctx({ settings: { ...HUMAN_DEFAULTS, mayOpen: false } }))).toEqual({
      say: 'I am not set up to open pages. You can find it under Video Analysis.', act: { kind: 'none' },
    });
  });

  it('talk to your team and book a demo: asked first, then the contact page, marked; never while she may not, and never without one', () => {
    expect(turnFor(simple('team'), ctx())).toEqual({ say: HER.confirmTeam, act: { kind: 'confirm', href: '/about/us?type=team#contact', then: HER.team } });
    expect(turnFor(simple('demo'), ctx())).toEqual({ say: HER.confirmDemo, act: { kind: 'confirm', href: '/about/us?type=demo#contact', then: HER.demo } });
    expect(HER.confirmTeam).toMatch(/Say yes or no\.$/);
    expect(turnFor(simple('team'), ctx({ settings: { ...HUMAN_DEFAULTS, mayTeam: false } })).act).toEqual({ kind: 'none' });
    expect(turnFor(simple('demo'), ctx({ demoHref: null }))).toEqual({ say: HER.notTeam, act: { kind: 'none' } });
  });

  it('two places of one name are asked about by the menu each sits under; a place in no menu is said to be not found', () => {
    const shop = { name: 'Brands', href: '/shop?tab=brands', where: 'Shop' };
    const house = { name: 'Brands', href: '/designer/brands', where: 'Designer House' };
    expect(turnFor({ kind: 'choose', places: [shop, house] }, ctx())).toEqual({
      say: 'Did you mean Brands under Shop or Brands under Designer House?', act: { kind: 'choosing', places: [shop, house] },
    });
    expect(turnFor({ kind: 'noPlace', said: 'moon' }, ctx())).toEqual({
      say: 'I could not find “moon” in this website’s menus, so I have not opened anything. Say the menu’s name as it is on the screen.',
      act: { kind: 'none' },
    });
  });

  it('hello says her name; what can I do here reads the page’s opening and its quick questions', () => {
    expect(turnFor(simple('hello'), ctx({ settings: { ...HUMAN_DEFAULTS, name: 'Asha' } })).say).toBe('Hello. I am Asha. What would you like to know?');
    const help = turnFor(simple('help'), ctx()).say;
    expect(help).toContain('Ask me about this page.');
    expect(help).toContain('How do I start?');
  });
});

/* ── a stand-in browser: the storage, the router, a new tab ── */

class FakeStorage {
  private m = new Map<string, string>();
  getItem(k: string): string | null { return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { this.m.set(k, v); }
  removeItem(k: string): void { this.m.delete(k); }
}

describe('opening a page, and the voice carrying on there', () => {
  let opened: string[];
  let assigned: string[];
  beforeEach(() => {
    opened = [];
    assigned = [];
    vi.stubGlobal('window', {
      sessionStorage: new FakeStorage(), localStorage: new FakeStorage(),
      open: (url: string) => { opened.push(url); return null; },
      location: { assign: (url: string) => { assigned.push(url); } },
    });
  });
  afterEach(() => {
    setAssistantNavigator(null);
    vi.unstubAllGlobals();
  });

  it('an address in this app goes through the router, after the corner is told it is leaving', () => {
    const steps: string[] = [];
    setAssistantNavigator({ push: (h) => steps.push(`push ${h}`), leaving: () => steps.push('leaving') });
    expect(openFromAssistant('/video-analysis')).toBe(true);
    expect(steps).toEqual(['leaving', 'push /video-analysis']);
    expect([opened, assigned]).toEqual([[], []]);
  });

  it('with no corner drawn, the page is loaded; another site opens in a new tab; an unsafe address goes nowhere', () => {
    expect(openFromAssistant('/budget')).toBe(true);
    expect(assigned).toEqual(['/budget']);
    expect(openFromAssistant('https://example.org/brief')).toBe(true);
    expect(opened).toEqual(['https://example.org/brief']);
    expect(openFromAssistant('javascript:alert(1)')).toBe(false);
    expect(openFromAssistant('//elsewhere.example/x')).toBe(false);
    expect([opened.length, assigned.length]).toEqual([1, 1]);
  });

  it("in a website's frame, every address goes to the website's own page, its own or another's, and never the frame", () => {
    const steps: string[] = [];
    setAssistantNavigator({ push: (h) => steps.push(`push ${h}`), leaving: () => steps.push('leaving'), away: (h) => steps.push(`away ${h}`) });
    expect(openFromAssistant('https://shop.example.com/delivery')).toBe(true);
    expect(openFromAssistant('/contact?type=team')).toBe(true);
    expect(openFromAssistant('javascript:alert(1)')).toBe(false);
    expect(steps).toEqual(['away https://shop.example.com/delivery', 'away /contact?type=team']);
    expect([opened, assigned]).toEqual([[], []]);
  });

  it('the note to carry the voice on is read once, and only while it is fresh', () => {
    const t0 = Date.now();
    markResume(true);
    expect(takeResume(t0 + 1000)).toEqual({ at: expect.any(Number), voice: true });
    expect(takeResume(t0 + 1000)).toBeNull();
    markResume(false);
    expect(takeResume(t0 + RESUME_WINDOW_MS + 5000)).toBeNull();
    // Gone once read, even when too old to act on.
    expect(takeResume(t0)).toBeNull();
  });

  it('the answer to "Voice or text?" is kept in this browser, and nothing else is read as one', () => {
    expect(readVoiceChoice()).toBeNull();
    writeVoiceChoice('voice');
    expect(readVoiceChoice()).toBe('voice');
    writeVoiceChoice('text');
    expect(readVoiceChoice()).toBe('text');
    (window.localStorage as unknown as FakeStorage).setItem(VOICE_CHOICE_KEY, 'loud');
    expect(readVoiceChoice()).toBeNull();
  });
});
