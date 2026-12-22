-- Per-bus conductor account management (admin-only SECURITY DEFINER RPCs)

CREATE OR REPLACE FUNCTION public.admin_list_bus_conductors()
RETURNS TABLE (
  id uuid,
  full_name text,
  email text,
  bus_id text,
  is_blocked boolean,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.full_name,
    p.email,
    p.permissions->>'conductor_bus_id' AS bus_id,
    COALESCE(p.is_blocked, false) AS is_blocked,
    p.created_at
  FROM public.profiles p
  WHERE p.role = 'staff'
    AND (p.permissions->>'conductor')::boolean IS TRUE
  ORDER BY p.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_create_bus_conductor(
  p_bus_id uuid,
  p_full_name text,
  p_email text,
  p_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(trim(COALESCE(p_email, '')));
  v_name text := trim(COALESCE(p_full_name, ''));
  v_user_id uuid;
  v_existing_role text;
  v_bus_name text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'Username / name is required';
  END IF;
  IF v_email = '' OR v_email NOT LIKE '%@%.%' THEN
    RAISE EXCEPTION 'Please enter a valid email address';
  END IF;
  IF p_password IS NULL OR length(p_password) < 6 THEN
    RAISE EXCEPTION 'Password must be at least 6 characters';
  END IF;

  SELECT name INTO v_bus_name FROM public.buses WHERE id = p_bus_id;
  IF v_bus_name IS NULL THEN
    RAISE EXCEPTION 'Selected bus not found';
  END IF;

  SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = v_email LIMIT 1;

  IF v_user_id IS NOT NULL THEN
    SELECT role INTO v_existing_role FROM public.profiles WHERE id = v_user_id;
    IF v_existing_role IN ('admin', 'super_admin') THEN
      RAISE EXCEPTION 'Cannot assign an admin account as a bus conductor';
    END IF;

    UPDATE auth.users
    SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
        email_confirmed_at = COALESCE(email_confirmed_at, now()),
        raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', v_name),
        updated_at = now()
    WHERE id = v_user_id;
  ELSE
    v_user_id := gen_random_uuid();

    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, email_change,
      email_change_token_new, recovery_token
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      v_user_id,
      'authenticated',
      'authenticated',
      v_email,
      extensions.crypt(p_password, extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', v_name),
      now(),
      now(),
      '',
      '',
      '',
      ''
    );

    INSERT INTO auth.identities (
      id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(),
      v_user_id,
      jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true),
      'email',
      v_user_id::text,
      now(),
      now(),
      now()
    );
  END IF;

  INSERT INTO public.profiles (id, email, full_name, role, is_blocked, permissions)
  VALUES (
    v_user_id,
    v_email,
    v_name,
    'staff',
    false,
    jsonb_build_object('conductor', true, 'conductor_bus_id', p_bus_id::text)
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = EXCLUDED.full_name,
    role = 'staff',
    is_blocked = false,
    blocked_reason = NULL,
    permissions = COALESCE(public.profiles.permissions, '{}'::jsonb)
      || jsonb_build_object('conductor', true, 'conductor_bus_id', p_bus_id::text);

  RETURN jsonb_build_object(
    'id', v_user_id,
    'email', v_email,
    'full_name', v_name,
    'bus_id', p_bus_id::text,
    'bus_name', v_bus_name
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_conductor_password(
  p_user_id uuid,
  p_new_password text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_is_cond boolean;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  IF p_new_password IS NULL OR length(p_new_password) < 6 THEN
    RAISE EXCEPTION 'Password must be at least 6 characters';
  END IF;

  SELECT role, COALESCE((permissions->>'conductor')::boolean, false)
  INTO v_role, v_is_cond
  FROM public.profiles
  WHERE id = p_user_id;

  IF v_role <> 'staff' OR NOT v_is_cond THEN
    RAISE EXCEPTION 'Conductor account not found';
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_toggle_conductor_block(
  p_user_id uuid,
  p_blocked boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_is_cond boolean;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT role, COALESCE((permissions->>'conductor')::boolean, false)
  INTO v_role, v_is_cond
  FROM public.profiles
  WHERE id = p_user_id;

  IF v_role <> 'staff' OR NOT v_is_cond THEN
    RAISE EXCEPTION 'Conductor account not found';
  END IF;

  UPDATE public.profiles
  SET is_blocked = p_blocked,
      blocked_reason = CASE WHEN p_blocked THEN 'Disabled by admin' ELSE NULL END
  WHERE id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_bus_conductors() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_bus_conductor(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_conductor_password(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_toggle_conductor_block(uuid, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
