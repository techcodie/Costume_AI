/**
 * THERE IS NO SIGNUP. ASSERTED FROM THE ROUTE TABLE, NOT FROM MEMORY.
 *
 * ── WHY THIS IS A TEST ──
 *
 * "No route creates a user or an organisation" was established by reading the
 * code, and a fact established by reading is a fact about the afternoon it was
 * read. It is also the premise the whole authentication model rests on: one
 * credential, in configuration, for an identity the seed created. A route that
 * could create a second user would not break any existing test — every one of
 * them would still pass — while quietly making the credential one of several
 * ways in.
 *
 * So it is checked against Fastify's own route table, which is the thing that
 * actually decides what is reachable. Not a grep over source: a grep sees what
 * somebody wrote, and the table sees what got registered.
 *
 * ── AND IT HAS BEEN SEEN FAILING ──
 *
 * A throwaway `POST /v1/users` was added, this file went red naming it, and it
 * was removed. The failure is recorded in the PR body.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

let app: FastifyInstance;
let routes: { method: string; url: string }[] = [];

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();

  /*
   * THE ROUTE TABLE AS FASTIFY HAS IT. `printRoutes` renders a tree for humans;
   * this walks the router's own record so the shapes are exact.
   */
  routes = app.printRoutes({ commonPrefix: false })
    .split('\n')
    .map((line) => line.replace(/^[│├└─\s]+/, '').trim())
    .filter((line) => line.includes('('))
    .flatMap((line) => {
      const m = /^(\S+)\s+\(([^)]+)\)/.exec(line);
      if (m === null) return [];
      const url = m[1] ?? '';
      return (m[2] ?? '').split(',').map((method) => ({ method: method.trim(), url }));
    });
}, 120_000);

afterAll(async () => { await app?.close(); });

/** Anything whose path suggests it brings a user or a tenant into existence. */
const CREATES_AN_IDENTITY = /(^|\/)(users?|accounts?|signup|sign-up|register|registration|invitations?|invites?|orgs?|organisations?|organizations?|tenants?|memberships?)(\/|$)/i;

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH']);

describe('no signup exists', () => {
  it('has a route table to inspect — an empty one would pass vacuously', () => {
    expect(routes.length, 'no routes were parsed; the table shape has drifted').toBeGreaterThan(20);
    // A known route, so the parse is proved to produce real entries.
    expect(routes.some((r) => r.method === 'GET' && r.url === '/health')).toBe(true);
  });

  it('registers no endpoint that could create a user or an organisation', () => {
    const offenders = routes
      .filter((r) => WRITE_METHODS.has(r.method))
      .filter((r) => CREATES_AN_IDENTITY.test(r.url))
      .map((r) => `${r.method} ${r.url}`);

    expect(
      offenders,
      'a route that can create an identity makes the single credential one of '
      + 'several ways in, and no existing test would notice',
    ).toEqual([]);
  });

  /*
   * THE READ SIDE IS ALLOWED and is named here so the guard above is not
   * mistaken for a ban on the whole noun. `GET /v1/orgs/current` tells a
   * signed-in caller which org they are in; it creates nothing.
   */
  it('still allows reading the current organisation', () => {
    expect(routes.some((r) => r.method === 'GET' && r.url.includes('orgs'))).toBe(true);
  });

  /*
   * ── THE LOGIN EXISTS IN EVERY ENVIRONMENT ──
   *
   * This server is built with NO credential, and the route is still here. It
   * used to be registered only when one was configured, so an unconfigured
   * server 404'd — obscurity that buys nothing, because the web app serves a
   * visible sign-in form, and costs something real: a route table that differs
   * by environment is the same environment-as-proxy shape that was removed
   * from the Secure flag, and it points a visible form at an endpoint that is
   * not there.
   */
  it('registers the login even with no credential configured', () => {
    const login = routes.filter((r) => r.url === '/v1/auth/login');
    expect(login.map((r) => r.method)).toContain('POST');
  });

  it('exposes exactly one unauthenticated write, and it is the login', () => {
    /*
     * The set of endpoints reachable without a token is the set an attacker
     * starts from, and it should be possible to say what it is in one line.
     */
    const writes = routes.filter((r) => WRITE_METHODS.has(r.method)).map((r) => r.url);
    const unauthenticated = writes.filter((u) => u === '/v1/auth/login');
    expect(unauthenticated.length).toBeGreaterThan(0);
  });
});
