begin;

-- Checkout de marcas com validação do lado do servidor.
-- Os valores do navegador nunca são tratados como autoridade de preço.
create or replace function public.create_order(
  p_customer_name text,
  p_customer_phone text,
  p_fulfillment_type text,
  p_delivery_address text,
  p_notes text,
  p_items jsonb,
  p_brand_id text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_order_id uuid;
  v_order_number bigint;
  v_subtotal numeric(12,2) := 0;
  v_checkout_at timestamptz := now();
  v_item jsonb;
  v_product record;
  v_variant record;
  v_promotion record;
  v_group record;
  v_selected record;
  v_quantity integer;
  v_group_quantity integer;
  v_remaining_free integer;
  v_included integer;
  v_paid integer;
  v_matched_option_count integer;
  v_requested_option_count integer;
  v_base_price numeric(12,2);
  v_final_base_price numeric(12,2);
  v_extra_total numeric(12,2);
  v_unit_price numeric(12,2);
  v_line_total numeric(12,2);
  v_variant_id uuid;
  v_variant_name text;
  v_options jsonb;
  v_item_options jsonb;
  v_priced_items jsonb := '[]'::jsonb;
  v_saved_item record;
  v_saved_option record;
  v_order_item_id uuid;
begin
  if p_brand_id not in ('lanches_bem', 'good_acai') then
    raise exception 'Marca inválida' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.store_brands b
    where b.id = p_brand_id and b.is_active is true
  ) then
    raise exception 'Esta marca está temporariamente indisponível';
  end if;

  if not coalesce(private.store_accepts_orders(), false) then
    raise exception 'A loja está fechada e não está recebendo pedidos no momento.'
      using errcode = 'P0001';
  end if;

  if nullif(pg_catalog.btrim(p_customer_name), '') is null
     or nullif(pg_catalog.btrim(p_customer_phone), '') is null then
    raise exception 'Nome e telefone são obrigatórios';
  end if;

  if p_fulfillment_type is null
     or p_fulfillment_type not in ('delivery', 'pickup') then
    raise exception 'Tipo de atendimento inválido';
  end if;

  if p_items is null
     or pg_catalog.jsonb_typeof(p_items) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_items) = 0 then
    raise exception 'O pedido precisa ter itens';
  end if;

  for v_item in
    select value from pg_catalog.jsonb_array_elements(p_items)
  loop
    v_quantity := coalesce((v_item->>'quantity')::integer, 0);
    if v_quantity < 1 or v_quantity > 99 then
      raise exception 'Quantidade de produto inválida';
    end if;

    select p.id, p.name, p.price, p.brand_id
    into v_product
    from public.products p
    where p.id = (v_item->>'product_id')::uuid
      and p.brand_id = p_brand_id
      and p.available is true
      and p.visible is true;

    if not found then
      raise exception 'Produto inválido, indisponível ou pertencente a outra marca';
    end if;

    v_variant_id := null;
    v_variant_name := null;
    if nullif(v_item->>'variant_id', '') is not null then
      select pv.id, pv.name, pv.price
      into v_variant
      from public.product_variants pv
      where pv.id = (v_item->>'variant_id')::uuid
        and pv.product_id = v_product.id
        and pv.active is true;

      if not found then
        raise exception 'Tamanho ou variação inválida para o produto';
      end if;
      v_variant_id := v_variant.id;
      v_variant_name := v_variant.name;
      v_base_price := v_variant.price;
    else
      if p_brand_id = 'good_acai' and exists (
        select 1 from public.product_variants pv
        where pv.product_id = v_product.id and pv.active is true
      ) then
        raise exception 'Selecione um tamanho para este produto';
      end if;
      v_base_price := v_product.price;
    end if;

    select promo.id, promo.title, promo.discount_type, promo.discount_value
    into v_promotion
    from public.product_promotions promo
    where promo.product_id = v_product.id
      and promo.is_active is true
      and promo.starts_at <= v_checkout_at
      and promo.ends_at > v_checkout_at
    order by promo.starts_at desc, promo.created_at desc
    limit 1;

    if not found then
      v_final_base_price := v_base_price;
      v_promotion := null;
    elsif v_promotion.discount_type = 'percentage'
      and v_promotion.discount_value > 0
      and v_promotion.discount_value < 100 then
      v_final_base_price := pg_catalog.round(v_base_price * (100 - v_promotion.discount_value) / 100, 2);
    elsif v_promotion.discount_type = 'fixed_price'
      and v_promotion.discount_value > 0
      and v_promotion.discount_value < v_base_price then
      v_final_base_price := v_promotion.discount_value;
    else
      v_final_base_price := v_base_price;
      v_promotion := null;
    end if;

    v_options := coalesce(v_item->'options', '[]'::jsonb);
    if pg_catalog.jsonb_typeof(v_options) is distinct from 'array' then
      raise exception 'A lista de adicionais do produto é inválida';
    end if;

    select count(*) into v_requested_option_count
    from pg_catalog.jsonb_array_elements(v_options);

    if v_requested_option_count <> (
      select count(distinct nullif(chosen.value->>'option_id', '')::uuid)
      from pg_catalog.jsonb_array_elements(v_options) chosen(value)
    ) then
      raise exception 'Um mesmo adicional não pode ser enviado mais de uma vez; informe a quantidade no próprio adicional';
    end if;

    v_matched_option_count := 0;
    v_extra_total := 0;
    v_item_options := '[]'::jsonb;

    for v_group in
      select g.id, g.name, g.minimum_selections, g.maximum_selections, g.free_quantity
      from public.product_option_groups g
      where g.product_id = v_product.id
        and g.active is true
      order by g.display_order, g.created_at
    loop
      select coalesce(sum((chosen.value->>'quantity')::integer), 0)
      into v_group_quantity
      from pg_catalog.jsonb_array_elements(v_options) chosen(value)
      join public.product_options option_row
        on option_row.id = nullif(chosen.value->>'option_id', '')::uuid
       and option_row.group_id = v_group.id
       and option_row.active is true;

      if v_group_quantity < v_group.minimum_selections
         or v_group_quantity > v_group.maximum_selections then
        raise exception 'Seleção inválida no grupo: %', v_group.name;
      end if;

      v_remaining_free := v_group.free_quantity;

      for v_selected in
        select option_row.id, option_row.name, option_row.price_per_unit,
               option_row.max_quantity, (chosen.value->>'quantity')::integer as quantity
        from pg_catalog.jsonb_array_elements(v_options) chosen(value)
        join public.product_options option_row
          on option_row.id = nullif(chosen.value->>'option_id', '')::uuid
         and option_row.group_id = v_group.id
         and option_row.active is true
        order by option_row.display_order, option_row.created_at
      loop
        if v_selected.quantity < 1 or v_selected.quantity > v_selected.max_quantity then
          raise exception 'Quantidade inválida para o adicional: %', v_selected.name;
        end if;

        v_matched_option_count := v_matched_option_count + 1;
        v_included := least(v_selected.quantity, v_remaining_free);
        v_remaining_free := v_remaining_free - v_included;
        v_paid := v_selected.quantity - v_included;
        v_extra_total := v_extra_total + (v_paid * v_selected.price_per_unit);

        v_item_options := v_item_options || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'option_id', v_selected.id,
            'group_name_snapshot', v_group.name,
            'option_name_snapshot', v_selected.name,
            'quantity', v_selected.quantity,
            'included_quantity', v_included,
            'unit_price_snapshot', v_selected.price_per_unit,
            'line_total_snapshot', (v_paid * v_selected.price_per_unit * v_quantity)
          )
        );
      end loop;
    end loop;

    if v_matched_option_count <> v_requested_option_count then
      raise exception 'Um ou mais adicionais são inválidos, inativos ou não pertencem ao produto';
    end if;

    v_unit_price := v_final_base_price + v_extra_total;
    v_line_total := v_unit_price * v_quantity;
    v_subtotal := v_subtotal + v_line_total;

    v_priced_items := v_priced_items || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'quantity', v_quantity,
        'variant_id', v_variant_id,
        'variant_name_snapshot', v_variant_name,
        'unit_price', v_unit_price,
        'line_total', v_line_total,
        'original_unit_price', v_base_price,
        'discount_amount', (v_base_price - v_final_base_price) * v_quantity,
        'promotion_id', case when v_promotion is null then null else v_promotion.id end,
        'promotion_title', case when v_promotion is null then null else v_promotion.title end,
        'options', v_item_options
      )
    );
  end loop;

  insert into public.orders (
    brand_id, customer_name, customer_phone, fulfillment_type, delivery_address,
    notes, subtotal, delivery_fee, total, status
  )
  values (
    p_brand_id, pg_catalog.btrim(p_customer_name), pg_catalog.btrim(p_customer_phone),
    p_fulfillment_type, nullif(pg_catalog.btrim(p_delivery_address), ''),
    nullif(pg_catalog.btrim(p_notes), ''), v_subtotal, 0, v_subtotal, 'received'
  )
  returning id, order_number into v_order_id, v_order_number;

  for v_saved_item in
    select *
    from pg_catalog.jsonb_to_recordset(v_priced_items) as x(
      product_id uuid, product_name text, quantity integer, variant_id uuid,
      variant_name_snapshot text, unit_price numeric, line_total numeric,
      original_unit_price numeric, discount_amount numeric,
      promotion_id uuid, promotion_title text, options jsonb
    )
  loop
    insert into public.order_items (
      order_id, product_id, product_name, quantity, unit_price, line_total,
      promotion_id, promotion_title, original_unit_price, discount_amount,
      variant_id, variant_name_snapshot
    )
    values (
      v_order_id, v_saved_item.product_id, v_saved_item.product_name, v_saved_item.quantity,
      v_saved_item.unit_price, v_saved_item.line_total, v_saved_item.promotion_id,
      v_saved_item.promotion_title, v_saved_item.original_unit_price, v_saved_item.discount_amount,
      v_saved_item.variant_id, v_saved_item.variant_name_snapshot
    )
    returning id into v_order_item_id;

    for v_saved_option in
      select *
      from pg_catalog.jsonb_to_recordset(coalesce(v_saved_item.options, '[]'::jsonb)) as x(
        option_id uuid, group_name_snapshot text, option_name_snapshot text,
        quantity integer, included_quantity integer, unit_price_snapshot numeric,
        line_total_snapshot numeric
      )
    loop
      insert into public.order_item_options (
        order_item_id, option_id, group_name_snapshot, option_name_snapshot,
        quantity, included_quantity, unit_price_snapshot, line_total_snapshot
      )
      values (
        v_order_item_id, v_saved_option.option_id, v_saved_option.group_name_snapshot,
        v_saved_option.option_name_snapshot, v_saved_option.quantity,
        v_saved_option.included_quantity, v_saved_option.unit_price_snapshot,
        v_saved_option.line_total_snapshot
      );
    end loop;
  end loop;

  insert into public.print_jobs (order_id, status)
  values (v_order_id, 'pending');

  return pg_catalog.jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'brand_id', p_brand_id,
    'subtotal', v_subtotal,
    'total', v_subtotal,
    'items', v_priced_items
  );
end;
$function$;

revoke all on function public.create_order(text, text, text, text, text, jsonb, text) from public;
grant execute on function public.create_order(text, text, text, text, text, jsonb, text) to anon, authenticated;

-- A fila térmica recebe nome da marca e personalizações já congeladas no pedido.
create or replace function public.claim_print_job()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_job public.print_jobs%rowtype;
  v_order public.orders%rowtype;
  v_items jsonb;
  v_brand_name text;
begin
  select *
  into v_job
  from public.print_jobs
  where status = 'pending'
  order by created_at asc
  limit 1
  for update skip locked;

  if not found then
    return null;
  end if;

  update public.print_jobs
  set status = 'printing',
      started_at = now(),
      attempts = coalesce(attempts, 0) + 1,
      last_error = null
  where id = v_job.id
  returning * into v_job;

  select *
  into v_order
  from public.orders
  where id = v_job.order_id;

  select b.name into v_brand_name
  from public.store_brands b
  where b.id = v_order.brand_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_name', item.product_name,
        'quantity', item.quantity,
        'unit_price', item.unit_price,
        'line_total', item.line_total,
        'variant_name_snapshot', item.variant_name_snapshot,
        'options', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'group_name_snapshot', option_snapshot.group_name_snapshot,
              'option_name_snapshot', option_snapshot.option_name_snapshot,
              'quantity', option_snapshot.quantity,
              'included_quantity', option_snapshot.included_quantity,
              'unit_price_snapshot', option_snapshot.unit_price_snapshot,
              'line_total_snapshot', option_snapshot.line_total_snapshot
            )
            order by option_snapshot.created_at, option_snapshot.id
          )
          from public.order_item_options option_snapshot
          where option_snapshot.order_item_id = item.id
        ), '[]'::jsonb)
      )
      order by item.created_at asc, item.id
    ),
    '[]'::jsonb
  )
  into v_items
  from public.order_items item
  where item.order_id = v_job.order_id;

  return jsonb_build_object(
    'job_id', v_job.id,
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'daily_order_number', v_order.daily_order_number,
    'business_date', v_order.business_date,
    'brand_id', v_order.brand_id,
    'brand_name', coalesce(v_brand_name, 'LANCHES BEM'),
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
end;
$function$;

revoke all on function public.claim_print_job() from public;
grant execute on function public.claim_print_job() to service_role;

commit;
