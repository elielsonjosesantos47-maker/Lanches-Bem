do $repair$
declare
  v_definition text;
begin
  v_definition := pg_get_functiondef(
    'public.create_order(text,text,text,text,text,jsonb,text)'::regprocedure
  );

  if position('v_promotion record;' in v_definition) = 0
     or position('into v_promotion' in v_definition) = 0
     or position('v_promotion := null;' in v_definition) = 0 then
    raise exception 'A definição atual de create_order não corresponde ao formato esperado; nenhuma alteração foi aplicada.';
  end if;

  v_definition := replace(
    v_definition,
    '  v_promotion record;',
    '  v_promotion_id uuid;
  v_promotion_title text;
  v_promotion_discount_type text;
  v_promotion_discount_value numeric;'
  );

  v_definition := replace(
    v_definition,
    '    into v_promotion',
    '    into v_promotion_id, v_promotion_title, v_promotion_discount_type, v_promotion_discount_value'
  );

  v_definition := replace(v_definition, 'v_promotion.discount_type', 'v_promotion_discount_type');
  v_definition := replace(v_definition, 'v_promotion.discount_value', 'v_promotion_discount_value');

  v_definition := replace(
    v_definition,
    'v_promotion := null;',
    'v_promotion_id := null;
      v_promotion_title := null;'
  );

  v_definition := replace(
    v_definition,
    'case when v_promotion is null then null else v_promotion.id end',
    'v_promotion_id'
  );
  v_definition := replace(
    v_definition,
    'case when v_promotion is null then null else v_promotion.title end',
    'v_promotion_title'
  );

  if position('v_promotion record;' in v_definition) > 0
     or position('v_promotion.' in v_definition) > 0
     or position('v_promotion := null;' in v_definition) > 0 then
    raise exception 'A transformação da função ficou incompleta; nenhuma alteração foi aplicada.';
  end if;

  execute v_definition;
end;
$repair$;
