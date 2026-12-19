-- 0015: Split admin roles — super_admin (full desktop console) vs admin (mobile console)

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check CHECK (role IN ('customer', 'staff', 'admin', 'super_admin'));

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role = 'super_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('admin', 'super_admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('admin', 'super_admin', 'staff')
  );
$$;

CREATE OR REPLACE FUNCTION public.admin_has_permission(p_perm text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.is_blocked = false
      AND (
        p.role IN ('admin', 'super_admin')
        OR (p.role = 'staff' AND COALESCE((p.permissions ->> p_perm)::boolean, false))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.admin_save_staff(
  p_id uuid DEFAULT NULL,
  p_email text DEFAULT '',
  p_password text DEFAULT NULL,
  p_full_name text DEFAULT '',
  p_phone text DEFAULT '',
  p_role text DEFAULT 'staff',
  p_permissions jsonb DEFAULT '{}',
  p_is_blocked boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_uid uuid := p_id;
  v_email text := lower(trim(COALESCE(p_email, '')));
  v_profile record;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: super admin access required' USING ERRCODE = '42501';
  END IF;
  IF p_role NOT IN ('staff', 'admin', 'super_admin', 'customer') THEN
    RAISE EXCEPTION 'Invalid role' USING ERRCODE = '22023';
  END IF;

  IF v_uid IS NULL THEN
    IF v_email = '' OR position('@' in v_email) = 0 THEN
      RAISE EXCEPTION 'A valid email is required' USING ERRCODE = '22023';
    END IF;
    IF p_password IS NULL OR length(p_password) < 6 THEN
      RAISE EXCEPTION 'Password must be at least 6 characters' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) THEN
      RAISE EXCEPTION 'An account with this email already exists' USING ERRCODE = '23505';
    END IF;

    v_uid := gen_random_uuid();
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      is_sso_user, is_anonymous
    ) VALUES (
      '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
      extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', COALESCE(p_full_name, ''), 'phone', COALESCE(p_phone, '')),
      now(), now(), '', '', '', '', false, false
    );
    INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    VALUES (gen_random_uuid(), v_uid, v_uid::text,
      jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
      'email', now(), now(), now());
  ELSE
    IF v_uid = v_actor AND p_role <> 'super_admin' THEN
      RAISE EXCEPTION 'You cannot change your own super admin role' USING ERRCODE = '22023';
    END IF;
    IF p_password IS NOT NULL AND length(p_password) > 0 THEN
      IF length(p_password) < 6 THEN
        RAISE EXCEPTION 'Password must be at least 6 characters' USING ERRCODE = '22023';
      END IF;
      UPDATE auth.users
      SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
      WHERE id = v_uid;
    END IF;
  END IF;

  INSERT INTO public.profiles (id, full_name, email, phone, role, permissions, is_blocked)
  VALUES (v_uid, COALESCE(p_full_name, ''), v_email, COALESCE(p_phone, ''), p_role, COALESCE(p_permissions, '{}'::jsonb), COALESCE(p_is_blocked, false))
  ON CONFLICT (id) DO UPDATE SET
    full_name = CASE WHEN p_full_name <> '' THEN p_full_name ELSE public.profiles.full_name END,
    phone = CASE WHEN p_phone <> '' THEN p_phone ELSE public.profiles.phone END,
    email = CASE WHEN v_email <> '' THEN v_email ELSE public.profiles.email END,
    role = p_role,
    permissions = CASE WHEN p_role IN ('admin', 'super_admin') THEN '{}'::jsonb ELSE COALESCE(p_permissions, '{}'::jsonb) END,
    is_blocked = COALESCE(p_is_blocked, false),
    updated_at = now()
  RETURNING * INTO v_profile;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, CASE WHEN p_id IS NULL THEN 'staff.created' ELSE 'staff.updated' END, 'staff', v_uid::text,
    jsonb_build_object('email', v_profile.email, 'role', v_profile.role));

  RETURN jsonb_build_object(
    'id', v_profile.id, 'email', v_profile.email, 'full_name', v_profile.full_name,
    'role', v_profile.role, 'permissions', v_profile.permissions, 'is_blocked', v_profile.is_blocked
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_staff(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_profile record;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: super admin access required' USING ERRCODE = '42501';
  END IF;
  IF p_user_id = v_actor THEN
    RAISE EXCEPTION 'You cannot delete your own account' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'staff.deleted', 'staff', p_user_id::text,
    jsonb_build_object('email', v_profile.email, 'role', v_profile.role));

  DELETE FROM auth.users WHERE id = p_user_id;
  RETURN jsonb_build_object('id', p_user_id, 'deleted', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

-- Promote the existing console administrator to super_admin
UPDATE public.profiles SET role = 'super_admin', updated_at = now() WHERE role = 'admin';
