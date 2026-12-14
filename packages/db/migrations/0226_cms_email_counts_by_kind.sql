-- ════════════════════════════════════════════════════════════════════════════
-- 0226 · THE FIGURES BESIDE SIR'S EMAIL MARKETING SUB-LIST.
--
-- His sidebar (14 December file, side() and mkxN) opens Email marketing into
-- Newsletters, Promotional offers and Welcome emails, and Welcome emails into
-- People joining, People subscribing and Not subscribing, each with the count
-- of email campaigns of that kind. This is 0215's cms_counts_marketing, the
-- same four figures, plus those six:
--
--   mkemail.newsletter, mkemail.promo, mkemail.welcome,
--   mkemail.welcome:joining, mkemail.welcome:subscribing, mkemail.welcome:non
--
-- app.cms_counts() keeps a key for a team member when the part before the dot
-- is one of their sections, so these follow Email marketing's own access.
-- Nothing is stored; the function only reads.
-- ════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION app.cms_counts_marketing() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms(NULL);
  RETURN jsonb_build_object(
    'mkemail', (SELECT count(*) FROM marketing_campaigns WHERE channel = 'email'),
    'mkemail.newsletter', (SELECT count(*) FROM marketing_campaigns WHERE channel = 'email' AND type = 'newsletter'),
    'mkemail.promo', (SELECT count(*) FROM marketing_campaigns WHERE channel = 'email' AND type = 'promo'),
    'mkemail.welcome', (SELECT count(*) FROM marketing_campaigns WHERE channel = 'email' AND type = 'welcome'),
    'mkemail.welcome:joining', (SELECT count(*) FROM marketing_campaigns WHERE channel = 'email' AND type = 'welcome' AND welcome_for = 'joining'),
    'mkemail.welcome:subscribing', (SELECT count(*) FROM marketing_campaigns WHERE channel = 'email' AND type = 'welcome' AND welcome_for = 'subscribing'),
    'mkemail.welcome:non', (SELECT count(*) FROM marketing_campaigns WHERE channel = 'email' AND type = 'welcome' AND welcome_for = 'non'),
    'mkwa', (SELECT count(*) FROM marketing_campaigns WHERE channel = 'whatsapp'),
    'mkaud', (SELECT count(*) FROM marketing_lists) + (SELECT count(*) FROM marketing_audiences),
    'mktpl', (SELECT count(*) FROM marketing_templates));
END;
$$;
