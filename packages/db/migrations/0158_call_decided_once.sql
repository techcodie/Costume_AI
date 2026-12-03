-- 0158 — A CALL'S DECISION IS MADE ONCE PER ANSWER.
--
-- 0152's app.admin_decide_call accepted the same decision twice. Confirming a
-- call that was already confirmed replaced decided_by and decided_at — so the
-- record named the second admin and the later time, not who confirmed it and
-- when — and wrote a confirmed → confirmed row to the audit log, an entry
-- that records a change which did not happen.
--
-- Now the same answer again is refused with the sentence the person reads,
-- exactly as 0152's app.admin_set_consult_status already refuses a status the
-- request already has. Changing the answer (confirmed → declined, or back)
-- is still a decision, and still recorded with who made it.
--
-- IS NOT DISTINCT FROM, not =: an undecided call's decision is NULL, and
-- NULL = 'confirmed' is NULL, which IF reads as false only by accident.
--
-- CREATE OR REPLACE keeps the function's owner and its grants (0152 revoked
-- PUBLIC and granted costume_app); nothing else changes.

CREATE OR REPLACE FUNCTION app.admin_decide_call(p_id uuid, p_decision text, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_before text;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('confirmed', 'declined') THEN
    RAISE EXCEPTION 'Confirm the call or decline it.' USING ERRCODE = '22023';
  END IF;
  SELECT decision INTO v_before FROM call_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such call request.' USING ERRCODE = 'P0002'; END IF;
  IF v_before IS NOT DISTINCT FROM p_decision THEN
    RAISE EXCEPTION 'The call is already %.', p_decision USING ERRCODE = '22023';
  END IF;
  UPDATE call_requests SET decision = p_decision, decided_at = now(), decided_by = v_admin,
    handled_at = coalesce(handled_at, now()), handled_by = coalesce(handled_by, v_admin)
  WHERE id = p_id;
  PERFORM app.admin_audit_write(v_admin, 'care.call.decide', 'call_request', p_id::text, p_reason,
    jsonb_build_object('decision', v_before), jsonb_build_object('decision', p_decision));
END;
$$;
