/**
 * THE SWITCH TABLE, PURE — no database. The DB half (every pattern is a
 * registered route, and a switch that is off answers 503) is
 * feature-switches.test.ts.
 *
 * Pinned:
 *   - pictures from mood-board notes sit under AI pictures: the chain names
 *     the broader switch first, so it is the one a refusal names;
 *   - every route is under exactly one switch, and every switch is named;
 *   - the two picture routes no switch covered are now under AI pictures.
 */
import { describe, expect, it } from 'vitest';

import {
  FEATURE_KEYS, FEATURE_NAMES, FEATURE_PARENT, FEATURE_ROUTES, featureChain, featureEffective, featureForRoute, featuresForRoute,
} from '../src/admin/features.js';

describe('a switch under another', () => {
  it('pictures from mood-board notes need AI pictures on too, the broader switch first', () => {
    expect(FEATURE_PARENT.aiBoardImages).toBe('aiImages');
    expect(featureChain('aiBoardImages')).toEqual(['aiImages', 'aiBoardImages']);
    expect(featuresForRoute('POST', '/v1/moodboards/:id/generations')).toEqual(['aiImages', 'aiBoardImages']);
  });

  it('a switch with no parent is its own chain, and a route with no switch needs none', () => {
    for (const key of FEATURE_KEYS) if (FEATURE_PARENT[key] === undefined) expect(featureChain(key)).toEqual([key]);
    expect(featuresForRoute('GET', '/v1/projects/:id/moodboards')).toEqual([]);
    expect(featuresForRoute('GET', '/v1/moodboards/:id/generations/prompt')).toEqual([]);
  });

  it('effective: on only when it and every switch above it is on; a switch never stored is on', () => {
    expect(featureEffective('aiBoardImages', { aiImages: true, aiBoardImages: true })).toBe(true);
    expect(featureEffective('aiBoardImages', { aiImages: false, aiBoardImages: true })).toBe(false);
    expect(featureEffective('aiBoardImages', { aiImages: true, aiBoardImages: false })).toBe(false);
    expect(featureEffective('aiBoardImages', {})).toBe(true);
    expect(featureEffective('aiImages', { aiBoardImages: false })).toBe(true);
  });

  it('every parent is a switch, and no chain loops', () => {
    for (const key of FEATURE_KEYS) {
      const parent = FEATURE_PARENT[key];
      if (parent !== undefined) expect(FEATURE_KEYS).toContain(parent);
      const chain = featureChain(key);
      expect(new Set(chain).size).toBe(chain.length);
      expect(chain[chain.length - 1]).toBe(key);
    }
  });
});

describe('the table', () => {
  it('every route is under exactly one switch', () => {
    const seen = new Map<string, string[]>();
    for (const key of FEATURE_KEYS) {
      for (const [method, url] of FEATURE_ROUTES[key]) {
        const at = `${method} ${url}`;
        seen.set(at, [...(seen.get(at) ?? []), key]);
      }
    }
    const twice = [...seen].filter(([, keys]) => keys.length > 1).map(([at, keys]) => `${at}: ${keys.join(', ')}`);
    expect(twice).toEqual([]);
    for (const [at, keys] of seen) expect(featureForRoute(...(at.split(' ') as [string, string]))).toBe(keys[0]);
  });

  it('every switch has routes and a name a person reads', () => {
    expect(FEATURE_KEYS).toHaveLength(9);
    for (const key of FEATURE_KEYS) {
      expect(FEATURE_ROUTES[key].length, key).toBeGreaterThan(0);
      expect(FEATURE_NAMES[key].trim().length, key).toBeGreaterThan(0);
    }
  });

  it('every route that draws a picture is under AI pictures, directly or through its chain', () => {
    const drawing: [string, string][] = [
      ['POST', '/v1/image-briefs/:id/generate'],
      ['POST', '/v1/look-studio/prompts/:id/generate'],
      ['POST', '/v1/design-requests/:id/generate'],
      ['POST', '/v1/moodboards/:id/images/:imageId/edits'],
      ['POST', '/v1/scripts/:id/images'],
      ['POST', '/v1/reference-boards/:id/generations'],
      ['POST', '/v1/characters/:id/hairstyles/generate'],
      ['POST', '/v1/moodboards/:id/generations'],
    ];
    for (const [method, url] of drawing) expect(featuresForRoute(method, url), `${method} ${url}`).toContain('aiImages');
  });
});
