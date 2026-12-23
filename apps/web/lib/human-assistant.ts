'use client';

/**
 * THE HUMAN ASSISTANT — the client's assistant v2, tab 08 (22 December 2026): "A calm voice at the bottom of the chat
 * that answers and takes spoken commands". components/studio/HumanAssistant.tsx draws her; this is what she knows.
 *
 *   her settings   GET /api/human-assistant (0243): her name, greeting, quiet line, English, voice, speed, pitch,
 *                  pause, patience, and what she may do. Read for everybody; his defaults until they arrive, and if
 *                  they cannot be read, so she always has a name and a voice. In a website's frame, that
 *                  website's own, read with its settings.
 *   where she can take you   the frame's menus by name (lib/studio.ts), the names she knows them by
 *                  (KNOWN_AS), and the assistant's own menus each answer links to under "You could also visit".
 *   what she says  turnFor: a spoken command (lib/assistant-commands.ts) into her line and what happens with it.
 *   voice or text  the person's choice for the whole chat, kept in this browser (VOICE_CHOICE_KEY).
 *
 * Her lines are the client's own words, from his file's script, except where this app does a thing differently
 * and says so (the PDF is the browser's print of the chat, not a letterhead report).
 */
import { useEffect, useState } from 'react';

import { chooseLine, helpLine, noPlaceLine, type Place, type VoiceCommand } from './assistant-commands';
import type { AssistantHumanSettings, AssistantHumanVoice } from './assistant-contract';
import type { VoiceStyle } from './speaker';
import { studioSearchable } from './studio';

/**
 * Her settings (0243): the assistant contract's, the one shape this app's corner and a website's frame both read.
 * 0246 adds which voice she speaks with on this website: the browser's own, or the natural voice (a speech service, a
 * little per answer). Absent until her settings are read, which leaves her as she was.
 */
export type HumanSettings = AssistantHumanSettings & Partial<AssistantHumanVoice>;

/** His tab 08 as it ships (0243's defaults): what she is until her settings are read, or when they cannot be. */
export const HUMAN_DEFAULTS: HumanSettings = {
  name: 'Meera',
  greeting: 'Hello, I am {name}. Take your time. Ask me anything, or tell me what you would like to do.',
  quietLine: 'Take your time. I am still here. I can say that again, make a PDF report, or connect you with our team.',
  lang: 'en-IN', voice: '', rate: 0.9, pitch: 1, pauseMs: 600, patienceSeconds: 12,
  mayOpen: true, mayReport: true, mayTeam: true, showText: true,
};

export const LANG_NAMES: Readonly<Record<HumanSettings['lang'], string>> = {
  'en-IN': 'English (India)', 'en-GB': 'English (UK)', 'en-US': 'English (US)',
};

/** "{name} in a line becomes her name." */
export const fillName = (line: string, name: string): string => line.replace(/\{name\}/g, name);

function isSettings(v: unknown): v is HumanSettings {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o['name'] === 'string' && typeof o['greeting'] === 'string' && typeof o['quietLine'] === 'string'
    && (o['lang'] === 'en-IN' || o['lang'] === 'en-GB' || o['lang'] === 'en-US') && typeof o['voice'] === 'string'
    && typeof o['rate'] === 'number' && typeof o['pitch'] === 'number' && typeof o['pauseMs'] === 'number'
    && typeof o['patienceSeconds'] === 'number' && typeof o['mayOpen'] === 'boolean' && typeof o['mayReport'] === 'boolean'
    && typeof o['mayTeam'] === 'boolean' && typeof o['showText'] === 'boolean';
}

/** A website's menu, on its own address: what she may open in a website's frame (lib/assistant-contract.ts). */
export interface SiteMenu { path: string; href: string }

/**
 * Her settings: his defaults at once, the saved ones once read. In this app, this app's own (GET
 * /api/human-assistant), and `siteMenus` is null; in a website's frame (`siteId`, lib/assistant-site.tsx), that
 * website's, which come with its settings (GET /api/sites/<id>/settings, `human`), with the website's menus she may
 * open — none until they are read, so she never offers this app's pages there.
 */
export function useHumanSettings(siteId: string | null = null): { settings: HumanSettings; siteMenus: readonly SiteMenu[] | null } {
  const [settings, setSettings] = useState<HumanSettings>(HUMAN_DEFAULTS);
  const [siteMenus, setSiteMenus] = useState<readonly SiteMenu[] | null>(siteId === null ? null : []);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const url = siteId === null ? '/api/human-assistant' : `/api/sites/${encodeURIComponent(siteId)}/settings?path=%2F`;
        const r = await fetch(url, { cache: 'no-store' });
        const body: unknown = await r.json().catch(() => null);
        if (!live || !r.ok) return;
        if (siteId === null) {
          if (isSettings(body)) setSettings(body);
          return;
        }
        const o = typeof body === 'object' && body !== null ? body as { human?: unknown; menus?: unknown } : {};
        if (isSettings(o.human)) setSettings(o.human);
        if (Array.isArray(o.menus)) setSiteMenus(o.menus.filter(isSiteMenu));
      } catch {
        /* his defaults stand */
      }
    })();
    return () => { live = false; };
  }, [siteId]);
  return { settings, siteMenus };
}

function isSiteMenu(v: unknown): v is SiteMenu {
  return typeof v === 'object' && v !== null && typeof (v as SiteMenu).path === 'string' && typeof (v as SiteMenu).href === 'string';
}

/* ── how she sounds ───────────────────────────────────────────────────────────────────────────────────────────── */

/** "Slower" and "faster" move her speed by this much, within these bounds (his file: 0.15, from 0.6 to 1.3). */
export const SPEED_STEP = 0.15;
export const SPEED_MIN = 0.6;
export const SPEED_MAX = 1.3;

export const slowerOf = (speed: number): number => Math.max(SPEED_MIN, Math.round((speed - SPEED_STEP) * 100) / 100);
export const fasterOf = (speed: number): number => Math.min(SPEED_MAX, Math.round((speed + SPEED_STEP) * 100) / 100);

/** Her voice now: her settings, at the speed the person has asked for (1 until they ask). */
export function styleOf(s: HumanSettings, speed: number): VoiceStyle {
  return { lang: s.lang, voiceName: s.voice, rate: Math.round(s.rate * speed * 100) / 100, pitch: s.pitch, pauseMs: s.pauseMs };
}

/* ── where she can take you ───────────────────────────────────────────────────────────────────────────────────── */

/**
 * Names people use for places the menus call something else, and the assistant's own menus as it ships them (0232:
 * "Design Studio › Size chart", "Marketplace › Rentals"…), which a page cannot read before an answer links to one.
 */
const KNOWN_AS: readonly Place[] = [
  { name: 'Size chart', href: '/size-universe' },
  { name: 'Product glossary', href: '/designer/articles?tab=glossary' },
  { name: 'Fabrics and prints', href: '/components/fabrics' },
  { name: 'Fabrics', href: '/components/fabrics' },
  { name: 'Rentals', href: '/marketplace?mode=rent' },
  { name: 'Marketplace', href: '/marketplace?view=browse' },
  { name: 'Budget', href: '/budget' },
  { name: 'Video analysis', href: '/video-analysis' },
];

/** Every place she can open: the menus, the names above, and the assistant's menus seen in this chat's answers. */
export function placesFrom(visits: readonly { path: string; href: string }[], siteMenus: readonly SiteMenu[] | null = null): Place[] {
  // "Content Studio › Video analysis": said as its last part, and as a whole.
  const named = (v: { path: string; href: string }): Place[] => {
    const last = v.path.split('›').pop()?.trim() ?? '';
    return last === '' || last === v.path.trim() ? [{ name: v.path.trim(), href: v.href }] : [{ name: last, href: v.href }, { name: v.path.trim(), href: v.href }];
  };
  const seen = visits.flatMap(named);
  // In a website's frame: that website's menus and the links its answers gave, never this app's own pages.
  if (siteMenus !== null) return [...siteMenus.flatMap(named), ...seen];
  const menus = studioSearchable().map((m) => ({ name: m.label, href: m.href, where: m.group }));
  return [...menus, ...KNOWN_AS, ...seen];
}

/* ── what she says ────────────────────────────────────────────────────────────────────────────────────────────── */

export const HER = {
  nothingYet: 'I have not said anything yet.',
  slower: 'Of course. I will speak more slowly.',
  faster: 'Certainly. I will speak a little faster.',
  wait: 'I will wait. Tell me when you are ready.',
  backToChat: 'Back to chat.',
  noReports: 'I am not set up to make reports. Our team can help with that.',
  askFirstReport: 'Ask me a question first, and then I can put the answer into a report.',
  reportReady: 'Done. The chat is ready as a PDF on your screen. Press Print, then choose Save as PDF.',
  askFirstSummary: 'Ask me a question first, and I will summarise the answer.',
  nothingAsked: 'You have not asked anything yet in this chat.',
  notTeam: 'I am not set up to do that here. Please use the Contact us page.',
  team: 'Of course. I am opening our Contact us page so the team can reach you.',
  demo: 'Certainly. I am opening the page where you can book a demo.',
  confirmTeam: 'Shall I open our Contact us page, so our team can reach you? Say yes or no.',
  confirmDemo: 'Shall I open the page where you can book a demo? Say yes or no.',
  notNow: 'All right. I will stay here.',
  thanks: 'You are most welcome. Take your time. I am here if you need anything else.',
  confused: 'That is all right. Let us go step by step. Tell me what you are working on, or I can connect you with our team.',
  didNotHear: 'I did not hear anything. Take your time, and say it when you are ready.',
  /** 0246 · said after her greeting where the browser cannot listen and nobody is signed in to send a recording. */
  typeInstead: 'This browser cannot listen, so please type what you would like to say. I will answer aloud.',
} as const;

export const hello = (name: string): string => `Hello. I am ${name}. What would you like to know?`;
export const openingFor = (place: Place): string => `Opening ${place.name} for you.`;
export const cannotOpen = (place: Place): string => `I am not set up to open pages. You can find it under ${place.name}.`;
export const summaryOf = (first: string): string => `Here is the short version. ${first}`;

/** "What did I ask": how many, and the last three, numbered. */
export function historyLine(asked: readonly string[]): string {
  const unique = asked.filter((q, i) => asked.indexOf(q) === i);
  if (unique.length === 0) return HER.nothingAsked;
  const last = unique.slice(-3);
  const n = unique.length;
  const list = last.map((q, i) => `${i + 1}, ${q.replace(/[.?!\s]+$/, '')}`).join('. ');
  return `You asked ${n} question${n === 1 ? '' : 's'} so far. ${list}.`;
}

/** What happens with a command, beyond her line. */
export type HumanAct =
  | { kind: 'none' }
  | { kind: 'speed'; speed: number }
  /** She stops listening, and waits for Speak. */
  | { kind: 'wait' }
  /** Back to the chat: her panel closes. */
  | { kind: 'close' }
  | { kind: 'go'; href: string }
  /**
   * Anything that leaves the chat for the team (the team, a demo) is asked first: "Shall I …? Say yes or no." On yes
   * she says `then` and goes; on no she stays; anything else is taken as it was said.
   */
  | { kind: 'confirm'; href: string; then: string }
  /** "Did you mean A or B?": the next sentence may be just one of their names. */
  | { kind: 'choosing'; places: Place[] }
  /** The chat as a PDF, on the screen. */
  | { kind: 'report' };

export interface HumanContext {
  settings: HumanSettings;
  /** Her last line, for "say that again". */
  last: string | null;
  speed: number;
  /** The questions asked in this chat, oldest first. */
  asked: readonly string[];
  /** The last answer's first passage, for "read the summary"; null before one. */
  lastAnswer: string | null;
  /** The page's opening line and its quick questions, for "what can I do here". */
  opening: string;
  quick: readonly string[];
  /** The team's and the demo's addresses (the contact page with ?type=team and ?type=demo). */
  teamHref: string | null;
  demoHref: string | null;
}

/** Her line and what follows it, for every command but a question. */
export function turnFor(cmd: Exclude<VoiceCommand, { kind: 'ask' }>, c: HumanContext): { say: string; act: HumanAct } {
  const s = c.settings;
  switch (cmd.kind) {
    case 'repeat': return { say: c.last ?? HER.nothingYet, act: { kind: 'none' } };
    case 'slower': return { say: HER.slower, act: { kind: 'speed', speed: slowerOf(c.speed) } };
    case 'faster': return { say: HER.faster, act: { kind: 'speed', speed: fasterOf(c.speed) } };
    case 'stop': return { say: HER.wait, act: { kind: 'wait' } };
    case 'chat': return { say: HER.backToChat, act: { kind: 'close' } };
    case 'history': return { say: historyLine(c.asked), act: { kind: 'none' } };
    case 'report':
      if (!s.mayReport) return { say: HER.noReports, act: { kind: 'none' } };
      if (c.asked.length === 0) return { say: HER.askFirstReport, act: { kind: 'none' } };
      return { say: HER.reportReady, act: { kind: 'report' } };
    case 'summary': return { say: c.lastAnswer === null ? HER.askFirstSummary : summaryOf(c.lastAnswer), act: { kind: 'none' } };
    case 'team':
      if (!s.mayTeam || c.teamHref === null) return { say: HER.notTeam, act: { kind: 'none' } };
      return { say: HER.confirmTeam, act: { kind: 'confirm', href: c.teamHref, then: HER.team } };
    case 'demo':
      if (!s.mayTeam || c.demoHref === null) return { say: HER.notTeam, act: { kind: 'none' } };
      return { say: HER.confirmDemo, act: { kind: 'confirm', href: c.demoHref, then: HER.demo } };
    case 'open':
      if (!s.mayOpen) return { say: cannotOpen(cmd.place), act: { kind: 'none' } };
      return { say: openingFor(cmd.place), act: { kind: 'go', href: cmd.place.href } };
    case 'choose': return { say: chooseLine(cmd.places), act: { kind: 'choosing', places: cmd.places } };
    case 'noPlace': return { say: noPlaceLine(cmd.said), act: { kind: 'none' } };
    case 'help': return { say: helpLine(c.opening, c.quick), act: { kind: 'none' } };
    case 'hello': return { say: hello(s.name), act: { kind: 'none' } };
    case 'thanks': return { say: HER.thanks, act: { kind: 'none' } };
    case 'confused': return { say: HER.confused, act: { kind: 'none' } };
  }
}

/* ── voice or text ────────────────────────────────────────────────────────────────────────────────────────────── */

/** The person's answer to "Voice or text?", for the whole chat, in this browser. */
export const VOICE_CHOICE_KEY = 'costumeai.assistant.mode';
export type VoiceChoice = 'voice' | 'text';

export function readVoiceChoice(): VoiceChoice | null {
  try {
    const v = window.localStorage.getItem(VOICE_CHOICE_KEY);
    return v === 'voice' || v === 'text' ? v : null;
  } catch {
    return null;
  }
}

export function writeVoiceChoice(choice: VoiceChoice): void {
  try {
    window.localStorage.setItem(VOICE_CHOICE_KEY, choice);
  } catch {
    /* private mode: asked again next time */
  }
}
