CREATE OR REPLACE FUNCTION private.list_admin_activity_log(
  p_limit integer DEFAULT 150,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  created_at timestamptz,
  actor_email text,
  action text,
  entity_type text,
  entity_id text,
  summary text,
  old_data jsonb,
  new_data jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    l.id, l.created_at, l.actor_email, l.action, l.entity_type,
    l.entity_id, l.summary, l.old_data, l.new_data
  FROM private.admin_activity_logs AS l
  WHERE (p_from IS NULL OR l.created_at >= (p_from::timestamp AT TIME ZONE 'America/Maceio'))
    AND (p_to IS NULL OR l.created_at < ((p_to + 1)::timestamp AT TIME ZONE 'America/Maceio'))
  ORDER BY l.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 150), 1), 500);
END;
$$;

REVOKE ALL ON FUNCTION private.list_admin_activity_log(integer, date, date)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.list_admin_activity_log(integer, date, date)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_activity_log(
  p_limit integer DEFAULT 150,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  created_at timestamptz,
  actor_email text,
  action text,
  entity_type text,
  entity_id text,
  summary text,
  old_data jsonb,
  new_data jsonb
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT *
  FROM private.list_admin_activity_log($1, $2, $3);
$$;

REVOKE ALL ON FUNCTION public.admin_list_activity_log(integer, date, date)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_activity_log(integer, date, date)
  TO authenticated;
