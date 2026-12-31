create index if not exists order_items_variant_id_idx
  on public.order_items (variant_id)
  where variant_id is not null;

create index if not exists order_item_options_option_id_idx
  on public.order_item_options (option_id)
  where option_id is not null;

create index if not exists product_recipe_items_cost_brand_idx
  on public.product_recipe_items (cost_item_id, brand_id);

create index if not exists product_recipe_items_product_brand_idx
  on public.product_recipe_items (product_id, brand_id);
