-- ════════════════════════════════════════════════════════════════════════════
-- 0225 · THE ROUTES BEHIND SIR'S 14 DECEMBER SITE AND MARKETING PAGES, for a
-- team member (0209's Team management).
--
-- 0209 lists, per section, the admin routes its page calls; a team member is
-- let through only to those (app.cms_route_gate), and the list fails closed.
-- The Site and Marketing pages were built beside it (0215-0218), so these are
-- the routes their pages call that 0209 could not name yet:
--
--   cpages     Content pages: its list and actions, the page designer it
--              opens a page in (and previews with), and that designer's
--              picture upload
--   menus      Menus and pages opens a page in the same designer
--   live       Live editing, its sitemap and its saves
--   pcards     Profile cards' section pictures
--   mkwa       a WhatsApp campaign's picture
--   mkdesign   the Email designer's pictures
--
-- Each write behind these routes still passes the database's own checks and
-- its audit row; this only says which pages a team member may reach.
-- ════════════════════════════════════════════════════════════════════════════

INSERT INTO "cms_section_routes" ("section", "route") VALUES
  ('cpages', 'cms/content-pages'), ('cpages', 'cms/page-designer'), ('cpages', 'cms/images'),
  ('menus', 'cms/page-designer'),
  ('live', 'cms/live'),
  ('pcards', 'cms/images'),
  ('mkwa', 'cms/images'),
  ('mkdesign', 'cms/images');
