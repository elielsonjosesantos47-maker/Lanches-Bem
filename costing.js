(() => {
'use strict';
const $c = id => document.getElementById(id);
const costingState = { brandId: 'lanches_bem', items: [], recipes: [], products: [], settings: null, fixedExpenses: [], fixedExpenseTotal: 0 };
const COSTING_UNIT_LABELS = { g: 'g', ml: 'ml', un: 'un' };

const COSTING_PREVIEW_KEY = 'goodAcaiCostingPreviewV1';
function costingPreviewRead() {
  try {
    const value = JSON.parse(localStorage.getItem(COSTING_PREVIEW_KEY) || 'null');
    if (value && typeof value === 'object') return value;
  } catch (_) {}
  return { items: [], recipes: [], expenses: [], settings: { card_fee_percent: 0, tax_percent: 0, desired_profit_percent: 0, expected_monthly_units: null } };
}
function costingPreviewSave(value) {
  localStorage.setItem(COSTING_PREVIEW_KEY, JSON.stringify(value));
}
function costingIsGoodAcai() {
  return costingState.brandId === 'good_acai';
}
function costingRenderPreviewExpenses() {
  const body = $c('gaCostExpenseList');
  if (!body) return;
  const preview = costingPreviewRead();
  body.innerHTML = (preview.expenses || []).slice().sort((a,b) => String(b.expense_date).localeCompare(String(a.expense_date))).map(expense =>
    '<tr><td>' + esc(expense.expense_date) + '</td><td>' + esc(expense.description) + '</td><td>' +
    (expense.expense_type === 'fixed' ? 'Fixa' : 'Variável') + '</td><td>' +
    (expense.brand_scope === 'shared' ? 'Compartilhada • 50% por marca' : 'Good Açaí • 100%') +
    '</td><td class="num">' + costingMoney(expense.amount) + '</td><td><button type="button" class="secondary" data-ga-cost-expense-delete="' + esc(expense.id) + '">Excluir</button></td></tr>'
  ).join('') || '<tr><td colspan="6" class="empty">Nenhuma despesa Good Açaí cadastrada nesta prévia.</td></tr>';
}

function costingMoney(value) { return brl(Number(value) || 0); }
function costingNumber(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }
function costingUnitCost(item) {
  const quantity = costingNumber(item.package_quantity);
  return quantity > 0 ? costingNumber(item.package_cost) / quantity : 0;
}
function costingLocalDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}
function costingMonthRange() {
  const now = new Date();
  return { from: costingLocalDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: costingLocalDate(now) };
}
function costingFixedAllocation() {
  const expected = Number(costingState.settings?.expected_monthly_units || 0);
  if (costingState.fixedExpenseTotal <= 0) return 0;
  return expected > 0 ? costingState.fixedExpenseTotal / expected : null;
}
function costingRates() {
  return {
    fees: (costingNumber(costingState.settings?.card_fee_percent) + costingNumber(costingState.settings?.tax_percent)) / 100,
    target: costingNumber(costingState.settings?.desired_profit_percent) / 100
  };
}
function costingProductRecipe(productId) {
  return costingState.recipes.filter(row => row.product_id === productId);
}
function costingDirectCost(productId) {
  const rows = costingProductRecipe(productId);
  if (!rows.length) return null;
  return rows.reduce((sum, row) => {
    const item = costingState.items.find(x => x.id === row.cost_item_id);
    return sum + (item ? costingNumber(row.quantity) * costingUnitCost(item) : 0);
  }, 0);
}
function costingCompute(product) {
  const direct = costingDirectCost(product.id);
  const fixed = costingFixedAllocation();
  const price = costingNumber(product.price);
  const rates = costingRates();
  const complete = direct !== null && fixed !== null;
  const fees = price * rates.fees;
  const profit = complete ? price - direct - fixed - fees : null;
  const margin = complete && price > 0 ? profit / price * 100 : null;
  const denominator = 1 - rates.fees - rates.target;
  const suggested = complete && denominator > 0 ? (direct + fixed) / denominator : null;
  return { direct, fixed, fees, profit, margin, suggested, complete, hasRecipe: direct !== null };
}
function costingSetMessage(message, isError = false) {
  const node = $c('costingMessage');
  if (!node) return;
  node.textContent = message;
  node.style.color = isError ? '#b42318' : '';
}
function costingSwitchTab(tab) {
  document.querySelectorAll('[data-cost-tab]').forEach(button => {
    const active = button.dataset.costTab === tab;
    button.classList.toggle('active', active);
    button.classList.toggle('secondary', !active);
  });
  document.querySelectorAll('.costing-panel').forEach(panel => panel.classList.add('hidden'));
  const selected = $c('costingPanel' + tab.charAt(0).toUpperCase() + tab.slice(1));
  if (selected) selected.classList.remove('hidden');
  if (tab === 'pricing') costingRenderPricing();
  if (tab === 'sales') costingRenderSales();
}
function costingPopulateSelects() {
  const productSelect = $c('costRecipeProduct');
  const selectedProduct = productSelect.value;
  productSelect.innerHTML = '<option value="">Selecione um produto</option>' + costingState.products.map(p =>
    '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>').join('');
  if (costingState.products.some(p => p.id === selectedProduct)) productSelect.value = selectedProduct;
  const itemSelect = $c('costRecipeItem');
  const selectedItem = itemSelect.value;
  itemSelect.innerHTML = '<option value="">Selecione um insumo ativo</option>' + costingState.items.filter(x => x.active).map(item =>
    '<option value="' + esc(item.id) + '">' + esc(item.name) + ' (' + COSTING_UNIT_LABELS[item.unit] + ')</option>').join('');
  if (costingState.items.some(x => x.id === selectedItem && x.active)) itemSelect.value = selectedItem;
}
function costingRenderItems() {
  const rows = costingState.items.slice().sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  $c('costItemsSummary').textContent = rows.length + ' registro(s)';
  $c('costItemsList').innerHTML = rows.map(item => {
    const unit = COSTING_UNIT_LABELS[item.unit] || item.unit;
    return '<tr><td><strong>' + esc(item.name) + '</strong><br><span class="muted">' + esc(item.code || 'Sem código') + '</span></td>' +
      '<td>' + (item.category === 'packaging' ? 'Embalagem' : 'Ingrediente') + '</td><td>' + esc(unit) + '</td>' +
      '<td class="num">' + costingNumber(item.package_quantity).toLocaleString('pt-BR') + '</td>' +
      '<td class="num">' + costingMoney(item.package_cost) + '</td><td class="num">' + costingMoney(costingUnitCost(item)) + ' / ' + esc(unit) + '</td>' +
      '<td><span class="product-state ' + (item.active ? '' : 'off') + '">' + (item.active ? 'Ativo' : 'Inativo') + '</span></td>' +
      '<td><div class="actions"><button type="button" class="secondary" data-cost-item-edit="' + item.id + '">Editar</button>' +
      '<button type="button" class="secondary" data-cost-item-toggle="' + item.id + '">' + (item.active ? 'Desativar' : 'Ativar') + '</button></div></td></tr>';
  }).join('') || '<tr><td colspan="8" class="empty">Nenhum insumo cadastrado. Cadastre o primeiro acima.</td></tr>';
}
function costingResetItemForm() {
  $c('costItemForm').reset();
  $c('costItemId').value = '';
  $c('costItemFormTitle').textContent = 'Cadastrar insumo ou embalagem';
  $c('costItemSave').textContent = 'Salvar insumo';
  $c('costItemCancel').classList.add('hidden');
  $c('costItemMessage').textContent = '';
}
function costingRenderRecipe() {
  const productId = $c('costRecipeProduct').value;
  const product = costingState.products.find(p => p.id === productId);
  if (!product) {
    $c('costRecipeList').innerHTML = '<tr><td colspan="6" class="empty">Selecione um produto para consultar sua ficha.</td></tr>';
    $c('costRecipeProductCost').textContent = '';
    return;
  }
  const rows = costingProductRecipe(productId);
  let total = 0;
  $c('costRecipeList').innerHTML = rows.map(row => {
    const item = costingState.items.find(x => x.id === row.cost_item_id);
    const unitCost = item ? costingUnitCost(item) : 0;
    const lineCost = unitCost * costingNumber(row.quantity);
    total += lineCost;
    return '<tr><td>' + esc(item?.name || 'Insumo não encontrado') + '</td>' +
      '<td>' + costingNumber(row.quantity).toLocaleString('pt-BR') + ' ' + esc(item?.unit || '') + '</td>' +
      '<td class="num">' + costingMoney(unitCost) + ' / ' + esc(item?.unit || '') + '</td>' +
      '<td class="num">' + costingMoney(lineCost) + '</td><td>' + esc(row.notes || '—') + '</td>' +
      '<td><button type="button" class="secondary" data-cost-recipe-delete="' + row.id + '">Remover</button></td></tr>';
  }).join('') || '<tr><td colspan="6" class="empty">Esta ficha ainda não possui insumos.</td></tr>';
  $c('costRecipeProductCost').textContent = 'Custo direto por unidade: ' + costingMoney(total);
}
function costingRenderOverview() {
  const activeItems = costingState.items.filter(x => x.active);
  const productIds = new Set(costingState.recipes.map(x => x.product_id));
  const productsWithRecipe = costingState.products.filter(p => productIds.has(p.id));
  const directCosts = productsWithRecipe.map(p => costingDirectCost(p.id)).filter(x => x !== null);
  const avg = directCosts.length ? directCosts.reduce((sum, n) => sum + n, 0) / directCosts.length : null;
  $c('costOverviewItems').textContent = String(activeItems.length);
  $c('costOverviewRecipes').textContent = productsWithRecipe.length + ' / ' + costingState.products.length;
  $c('costOverviewAverage').textContent = avg === null ? '—' : costingMoney(avg);
  $c('costOverviewFixed').textContent = costingMoney(costingState.fixedExpenseTotal);
  $c('costOverviewProducts').innerHTML = productsWithRecipe.map(product => {
    const result = costingCompute(product);
    return '<tr><td>' + esc(product.name) + '</td><td class="num">' + costingMoney(result.direct) + '</td>' +
      '<td class="num">' + costingMoney(product.price) + '</td><td class="num">' +
      (result.margin === null ? '—' : result.margin.toFixed(1).replace('.', ',') + '%') + '</td>' +
      '<td><span class="product-state ' + (result.complete ? '' : 'off') + '">' + (result.complete ? 'Calculado' : 'Configurar rateio') + '</span></td></tr>';
  }).join('') || '<tr><td colspan="5" class="empty">Nenhum produto tem ficha técnica cadastrada.</td></tr>';
}
function costingRenderPricing() {
  if (!$c('costPricingList')) return;
  $c('costPricingList').innerHTML = costingState.products.map(product => {
    const r = costingCompute(product);
    const status = !r.hasRecipe ? 'Cadastre a ficha técnica' : (r.fixed === null ? 'Informe o volume mensal' : (1 - costingRates().fees - costingRates().target <= 0 ? 'Revise taxas e margem' : ''));
    return '<tr><td><strong>' + esc(product.name) + '</strong>' + (status ? '<br><span class="muted">' + status + '</span>' : '') + '</td>' +
      '<td class="num">' + costingMoney(product.price) + '</td><td class="num">' + (r.direct === null ? '—' : costingMoney(r.direct)) + '</td>' +
      '<td class="num">' + (r.fixed === null ? '—' : costingMoney(r.fixed)) + '</td><td class="num">' + costingMoney(r.fees) + '</td>' +
      '<td class="num">' + (r.profit === null ? '—' : costingMoney(r.profit)) + '</td>' +
      '<td class="num">' + (r.margin === null ? '—' : r.margin.toFixed(1).replace('.', ',') + '%') + '</td>' +
      '<td class="num"><strong>' + (r.suggested === null ? '—' : costingMoney(r.suggested)) + '</strong></td></tr>';
  }).join('') || '<tr><td colspan="8" class="empty">Nenhum produto cadastrado.</td></tr>';
}
function costingRenderSales() {
  const from = $c('costSalesFrom').value;
  const to = $c('costSalesTo').value;
  if (from && to && from > to) {
    $c('costSalesMessage').textContent = 'A data inicial não pode ser posterior à data final.';
    return;
  }
  const grouped = new Map();
  if (costingIsGoodAcai()) {
    let previewOrders = [];
    try { previewOrders = JSON.parse(localStorage.getItem('goodAcaiPreviewOrders') || '[]'); } catch (_) {}
    previewOrders.filter(order => {
      const orderDate = String(order.created_at || '').slice(0, 10);
      return (!from || orderDate >= from) && (!to || orderDate <= to);
    }).forEach(order => (order.lines || []).forEach(item => {
      const key = item.product_id || ('name:' + item.name);
      const current = grouped.get(key) || { productId: item.product_id, name: item.name, units: 0, revenue: 0 };
      current.units += costingNumber(item.quantity);
      current.revenue += costingNumber(item.line_total);
      grouped.set(key, current);
    }));
  } else {
    const validOrders = allOrders.filter(order => {
      const orderDate = order.business_date || String(order.created_at || '').slice(0, 10);
      return !isCancelled(order.status) && (!from || orderDate >= from) && (!to || orderDate <= to);
    });
    const validOrderIds = new Set(validOrders.map(order => order.id));
    for (const item of allItems) {
      if (!validOrderIds.has(item.order_id)) continue;
      const key = item.product_id || ('name:' + item.product_name);
      const current = grouped.get(key) || { productId: item.product_id, name: item.product_name, units: 0, revenue: 0 };
      current.units += costingNumber(item.quantity);
      current.revenue += costingNumber(item.line_total);
      grouped.set(key, current);
    }
  }
  const fixed = costingFixedAllocation();
  const feeRate = costingRates().fees;
  let totalUnits = 0, totalRevenue = 0, totalCost = 0, totalProfit = 0, incomplete = false;
  const rows = [...grouped.values()].map(row => {
    totalUnits += row.units;
    totalRevenue += row.revenue;
    const product = costingState.products.find(p => p.id === row.productId);
    const direct = product ? costingDirectCost(product.id) : null;
    if (direct === null || fixed === null) {
      incomplete = true;
      return { ...row, cost: null, profit: null };
    }
    const cost = row.units * (direct + fixed) + row.revenue * feeRate;
    const profit = row.revenue - cost;
    totalCost += cost;
    totalProfit += profit;
    return { ...row, cost, profit };
  }).sort((a, b) => b.units - a.units);
  $c('costSalesUnits').textContent = totalUnits.toLocaleString('pt-BR');
  $c('costSalesRevenue').textContent = costingMoney(totalRevenue);
  $c('costSalesCost').textContent = incomplete ? 'Parcial' : costingMoney(totalCost);
  $c('costSalesProfit').textContent = incomplete ? 'Parcial' : costingMoney(totalProfit);
  $c('costSalesList').innerHTML = rows.map(row =>
    '<tr><td>' + esc(row.name || 'Produto') + '</td><td class="num">' + row.units.toLocaleString('pt-BR') + '</td>' +
    '<td class="num">' + costingMoney(row.revenue) + '</td><td class="num">' + (row.cost === null ? '—' : costingMoney(row.cost)) + '</td>' +
    '<td class="num">' + (row.profit === null ? '—' : costingMoney(row.profit)) + '</td></tr>'
  ).join('') || '<tr><td colspan="5" class="empty">Nenhum item vendido no período escolhido.</td></tr>';
  $c('costSalesMessage').textContent = incomplete
    ? 'Há produtos vendidos sem ficha técnica completa ou sem rateio fixo configurado. O resultado total aparece como parcial; complete os cadastros para calcular.'
    : 'Estimativa calculada com as fichas e os parâmetros atuais. O rateio fixo usa as despesas do mês atual, mesmo ao consultar vendas anteriores. A taxa média é aplicada sobre o faturamento de produtos; não inclui a taxa de entrega como receita.';
}
async function costingLoad() {
  costingSetMessage('Carregando insumos, receitas, produtos e parâmetros...');
  const month = costingMonthRange();
  if (costingIsGoodAcai()) {
    const preview = costingPreviewRead();
    const catalog = Array.isArray(window.goodAcaiPreviewCatalog) ? window.goodAcaiPreviewCatalog : [];
    costingState.items = preview.items || [];
    costingState.recipes = preview.recipes || [];
    costingState.products = catalog.map(product => ({
      id: product.id, name: product.name, category: product.category,
      price: Number(product.price || product.sizes?.[0]?.price || 0),
      visible: product.visible !== false, display_order: product.display_order || 1000
    }));
    costingState.settings = preview.settings || { card_fee_percent: 0, tax_percent: 0, desired_profit_percent: 0, expected_monthly_units: null };
    costingState.fixedExpenses = (preview.expenses || []).filter(expense =>
      expense.expense_type === 'fixed' && expense.expense_date >= month.from && expense.expense_date <= month.to
    );
    costingState.fixedExpenseTotal = costingState.fixedExpenses.reduce((sum, expense) =>
      sum + costingNumber(expense.amount) * (expense.brand_scope === 'shared' ? 0.5 : 1), 0
    );
    $c('costCardFee').value = costingState.settings.card_fee_percent ?? 0;
    $c('costTax').value = costingState.settings.tax_percent ?? 0;
    $c('costTargetProfit').value = costingState.settings.desired_profit_percent ?? 0;
    $c('costMonthlyUnits').value = costingState.settings.expected_monthly_units || '';
    const range = costingMonthRange();
    $c('costSalesFrom').value = $c('costSalesFrom').value || range.from;
    $c('costSalesTo').value = $c('costSalesTo').value || range.to;
    $c('gaCostExpensePanel')?.classList.remove('hidden');
    if ($c('costingBrandNotice')) $c('costingBrandNotice').textContent = 'Good Açaí: custos, receitas e despesas ficam salvos somente nesta prévia local.';
    costingRenderPreviewExpenses();
    costingPopulateSelects();
    costingRenderItems();
    costingRenderOverview();
    costingRenderRecipe();
    costingRenderPricing();
    costingRenderSales();
    costingSetMessage('Good Açaí — dados demonstrativos locais. Despesas fixas alocadas nesta marca: ' + costingMoney(costingState.fixedExpenseTotal) + ' no mês atual (despesas compartilhadas rateadas em 50%).');
    return;
  }
  $c('gaCostExpensePanel')?.classList.add('hidden');
  if ($c('costingBrandNotice')) $c('costingBrandNotice').textContent = 'LANCHES BEM: dados reais da operação atual, preservados como estão.';

  const results = await Promise.all([
    db.from('cost_items').select('id,code,name,category,unit,package_quantity,package_cost,active,notes,created_at,updated_at').order('name'),
    db.from('product_recipe_items').select('id,product_id,cost_item_id,quantity,notes,created_at,updated_at'),
    db.from('products').select('id,name,category,price,visible,display_order').order('category').order('display_order').order('name'),
    db.from('costing_settings').select('id,card_fee_percent,tax_percent,desired_profit_percent,expected_monthly_units,updated_at').eq('id', 1).single(),
    db.from('expenses').select('id,expense_date,description,amount,expense_type').eq('expense_type', 'fixed').gte('expense_date', month.from).lte('expense_date', month.to)
  ]);
  for (const result of results) if (result.error) throw result.error;
  costingState.items = results[0].data || [];
  costingState.recipes = results[1].data || [];
  costingState.products = results[2].data || [];
  costingState.settings = results[3].data || { card_fee_percent: 0, tax_percent: 0, desired_profit_percent: 0, expected_monthly_units: null };
  costingState.fixedExpenses = results[4].data || [];
  costingState.fixedExpenseTotal = costingState.fixedExpenses.reduce((sum, expense) => sum + costingNumber(expense.amount), 0);
  $c('costCardFee').value = costingState.settings.card_fee_percent ?? 0;
  $c('costTax').value = costingState.settings.tax_percent ?? 0;
  $c('costTargetProfit').value = costingState.settings.desired_profit_percent ?? 0;
  $c('costMonthlyUnits').value = costingState.settings.expected_monthly_units || '';
  const range = costingMonthRange();
  $c('costSalesFrom').value = $c('costSalesFrom').value || range.from;
  $c('costSalesTo').value = $c('costSalesTo').value || range.to;
  costingPopulateSelects();
  costingRenderItems();
  costingRenderOverview();
  costingRenderRecipe();
  costingRenderPricing();
  costingRenderSales();
  costingSetMessage('Dados atualizados. Despesas fixas consideradas: ' + costingMoney(costingState.fixedExpenseTotal) + ' no mês atual.');
}
$c('costingOpen').addEventListener('click', async () => {
  $c('mainDashboardView').classList.add('hidden');
  ['productsView','promotionsView','expensesView','activityView'].forEach(id => $c(id)?.classList.add('hidden'));
  $c('costingView').classList.remove('hidden');
  try { await costingLoad(); } catch (error) {
    console.error('Falha ao carregar ficha técnica e precificação:', error);
    costingSetMessage('Não foi possível carregar os dados. Confira se a migração do módulo foi aplicada e se o acesso administrativo está ativo.', true);
  }
});
$c('costingBack').addEventListener('click', () => {
  $c('costingView').classList.add('hidden');
  $c('mainDashboardView').classList.remove('hidden');
});
$c('costingReload').addEventListener('click', async () => {
  try { await costingLoad(); } catch (error) { console.error(error); costingSetMessage('Falha ao atualizar os dados.', true); }
});
document.querySelectorAll('[data-cost-tab]').forEach(button => button.addEventListener('click', () => costingSwitchTab(button.dataset.costTab)));
$c('costItemForm').addEventListener('submit', async event => {
  event.preventDefault();
  const id = $c('costItemId').value;
  const payload = {
    code: $c('costItemCode').value.trim() || null,
    name: $c('costItemName').value.trim(),
    category: $c('costItemCategory').value,
    unit: $c('costItemUnit').value,
    package_quantity: Number($c('costItemPackageQuantity').value),
    package_cost: Number($c('costItemPackageCost').value),
    notes: $c('costItemNotes').value.trim() || null,
    updated_at: new Date().toISOString()
  };
  if (!payload.name || !Number.isFinite(payload.package_quantity) || payload.package_quantity <= 0 || !Number.isFinite(payload.package_cost) || payload.package_cost < 0) {
    $c('costItemMessage').textContent = 'Confira o nome, a quantidade e o preço da embalagem.';
    return;
  }
  const existingItem = id ? costingState.items.find(item => item.id === id) : null;
  const itemHasRecipe = id && costingState.recipes.some(row => row.cost_item_id === id);
  if (existingItem && itemHasRecipe && existingItem.unit !== payload.unit) {
    $c('costItemMessage').textContent = 'A unidade-base não pode ser alterada porque este insumo já está em fichas técnicas. Cadastre um novo insumo com a unidade correta.';
    return;
  }
  $c('costItemSave').disabled = true;
  try {
    if (costingIsGoodAcai()) {
      const preview = costingPreviewRead();
      const previewId = id || ('ga-cost-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8));
      const existingIndex = preview.items.findIndex(item => item.id === previewId);
      const itemPayload = { ...payload, id: previewId, active: existingItem ? existingItem.active : true };
      if (existingIndex >= 0) preview.items[existingIndex] = itemPayload;
      else preview.items.push(itemPayload);
      costingPreviewSave(preview);
      costingResetItemForm();
      await costingLoad();
      costingSwitchTab('items');
      $c('costItemMessage').textContent = id ? 'Insumo Good Açaí atualizado na prévia local.' : 'Insumo Good Açaí cadastrado na prévia local.';
      return;
    }
    const result = id
      ? await db.from('cost_items').update(payload).eq('id', id).select('id').single()
      : await db.from('cost_items').insert(payload).select('id').single();
    if (result.error) throw result.error;
    costingResetItemForm();
    await costingLoad();
    costingSwitchTab('items');
    $c('costItemMessage').textContent = id ? 'Insumo atualizado.' : 'Insumo cadastrado.';
  } catch (error) {
    console.error(error);
    $c('costItemMessage').textContent = 'Não foi possível salvar: ' + (error.message || 'verifique os dados e as permissões.');
  } finally { $c('costItemSave').disabled = false; }
});
$c('costItemCancel').addEventListener('click', costingResetItemForm);
$c('costItemsList').addEventListener('click', async event => {
  const edit = event.target.closest('[data-cost-item-edit]');
  const toggle = event.target.closest('[data-cost-item-toggle]');
  if (edit) {
    const item = costingState.items.find(x => x.id === edit.dataset.costItemEdit);
    if (!item) return;
    $c('costItemId').value = item.id;
    $c('costItemCode').value = item.code || '';
    $c('costItemName').value = item.name;
    $c('costItemCategory').value = item.category;
    $c('costItemUnit').value = item.unit;
    $c('costItemPackageQuantity').value = item.package_quantity;
    $c('costItemPackageCost').value = item.package_cost;
    $c('costItemNotes').value = item.notes || '';
    $c('costItemFormTitle').textContent = 'Editar insumo ou embalagem';
    $c('costItemSave').textContent = 'Salvar alterações';
    $c('costItemCancel').classList.remove('hidden');
    return;
  }
  if (toggle) {
    const item = costingState.items.find(x => x.id === toggle.dataset.costItemToggle);
    if (!item) return;
    if (costingIsGoodAcai()) {
      const preview = costingPreviewRead();
      preview.items = preview.items.map(row => row.id === item.id ? { ...row, active: !row.active, updated_at: new Date().toISOString() } : row);
      costingPreviewSave(preview);
      await costingLoad();
      costingSwitchTab('items');
      return;
    }
    const { error } = await db.from('cost_items').update({ active: !item.active, updated_at: new Date().toISOString() }).eq('id', item.id);
    if (error) { alert('Não foi possível alterar o status do insumo.'); console.error(error); return; }
    await costingLoad();
    costingSwitchTab('items');
  }
});
$c('costRecipeProduct').addEventListener('change', costingRenderRecipe);
$c('costRecipeForm').addEventListener('submit', async event => {
  event.preventDefault();
  const productId = $c('costRecipeProduct').value;
  const itemId = $c('costRecipeItem').value;
  const quantity = Number($c('costRecipeQuantity').value);
  if (!productId || !itemId || !Number.isFinite(quantity) || quantity <= 0) {
    $c('costRecipeMessage').textContent = 'Selecione o produto, o insumo e informe uma quantidade maior que zero.';
    return;
  }
  const payload = { product_id: productId, cost_item_id: itemId, quantity, notes: $c('costRecipeNotes').value.trim() || null, updated_at: new Date().toISOString() };
  if (costingIsGoodAcai()) {
    const preview = costingPreviewRead();
    const existing = preview.recipes.find(row => row.product_id === productId && row.cost_item_id === itemId);
    if (existing) Object.assign(existing, payload);
    else preview.recipes.push({ ...payload, id: 'ga-recipe-' + Date.now() });
    costingPreviewSave(preview);
    $c('costRecipeQuantity').value = '';
    $c('costRecipeNotes').value = '';
    await costingLoad();
    costingSwitchTab('recipes');
    $c('costRecipeMessage').textContent = 'Composição Good Açaí salva na prévia local.';
    return;
  }
  const { error } = await db.from('product_recipe_items').upsert(payload, { onConflict: 'product_id,cost_item_id' });
  if (error) { $c('costRecipeMessage').textContent = 'Não foi possível salvar a composição: ' + error.message; console.error(error); return; }
  $c('costRecipeQuantity').value = '';
  $c('costRecipeNotes').value = '';
  await costingLoad();
  costingSwitchTab('recipes');
  $c('costRecipeMessage').textContent = 'Composição adicionada ou atualizada.';
});
$c('costRecipeList').addEventListener('click', async event => {
  const button = event.target.closest('[data-cost-recipe-delete]');
  if (!button || !confirm('Remover este item da ficha técnica?')) return;
  if (costingIsGoodAcai()) {
    const preview = costingPreviewRead();
    preview.recipes = preview.recipes.filter(row => row.id !== button.dataset.costRecipeDelete);
    costingPreviewSave(preview);
    await costingLoad();
    costingSwitchTab('recipes');
    return;
  }
  const { error } = await db.from('product_recipe_items').delete().eq('id', button.dataset.costRecipeDelete);
  if (error) { alert('Não foi possível remover o item da ficha.'); console.error(error); return; }
  await costingLoad();
  costingSwitchTab('recipes');
});
$c('costingSettingsForm').addEventListener('submit', async event => {
  event.preventDefault();
  const payload = {
    id: 1,
    card_fee_percent: Number($c('costCardFee').value),
    tax_percent: Number($c('costTax').value),
    desired_profit_percent: Number($c('costTargetProfit').value),
    expected_monthly_units: $c('costMonthlyUnits').value ? Number($c('costMonthlyUnits').value) : null,
    updated_at: new Date().toISOString()
  };
  if ([payload.card_fee_percent, payload.tax_percent, payload.desired_profit_percent].some(v => !Number.isFinite(v) || v < 0 || v >= 100) ||
      (payload.expected_monthly_units !== null && (!Number.isInteger(payload.expected_monthly_units) || payload.expected_monthly_units < 1))) {
    $c('costingSettingsMessage').textContent = 'Informe percentuais entre 0 e 99,99 e um volume mensal inteiro maior que zero.';
    return;
  }
  if (costingIsGoodAcai()) {
    const preview = costingPreviewRead();
    preview.settings = {
      card_fee_percent: payload.card_fee_percent,
      tax_percent: payload.tax_percent,
      desired_profit_percent: payload.desired_profit_percent,
      expected_monthly_units: payload.expected_monthly_units,
      updated_at: payload.updated_at
    };
    costingPreviewSave(preview);
    $c('costingSettingsMessage').textContent = 'Parâmetros Good Açaí salvos na prévia local.';
    await costingLoad();
    return;
  }
  const { error } = await db.from('costing_settings').upsert(payload, { onConflict: 'id' });
  if (error) { $c('costingSettingsMessage').textContent = 'Não foi possível salvar: ' + error.message; console.error(error); return; }
  $c('costingSettingsMessage').textContent = 'Parâmetros salvos.';
  await costingLoad();
});
$c('gaCostExpenseForm')?.addEventListener('submit', event => {
  event.preventDefault();
  const preview = costingPreviewRead();
  const payload = {
    id: 'ga-expense-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
    expense_date: $c('gaCostExpenseDate').value,
    description: $c('gaCostExpenseDescription').value.trim(),
    amount: Number($c('gaCostExpenseAmount').value),
    expense_type: $c('gaCostExpenseType').value,
    brand_scope: $c('gaCostExpenseScope').value
  };
  if (!payload.expense_date || !payload.description || !Number.isFinite(payload.amount) || payload.amount <= 0) {
    $c('gaCostExpenseMessage').textContent = 'Informe data, descrição e valor válido.';
    return;
  }
  preview.expenses.push(payload);
  costingPreviewSave(preview);
  $c('gaCostExpenseForm').reset();
  $c('gaCostExpenseDate').value = costingLocalDate(new Date());
  $c('gaCostExpenseMessage').textContent = 'Despesa salva somente na prévia local.';
  void costingLoad();
});
$c('gaCostExpenseList')?.addEventListener('click', async event => {
  const button = event.target.closest('[data-ga-cost-expense-delete]');
  if (!button || !confirm('Excluir esta despesa somente da prévia local?')) return;
  const preview = costingPreviewRead();
  preview.expenses = preview.expenses.filter(expense => expense.id !== button.dataset.gaCostExpenseDelete);
  costingPreviewSave(preview);
  await costingLoad();
});
$c('costingBrandSelect')?.addEventListener('change', async event => {
  costingState.brandId = event.target.value === 'good_acai' ? 'good_acai' : 'lanches_bem';
  costingResetItemForm();
  $c('costRecipeMessage').textContent = '';
  try { await costingLoad(); } catch (error) {
    console.error(error);
    costingSetMessage('Não foi possível carregar os dados desta marca: ' + (error.message || ''), true);
  }
});
$c('gaCostExpenseDate') && ($c('gaCostExpenseDate').value = costingLocalDate(new Date()));
$c('costSalesApply').addEventListener('click', costingRenderSales);
$c('costingExport').addEventListener('click', () => {
  if (!window.XLSX) { alert('Biblioteca de Excel indisponível.'); return; }
  const itemRows = costingState.items.map(item => ({
    Codigo: item.code || '', Insumo: item.name, Tipo: item.category === 'packaging' ? 'Embalagem' : 'Ingrediente',
    Unidade: item.unit, QuantidadeEmbalagem: Number(item.package_quantity), PrecoEmbalagem: Number(item.package_cost),
    CustoPorUnidade: costingUnitCost(item), Ativo: item.active ? 'Sim' : 'Não'
  }));
  const recipeRows = costingState.recipes.map(row => {
    const product = costingState.products.find(p => p.id === row.product_id);
    const item = costingState.items.find(x => x.id === row.cost_item_id);
    return { Produto: product?.name || '', Insumo: item?.name || '', QuantidadePorProduto: Number(row.quantity), Unidade: item?.unit || '', CustoLinha: item ? Number(row.quantity) * costingUnitCost(item) : null };
  });
  const pricingRows = costingState.products.map(product => {
    const c = costingCompute(product);
    return { Produto: product.name, PrecoAtual: Number(product.price), CustoDireto: c.direct, RateioFixoPorUnidade: c.fixed, TaxasEstimadas: c.fees, LucroEstimado: c.profit, MargemPercentual: c.margin, PrecoSugerido: c.suggested };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itemRows), 'Insumos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(recipeRows), 'Fichas tecnicas');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pricingRows), 'Precificacao');
  XLSX.writeFile(wb, (costingIsGoodAcai() ? 'good-acai-custos-' : 'lanches-bem-custos-') + costingLocalDate(new Date()) + '.xlsx');
});

})();