/**
 * SHARING AN ANSWER AND THE DEMO PAGE'S PIECES (0248; lib/assistant-share.ts): the layout filled and cut, wa.me and
 * mailto: built from numbers and addresses as people type them, what "Send to our team" does, and a tutorial's video.
 */
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_LAYOUT, DEFAULT_SHARE, durationWords, fillLayout, mailtoTo, MAIL_CHARS, menuGroup, shareFrom, subjectOf, teamWayOf, videoOf,
  waDigits, whatsappTo,
} from '../lib/assistant-share';

const PARTS = { title: 'How is silk washed?', text: 'Cold, by hand, dried flat. [1]\n\nSources:\n[1] Care guide', link: 'https://studio.example/fabrics' };

describe('the message layout', () => {
  it('fills the question, the answer and the page, each where the layout puts it', () => {
    expect(fillLayout(DEFAULT_LAYOUT, PARTS, Infinity)).toBe(`${PARTS.title}\n\n${PARTS.text}\n\n${PARTS.link}`);
    expect(fillLayout('Asked: {title} | {text} | see {link}', PARTS, Infinity)).toBe(`Asked: ${PARTS.title} | ${PARTS.text} | see ${PARTS.link}`);
  });

  it('closes up the lines an empty question or link leaves', () => {
    expect(fillLayout(DEFAULT_LAYOUT, { ...PARTS, title: '', link: '' }, Infinity)).toBe(PARTS.text);
  });

  it('cuts only the answer, at a word with "…", and keeps the question and the link whole', () => {
    const long = { ...PARTS, text: 'word '.repeat(600).trim() };
    const out = fillLayout(DEFAULT_LAYOUT, long, 300);
    expect(out.length).toBeLessThanOrEqual(300);
    expect(out.startsWith(`${PARTS.title}\n\n`)).toBe(true);
    expect(out.endsWith(`…\n\n${PARTS.link}`)).toBe(true);
    expect(out).not.toMatch(/wor…/);
  });

  it('does not take a {text} typed in the question for the answer', () => {
    expect(fillLayout(DEFAULT_LAYOUT, { ...PARTS, title: 'What is {text}?' }, Infinity).startsWith('What is {text}?\n\n')).toBe(true);
  });

  it('cuts everything when the question alone is longer than the allowance', () => {
    expect(fillLayout(DEFAULT_LAYOUT, { ...PARTS, title: 'q '.repeat(200) }, 100).length).toBeLessThanOrEqual(100);
  });
});

describe('WhatsApp and email links', () => {
  it('sends WhatsApp to the team\'s number written with + and spaces, as its digits', () => {
    expect(waDigits('+91 98765 43210')).toBe('919876543210');
    expect(waDigits('+44 (7700) 900-123')).toBe('447700900123');
    expect(whatsappTo('+91 98765 43210', 'Hello there')).toBe('https://wa.me/919876543210?text=Hello%20there');
  });

  it('lets the person pick whom to send to when there is no number, or one that is not a phone number', () => {
    expect(whatsappTo('', 'Hi')).toBe('https://wa.me/?text=Hi');
    for (const bad of ['12345', '0098765432', 'call me']) expect(waDigits(bad), bad).toBe('');
  });

  it('cuts a long WhatsApp message to what every phone opens', () => {
    const href = whatsappTo('', 'word '.repeat(1000));
    expect(decodeURIComponent(href.slice('https://wa.me/?text='.length)).length).toBeLessThanOrEqual(1500);
  });

  it('opens the person\'s own mail app, to the team or to nobody yet, with spaces as %20', () => {
    expect(mailtoTo('team@example.test', 'From the chat: silk', 'Line one\nLine two'))
      .toBe('mailto:team@example.test?subject=From%20the%20chat%3A%20silk&body=Line%20one%0ALine%20two');
    expect(mailtoTo('', 'S', 'B')).toBe('mailto:?subject=S&body=B');
    expect(mailtoTo('not an address', 'S', 'B')).toBe('mailto:?subject=S&body=B');
  });

  it('cuts a long email body and subject with "…"', () => {
    const href = mailtoTo('', 's'.repeat(300), 'word '.repeat(1000));
    const body = decodeURIComponent(/body=(.*)$/.exec(href)?.[1] ?? '');
    const subject = decodeURIComponent(/subject=([^&]*)/.exec(href)?.[1] ?? '');
    expect(body.length).toBeLessThanOrEqual(MAIL_CHARS);
    expect(body.endsWith('…')).toBe(true);
    expect(subject.length).toBeLessThanOrEqual(120);
  });

  it('names the email by the question, or by the bot when there is none', () => {
    expect(subjectOf(' How is silk washed? ', 'Costume AI')).toBe('From the chat: How is silk washed?');
    expect(subjectOf('', 'Costume AI')).toBe('An answer from Costume AI');
  });
});

describe('the settings, as the corner reads them', () => {
  it('reads the config\'s share, and shares as the defaults do when there is none or it cannot be read', () => {
    expect(shareFrom(undefined)).toEqual(DEFAULT_SHARE);
    expect(shareFrom('nonsense')).toEqual(DEFAULT_SHARE);
    expect(shareFrom({ teamEmail: 'a@b.example', teamWhatsapp: '+447700900123', buttons: ['copy', 'fax', 'copy', 'email'], layout: 'no answer here', demoHref: '/demo' }))
      .toEqual({ teamEmail: 'a@b.example', teamWhatsapp: '+447700900123', buttons: ['copy', 'email'], layout: DEFAULT_LAYOUT, demoHref: '/demo' });
  });

  it('sends to the team through Customer care for a member here, else by email, else by WhatsApp, else not at all', () => {
    const with_ = (x: Partial<typeof DEFAULT_SHARE>) => ({ ...DEFAULT_SHARE, ...x });
    expect(teamWayOf(DEFAULT_SHARE, true)).toBe('care');
    expect(teamWayOf(DEFAULT_SHARE, false)).toBeNull();
    expect(teamWayOf(with_({ teamEmail: 'team@example.test', teamWhatsapp: '+447700900123' }), false)).toBe('mail');
    expect(teamWayOf(with_({ teamWhatsapp: '+447700900123' }), false)).toBe('whatsapp');
    expect(teamWayOf(with_({ teamEmail: 'team@example.test', buttons: ['copy'] }), true)).toBeNull();
  });
});

describe('the demo page', () => {
  it('shows YouTube in its privacy-enhanced player and Vimeo as a link card', () => {
    expect(videoOf('https://www.youtube.com/watch?v=abcdefghijk')).toEqual({ kind: 'youtube', embed: 'https://www.youtube-nocookie.com/embed/abcdefghijk' });
    expect(videoOf('https://youtu.be/abcdefghijk?t=10')).toEqual({ kind: 'youtube', embed: 'https://www.youtube-nocookie.com/embed/abcdefghijk' });
    expect(videoOf('https://vimeo.com/123456')).toEqual({ kind: 'link', href: 'https://vimeo.com/123456', site: 'Vimeo' });
    expect(videoOf('https://www.youtube.com/@channel')).toEqual({ kind: 'link', href: 'https://www.youtube.com/@channel', site: 'YouTube' });
    expect(videoOf('https://example.com/watch?v=abcdefghijk')).toBeNull();
    expect(videoOf('http://www.youtube.com/watch?v=abcdefghijk')).toBeNull();
  });

  it('groups menus by their first part, and says durations in words', () => {
    expect(menuGroup('Design Studio › Moodboards')).toBe('Design Studio');
    expect(menuGroup('')).toBe('');
    expect(durationWords('3:20')).toBe('3 min 20 s');
    expect(durationWords('1:02:03')).toBe('1 h 2 min 3 s');
    expect(durationWords('')).toBe('');
  });
});
