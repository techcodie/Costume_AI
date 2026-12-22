/**
 * THE DEMO STUDIOS' SAMPLE FITTING — what `seed-sample-fitting.mts` writes,
 * kept apart from the database code so a unit test can read it
 * (apps/web/unit/stand-in-visible.test.ts holds that these numbers pick a
 * stand-in by measurement).
 */
import { createHash } from 'node:crypto';

/**
 * The specification. Its name says it is a sample; the studio it is written to
 * is itself marked as sample data, and shows so in its header. There is no
 * note column on a specification, and its Location field is not one.
 */
export const SAMPLE_FITTING = {
  name: 'Sample fitting',
  sizeLabel: 'Sample',
  bodyKind: 'woman',
  /* Chest, waist, hip and shoulder width, in centimetres: a full bust and hip
     over a narrow waist, so the closest stand-in is not the default one. */
  poms: [
    { name: 'Chest', code: 'chest', region: 'chest', type: 'circumference', cm: 98 },
    { name: 'Waist', code: 'waist', region: 'waist', type: 'circumference', cm: 72 },
    { name: 'Hip', code: 'hip', region: 'hip', type: 'circumference', cm: 104 },
    { name: 'Shoulder width', code: 'shoulder_width', region: 'shoulder', type: 'point_to_point', cm: 38 },
  ],
} as const;

/** A stable id per studio: the same studio always gets the same specification. */
export function sampleFittingId(orgId: string): string {
  const h = createHash('sha256').update(`sample-fitting:${orgId}`).digest('hex');
  const variant = (8 + (Number.parseInt(h.slice(16, 17), 16) % 4)).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
