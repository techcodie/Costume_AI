/**
 * SIGNING IN BEFORE A TOUR — never filmed.
 *
 * The same sequence apps/web/tests/sign-in.spec.ts drives: choose a role card
 * once the form has hydrated, then the email and the password. Kept here as
 * data so promo-testids.test.ts checks every test id still exists in the app.
 *
 * The credentials are read from PROMO_EMAIL and PROMO_PASSWORD by name and
 * are never printed. A dedicated promo account is the point: a tour adds a
 * sample script, book and board to whoever is signed in.
 */
import { testId, withAttrs, type ElementTarget } from './tour';

/** The role card the promo account signs in through. The account itself decides where it lands. */
export const PROMO_ROLE = 'designer';

export const SIGN_IN = {
  path: (next: string): string => `/sign-in?next=${encodeURIComponent(next)}`,
  /** The role cards, once React has hydrated them: a click before that does nothing. */
  rolesReady: testId('account-form', { attr: { 'data-state': 'roles', 'data-hydrated': 'true' } }),
  role: (key: string): ElementTarget => testId('account-role', { attr: { 'data-role': key } }),
  form: testId('sign-in'),
  email: testId('sign-in-email'),
  password: testId('sign-in-password'),
  submit: testId('sign-in-submit'),
  error: testId('sign-in-error'),
  /** Present only while signed out. */
  noSession: testId('no-session'),
} as const;

/** A page is ready when the route's skeleton has gone and its main region has hydrated (tests/fixtures.ts pageReady). */
export const PAGE_READY = {
  loading: testId('page-loading'),
  hydrated: withAttrs({ 'data-page-hydrated': 'true' }),
} as const;

/** Every test id the recorder itself relies on, for the drift test. */
export const RECORDER_TEST_IDS: readonly string[] = [
  'account-form', 'account-role', 'sign-in', 'sign-in-email', 'sign-in-password', 'sign-in-submit',
  'sign-in-error', 'no-session', 'page-loading',
];
