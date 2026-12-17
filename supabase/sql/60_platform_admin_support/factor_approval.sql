-- 60_platform_admin_support/factor_approval.sql
-- Platform authenticators change only through one audited database procedure.

\echo '60_platform_admin_support/factor_approval.sql'

-- Append-only record of every approval, replacement and removal. IDs are kept
-- without foreign keys so the trail survives a hard-deleted administrator.
CREATE TABLE public.platform_admin_factor_events (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  platform_admin_id uuid NOT NULL,
  user_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('approved', 'replaced', 'removed')),
  previous_factor_id uuid,
  factor_id uuid,
  operator text NOT NULL CHECK (length(btrim(operator)) BETWEEN 3 AND 200),
  verification_reference text NOT NULL CHECK (length(btrim(verification_reference)) BETWEEN 3 AND 200),
  sessions_revoked integer NOT NULL DEFAULT 0 CHECK (sessions_revoked >= 0),
  database_role text NOT NULL DEFAULT session_user,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.platform_admin_factor_events IS 'Append-only audit of platform administrator authenticator approvals';
CREATE INDEX idx_platform_admin_factor_events_user ON public.platform_admin_factor_events (user_id, created_at DESC);
ALTER TABLE public.platform_admin_factor_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_admin_factor_events FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reject_platform_factor_event_change()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Platform factor events are append-only' USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_platform_factor_event_change() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER platform_factor_events_append_only
  BEFORE UPDATE OR DELETE ON public.platform_admin_factor_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_platform_factor_event_change();

-- API roles, including an approved administrator using the platform UI, can
-- never bind an authenticator. Only the procedure below sets the marker.
CREATE OR REPLACE FUNCTION public.guard_platform_admin_factor()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.mfa_factor_id IS NOT NULL)
     OR (TG_OP = 'UPDATE' AND NEW.mfa_factor_id IS DISTINCT FROM OLD.mfa_factor_id) THEN
    IF current_user IN ('anon', 'authenticated', 'service_role')
       OR current_setting('app.platform_factor_change', true) IS DISTINCT FROM 'approved' THEN
      RAISE EXCEPTION 'Use public.approve_platform_admin_factor to change platform authenticators'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_platform_admin_factor() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER guard_platform_admin_factor
  BEFORE INSERT OR UPDATE OF mfa_factor_id ON public.platform_admins
  FOR EACH ROW EXECUTE FUNCTION public.guard_platform_admin_factor();

-- Run from trusted database access after independent identity verification.
-- Pass NULL as the factor to remove approval. Replacement and removal revoke
-- every Auth session of that user; a first approval keeps the verified session.
CREATE OR REPLACE FUNCTION public.approve_platform_admin_factor(
  p_user_id uuid,
  p_factor_id uuid,
  p_operator text,
  p_verification_reference text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_admin public.platform_admins%ROWTYPE;
  v_action text;
  v_revoked integer := 0;
  v_event_id uuid;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Platform administrator user is required' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p_operator, ''))) NOT BETWEEN 3 AND 200 THEN
    RAISE EXCEPTION 'Recovery operator is required' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p_verification_reference, ''))) NOT BETWEEN 3 AND 200 THEN
    RAISE EXCEPTION 'Independent verification reference is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_admin FROM public.platform_admins WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Platform administrator not found' USING ERRCODE = 'P0002';
  END IF;
  IF p_factor_id IS NOT DISTINCT FROM v_admin.mfa_factor_id THEN
    RAISE EXCEPTION 'Authenticator approval is unchanged' USING ERRCODE = '22023';
  END IF;
  IF p_factor_id IS NOT NULL THEN
    IF NOT v_admin.is_active THEN
      RAISE EXCEPTION 'Inactive platform administrator cannot be approved' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
      SELECT FROM auth.mfa_factors f
      WHERE f.id = p_factor_id AND f.user_id = p_user_id
        AND f.factor_type = 'totp' AND f.status = 'verified'
    ) THEN
      RAISE EXCEPTION 'Factor is not a verified TOTP factor owned by this administrator'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  v_action := CASE
    WHEN p_factor_id IS NULL THEN 'removed'
    WHEN v_admin.mfa_factor_id IS NULL THEN 'approved'
    ELSE 'replaced'
  END;

  PERFORM set_config('app.platform_factor_change', 'approved', true);
  UPDATE public.platform_admins SET mfa_factor_id = p_factor_id WHERE id = v_admin.id;
  PERFORM set_config('app.platform_factor_change', '', true);

  IF v_action <> 'approved' THEN
    -- Refresh tokens and AMR claims cascade with their session.
    DELETE FROM auth.sessions WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;
  END IF;

  INSERT INTO public.platform_admin_factor_events (
    platform_admin_id, user_id, action, previous_factor_id, factor_id,
    operator, verification_reference, sessions_revoked
  ) VALUES (
    v_admin.id, p_user_id, v_action, v_admin.mfa_factor_id, p_factor_id,
    btrim(p_operator), btrim(p_verification_reference), v_revoked
  )
  RETURNING id INTO v_event_id;

  RETURN v_event_id;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_platform_admin_factor(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
