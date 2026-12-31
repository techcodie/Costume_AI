-- My Contacts is the phone book of the person who imported it (category 'own'): only they can read, change or delete
-- it, whatever another member's role, the studio's owner included. Clients and vendors stay the studio's. The acting
-- user is `app.current_user`, set by every signed-in request (org-context.ts); without one, no 'own' row is reachable.
-- WITH CHECK repeats the rule, so a contact somebody else added can be shared or edited but never taken private.
DROP POLICY "directory_contacts_org_isolation" ON "directory_contacts";--> statement-breakpoint
CREATE POLICY "directory_contacts_org_isolation" ON "directory_contacts" FOR ALL
  USING (org_id = app.current_org()
    AND (category <> 'own' OR created_by = nullif(current_setting('app.current_user', true), '')::uuid))
  WITH CHECK (org_id = app.current_org()
    AND (category <> 'own' OR created_by = nullif(current_setting('app.current_user', true), '')::uuid));
