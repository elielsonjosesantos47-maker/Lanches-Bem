-- Product promotions: scheduled campaigns, public active pricing, immutable order snapshots.
CREATE TABLE IF NOT EXISTS public.product_promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 100),
  kind text NOT NULL DEFAULT 'standard' CHECK (kind IN ('standard','flash','weekly')),
  discount_type text NOT NULL CHECK (discount_type IN ('percentage','fixed_price')),
  discount_value numeric(10,2) NOT NULL CHECK (discount_value > 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_promotions_valid_window CHECK (ends_at > starts_at),
  CONSTRAINT product_promotions_valid_discount CHECK (
    (discount_type = 'percentage' AND discount_value < 100)
    OR (discount_type = 'fixed_price' AND discount_value > 0)
  )
);

CREATE INDEX IF NOT EXISTS product_promotions_product_window_idx
  ON public.product_promotions (product_id, starts_at, ends_at)
  WHERE is_active IS TRUE;
CREATE INDEX IF NOT EXISTS product_promotions_active_window_idx
  ON public.product_promotions (starts_at, ends_at)
  WHERE is_active IS TRUE;

ALTER TABLE public.product_promotions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.product_promotions TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.product_promotions TO authenticated;

DROP POLICY IF EXISTS product_promotions_public_active_select ON public.product_promotions;
CREATE POLICY product_promotions_public_active_select
  ON public.product_promotions FOR SELECT TO anon, authenticated
  USING (is_active IS TRUE AND starts_at <= now() AND ends_at > now());

DROP POLICY IF EXISTS product_promotions_admin_select ON public.product_promotions;
CREATE POLICY product_promotions_admin_select
  ON public.product_promotions FOR SELECT TO authenticated
  USING ((SELECT private.is_admin()));

DROP POLICY IF EXISTS product_promotions_admin_insert ON public.product_promotions;
CREATE POLICY product_promotions_admin_insert
  ON public.product_promotions FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS product_promotions_admin_update ON public.product_promotions;
CREATE POLICY product_promotions_admin_update
  ON public.product_promotions FOR UPDATE TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

-- Prevent overlapping active schedules for the same product, including concurrent saves.
CREATE OR REPLACE FUNCTION public.prevent_overlapping_product_promotions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(NEW.product_id::text, 0)
  );

  IF NEW.is_active IS TRUE AND EXISTS (
    SELECT 1
    FROM public.product_promotions existing
    WHERE existing.product_id = NEW.product_id
      AND existing.is_active IS TRUE
      AND existing.id IS DISTINCT FROM NEW.id
      AND existing.starts_at < NEW.ends_at
      AND existing.ends_at > NEW.starts_at
  ) THEN
    RAISE EXCEPTION 'Este produto já possui uma promoção ativa ou programada nesse intervalo.'
      USING ERRCODE = '23P01';
  END IF;

  RETURN NEW;
END;
$function$;

-- Explicitly allow trigger execution under authenticated admin and service roles.
REVOKE ALL ON FUNCTION public.prevent_overlapping_product_promotions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prevent_overlapping_product_promotions() TO authenticated, service_role;

DROP TRIGGER IF EXISTS product_promotions_no_overlap ON public.product_promotions;
CREATE TRIGGER product_promotions_no_overlap
  BEFORE INSERT OR UPDATE OF product_id, starts_at, ends_at, is_active
  ON public.product_promotions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_overlapping_product_promotions();

-- Keep promotion details on the order item so historical orders never change.
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS promotion_id uuid REFERENCES public.product_promotions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS promotion_title text,
  ADD COLUMN IF NOT EXISTS original_unit_price numeric(12,2),
  ADD COLUMN IF NOT EXISTS discount_amount numeric(12,2) NOT NULL DEFAULT 0;

-- Checkout calculates the promotional price on the server at the order transaction time.
CREATE OR REPLACE FUNCTION public.create_order(
  p_customer_name text,
  p_customer_phone text,
  p_fulfillment_type text,
  p_delivery_address text,
  p_notes text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_order_id uuid;
  v_order_number bigint;
  v_subtotal numeric(12,2);
  v_requested_count integer;
  v_valid_count integer;
  v_checkout_at timestamptz := now();
  v_items jsonb;
BEGIN
  IF NOT COALESCE(private.store_accepts_orders(), false) THEN
    RAISE EXCEPTION 'A loja está fechada e não está recebendo pedidos no momento.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NULLIF(pg_catalog.btrim(p_customer_name), '') IS NULL
     OR NULLIF(pg_catalog.btrim(p_customer_phone), '') IS NULL THEN
    RAISE EXCEPTION 'Nome e telefone são obrigatórios';
  END IF;

  IF p_fulfillment_type IS NULL
     OR p_fulfillment_type NOT IN ('delivery', 'pickup') THEN
    RAISE EXCEPTION 'Tipo de atendimento inválido';
  END IF;

  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'O pedido precisa ter itens';
  END IF;

  IF pg_catalog.jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'O pedido precisa ter itens';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_items) AS x(item)
    WHERE COALESCE((x.item->>'quantity')::integer, 0) < 1
       OR COALESCE((x.item->>'quantity')::integer, 0) > 99
  ) THEN
    RAISE EXCEPTION 'Quantidade de produto inválida';
  END IF;

  SELECT COUNT(*),
         COALESCE(SUM(pricing.final_unit_price * (x.item->>'quantity')::integer), 0)
    INTO v_valid_count, v_subtotal
  FROM pg_catalog.jsonb_array_elements(p_items) AS x(item)
  JOIN public.products p
    ON p.id = (x.item->>'product_id')::uuid
   AND p.available IS TRUE
   AND p.visible IS TRUE
  LEFT JOIN LATERAL (
    SELECT promo.id, promo.title, promo.discount_type, promo.discount_value
    FROM public.product_promotions promo
    WHERE promo.product_id = p.id
      AND promo.is_active IS TRUE
      AND promo.starts_at <= v_checkout_at
      AND promo.ends_at > v_checkout_at
    ORDER BY promo.starts_at DESC, promo.created_at DESC
    LIMIT 1
  ) promo ON TRUE
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN promo.id IS NULL THEN p.price
      WHEN promo.discount_type = 'percentage'
        THEN pg_catalog.round(p.price * (100 - promo.discount_value) / 100, 2)
      WHEN promo.discount_type = 'fixed_price' AND promo.discount_value < p.price
        THEN promo.discount_value
      ELSE p.price
    END::numeric(12,2) AS final_unit_price
  ) pricing;

  SELECT COUNT(*) INTO v_requested_count
  FROM pg_catalog.jsonb_array_elements(p_items);

  IF v_valid_count <> v_requested_count THEN
    RAISE EXCEPTION 'Produto inválido ou indisponível';
  END IF;

  INSERT INTO public.orders (
    customer_name, customer_phone, fulfillment_type, delivery_address,
    notes, subtotal, delivery_fee, total, status
  )
  VALUES (
    pg_catalog.btrim(p_customer_name),
    pg_catalog.btrim(p_customer_phone),
    p_fulfillment_type,
    NULLIF(pg_catalog.btrim(p_delivery_address), ''),
    NULLIF(pg_catalog.btrim(p_notes), ''),
    v_subtotal, 0, v_subtotal, 'received'
  )
  RETURNING id, order_number INTO v_order_id, v_order_number;

  INSERT INTO public.order_items (
    order_id, product_id, product_name, quantity, unit_price, line_total,
    promotion_id, promotion_title, original_unit_price, discount_amount
  )
  SELECT
    v_order_id,
    p.id,
    p.name,
    (x.item->>'quantity')::integer,
    pricing.final_unit_price,
    pricing.final_unit_price * (x.item->>'quantity')::integer,
    promo.id,
    promo.title,
    p.price,
    (p.price - pricing.final_unit_price) * (x.item->>'quantity')::integer
  FROM pg_catalog.jsonb_array_elements(p_items) AS x(item)
  JOIN public.products p
    ON p.id = (x.item->>'product_id')::uuid
   AND p.available IS TRUE
   AND p.visible IS TRUE
  LEFT JOIN LATERAL (
    SELECT promo.id, promo.title, promo.discount_type, promo.discount_value
    FROM public.product_promotions promo
    WHERE promo.product_id = p.id
      AND promo.is_active IS TRUE
      AND promo.starts_at <= v_checkout_at
      AND promo.ends_at > v_checkout_at
    ORDER BY promo.starts_at DESC, promo.created_at DESC
    LIMIT 1
  ) promo ON TRUE
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN promo.id IS NULL THEN p.price
      WHEN promo.discount_type = 'percentage'
        THEN pg_catalog.round(p.price * (100 - promo.discount_value) / 100, 2)
      WHEN promo.discount_type = 'fixed_price' AND promo.discount_value < p.price
        THEN promo.discount_value
      ELSE p.price
    END::numeric(12,2) AS final_unit_price
  ) pricing;

  INSERT INTO public.print_jobs (order_id, status)
  VALUES (v_order_id, 'pending');

  SELECT pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'product_id', oi.product_id,
      'product_name', oi.product_name,
      'quantity', oi.quantity,
      'unit_price', oi.unit_price,
      'line_total', oi.line_total,
      'original_unit_price', oi.original_unit_price,
      'discount_amount', oi.discount_amount,
      'promotion_title', oi.promotion_title
    ) ORDER BY oi.product_name
  )
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order_id;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'total', v_subtotal,
    'items', COALESCE(v_items, '[]'::jsonb)
  );
END;
$function$;
