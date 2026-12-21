-- THE NO-BREAK SWEEP'S BIG DATA: one organisation's rows, copied until each list is long and each name is awkward.
--
-- Defines pg_temp.qa_big_data(org, target). Nothing runs until it is called, and it lives only as long as the
-- session that defined it. Two ways to use it (docs/qa-no-break-sweep.md):
--
--   from the sweep:  apps/web/tests/big-data-seed.ts runs this file, then calls the function, on one connection.
--   by hand:         psql "$DB" -v ON_ERROR_STOP=1 -f scripts/qa/big-data.sql \
--                         -c "select * from pg_temp.qa_big_data('<org uuid>')"
--
-- WHAT IT DOES. For every table in `public` with an org_id, it copies THAT organisation's rows (never another's),
-- aiming at about `target` rows a table: 2 to 15 copies of each row. A free-text column (a name, a note, a body…)
-- gets a suffix from a ladder, longest first: about 1,900 characters of prose, then a 304-, 120- and 60-character
-- word with no break in it, then Devanagari, emoji, and markup that must stay text. When a column's CHECK refuses
-- one rung the copy tries the next, and last of all a bare " #n". A slug, handle or normalized name gets the copy's
-- number, so its unique key admits it. A copy a table still refuses (a unique key on a column that is not text, a
-- foreign key, a trigger) is COUNTED and returned, never forced. Run it once per organisation: a second run doubles.
--
-- COLUMNS ENDING IN _key, by what they hold:
--   - a stored object's address (storage_key, cover_storage_key, front_image_key, tryon_photo_key, portrait_key…):
--     NULL in the copy when the column allows it, so no two rows share one stored file; when it is required, the
--     table is left alone;
--   - an integer order (order_key): the original's plus the copy's number, so each copy sorts after its original;
--   - anything else (scene_key, change_key, costume_key, target_costume_key, term_key…): copied unchanged. It names
--     something that already exists, and a second row pointing at an existing scene is not a minted key (the
--     standing rule is never to MINT one). Where a unique key refuses the copy, the refusal is counted.
--
-- WHAT IT LEAVES ALONE, each with its reason in the row it returns:
--   - accounts, sessions, memberships and the organisation itself (copies would be people nobody created);
--   - scripts, scenes, analyses and the operation log (the parser's output is the product; copying it fakes it);
--   - any table with a column named fingerprint or is_current — the parse's derived identity;
--   - a table whose stored object's address is required, or whose order is a text position no copy can be given
--     without minting one;
--   - logs, ledgers, usage, audit and tokens.
--
-- GUARDED. It refuses on any database but the e2e suite's (costume_web_e2e) or a QA copy (costume_qa*), and on an
-- organisation that does not exist. Every word it writes is invented.

CREATE OR REPLACE FUNCTION pg_temp.qa_big_data(big_org uuid, target int DEFAULT 120)
RETURNS TABLE (t_name text, t_before int, t_added int, t_refused int, t_note text)
LANGUAGE plpgsql AS $big$
DECLARE
  t record;
  col record;
  pk text[];
  pk_minted boolean;
  cols text[];
  sel text[];
  has_text boolean;
  copies int;
  before_n int;
  added_n int;
  refused_n int;
  got int;
  template text;
  rung int;
  done boolean;
  row_refused boolean;
  rid record;
  n int;
  free_text constant text := '(^|_)(name|title|label|caption|notes?|description|body|text|summary|comments?|message|content|bio|about|address|headline|subtitle|tagline|remarks|details?|question|answer|reason|brief|instructions?|idea|logline|synopsis|quote|purpose|feedback|review|lede|intro|heading|blurb|story|concept|novelty|request|reply|subject)$';
  -- A size label must stay one of the row's own size_labels (0055's measurement_specifications_base_in_sizes), so it
  -- is copied as it is: a suffixed one was refused on every copy, and the measurements witness page saw no big data.
  not_text constant text := '(_key|_id|email|url|href|sha|hash|path|mime|status|kind|type|role|state|lang|code|currency|unit|source|size_label)';
  -- Text a copy must keep distinct, or a unique key refuses it: the copy's number, digits only, which every shape
  -- these columns are held to admits (a lower-case slug, an upper-case character name, a handle).
  distinct_text constant text := '^(slug|handle|normalized)$';
  -- A stored object's address. A copy must not share the file: NULL where allowed, else the table is left alone.
  stored_key_re constant text := '(^|_)(storage|image|photo|portrait)_key$';
  -- An order held in the row. An integer one is moved past its original; a text position cannot be made up.
  order_key_re constant text := '(^|_)(order|position)_key$';
  blocker text;
  skip_tables constant text[] := ARRAY[
    'memberships', 'sessions', 'users', 'orgs', 'invitations', 'org_invites', 'org_closures',
    'scripts', 'scenes', 'script_versions', 'scene_analyses', 'operations', 'scene_operations',
    'usage_events', 'audit_log', 'org_exports', 'api_keys', 'password_resets', 'email_tokens'];
  word constant text := repeat('Extraordinarilylongunbrokencostumeword', 8);
  ladder constant text[] := ARRAY[
    repeat('A long note about fabric, fit and continuity across many shooting days, invented for this check. ', 19),
    word,
    left(word, 120),
    left(word, 60),
    repeat('वेशभूषा डिज़ाइन का लंबा परीक्षण पाठ ', 6),
    '🎬👗✂️🧵🪡 sample',
    '<img src=x onerror="window.__xss=1"> <script>window.__xss=2</script> & "quotes" ''single'' </div>'];
BEGIN
  IF current_database() <> 'costume_web_e2e' AND current_database() NOT LIKE 'costume\_qa%' THEN
    RAISE EXCEPTION 'REFUSING: "%" is neither the e2e database (costume_web_e2e) nor a QA copy (costume_qa*)', current_database();
  END IF;
  IF big_org IS NULL THEN
    RAISE EXCEPTION 'REFUSING: no organisation named — call pg_temp.qa_big_data(''<org uuid>'')';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orgs o WHERE o.id = big_org) THEN
    RAISE EXCEPTION 'REFUSING: no organisation % in this database', big_org;
  END IF;
  -- Tables with FORCE ROW LEVEL SECURITY check the session's organisation; every copy is of this one.
  PERFORM set_config('app.current_org', big_org::text, true);

  FOR t IN
    SELECT ic.table_name::text AS name
    FROM information_schema.columns ic
    JOIN information_schema.tables tb
      ON tb.table_schema = ic.table_schema AND tb.table_name = ic.table_name AND tb.table_type = 'BASE TABLE'
    WHERE ic.table_schema = 'public' AND ic.column_name = 'org_id'
    ORDER BY ic.table_name
  LOOP
    t_name := t.name; t_before := NULL; t_added := 0; t_refused := 0; t_note := NULL;
    IF t.name = ANY(skip_tables) OR t.name ~ '(operation|session|token|_log$|ledger|migration|usage|audit)' THEN
      t_note := 'left alone: accounts, the parse, or a log'; RETURN NEXT; CONTINUE;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns c
      WHERE c.table_schema = 'public' AND c.table_name = t.name AND c.column_name IN ('fingerprint', 'is_current')
    ) THEN
      t_note := 'left alone: carries the parse''s derived identity (fingerprint or is_current)'; RETURN NEXT; CONTINUE;
    END IF;
    SELECT string_agg(c.column_name::text, ', ' ORDER BY c.ordinal_position) INTO blocker
    FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = t.name AND (
      (c.column_name ~ stored_key_re AND c.is_nullable = 'NO')
      OR (c.column_name ~ order_key_re AND c.data_type NOT IN ('smallint', 'integer', 'bigint', 'numeric')));
    IF blocker IS NOT NULL THEN
      t_note := 'left alone: a required stored object''s address or a text position a copy cannot be given (' || blocker || ')';
      RETURN NEXT; CONTINUE;
    END IF;

    EXECUTE format('SELECT count(*)::int FROM public.%I WHERE org_id = $1', t.name) INTO before_n USING big_org;
    t_before := before_n;
    IF before_n = 0 THEN
      t_note := 'nothing of this organisation''s to copy'; RETURN NEXT; CONTINUE;
    END IF;

    SELECT array_agg(a.attname::text ORDER BY a.attnum) INTO pk
    FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
    WHERE i.indrelid = format('public.%I', t.name)::regclass AND i.indisprimary;

    cols := ARRAY[]::text[]; sel := ARRAY[]::text[]; pk_minted := false; has_text := false;
    FOR col IN
      SELECT c.column_name::text AS name, c.data_type::text AS data_type, c.column_default, c.is_generated, c.identity_generation
      FROM information_schema.columns c
      WHERE c.table_schema = 'public' AND c.table_name = t.name
      ORDER BY c.ordinal_position
    LOOP
      IF col.is_generated = 'ALWAYS' OR col.identity_generation = 'ALWAYS' THEN CONTINUE; END IF;
      IF pk IS NOT NULL AND array_length(pk, 1) = 1 AND col.name = pk[1] THEN
        IF col.column_default IS NOT NULL OR col.identity_generation IS NOT NULL THEN
          pk_minted := true; CONTINUE;  -- the default mints a new id
        ELSIF col.data_type = 'uuid' THEN
          pk_minted := true;
          cols := array_append(cols, quote_ident(col.name)); sel := array_append(sel, 'gen_random_uuid()'); CONTINUE;
        END IF;
      END IF;
      cols := array_append(cols, quote_ident(col.name));
      IF col.name = 'client_id' THEN
        sel := array_append(sel, CASE WHEN col.data_type = 'uuid' THEN 'gen_random_uuid()' ELSE 'gen_random_uuid()::text' END);
      ELSIF col.name ~ stored_key_re THEN
        sel := array_append(sel, 'NULL');  -- allowed to be empty (a required one left the table alone above)
      ELSIF col.name ~ order_key_re THEN
        sel := array_append(sel, format('%I + {{N}}', col.name));  -- an integer order: after its original
      ELSIF col.data_type IN ('text', 'character varying') AND col.name ~ distinct_text THEN
        sel := array_append(sel, format('CASE WHEN %1$I IS NULL THEN NULL ELSE %1$I || {{TAIL}} END', col.name));
      ELSIF col.data_type IN ('text', 'character varying') AND col.name ~ free_text AND col.name !~ not_text THEN
        has_text := true;
        sel := array_append(sel, format('CASE WHEN %1$I IS NULL THEN NULL ELSE %1$I || {{SUFFIX}} END', col.name));
      ELSE
        sel := array_append(sel, quote_ident(col.name));
      END IF;
    END LOOP;

    IF NOT pk_minted THEN
      t_note := 'left alone: no primary key a copy can mint'; RETURN NEXT; CONTINUE;
    END IF;

    copies := LEAST(15, GREATEST(2, CEIL(target::numeric / before_n)::int));
    added_n := 0; refused_n := 0;
    template := format('INSERT INTO public.%I (%s) SELECT %s FROM public.%I WHERE ctid = $1 AND org_id = $2',
      t.name, array_to_string(cols, ','), array_to_string(sel, ','), t.name);
    FOR rid IN EXECUTE format('SELECT ctid FROM public.%I WHERE org_id = $1', t.name) USING big_org LOOP
      row_refused := false;
      FOR n IN 1..copies LOOP
        done := false;
        -- Each copy starts on its own rung, and steps down the ladder (then to " #n") while a CHECK refuses it.
        rung := ((n - 1) % array_length(ladder, 1)) + 1;
        WHILE NOT done LOOP
          BEGIN
            EXECUTE replace(replace(replace(template, '{{TAIL}}', quote_literal(n::text)), '{{N}}', n::text), '{{SUFFIX}}',
              quote_literal(CASE WHEN rung <= array_length(ladder, 1) THEN ' ' || ladder[rung] ELSE ' #' || n END))
              USING rid.ctid, big_org;
            GET DIAGNOSTICS got = ROW_COUNT;
            added_n := added_n + got;
            done := true;
          EXCEPTION WHEN OTHERS THEN
            IF has_text AND rung <= array_length(ladder, 1) THEN
              rung := rung + 1;
            ELSE
              refused_n := refused_n + 1;
              row_refused := true;
              IF t_note IS NULL THEN t_note := 'first refusal: ' || left(SQLERRM, 160); END IF;
              done := true;
            END IF;
          END;
        END LOOP;
        -- A row refused even as " #n" will be refused again: its next copies are not tried.
        EXIT WHEN row_refused;
      END LOOP;
    END LOOP;
    t_added := added_n; t_refused := refused_n;
    RETURN NEXT;
  END LOOP;
END
$big$;
