begin;

create table if not exists public.costing_settings (
  id smallint primary key default 1 check (id = 1),
  card_fee_percent numeric(7,4) not null default 0 check (card_fee_percent >= 0 and card_fee_percent < 100),
  tax_percent numeric(7,4) not null default 0 check (tax_percent >= 0 and tax_percent < 100),
  desired_profit_percent numeric(7,4) not null default 0 check (desired_profit_percent >= 0 and desired_profit_percent < 100),
  expected_monthly_units integer null check (expected_monthly_units is null or expected_monthly_units > 0),
  updated_at timestamptz not null default now()
);

insert into public.costing_settings (id)
values (1)
on conflict (id) do nothing;

create table if not exists public.cost_items (
  id uuid primary key default gen_random_uuid(),
  code text null check (code is null or char_length(btrim(code)) <= 30),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  category text not null check (category in ('ingredient', 'packaging')),
  unit text not null check (unit in ('g', 'ml', 'un')),
  package_quantity numeric(14,3) not null check (package_quantity > 0),
  package_cost numeric(14,4) not null check (package_cost >= 0),
  active boolean not null default true,
  notes text null check (notes is null or char_length(notes) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists cost_items_code_unique
  on public.cost_items (lower(code))
  where code is not null and btrim(code) <> '';

create index if not exists cost_items_active_category_idx
  on public.cost_items (active, category, name);

create table if not exists public.product_recipe_items (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  cost_item_id uuid not null references public.cost_items(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  notes text null check (notes is null or char_length(notes) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_recipe_items_product_cost_item_unique unique (product_id, cost_item_id)
);

create index if not exists product_recipe_items_product_idx
  on public.product_recipe_items (product_id);

create index if not exists product_recipe_items_cost_item_idx
  on public.product_recipe_items (cost_item_id);

alter table public.costing_settings enable row level security;
alter table public.cost_items enable row level security;
alter table public.product_recipe_items enable row level security;

drop policy if exists costing_settings_admin_only on public.costing_settings;
create policy costing_settings_admin_only
  on public.costing_settings
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists cost_items_admin_only on public.cost_items;
create policy cost_items_admin_only
  on public.cost_items
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists product_recipe_items_admin_only on public.product_recipe_items;
create policy product_recipe_items_admin_only
  on public.product_recipe_items
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

revoke all on table public.costing_settings from anon;
revoke all on table public.cost_items from anon;
revoke all on table public.product_recipe_items from anon;

grant select, insert, update, delete on table public.costing_settings to authenticated;
grant select, insert, update, delete on table public.cost_items to authenticated;
grant select, insert, update, delete on table public.product_recipe_items to authenticated;

comment on table public.cost_items is 'Insumos e embalagens usados nas fichas técnicas; acesso exclusivo ao administrador.';
comment on table public.product_recipe_items is 'Composição das fichas técnicas dos produtos; quantidades na unidade-base g, ml ou un.';
comment on table public.costing_settings is 'Parâmetros administrativos de taxas, margem desejada e volume mensal estimado.';

commit;
