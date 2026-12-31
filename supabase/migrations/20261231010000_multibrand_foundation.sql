begin;

-- Base multimarcas: os registros atuais permanecem vinculados à LANCHES BEM.
create table public.store_brands (
  id text primary key,
  name text not null,
  primary_color text not null,
  accent_color text not null,
  is_active boolean not null default true,
  display_order integer not null default 100,
  created_at timestamptz not null default now(),
  constraint store_brands_id_format check (id in ('lanches_bem', 'good_acai'))
);

insert into public.store_brands (id, name, primary_color, accent_color, display_order)
values
  ('lanches_bem', 'LANCHES BEM', '#c85a0a', '#fff0e3', 10),
  ('good_acai', 'Good Açaí', '#6d28d9', '#f3e8ff', 20)
on conflict (id) do update
set name = excluded.name,
    primary_color = excluded.primary_color,
    accent_color = excluded.accent_color,
    display_order = excluded.display_order;

alter table public.store_brands enable row level security;

drop policy if exists store_brands_public_active_select on public.store_brands;
create policy store_brands_public_active_select
  on public.store_brands for select to anon, authenticated
  using (is_active is true);

drop policy if exists store_brands_admin_manage on public.store_brands;
create policy store_brands_admin_manage
  on public.store_brands for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

grant select on public.store_brands to anon, authenticated;
grant insert, update, delete on public.store_brands to authenticated;

-- Todo o catálogo atual é preservado como LANCHES BEM.
alter table public.products
  add column brand_id text not null default 'lanches_bem'
  references public.store_brands(id) on update cascade on delete restrict;

alter table public.orders
  add column brand_id text not null default 'lanches_bem'
  references public.store_brands(id) on update cascade on delete restrict;

alter table public.cost_items
  add column brand_id text not null default 'lanches_bem'
  references public.store_brands(id) on update cascade on delete restrict;

alter table public.expenses
  add column brand_scope text not null default 'lanches_bem';

alter table public.expenses
  add constraint expenses_brand_scope_check
  check (brand_scope in ('lanches_bem', 'good_acai', 'shared'));

create index products_brand_visibility_order_idx
  on public.products (brand_id, visible, display_order, name);

create index orders_brand_business_date_idx
  on public.orders (brand_id, business_date desc, created_at desc);

create index cost_items_brand_active_name_idx
  on public.cost_items (brand_id, active, name);

create index expenses_brand_date_idx
  on public.expenses (brand_scope, expense_date desc);

-- Códigos de insumos passam a ser únicos dentro de cada marca, não entre marcas.
drop index if exists public.cost_items_code_unique;
create unique index cost_items_brand_code_unique
  on public.cost_items (brand_id, lower(code))
  where code is not null and btrim(code) <> '';

-- O rateio/cálculo passa a ter parâmetros independentes por marca.
create table public.brand_costing_settings (
  brand_id text primary key references public.store_brands(id) on update cascade on delete restrict,
  card_fee_percent numeric(7,4) not null default 0 check (card_fee_percent >= 0 and card_fee_percent < 100),
  tax_percent numeric(7,4) not null default 0 check (tax_percent >= 0 and tax_percent < 100),
  desired_profit_percent numeric(7,4) not null default 0 check (desired_profit_percent >= 0 and desired_profit_percent < 100),
  expected_monthly_units integer null check (expected_monthly_units is null or expected_monthly_units > 0),
  updated_at timestamptz not null default now()
);

insert into public.brand_costing_settings
  (brand_id, card_fee_percent, tax_percent, desired_profit_percent, expected_monthly_units, updated_at)
select 'lanches_bem', card_fee_percent, tax_percent, desired_profit_percent, expected_monthly_units, updated_at
from public.costing_settings
where id = 1
on conflict (brand_id) do nothing;

insert into public.brand_costing_settings (brand_id)
values ('good_acai')
on conflict (brand_id) do nothing;

alter table public.brand_costing_settings enable row level security;
drop policy if exists brand_costing_settings_admin_only on public.brand_costing_settings;
create policy brand_costing_settings_admin_only
  on public.brand_costing_settings for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

grant select, insert, update, delete on public.brand_costing_settings to authenticated;
revoke all on public.brand_costing_settings from anon;

-- Tamanhos/variações independentes para cada produto.
create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  price numeric(12,2) not null check (price >= 0),
  is_default boolean not null default false,
  active boolean not null default true,
  display_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_variants_product_name_unique unique (product_id, name)
);

create index product_variants_product_active_order_idx
  on public.product_variants (product_id, active, display_order);

-- Grupos configuráveis: tamanho/limites de seleção, quantidade grátis e extras.
create table public.product_option_groups (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  minimum_selections integer not null default 0 check (minimum_selections >= 0),
  maximum_selections integer not null default 1 check (maximum_selections >= minimum_selections and maximum_selections <= 99),
  free_quantity integer not null default 0 check (free_quantity >= 0 and free_quantity <= 99),
  active boolean not null default true,
  display_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index product_option_groups_product_active_order_idx
  on public.product_option_groups (product_id, active, display_order);

create table public.product_options (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.product_option_groups(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  price_per_unit numeric(12,2) not null default 0 check (price_per_unit >= 0),
  max_quantity integer not null default 99 check (max_quantity between 1 and 99),
  active boolean not null default true,
  display_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_options_group_name_unique unique (group_id, name)
);

create index product_options_group_active_order_idx
  on public.product_options (group_id, active, display_order);

-- Snapshot imutável da escolha/preço no pedido, independente de alterações futuras no cardápio.
alter table public.order_items
  add column variant_id uuid null references public.product_variants(id) on delete set null,
  add column variant_name_snapshot text null;

create table public.order_item_options (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  option_id uuid null references public.product_options(id) on delete set null,
  group_name_snapshot text not null,
  option_name_snapshot text not null,
  quantity integer not null check (quantity > 0),
  included_quantity integer not null default 0 check (included_quantity >= 0 and included_quantity <= quantity),
  unit_price_snapshot numeric(12,2) not null check (unit_price_snapshot >= 0),
  line_total_snapshot numeric(12,2) not null check (line_total_snapshot >= 0),
  created_at timestamptz not null default now()
);

create index order_item_options_order_item_idx
  on public.order_item_options (order_item_id);

-- Impede que uma ficha técnica use insumos de outra marca.
alter table public.products
  add constraint products_id_brand_id_unique unique (id, brand_id);

alter table public.cost_items
  add constraint cost_items_id_brand_id_unique unique (id, brand_id);

alter table public.product_recipe_items
  add column brand_id text not null default 'lanches_bem';

update public.product_recipe_items recipe
set brand_id = product.brand_id
from public.products product
where product.id = recipe.product_id;

create or replace function private.sync_product_recipe_brand()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_brand_id text;
begin
  select product.brand_id
    into v_brand_id
  from public.products product
  where product.id = new.product_id;

  if v_brand_id is null then
    raise exception 'Produto não encontrado para a ficha técnica';
  end if;

  new.brand_id := v_brand_id;
  return new;
end;
$function$;

drop trigger if exists product_recipe_brand_sync on public.product_recipe_items;
create trigger product_recipe_brand_sync
before insert or update of product_id, cost_item_id
on public.product_recipe_items
for each row execute function private.sync_product_recipe_brand();

alter table public.product_recipe_items
  add constraint product_recipe_items_product_brand_fk
  foreign key (product_id, brand_id)
  references public.products(id, brand_id)
  on delete cascade;

alter table public.product_recipe_items
  add constraint product_recipe_items_cost_brand_fk
  foreign key (cost_item_id, brand_id)
  references public.cost_items(id, brand_id)
  on delete restrict;

-- RLS: catálogo público só enxerga opções ativas de produtos visíveis; administração segue privada.
alter table public.product_variants enable row level security;
drop policy if exists product_variants_public_active_select on public.product_variants;
create policy product_variants_public_active_select
  on public.product_variants for select to anon, authenticated
  using (
    active is true
    and exists (
      select 1 from public.products product
      where product.id = product_id and product.visible is true
    )
  );
drop policy if exists product_variants_admin_manage on public.product_variants;
create policy product_variants_admin_manage
  on public.product_variants for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

alter table public.product_option_groups enable row level security;
drop policy if exists product_option_groups_public_active_select on public.product_option_groups;
create policy product_option_groups_public_active_select
  on public.product_option_groups for select to anon, authenticated
  using (
    active is true
    and exists (
      select 1 from public.products product
      where product.id = product_id and product.visible is true
    )
  );
drop policy if exists product_option_groups_admin_manage on public.product_option_groups;
create policy product_option_groups_admin_manage
  on public.product_option_groups for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

alter table public.product_options enable row level security;
drop policy if exists product_options_public_active_select on public.product_options;
create policy product_options_public_active_select
  on public.product_options for select to anon, authenticated
  using (
    active is true
    and exists (
      select 1
      from public.product_option_groups option_group
      join public.products product on product.id = option_group.product_id
      where option_group.id = group_id
        and option_group.active is true
        and product.visible is true
    )
  );
drop policy if exists product_options_admin_manage on public.product_options;
create policy product_options_admin_manage
  on public.product_options for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

alter table public.order_item_options enable row level security;
drop policy if exists order_item_options_admin_select on public.order_item_options;
create policy order_item_options_admin_select
  on public.order_item_options for select to authenticated
  using ((select private.is_admin()));

grant select on public.product_variants, public.product_option_groups, public.product_options to anon, authenticated;
grant select, insert, update, delete on public.product_variants, public.product_option_groups, public.product_options to authenticated;
grant select on public.order_item_options to authenticated;
revoke all on public.order_item_options from anon;

comment on table public.store_brands is 'Marcas atendidas pelo mesmo site e painel administrativo.';
comment on column public.products.brand_id is 'Marca proprietária do produto; registros existentes permanecem em lanches_bem.';
comment on column public.orders.brand_id is 'Marca do pedido, preservada no histórico.';
comment on column public.expenses.brand_scope is 'Marca da despesa: lanches_bem, good_acai ou shared.';
comment on table public.product_variants is 'Tamanhos e variações de preço por produto.';
comment on table public.product_option_groups is 'Grupos de personalização com limites e quantidade incluída.';
comment on table public.product_options is 'Opções e adicionais com preço unitário.';
comment on table public.order_item_options is 'Snapshot dos adicionais escolhidos e seus valores no momento da compra.';

commit;
