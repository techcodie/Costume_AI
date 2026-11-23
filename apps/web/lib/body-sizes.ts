/**
 * THE SIZES UNDER A BODY VIEW, read once on the server (Update 5, Prompt 14e).
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * The production's size charts — generic specifications, tagged to nobody,
 * with more than one size — each give a size match; the character's own
 * specifications that carry a garment each give a fit check. A list that
 * cannot be read is returned as unreadable, never as "no charts".
 */
import type { MeasurementSpecificationDetail, Session } from './api';
import type { BodyNumbers } from './body-figure';
import { fitCheck, sizeMatch, type FitCheckRow, type SizeMatchRow } from './fit-check';
import { apiFetch } from './proxy';

interface SpecSummary { id: string; name: string; characterId: string | null; sizeLabels: string[] }

export interface ChartMatch { id: string; name: string; rows: SizeMatchRow[] }
export interface SpecFit { id: string; name: string; rows: FitCheckRow[]; unmeasured: { pomId: string; label: string }[] }
export type BodySizes = { state: 'ready'; charts: ChartMatch[]; fits: SpecFit[] } | { state: 'unreadable' };

/** Whether a specification describes a garment: garment rows, or its own garment type. */
export function hasGarment(spec: Pick<MeasurementSpecificationDetail, 'garments' | 'garmentType'>): boolean {
  return spec.garments.length > 0 || spec.garmentType !== null;
}

export async function loadBodySizes(
  session: Session, projectId: string, characterId: string, person: BodyNumbers,
): Promise<BodySizes> {
  try {
    const list = await apiFetch<{ specifications: SpecSummary[] }>(session, `/v1/projects/${projectId}/measurement-specifications`);
    if (!list.ok) return { state: 'unreadable' };
    const charts = list.body.specifications.filter((s) => s.characterId === null && s.sizeLabels.length > 1);
    const mine = list.body.specifications.filter((s) => s.characterId === characterId);
    const read = async (s: SpecSummary): Promise<MeasurementSpecificationDetail | null> => {
      const r = await apiFetch<MeasurementSpecificationDetail>(session, `/v1/measurement-specifications/${s.id}?projectId=${projectId}`);
      return r.ok ? r.body : null;
    };
    const [chartDetails, mineDetails] = await Promise.all([Promise.all(charts.map(read)), Promise.all(mine.map(read))]);
    if (chartDetails.some((d) => d === null) || mineDetails.some((d) => d === null)) return { state: 'unreadable' };
    return {
      state: 'ready',
      charts: chartDetails.flatMap((d) => (d === null ? [] : [{ id: d.id, name: d.name, rows: sizeMatch(d, person) }]))
        .filter((c) => c.rows.length > 0),
      fits: mineDetails.flatMap((d) => (d === null || !hasGarment(d) ? [] : [{ id: d.id, name: d.name, ...fitCheck(d, person) }]))
        .filter((f) => f.rows.length > 0 || f.unmeasured.length > 0),
    };
  } catch {
    return { state: 'unreadable' };
  }
}
