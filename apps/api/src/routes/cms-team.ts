/**
 * SIR'S 14 DECEMBER TEAM MANAGEMENT (Overview → Team management; 0209).
 *
 *   GET  /v1/admin/cms/team    every admin and waiting invitation, with their details, and the sections there are
 *   POST /v1/admin/cms/team    {email, name, team, profile} → saved | invited | granted, and one email when it invites
 *
 * Both are the super admin's alone (app.require_super_admin). A team member's sections are enforced for every
 * /v1/admin route by app.cms_route_gate, which app.ts calls before the route runs.
 *
 * The details are checked here first, with sir's sentences (his tmSave), so a mistake comes back as one plain
 * sentence rather than a constraint's name; the database checks each again.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import type { Membership } from '../org-context.js';
import { cms, cmsJson, isReply, str } from './cms.js';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MOBILE = /^[6-9]\d{9}$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const STAYS = ['Own home', 'Rented home', 'With family', 'PG or hostel', 'Company accommodation'] as const;
export const MODES = ['Office', 'Hybrid', 'Remote'] as const;
export const PAYDAYS = ['1st', '5th', '7th', 'Last working day'] as const;
export const KYC = ['pending', 'verified', 'rejected'] as const;

const obj = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : {});
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const digits = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s/g, '') : '');
const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const oneOf = <T extends string>(v: unknown, all: readonly T[]): v is T => typeof v === 'string' && (all as readonly string[]).includes(v);

/** Sir's tmSave, sentence for sentence where his checks apply: the first thing wrong, or the details to save. */
export function readProfile(b: Record<string, unknown>): { error: string } | { profile: Record<string, unknown> } {
  const p = obj(b['profile']);
  if (text(b['name']) === '') return { error: 'Add the full name' };
  if (text(p['roleTitle']) === '' || text(p['roleTitle']).length > 80) return { error: 'Add what they do' };
  if (!EMAIL.test(text(b['email']))) return { error: 'Enter a valid work email' };
  const mobile = digits(p['mobile']);
  if (mobile !== '' && !MOBILE.test(mobile)) return { error: 'Enter a 10 digit Indian mobile number' };
  const aadhaar = digits(p['aadhaar']);
  if (aadhaar !== '' && !/^\d{12}$/.test(aadhaar)) return { error: 'Aadhaar number must be 12 digits' };
  const pan = text(p['pan']).toUpperCase();
  if (pan !== '' && !PAN.test(pan)) return { error: 'PAN looks like ABCDE1234F' };
  const pin = digits(p['pin']);
  if (pin !== '' && !/^[1-9]\d{5}$/.test(pin)) return { error: 'Pincode must be 6 digits' };
  for (const k of ['altPhone', 'emergencyPhone'] as const) {
    const n = digits(p[k]);
    if (n !== '' && !MOBILE.test(n)) return { error: k === 'altPhone' ? 'The alternate number needs 10 digits' : 'The emergency contact number needs 10 digits' };
  }
  const sections = listOf(p['sections']);
  if (sections.length === 0) return { error: 'Pick at least one section they can open' };
  const days = listOf(p['days']);
  if (days.length === 0 || !days.every((d) => oneOf(d, DAYS))) return { error: 'Pick their working days' };
  const from = text(p['from']);
  const to = text(p['to']);
  if (!TIME.test(from) || !TIME.test(to) || to <= from) return { error: 'Working hours end after they start' };
  const salary = p['salary'];
  if (typeof salary !== 'number' || !Number.isFinite(salary) || salary < 0 || salary > 1_000_000 || Math.round(salary * 100) !== salary * 100) {
    return { error: 'The salary is rupees a month, from 0 to 10,00,000' };
  }
  const kyc = p['kyc'];
  if (!oneOf(kyc, KYC)) return { error: 'Pick the KYC status' };
  if (kyc === 'verified' && (pan === '' || (aadhaar === '' && p['aadhaarKept'] !== true))) return { error: 'Add the PAN and the Aadhaar number before marking KYC verified' };
  if (!oneOf(p['mode'], MODES)) return { error: 'Pick the work mode' };
  if (!oneOf(p['payday'], PAYDAYS)) return { error: 'Pick the pay day' };
  const stay = p['stay'];
  if (stay !== null && stay !== undefined && stay !== '' && !oneOf(stay, STAYS)) return { error: 'Pick where they stay' };
  for (const [k, max] of [['line1', 200], ['line2', 200], ['city', 80], ['state', 80], ['emergencyName', 120], ['brk', 40], ['place', 80]] as const) {
    if (text(p[k]).length > max) return { error: 'One of the address or timing lines is too long' };
  }
  return {
    profile: {
      roleTitle: text(p['roleTitle']), mobile, sections, kyc, pan, aadhaar, line1: text(p['line1']), line2: text(p['line2']), city: text(p['city']),
      state: text(p['state']), pin, stay: typeof stay === 'string' ? stay : '', altPhone: digits(p['altPhone']), emergencyName: text(p['emergencyName']),
      emergencyPhone: digits(p['emergencyPhone']), days, from, to, brk: text(p['brk']), mode: p['mode'], place: text(p['place']), salary, payday: p['payday'],
    },
  };
}

export function registerCmsTeam(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: { publicUrl: string }): void {
  app.get('/v1/admin/cms/team', orgRoute(async ({ tx, request, reply }) => cmsJson(tx, request, reply, (sp) => sp`select app.cms_team() as v`)));

  app.post('/v1/admin/cms/team', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = obj(request.body);
    const read = readProfile(b);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const email = text(b['email']).toLowerCase();
    const name = str(b['name'], 120);
    const done = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: 'saved' | 'invited' | 'granted' }[]>`
        select app.cms_team_save(${email}, ${name}, ${b['team'] === true}, ${sp.json(read.profile as Record<string, string>)}) as v`;
      return row?.v ?? 'saved';
    });
    if (isReply(done)) return done;
    if (done === 'saved') return { result: done };
    const mailId = await enqueueMail(tx, membership as Membership, {
      to: email, kind: 'invite',
      ...layout(done === 'granted'
        ? { subject: 'You are on the CostumeAI admin team', heading: 'You are on the admin team',
            paragraphs: ['You can now open the admin panel, with the sections the super admin picked for you.'],
            button: { label: 'Open the admin panel', href: `${options.publicUrl}/admin` } }
        : { subject: 'You are invited to the CostumeAI admin team', heading: 'You are invited to the admin team',
            paragraphs: ['Create your account with this email address and you join the admin team, with the sections the super admin picked for you.'],
            button: { label: 'Create your account', href: `${options.publicUrl}/sign-up` } }),
    });
    return reply.code(201).send({ result: done, mailId });
  }));
}
