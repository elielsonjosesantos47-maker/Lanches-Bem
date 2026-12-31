create or replace function public.create_order(
  p_customer_name text,
  p_customer_phone text,
  p_fulfillment_type text,
  p_delivery_address text,
  p_notes text,
  p_items jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select public.create_order(
    p_customer_name,
    p_customer_phone,
    p_fulfillment_type,
    p_delivery_address,
    p_notes,
    p_items,
    'lanches_bem'
  );
$function$;

revoke all on function public.create_order(text, text, text, text, text, jsonb) from public;
grant execute on function public.create_order(text, text, text, text, text, jsonb) to anon, authenticated;

comment on function public.create_order(text, text, text, text, text, jsonb)
is 'Compatibilidade do checkout legado: encaminha explicitamente todos os pedidos para LANCHES BEM.';
