/**
 * THE SCRIPTS TAB'S SHELF — Update 5, Prompt 13c (preview36 `openScripts`).
 *
 *   GET /v1/script-shelf    every production, each with its scripts:
 *                           {id, filename, sourceFormat, mime, pageCount, sceneCount, status, uploadedAt}
 *
 * One row per production, as the HTML's side pane draws it, including a
 * production with no script yet (it offers Upload). Unpaged: the pane lists
 * every production, and a pane that stopped at a page would drop one without
 * saying so (C.4 (1)). Scripts newest first within their production.
 *
 * Every figure is the parser's: the page and scene counts it wrote when it
 * read the file. Nothing here parses or counts anything.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';

export function registerScriptShelf(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/script-shelf', orgRoute(async ({ tx }) => {
    // No org predicate: the policy scopes every table here (GET /v1/projects says why).
    const productions = await tx<{ id: string; title: string; type_label: string | null }[]>`
      select p.id, p.title, ct.label as type_label
      from projects p left join content_types ct on ct.key = p.content_type
      where p.archived_at is null -- Prompt 16: an archived production is in no list but "Archived"
      order by p.created_at asc, p.id asc`;
    const scripts = await tx<{
      id: string; project_id: string; filename: string | null; source_format: string; mime: string | null; page_count: number | null;
      scene_count: number | null; status: string; created_at: Date;
    }[]>`
      select id, project_id, filename, source_format, mime, page_count, scene_count, status, created_at
      from scripts order by created_at desc, id desc`;
    const byProject = new Map<string, (typeof scripts)[number][]>();
    for (const s of scripts) byProject.set(s.project_id, [...(byProject.get(s.project_id) ?? []), s]);
    return {
      productions: productions.map((p) => ({
        id: p.id,
        title: p.title,
        typeLabel: p.type_label,
        scripts: (byProject.get(p.id) ?? []).map((s) => ({
          id: s.id,
          filename: s.filename,
          sourceFormat: s.source_format,
          mime: s.mime, // the Word type for a .docx read as text, as GET /v1/scripts/:id sends it
          pageCount: s.page_count,
          sceneCount: s.scene_count,
          status: s.status,
          uploadedAt: new Date(s.created_at).toISOString(),
        })),
      })),
    };
  }));
}
