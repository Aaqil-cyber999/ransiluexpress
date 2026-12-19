-- 0014: Permission-checked settings update RPC (writes app_settings + audit log)

CREATE OR REPLACE FUNCTION public.admin_update_settings(p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
BEGIN
  IF NOT public.admin_has_permission('manage_settings') THEN
    RAISE EXCEPTION 'Forbidden: settings permission required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.app_settings (id, data, updated_at, updated_by)
  VALUES (1, COALESCE(p_data, '{}'::jsonb), now(), v_actor)
  ON CONFLICT (id) DO UPDATE
    SET data = EXCLUDED.data, updated_at = now(), updated_by = v_actor;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_actor,
    'settings.update',
    'app_settings',
    '1',
    jsonb_build_object('keys', (SELECT COALESCE(jsonb_agg(k), '[]'::jsonb) FROM jsonb_object_keys(COALESCE(p_data, '{}'::jsonb)) k))
  );

  RETURN jsonb_build_object('success', true, 'updated_at', now());
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_settings(jsonb) TO authenticated;
