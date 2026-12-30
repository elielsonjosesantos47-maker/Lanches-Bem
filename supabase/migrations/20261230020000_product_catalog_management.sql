-- Product catalog management: admin CRUD, public visibility/availability split, and public product images.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS ingredients text,
  ADD COLUMN IF NOT EXISTS visible boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 1000;


-- Preserve the established storefront order for the original 38 products.
UPDATE public.products
SET display_order = CASE name
    WHEN 'Topadão Duplo' THEN 10
    WHEN 'Topadão' THEN 20
    WHEN 'X - Tudo' THEN 30
    WHEN 'X - bacon' THEN 40
    WHEN 'Queijo Duplo' THEN 50
    WHEN 'X - Frango' THEN 60
    WHEN 'X - Calabresa' THEN 70
    WHEN 'Minuano' THEN 80
    WHEN 'X - Burguer' THEN 90
    WHEN 'Americano' THEN 100
    WHEN 'Misto Quente' THEN 110
    WHEN 'X - Tudo Caseiro' THEN 10
    WHEN 'X - Bacon Caseiro' THEN 20
    WHEN 'X - Burguer Caseiro' THEN 30
    WHEN 'Passaporte de Carne' THEN 10
    WHEN 'Passaporte de Frango' THEN 20
    WHEN 'Passaporte de Misto' THEN 30
    WHEN 'Batata Frita Grande' THEN 10
    WHEN 'Batata Frita Pequena' THEN 20
    WHEN 'Batata Frita Minizinha' THEN 30
    WHEN 'Pastel de Carne' THEN 10
    WHEN 'Pastel de Frango' THEN 20
    WHEN 'Pastel de Queijo' THEN 30
    WHEN 'Pastel de Misto' THEN 40
    WHEN 'Pastel de Frango com Queijo' THEN 50
    WHEN 'Pastel de Carne com Queijo' THEN 60
    WHEN 'Coca - Cola em lata 350ml' THEN 10
    WHEN 'Caçulinha' THEN 20
    WHEN 'Pepsi 1L' THEN 30
    WHEN 'Antartica 1L' THEN 40
    WHEN 'Coca - Cola 2L' THEN 50
    WHEN 'Fanta Laranja 2L' THEN 60
    WHEN 'Pepsi 2L' THEN 70
    WHEN 'Antartica 2L' THEN 80
    WHEN 'Combo Topadão Individual' THEN 10
    WHEN 'Combo X-burguer + Batata Mini + Caçulinha' THEN 20
    WHEN 'Combo X-Tudo + Batata Pequena + Refri em Lata' THEN 30
    WHEN 'Combo 2 X-Frango + Batata Grande' THEN 40
    ELSE display_order
END;

-- Public catalog readers may see visible products, including sold-out items.
DROP POLICY IF EXISTS products_public_available_select ON public.products;
DROP POLICY IF EXISTS products_public_visible_select ON public.products;
CREATE POLICY products_public_visible_select
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (visible IS TRUE);

-- Only an authenticated administrator may create or modify product records.
GRANT INSERT, UPDATE ON TABLE public.products TO authenticated;
DROP POLICY IF EXISTS products_admin_insert ON public.products;
CREATE POLICY products_admin_insert
  ON public.products
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS products_admin_update ON public.products;
CREATE POLICY products_admin_update
  ON public.products
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

-- Product images are public to display on the storefront; writes stay admin-only.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('product-images', 'product-images', true, 5242880, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS product_images_admin_select ON storage.objects;
CREATE POLICY product_images_admin_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'product-images' AND (SELECT private.is_admin()));

DROP POLICY IF EXISTS product_images_admin_insert ON storage.objects;
CREATE POLICY product_images_admin_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND (SELECT private.is_admin()));

DROP POLICY IF EXISTS product_images_admin_update ON storage.objects;
CREATE POLICY product_images_admin_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'product-images' AND (SELECT private.is_admin()))
  WITH CHECK (bucket_id = 'product-images' AND (SELECT private.is_admin()));

DROP POLICY IF EXISTS product_images_admin_delete ON storage.objects;
CREATE POLICY product_images_admin_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'product-images' AND (SELECT private.is_admin()));

-- A hidden product or an unavailable product cannot be submitted through the public order RPC.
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
         COALESCE(SUM(p.price * (x.item->>'quantity')::integer), 0)
    INTO v_valid_count, v_subtotal
  FROM pg_catalog.jsonb_array_elements(p_items) AS x(item)
  JOIN public.products p
    ON p.id = (x.item->>'product_id')::uuid
   AND p.available IS TRUE
   AND p.visible IS TRUE;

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
    order_id, product_id, product_name, quantity, unit_price, line_total
  )
  SELECT
    v_order_id, p.id, p.name, (x.item->>'quantity')::integer,
    p.price, p.price * (x.item->>'quantity')::integer
  FROM pg_catalog.jsonb_array_elements(p_items) AS x(item)
  JOIN public.products p
    ON p.id = (x.item->>'product_id')::uuid
   AND p.available IS TRUE
   AND p.visible IS TRUE;

  INSERT INTO public.print_jobs (order_id, status)
  VALUES (v_order_id, 'pending');

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'total', v_subtotal
  );
END;
$function$;
