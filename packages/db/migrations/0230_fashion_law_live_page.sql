-- ════════════════════════════════════════════════════════════════════════════
-- 0230 · THE FASHION LAW LIBRARY'S PAGE IN SITE ▸ MENUS AND PAGES, so Live
-- editing can open it.
--
-- Live editing opens a designed page from its row in cms_pages: the row's
-- address is the designed page's key (apps/web/lib/site-words.ts
-- DESIGNED_PAGES), and the words typed there are kept in site_words (0228)
-- under that key. Sir's Fashion Law Library (16 December 2026) is drawn at
-- /fashion-law in his design, so it gets the row 0169 gave every other
-- designed page: a draft, his search title, and the starter sections Live
-- editing never shows for a designed page.
--
-- An admin may already have made a page at that address; then that row is
-- the one Live editing opens, and nothing is added.
-- ════════════════════════════════════════════════════════════════════════════

INSERT INTO "cms_pages" ("title", "slug", "seo", "status", "blocks")
VALUES ('Fashion law library', 'fashion-law', 'Fashion law library | CostumeAI Studio', 'draft', app.cms_default_blocks('Fashion law library'))
ON CONFLICT ("slug") DO NOTHING;
