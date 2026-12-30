begin;

create table if not exists public.order_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  reason text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create index if not exists order_refunds_order_id_created_at_idx
  on public.order_refunds(order_id, created_at desc);

alter table public.order_refunds enable row level security;
revoke all on public.order_refunds from anon, authenticated;
grant select on public.order_refunds to authenticated;

drop policy if exists "Admins can read order refunds" on public.order_refunds;
create policy "Admins can read order refunds"
  on public.order_refunds for select to authenticated
  using ((select private.is_admin()));

create or replace function public.admin_register_order_refund(
  p_order_id uuid,
  p_amount numeric,
  p_reason text default null
)
returns table(refunded_amount numeric, payment_status text)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_prior numeric(12,2);
  v_next numeric(12,2);
begin
  if auth.uid() is null or not coalesce(private.is_admin(), false) then
    raise exception 'Acesso administrativo necessário' using errcode = '42501';
  end if;

  if p_order_id is null or p_amount is null or p_amount <= 0 then
    raise exception 'Informe um pedido e um valor de estorno válido';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Pedido não encontrado';
  end if;

  if v_order.payment_status not in ('paid', 'refunded') then
    raise exception 'Somente pagamentos confirmados podem ser estornados';
  end if;

  select coalesce(sum(r.amount), 0)
    into v_prior
  from public.order_refunds r
  where r.order_id = p_order_id;

  -- Preserve any legacy amount already stored before this ledger existed.
  v_prior := greatest(v_prior, coalesce(v_order.refunded_amount, 0));
  v_next := round(v_prior + p_amount, 2);

  if v_next > v_order.total then
    raise exception 'O estorno acumulado não pode ultrapassar o total do pedido';
  end if;

  insert into public.order_refunds(order_id, amount, reason, created_by)
  values (p_order_id, round(p_amount, 2), nullif(pg_catalog.btrim(p_reason), ''), auth.uid());

  update public.orders
  set refunded_amount = v_next,
      payment_status = case when v_next >= v_order.total then 'refunded' else 'paid' end
  where id = p_order_id;

  return query select v_next,
    case when v_next >= v_order.total then 'refunded'::text else 'paid'::text end;
end;
$function$;

revoke all on function public.admin_register_order_refund(uuid,numeric,text) from public, anon;
grant execute on function public.admin_register_order_refund(uuid,numeric,text) to authenticated;

commit;
