/**
 * ONE PAGE, ONE NAME AT ITS TOP (lib/page-names.ts): the comparison the breadcrumb and tests/page-tops.spec.ts both
 * use. The spellings below are the ones measured on the live site's tops on 20 December 2026, not invented ones —
 * a normaliser tested only on the cases its author thought of passes on exactly those.
 */
import { describe, expect, it } from 'vitest';

import { nameKey, nameWords, repeatedNames, sameName, segments, type PageTop } from '../lib/page-names';

describe('nameKey: the spellings one page is given', () => {
  it('reads the mood boards five ways as one name', () => {
    const keys = ['Mood board', 'Moodboards', 'Moodboard Studio', 'MOOD BOARD', 'mood-boards'].map(nameKey);
    expect(new Set(keys)).toEqual(new Set(['moodboard']));
  });

  it('folds case, closes spaces and drops a trailing studio, workspace or library', () => {
    expect(nameKey('Costume Workspace')).toBe(nameKey('Costume workspace'));
    expect(nameKey('Costume Workspace')).toBe('costume');
    expect(nameKey('Reports Library')).toBe(nameKey('Reports'));
    expect(nameKey('Students Workspace')).toBe('student');
  });

  it('keeps a suffix word that is the whole name', () => {
    expect(nameKey('Studio')).toBe('studio');
    expect(nameKey('Library')).toBe('library');
    expect(nameKey('My Library')).toBe('my');
  });

  it('reads "&" and "+" as "and", and leaves counts out', () => {
    expect(nameKey('Sizes & Measurements')).toBe(nameKey('Sizes and measurements'));
    expect(nameKey('Characters 31')).toBe(nameKey('Characters'));
    expect(nameKey('Costumes 28')).toBe('costume');
    expect(nameKey('0/21 sizes')).toBe('size');
  });

  it('puts each word in the singular without mangling the words that end in s', () => {
    expect(nameWords('Categories')).toEqual(['category']);
    expect(nameWords('Accessories')).toEqual(['accessory']);
    expect(nameWords('Dresses')).toEqual(['dress']);
    expect(nameWords('Status')).toEqual(['status']);
    expect(nameWords('Analysis')).toEqual(['analysis']);
    expect(nameWords('Bus')).toEqual(['bus']);
  });

  it('drops accents and apostrophes', () => {
    expect(nameKey('Café')).toBe(nameKey('Cafe'));
    expect(nameKey('Character’s scripts')).toBe(nameKey("Character's scripts"));
  });

  it('gives no key to a text that names nothing', () => {
    expect(nameKey('31')).toBe('');
    expect(nameKey('✕')).toBe('');
    expect(nameKey('')).toBe('');
  });
});

describe('sameName', () => {
  it('holds for the measured repeats', () => {
    expect(sameName('Mood board', 'Moodboards')).toBe(true);
    expect(sameName('Moodboards', 'Moodboard Studio')).toBe(true);
    expect(sameName('Boards', 'Boards')).toBe(true);
    expect(sameName('Costume Workspace', 'Costume workspace')).toBe(true);
    // A heading carrying a chip after the name: two or more words of one name start the other.
    expect(sameName('Sizes & Measurements', 'Sizes & Measurements Production library')).toBe(true);
  });

  it('does not hold for different pages that share a word', () => {
    expect(sameName('Design Studio', 'Design Requests')).toBe(false);
    expect(sameName('Scene Studio', 'Scene Research')).toBe(false);
    expect(sameName('Content Studio', 'Content types')).toBe(false);
    expect(sameName('Budgeting', 'Budget plan')).toBe(false);
    expect(sameName('Boards', 'Moodboards')).toBe(false);
  });

  it('drops a trailing studio, workspace or library from one side, never from both', () => {
    // Measured on the fixed pages: the Image workspace's first section is its Image library, a part of it, not its name.
    expect(sameName('Image workspace', 'Image library')).toBe(false);
    expect(sameName('Costume Studio', 'Costume workspace')).toBe(false);
    // One side's suffix dropped makes the other whole: still one name.
    expect(sameName('Patterns', 'Patterns library 0')).toBe(true);
    expect(sameName('Design Studio library', 'Design Studio')).toBe(true);
    expect(sameName('Reports', 'Reports Library')).toBe(true);
  });

  it('does not take one word starting a longer name as the name again', () => {
    expect(sameName('Characters', 'Characters with no costume')).toBe(false);
    expect(sameName('Costume', 'Costume flow')).toBe(false);
  });

  it('is never true of a text with no name', () => {
    expect(sameName('31', '31')).toBe(false);
    expect(sameName('', '')).toBe(false);
  });
});

describe('segments', () => {
  it('splits a head line on its separators and leaves out what names nothing', () => {
    expect(segments('Budgeting · My first production')).toEqual(['Budgeting', 'My first production']);
    expect(segments('Characters › Cast & Mood')).toEqual(['Characters', 'Cast & Mood']);
    expect(segments('Moodboards')).toEqual(['Moodboards']);
    expect(segments('Projects · 31')).toEqual(['Projects']);
  });
});

describe('repeatedNames', () => {
  /* The live mood boards page, read 20 December 2026 at 1440×900. */
  const MOODBOARDS_LIVE: PageTop = {
    crumbs: ['Mood board'],
    title: 'Moodboards',
    heading: 'Moodboard Studio',
    tabRows: [
      { tabs: ['Boards', 'Design requests'], selected: 'Boards' },
      { tabs: ['Boards', 'Pinterest', 'Stock photos'], selected: 'Boards' },
    ],
  };

  it('finds the mood boards repeats as measured on the live site', () => {
    expect(repeatedNames(MOODBOARDS_LIVE)).toEqual([
      { name: 'Mood board', where: ['crumb 1', 'title', 'heading'] },
      { name: 'Boards', where: ['tabs 1 (selected)', 'tabs 2 (selected)'] },
    ]);
  });

  it('finds the costume page repeat between its crumb and its title', () => {
    expect(repeatedNames({
      crumbs: ['Scene Studio', 'Costume Workspace'],
      title: 'Costume Workspace',
      heading: null,
      tabRows: [{ tabs: ['Contact sheet', 'Character scripts', 'Costume flow', 'Costume workspace'], selected: 'Costume workspace' }],
    })).toEqual([{ name: 'Costume Workspace', where: ['crumb 2', 'title'] }]);
  });

  it('is empty for a top that says each name once', () => {
    expect(repeatedNames({
      crumbs: [],
      title: 'Moodboards',
      heading: null,
      tabRows: [{ tabs: ['Boards', 'Pinterest', 'Stock photos', 'Design requests'], selected: 'Boards' }],
    })).toEqual([]);
  });

  it('does not count the selected tab of a row of several tabs against the title', () => {
    expect(repeatedNames({
      crumbs: ['Scene Studio'],
      title: 'Costume Workspace',
      heading: null,
      tabRows: [{ tabs: ['Contact sheet', 'Costume workspace'], selected: 'Costume workspace' }],
    })).toEqual([]);
  });

  it('counts a row with one tab: there is nothing to choose, so it only says the name again', () => {
    expect(repeatedNames({
      crumbs: [], title: 'Moodboards', heading: null, tabRows: [{ tabs: ['Moodboards'], selected: 'Moodboards' }],
    })).toEqual([{ name: 'Moodboards', where: ['title', 'tabs 1'] }]);
  });

  it('counts a heading that repeats the title with a chip after it', () => {
    expect(repeatedNames({
      crumbs: [], title: 'Sizes & Measurements', heading: 'Sizes & Measurements Production library', tabRows: [],
    })).toEqual([{ name: 'Sizes & Measurements', where: ['title', 'heading'] }]);
  });

  it('reads each part of a head line, so a crumb repeating one part is caught', () => {
    expect(repeatedNames({
      crumbs: ['Budgeting', 'Budget plan'], title: 'Budgeting · My first production', heading: null, tabRows: [],
    })).toEqual([{ name: 'Budgeting', where: ['crumb 1', 'title'] }]);
  });

  it('does not let one place repeat itself', () => {
    expect(repeatedNames({ crumbs: [], title: 'Notes · notes', heading: null, tabRows: [] })).toEqual([]);
  });

  it('reports each name once however many places say it', () => {
    const found = repeatedNames({
      crumbs: ['Moodboards'], title: 'Moodboards', heading: 'Moodboard Studio', tabRows: [{ tabs: ['Mood board'], selected: null }],
    });
    expect(found).toEqual([{ name: 'Moodboards', where: ['crumb 1', 'title', 'heading', 'tabs 1'] }]);
  });
});
