begin; 

create or replace function public.admin_save_good_acai_product(
  p_product_id uuid,
  p_product jsonb,
  p_sizes jsonb,
  p_groups jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_product_id uuid;
  v_size jsonb;
  v_group jsonb;
  v_option jsonb;
  v_group_id uuid;
  v_display_order integer := 10;
  v_base_price numeric(12,2);
begin
  if not coalesce(private.is_admin(), false) then
    raise exception 'Acesso administrativo obrigatório' using errcode = '42501';
  end if;

  if p_product is null or pg_catalog.jsonb_typeof(p_product) <> 'object'
     or p_sizes is null or pg_catalog.jsonb_typeof(p_sizes) <> 'array'
     or pg_catalog.jsonb_array_length(p_sizes) = 0
     or p_groups is null or pg_catalog.jsonb_typeof(p_groups) <> 'array' then
    raise exception 'Dados do produto, tamanhos ou grupos inválidos' using errcode = '22023';
  end if;

  v_base_price := (p_sizes->0->>'price')::numeric;
  if v_base_price <= 0 then
    raise exception 'O preço do primeiro tamanho deve ser maior que zero' using errcode = '22023';
  end if;

  if p_product_id is null then
    insert into public.products (
      brand_id, name, category, description, price, image_url,
      available, visible, display_order
    ) values (
      'good_acai',
      pg_catalog.btrim(p_product->>'name'),
      pg_catalog.btrim(p_product->>'category'),
      nullif(pg_catalog.btrim(p_product->>'description'), ''),
      v_base_price,
      nullif(pg_catalog.btrim(p_product->>'image_url'), ''),
      coalesce((p_product->>'available')::boolean, true),
      coalesce((p_product->>'visible')::boolean, true),
      coalesce((p_product->>'display_order')::integer, 100)
    )
    returning id into v_product_id;
  else
    update public.products
    set name = pg_catalog.btrim(p_product->>'name'),
        category = pg_catalog.btrim(p_product->>'category'),
        description = nullif(pg_catalog.btrim(p_product->>'description'), ''),
        price = v_base_price,
        image_url = nullif(pg_catalog.btrim(p_product->>'image_url'), ''),
        available = coalesce((p_product->>'available')::boolean, true),
        visible = coalesce((p_product->>'visible')::boolean, true),
        display_order = coalesce((p_product->>'display_order')::integer, 100)
    where id = p_product_id and brand_id = 'good_acai'
    returning id into v_product_id;

    if v_product_id is null then
      raise exception 'Produto Good Açaí não encontrado' using errcode = 'P0002';
    end if;

    delete from public.product_variants where product_id = v_product_id;
    delete from public.product_option_groups where product_id = v_product_id;
  end if;

  for v_size in
    select value from pg_catalog.jsonb_array_elements(p_sizes)
  loop
    insert into public.product_variants (
      product_id, name, price, is_default, active, display_order
    ) values (
      v_product_id,
      pg_catalog.btrim(v_size->>'name'),
      (v_size->>'price')::numeric,
      coalesce((v_size->>'is_default')::boolean, false),
      coalesce((v_size->>'active')::boolean, true),
      coalesce((v_size->>'display_order')::integer, v_display_order)
    );
    v_display_order := v_display_order + 10;
  end loop;

  v_display_order := 10;
  for v_group in
    select value from pg_catalog.jsonb_array_elements(p_groups)
  loop
    insert into public.product_option_groups (
      product_id, name, minimum_selections, maximum_selections,
      free_quantity, active, display_order
    ) values (
      v_product_id,
      pg_catalog.btrim(v_group->>'name'),
      coalesce((v_group->>'minimum_selections')::integer, 0),
      coalesce((v_group->>'maximum_selections')::integer, 1),
      coalesce((v_group->>'free_quantity')::integer, 0),
      coalesce((v_group->>'active')::boolean, true),
      coalesce((v_group->>'display_order')::integer, v_display_order)
    )
    returning id into v_group_id;

    for v_option in
      select value from pg_catalog.jsonb_array_elements(coalesce(v_group->'options', '[]'::jsonb))
    loop
      insert into public.product_options (
        group_id, name, price_per_unit, max_quantity, active, display_order
      ) values (
        v_group_id,
        pg_catalog.btrim(v_option->>'name'),
        coalesce((v_option->>'price_per_unit')::numeric, 0),
        coalesce((v_option->>'max_quantity')::integer, 99),
        coalesce((v_option->>'active')::boolean, true),
        coalesce((v_option->>'display_order')::integer, 100)
      );
    end loop;
    v_display_order := v_display_order + 10;
  end loop;

  return v_product_id;
end;
$function$;

revoke all on function public.admin_save_good_acai_product(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.admin_save_good_acai_product(uuid, jsonb, jsonb, jsonb) to authenticated;

comment on function public.admin_save_good_acai_product(uuid, jsonb, jsonb, jsonb)
is 'Cria ou atualiza atomicamente produtos, tamanhos e grupos de opções exclusivos da Good Açaí.';

commit;
