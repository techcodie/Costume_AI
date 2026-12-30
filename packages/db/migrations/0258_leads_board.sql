-- Sir's Leads page: a lead is a wish list or a real requirement, names one of his seven needs, and takes four photos.
ALTER TABLE "leads" ADD COLUMN "kind" text DEFAULT 'real' NOT NULL;--> statement-breakpoint
ALTER TABLE "public_leads" ADD COLUMN "kind" text DEFAULT 'real' NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_kind_valid" CHECK ("kind" IN ('wish','real'));--> statement-breakpoint
ALTER TABLE "public_leads" ADD CONSTRAINT "public_leads_kind_valid" CHECK ("kind" IN ('wish','real'));--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT "leads_category_valid";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_category_valid" CHECK ("category" IN ('Graphic designers','Surface designers','Stylists','Pattern makers','Video editors','Social media management','Illustrators','Tailors','Other','Embroidery artists','Fabric suppliers','Jewellery makers'));--> statement-breakpoint
ALTER TABLE "public_leads" DROP CONSTRAINT "public_leads_pictures_bounded";--> statement-breakpoint
ALTER TABLE "public_leads" ADD CONSTRAINT "public_leads_pictures_bounded" CHECK ("picture_keys" IS NOT NULL AND cardinality("picture_keys") <= 4);--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.publish_lead(p_lead uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE l leads; v_id uuid; v_kind text; v_keys text[];
BEGIN
  SELECT * INTO l FROM leads WHERE id = p_lead AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That lead is not your studio''s to publish.' USING ERRCODE = '42501'; END IF;
  SELECT house_type INTO v_kind FROM orgs WHERE id = l.org_id;
  SELECT coalesce(array_agg(k ORDER BY pos, pid), '{}'::text[]) INTO v_keys FROM (
    SELECT o.storage_key AS k, p.position AS pos, p.id AS pid FROM lead_pictures p
    JOIN org_files o ON o.id = p.file_id AND o.org_id = p.org_id
    WHERE p.lead_id = l.id ORDER BY p.position, p.id LIMIT 4) x;
  INSERT INTO public_leads (lead_id, poster_org_id, poster_name, title, category, budget_text, needed_by, place, brief, needs, deliverables, status,
      role, engagement, crew, duration_text, start_text, skills, whatsapp, poster_kind, picture_keys, kind)
  VALUES (l.id, l.org_id, app.org_display_name(l.org_id), l.title, l.category, l.budget_text, l.needed_by, l.place, l.brief, l.needs, l.deliverables, l.status,
      l.role, l.engagement, l.crew, l.duration_text, l.start_text, l.skills, l.whatsapp, v_kind, v_keys, l.kind)
  ON CONFLICT (lead_id) DO UPDATE SET title = excluded.title, category = excluded.category, budget_text = excluded.budget_text,
    needed_by = excluded.needed_by, place = excluded.place, brief = excluded.brief, needs = excluded.needs,
    deliverables = excluded.deliverables, status = excluded.status, poster_name = excluded.poster_name,
    role = excluded.role, engagement = excluded.engagement, crew = excluded.crew, duration_text = excluded.duration_text,
    start_text = excluded.start_text, skills = excluded.skills, whatsapp = excluded.whatsapp, poster_kind = excluded.poster_kind,
    picture_keys = excluded.picture_keys, kind = excluded.kind, updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
