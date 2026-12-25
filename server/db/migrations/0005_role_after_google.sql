-- Signing in with Google skips our sign-up form, so nobody has asked that
-- person whether they make films or watch them. Remember that, so the app can
-- ask once. Everyone who already has an account has chosen.
--
-- Undo: ALTER TABLE public.profiles DROP COLUMN role_chosen, then recreate
-- handle_new_user from 0001_baseline.sql.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role_chosen BOOLEAN NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Sign-up metadata comes from the browser, so treat it as untrusted:
  -- any role other than 'filmmaker' becomes 'viewer', and the name is trimmed
  -- and capped. Google sends no role, and the name as name or full_name.
  INSERT INTO public.profiles (id, name, email, role, role_chosen)
  VALUES (
    NEW.id,
    LEFT(COALESCE(NULLIF(BTRIM(NEW.raw_user_meta_data->>'name'), ''),
                  NULLIF(BTRIM(NEW.raw_user_meta_data->>'full_name'), ''),
                  split_part(NEW.email, '@', 1)), 100),
    COALESCE(NEW.email, ''),
    CASE WHEN NEW.raw_user_meta_data->>'role' = 'filmmaker' THEN 'filmmaker' ELSE 'viewer' END,
    COALESCE(NEW.raw_user_meta_data->>'role' IN ('filmmaker', 'viewer'), false)
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
