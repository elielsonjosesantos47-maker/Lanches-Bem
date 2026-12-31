create or replace function private.infer_order_payment_method()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.payment_method is null and new.notes is not null then
    if new.notes ilike '%Pagamento: Pix%' then
      new.payment_method := 'pix';
    elsif new.notes ilike '%Pagamento: Dinheiro%' then
      new.payment_method := 'cash';
    elsif new.notes ilike '%Pagamento: Cartão%' then
      new.payment_method := 'other';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists orders_infer_payment_method on public.orders;
create trigger orders_infer_payment_method
before insert on public.orders
for each row execute function private.infer_order_payment_method();
