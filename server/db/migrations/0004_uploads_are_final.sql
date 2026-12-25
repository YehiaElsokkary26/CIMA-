-- An uploaded file can't be swapped afterwards. Before this, a filmmaker could
-- overwrite a film's video after people had voted on it or an admin had
-- reviewed it. Deleting is off too: delete and re-upload under the same name
-- would be the same swap. The API removes files itself (service role), and the
-- app gives every upload a new name, so nothing in the app needs either policy.
--
-- Undo: recreate "Klaket: replace own uploads" and "Klaket: delete own uploads"
-- from 0001_baseline.sql.
--
-- Not wrapped like the storage steps in 0001: if this can't run, it should fail
-- loudly rather than leave the hole open.
DROP POLICY IF EXISTS "Klaket: replace own uploads" ON storage.objects;
DROP POLICY IF EXISTS "Klaket: delete own uploads"  ON storage.objects;
