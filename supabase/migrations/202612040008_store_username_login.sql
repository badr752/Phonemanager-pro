-- Store-specific username & password login support
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower
  ON public.profiles (LOWER(username)) WHERE username IS NOT NULL;

ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS login_username TEXT;

CREATE OR REPLACE FUNCTION public.resolve_login_email(p_identifier TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := LOWER(TRIM(COALESCE(p_identifier, '')));
  v_email TEXT;
BEGIN
  IF v_clean = '' THEN
    RETURN '';
  END IF;
  IF POSITION('@' IN v_clean) > 0 THEN
    RETURN v_clean;
  END IF;

  SELECT email INTO v_email
  FROM public.profiles
  WHERE LOWER(username) = v_clean AND is_active = true
  LIMIT 1;

  IF v_email IS NOT NULL THEN
    RETURN v_email;
  END IF;

  RETURN v_clean || '@store.myphone.ma';
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_login_email(TEXT) TO anon, authenticated;
