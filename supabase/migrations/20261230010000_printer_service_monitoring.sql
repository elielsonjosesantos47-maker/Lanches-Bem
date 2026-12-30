-- Monitoramento do serviço local de impressão e detecção de jobs presos.
ALTER TABLE public.print_jobs
  ADD COLUMN IF NOT EXISTS started_at timestamptz;

-- Jobs já em impressão recebem um horário aproximado de início para permitir diagnóstico.
UPDATE public.print_jobs
SET started_at = created_at
WHERE status = 'printing'
  AND started_at IS NULL;

CREATE INDEX IF NOT EXISTS print_jobs_printing_started_idx
  ON public.print_jobs (started_at)
  WHERE status = 'printing';

CREATE OR REPLACE FUNCTION public.claim_print_job()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_job public.print_jobs%rowtype;
  v_order public.orders%rowtype;
  v_items jsonb;
BEGIN
  SELECT *
  INTO v_job
  FROM public.print_jobs
  WHERE status = 'pending'
  ORDER BY created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.print_jobs
  SET status = 'printing',
      started_at = now(),
      attempts = coalesce(attempts, 0) + 1,
      last_error = NULL
  WHERE id = v_job.id
  RETURNING * INTO v_job;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = v_job.order_id;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_name', product_name,
        'quantity', quantity,
        'unit_price', unit_price,
        'line_total', line_total
      )
      ORDER BY created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.order_items
  WHERE order_id = v_job.order_id;

  RETURN jsonb_build_object(
    'job_id', v_job.id,
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'daily_order_number', v_order.daily_order_number,
    'business_date', v_order.business_date,
    'customer_name', v_order.customer_name,
    'customer_phone', v_order.customer_phone,
    'fulfillment_type', v_order.fulfillment_type,
    'delivery_address', v_order.delivery_address,
    'notes', v_order.notes,
    'subtotal', v_order.subtotal,
    'delivery_fee', v_order.delivery_fee,
    'total', v_order.total,
    'created_at', v_order.created_at,
    'items', v_items
  );
END;
$function$;

-- Endurece o search_path da função de conclusão; a tabela já é referenciada por schema.
ALTER FUNCTION public.finish_print_job(uuid, boolean, text)
  SET search_path TO '';

CREATE TABLE IF NOT EXISTS private.printer_service_heartbeat (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  printer_name text NOT NULL,
  agent_version text NOT NULL,
  last_error text
);

ALTER TABLE private.printer_service_heartbeat ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.printer_service_heartbeat
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.report_printer_service_heartbeat(
  p_printer_name text,
  p_agent_version text,
  p_last_error text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Acesso negado' USING errcode = '42501';
  END IF;

  IF nullif(btrim(p_printer_name), '') IS NULL
     OR nullif(btrim(p_agent_version), '') IS NULL THEN
    RAISE EXCEPTION 'Identificação do agente incompleta'
      USING errcode = '22023';
  END IF;

  INSERT INTO private.printer_service_heartbeat (
    singleton, last_seen_at, printer_name, agent_version, last_error
  )
  VALUES (
    true, now(), left(p_printer_name, 128), left(p_agent_version, 32),
    left(nullif(btrim(p_last_error), ''), 1000)
  )
  ON CONFLICT (singleton) DO UPDATE
  SET last_seen_at = EXCLUDED.last_seen_at,
      printer_name = EXCLUDED.printer_name,
      agent_version = EXCLUDED.agent_version,
      last_error = EXCLUDED.last_error;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.report_printer_service_heartbeat(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.report_printer_service_heartbeat(text, text, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.admin_list_print_jobs_monitoring()
RETURNS TABLE (
  job_id uuid,
  order_id uuid,
  order_number bigint,
  status text,
  attempts integer,
  last_error text,
  printed_at timestamptz,
  created_at timestamptz,
  started_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NOT (SELECT private.is_admin()) THEN
    RAISE EXCEPTION 'Acesso negado' USING errcode = '42501';
  END IF;

  RETURN QUERY
  SELECT
    j.id,
    j.order_id,
    o.order_number,
    j.status,
    coalesce(j.attempts, 0),
    j.last_error,
    j.printed_at,
    j.created_at,
    j.started_at
  FROM public.print_jobs AS j
  JOIN public.orders AS o ON o.id = j.order_id
  ORDER BY j.created_at DESC
  LIMIT 200;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_list_print_jobs_monitoring()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_print_jobs_monitoring()
  TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_printer_service_status()
RETURNS TABLE (
  last_seen_at timestamptz,
  printer_name text,
  agent_version text,
  last_error text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NOT (SELECT private.is_admin()) THEN
    RAISE EXCEPTION 'Acesso negado' USING errcode = '42501';
  END IF;

  RETURN QUERY
  SELECT
    h.last_seen_at,
    h.printer_name,
    h.agent_version,
    h.last_error
  FROM private.printer_service_heartbeat AS h
  WHERE h.singleton = true;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_get_printer_service_status()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_get_printer_service_status()
  TO authenticated;
