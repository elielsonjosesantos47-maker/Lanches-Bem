(function () {
  'use strict';

  const CATALOG_KEY = 'goodAcaiCatalogPreviewV1';
  const ORDERS_KEY = 'goodAcaiPreviewOrders';
  const DEFAULT_CATALOG = [
    {
      id: 'ga-acai-tradicional', name: 'Açaí Tradicional', category: 'Açaí',
      description: 'Açaí cremoso para montar com seus acompanhamentos favoritos.',
      emoji: '🍇', image_url: '', available: true, visible: true, display_order: 10,
      sizes: [
        { id: '300ml', name: '300 ml', price: 16.90 },
        { id: '500ml', name: '500 ml', price: 22.90 },
        { id: '700ml', name: '700 ml', price: 29.90 }
      ],
      groups: [
        { id: 'acompanhamentos', name: 'Acompanhamentos', minimum_selections: 0, maximum_selections: 3, free_quantity: 3, options: [
          { id: 'banana', name: 'Banana', price_per_unit: 0, max_quantity: 3 },
          { id: 'granola', name: 'Granola', price_per_unit: 0, max_quantity: 3 },
          { id: 'leite-po', name: 'Leite em pó', price_per_unit: 0, max_quantity: 3 },
          { id: 'pacoca', name: 'Paçoca', price_per_unit: 0, max_quantity: 3 }
        ]},
        { id: 'extras', name: 'Adicionais pagos', minimum_selections: 0, maximum_selections: 8, free_quantity: 0, options: [
          { id: 'condensado', name: 'Leite condensado', price_per_unit: 2, max_quantity: 3 },
          { id: 'creme-avela', name: 'Creme de avelã', price_per_unit: 4, max_quantity: 2 },
          { id: 'morango', name: 'Morango', price_per_unit: 2.5, max_quantity: 3 }
        ]}
      ]
    },
    {
      id: 'ga-acai-creme', name: 'Açaí com Creme', category: 'Combinações',
      description: 'Açaí com camada de creme e finalização à sua escolha.',
      emoji: '🥣', image_url: '', available: true, visible: true, display_order: 20,
      sizes: [
        { id: '300ml', name: '300 ml', price: 19.90 },
        { id: '500ml', name: '500 ml', price: 26.90 },
        { id: '700ml', name: '700 ml', price: 34.90 }
      ],
      groups: [
        { id: 'acompanhamentos', name: 'Acompanhamentos', minimum_selections: 0, maximum_selections: 3, free_quantity: 3, options: [
          { id: 'banana', name: 'Banana', price_per_unit: 0, max_quantity: 3 },
          { id: 'granola', name: 'Granola', price_per_unit: 0, max_quantity: 3 },
          { id: 'leite-po', name: 'Leite em pó', price_per_unit: 0, max_quantity: 3 },
          { id: 'pacoca', name: 'Paçoca', price_per_unit: 0, max_quantity: 3 }
        ]},
        { id: 'extras', name: 'Adicionais pagos', minimum_selections: 0, maximum_selections: 8, free_quantity: 0, options: [
          { id: 'condensado', name: 'Leite condensado', price_per_unit: 2, max_quantity: 3 },
          { id: 'creme-avela', name: 'Creme de avelã', price_per_unit: 4, max_quantity: 2 },
          { id: 'morango', name: 'Morango', price_per_unit: 2.5, max_quantity: 3 }
        ]}
      ]
    },
    {
      id: 'ga-copo-crocante', name: 'Copo Crocante', category: 'Combinações',
      description: 'Uma combinação de açaí com crocância e extras opcionais.',
      emoji: '🍨', image_url: '', available: true, visible: true, display_order: 30,
      sizes: [
        { id: '300ml', name: '300 ml', price: 21.90 },
        { id: '500ml', name: '500 ml', price: 28.90 },
        { id: '700ml', name: '700 ml', price: 36.90 }
      ],
      groups: [
        { id: 'acompanhamentos', name: 'Acompanhamentos', minimum_selections: 0, maximum_selections: 3, free_quantity: 3, options: [
          { id: 'banana', name: 'Banana', price_per_unit: 0, max_quantity: 3 },
          { id: 'granola', name: 'Granola', price_per_unit: 0, max_quantity: 3 },
          { id: 'leite-po', name: 'Leite em pó', price_per_unit: 0, max_quantity: 3 },
          { id: 'pacoca', name: 'Paçoca', price_per_unit: 0, max_quantity: 3 }
        ]},
        { id: 'extras', name: 'Adicionais pagos', minimum_selections: 0, maximum_selections: 8, free_quantity: 0, options: [
          { id: 'condensado', name: 'Leite condensado', price_per_unit: 2, max_quantity: 3 },
          { id: 'creme-avela', name: 'Creme de avelã', price_per_unit: 4, max_quantity: 2 },
          { id: 'morango', name: 'Morango', price_per_unit: 2.5, max_quantity: 3 }
        ]}
      ]
    }
  ];

  const clone = value => JSON.parse(JSON.stringify(value));
  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const safeNumber = value => Number.isFinite(Number(value)) ? Number(value) : 0;

  function readCatalog() {
    try {
      const value = JSON.parse(localStorage.getItem(CATALOG_KEY) || 'null');
      if (Array.isArray(value)) return value;
    } catch (error) {
      console.warn('Catálogo Good Açaí de prévia inválido; usando exemplos iniciais.', error);
    }
    const initial = clone(DEFAULT_CATALOG);
    localStorage.setItem(CATALOG_KEY, JSON.stringify(initial));
    return initial;
  }

  function saveCatalog(value) {
    localStorage.setItem(CATALOG_KEY, JSON.stringify(value));
  }

  function readPreviewOrders() {
    try {
      const value = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
      return Array.isArray(value) ? value : [];
    } catch (_) {
      return [];
    }
  }

  let catalog = readCatalog();
  window.goodAcaiPreviewCatalog = catalog;

  function setupStorefront() {
    const grid = document.getElementById('ga-product-grid');
    if (!grid) return;

    let activeCategory = 'Todos';
    let activeSearch = '';
    let activeProduct = null;
    let activeSize = null;
    let quantities = {};

    const categoryHost = document.getElementById('ga-categories');
    const modal = document.getElementById('ga-config-modal');
    const modalContent = document.getElementById('ga-config-content');
    const orderModal = document.getElementById('ga-order-confirmation');

    function visibleProducts() {
      return catalog.filter(product => product.visible !== false)
        .sort((a, b) => safeNumber(a.display_order) - safeNumber(b.display_order));
    }

    function renderCategories() {
      const categories = ['Todos'].concat(Array.from(new Set(visibleProducts().map(p => p.category))));
      if (!categories.includes(activeCategory)) activeCategory = 'Todos';
      categoryHost.innerHTML = categories.map(category =>
        '<button class="ga-category ' + (category === activeCategory ? 'active' : '') +
        '" type="button" data-ga-category="' + escapeHtml(category) + '" aria-pressed="' +
        String(category === activeCategory) + '">' + escapeHtml(category) + '</button>'
      ).join('');
    }

    function renderCatalog() {
      renderCategories();
      const rows = visibleProducts().filter(product => {
        const categoryMatch = activeCategory === 'Todos' || product.category === activeCategory;
        const term = (product.name + ' ' + product.description + ' ' + product.category).toLocaleLowerCase('pt-BR');
        return categoryMatch && term.includes(activeSearch);
      });
      document.getElementById('ga-product-count').textContent = rows.length + ' produtos';
      if (!rows.length) {
        grid.innerHTML = '<div class="empty-results"><strong>Nenhum produto encontrado.</strong><br>Escolha outra categoria ou revise o cadastro no painel administrativo.</div>';
        return;
      }
      grid.innerHTML = rows.map(product => {
        const minPrice = product.sizes.length ? Math.min.apply(null, product.sizes.map(size => safeNumber(size.price))) : safeNumber(product.price);
        const image = typeof product.image_url === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(product.image_url)
          ? '<img src="' + escapeHtml(product.image_url) + '" alt="" style="width:100%;height:100%;object-fit:cover" loading="lazy">'
          : '<span aria-hidden="true">' + escapeHtml(product.emoji || '🍇') + '</span>';
        const unavailable = product.available === false;
        return '<article class="ga-product-card"><div class="ga-product-art">' + image + '</div><div class="ga-product-body">' +
          '<span class="ga-product-category">' + escapeHtml(product.category) + '</span><h4>' + escapeHtml(product.name) + '</h4>' +
          '<p>' + escapeHtml(product.description || '') + '</p><div class="ga-product-bottom"><span class="ga-product-price">A partir de ' + money(minPrice) +
          '</span><button class="ga-primary-button" type="button" data-ga-product="' + escapeHtml(product.id) + '" ' + (unavailable ? 'disabled' : '') + '>' + (unavailable ? 'Esgotado' : 'Personalizar') + '</button></div></div></article>';
      }).join('');
    }

    function getSelection() {
      const size = activeProduct.sizes.find(item => item.id === activeSize);
      let extraTotal = 0;
      let selectedTotal = 0;
      let freeTotal = 0;
      const options = [];
      activeProduct.groups.forEach(group => {
        let freeRemaining = safeNumber(group.free_quantity);
        group.options.forEach(option => {
          const quantity = safeNumber(quantities[option.id]);
          if (!quantity) return;
          const included = Math.min(quantity, freeRemaining);
          freeRemaining -= included;
          const paid = quantity - included;
          const unitPrice = safeNumber(option.price_per_unit);
          const lineTotal = paid * unitPrice;
          extraTotal += lineTotal;
          selectedTotal += quantity;
          freeTotal += included;
          options.push({
            id: option.id, name: option.name, groupName: group.name,
            quantity, includedQuantity: included, unitPrice, lineTotal
          });
        });
      });
      return {
        base: safeNumber(size ? size.price : 0),
        total: safeNumber(size ? size.price : 0) + extraTotal,
        extraTotal, selectedTotal, freeTotal, options
      };
    }

    function renderConfigurator(message) {
      if (!activeProduct) return;
      const selection = getSelection();
      const sizes = activeProduct.sizes.map(size =>
        '<label class="ga-size-choice"><input type="radio" name="ga-preview-size" value="' + escapeHtml(size.id) + '" ' +
        (size.id === activeSize ? 'checked' : '') + '><span>' + escapeHtml(size.name) + '<br><strong>' + money(size.price) + '</strong></span></label>'
      ).join('');
      const groups = activeProduct.groups.map(group => {
        const groupTotal = group.options.reduce((sum, option) => sum + safeNumber(quantities[option.id]), 0);
        const options = group.options.map(option => {
          const quantity = safeNumber(quantities[option.id]);
          const price = safeNumber(option.price_per_unit);
          return '<div class="ga-option-row"><span><strong>' + escapeHtml(option.name) + '</strong><small>' +
            (price > 0 ? money(price) + ' por unidade extra' : 'Incluído') + '</small></span><span class="ga-stepper">' +
            '<button type="button" data-ga-option="' + escapeHtml(option.id) + '" data-ga-delta="-1" ' +
            (quantity <= 0 ? 'disabled' : '') + ' aria-label="Diminuir ' + escapeHtml(option.name) + '">−</button>' +
            '<output>' + quantity + '</output><button type="button" data-ga-option="' + escapeHtml(option.id) +
            '" data-ga-delta="1" ' + (quantity >= safeNumber(option.max_quantity) || groupTotal >= safeNumber(group.maximum_selections) ? 'disabled' : '') +
            ' aria-label="Aumentar ' + escapeHtml(option.name) + '">+</button></span></div>';
        }).join('');
        return '<section class="ga-config-block"><h4>' + escapeHtml(group.name) + '</h4><p class="ga-config-help">Até ' +
          safeNumber(group.maximum_selections) + ' unidades' + (safeNumber(group.free_quantity) ? ' • ' + safeNumber(group.free_quantity) + ' incluídas' : ' • extras cobrados por unidade') +
          '</p><div class="ga-option-list">' + options + '</div></section>';
      }).join('');
      modalContent.innerHTML = '<div class="ga-config-head"><div><h3 id="ga-config-title">' + escapeHtml(activeProduct.name) +
        '</h3><p>Selecione o tamanho e personalize seu pedido.</p></div><button class="ga-close" type="button" data-ga-close aria-label="Fechar">×</button></div>' +
        '<div class="ga-config-content"><section class="ga-config-block"><h4>Escolha o tamanho</h4><p class="ga-config-help">O preço varia conforme o tamanho selecionado.</p><div class="ga-size-list">' +
        sizes + '</div></section>' + groups + '<p class="ga-config-error" aria-live="polite">' + escapeHtml(message || '') +
        '</p><div class="ga-config-total"><span>Total por unidade</span><strong>' + money(selection.total) +
        '</strong></div><p class="ga-config-help">' + selection.selectedTotal + ' acompanhamento(s), ' + selection.freeTotal +
        ' incluído(s) e ' + money(selection.extraTotal) + ' em adicionais pagos.</p><div class="ga-config-actions">' +
        '<button class="ga-secondary-button" type="button" data-ga-close>Cancelar</button><button class="ga-primary-button" type="button" data-ga-add-config>Adicionar • ' +
        money(selection.total) + '</button></div></div>';
      modal.classList.remove('hidden');
    }

    function openConfigurator(productId) {
      activeProduct = catalog.find(product => product.id === productId && product.visible !== false && product.available !== false);
      if (!activeProduct) return;
      activeSize = activeProduct.sizes[0] ? activeProduct.sizes[0].id : null;
      quantities = {};
      renderConfigurator('');
    }

    function changeOption(optionId, delta) {
      let foundGroup = null;
      let foundOption = null;
      activeProduct.groups.forEach(group => {
        const option = group.options.find(item => item.id === optionId);
        if (option) { foundGroup = group; foundOption = option; }
      });
      if (!foundGroup || !foundOption) return;
      const current = safeNumber(quantities[optionId]);
      const groupTotal = foundGroup.options.reduce((sum, option) => sum + safeNumber(quantities[option.id]), 0);
      if (delta > 0 && (current >= safeNumber(foundOption.max_quantity) || groupTotal >= safeNumber(foundGroup.maximum_selections))) return;
      quantities[optionId] = Math.max(0, current + delta);
      renderConfigurator('');
    }

    function addConfiguredItem() {
      const selection = getSelection();
      for (const group of activeProduct.groups) {
        const groupTotal = group.options.reduce((sum, option) => sum + safeNumber(quantities[option.id]), 0);
        if (groupTotal < safeNumber(group.minimum_selections)) {
          renderConfigurator('Selecione pelo menos ' + group.minimum_selections + ' opção(ões) em ' + group.name + '.');
          return;
        }
        if (groupTotal > safeNumber(group.maximum_selections)) {
          renderConfigurator('O limite de ' + group.name + ' é ' + group.maximum_selections + '.');
          return;
        }
      }
      const size = activeProduct.sizes.find(item => item.id === activeSize);
      if (!size) { renderConfigurator('Escolha um tamanho.'); return; }
      const randomId = window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random();
      const item = {
        id: 'ga-' + randomId, dbId: null, productId: activeProduct.id, brand_id: 'good_acai', isGoodAcaiPreview: true,
        nome: activeProduct.name, preco: selection.total, precoOriginal: selection.total,
        precoBase: selection.base, qtd: 1, variantId: size.id, variantName: size.name,
        options: selection.options
      };
      if (typeof carrinho !== 'undefined') carrinho.push(item);
      if (typeof atualizarCarrinho === 'function') atualizarCarrinho();
      modal.classList.add('hidden');
      if (typeof mostrarToast === 'function') mostrarToast(activeProduct.name + ' adicionado ao carrinho.');
      if (typeof toggleCart === 'function') toggleCart(true);
    }

    function closeModals() {
      modal.classList.add('hidden');
      orderModal.classList.add('hidden');
    }

    function setCheckoutMode(enabled) {
      const form = document.getElementById('checkout-form');
      const title = document.querySelector('.checkout-title');
      const button = document.getElementById('btn-finalizar');
      const deliveryRow = document.getElementById('delivery-fee-row');
      const deliveryNote = document.getElementById('delivery-note');
      let hint = document.getElementById('ga-checkout-hint');
      if (!hint && form) {
        hint = document.createElement('p');
        hint.id = 'ga-checkout-hint';
        hint.className = 'ga-preview-note';
        hint.textContent = 'Checkout de teste: não informe dados pessoais. O botão abaixo monta um resumo demonstrativo e não envia o pedido.';
        form.parentNode.insertBefore(hint, form);
      }
      if (form) {
        form.classList.toggle('hidden', enabled);
        form.querySelectorAll('[required], [data-ga-original-required]').forEach(field => {
          if (!field.hasAttribute('data-ga-original-required')) {
            field.dataset.gaOriginalRequired = field.required ? 'true' : 'false';
          }
          field.required = enabled ? false : field.dataset.gaOriginalRequired === 'true';
        });
      }
      if (title) title.classList.toggle('hidden', enabled);
      if (hint) hint.classList.toggle('hidden', !enabled);
      if (deliveryRow) deliveryRow.classList.toggle('hidden', enabled);
      if (deliveryNote) deliveryNote.classList.toggle('hidden', enabled);
      if (button) button.innerHTML = enabled ? 'Concluir demonstração' : 'Enviar pedido pelo WhatsApp <span aria-hidden="true">↗</span>';
      const note = document.getElementById('minimum-note');
      if (note && enabled) {
        note.classList.remove('warning');
        note.textContent = 'Prévia local: nenhum pedido será enviado ou cadastrado no banco de produção.';
      }
    }

    function showDemoOrder() {
      const currentCart = typeof carrinho !== 'undefined' ? carrinho.slice() : [];
      const total = currentCart.reduce((sum, item) => sum + safeNumber(item.preco) * safeNumber(item.qtd), 0);
      const summary = document.getElementById('ga-order-summary');
      summary.innerHTML = currentCart.map(item => {
        const optionSummary = (item.options || []).map(option => option.quantity + 'x ' + escapeHtml(option.name) + (option.includedQuantity ? ' (' + option.includedQuantity + ' incluída(s))' : '') + (option.quantity > option.includedQuantity ? ' • extra: ' + money((option.quantity - option.includedQuantity) * option.unitPrice) : '')).join('<br>');
        return '<div><span>' + item.qtd + 'x ' + escapeHtml(item.nome) + (item.variantName ? ' • ' + escapeHtml(item.variantName) : '') +
          (optionSummary ? '<br><small>' + optionSummary + '</small>' : '') + '</span><strong>' + money(item.preco * item.qtd) + '</strong></div>';
      }).join('') + '<div class="total"><span>Total demonstrativo</span><strong>' + money(total) + '</strong></div>';
      const history = readPreviewOrders();
      history.push({
        created_at: new Date().toISOString(), total,
        item_count: currentCart.reduce((sum, item) => sum + safeNumber(item.qtd), 0),
        lines: currentCart.map(item => ({
          product_id: item.productId || null, name: item.nome, variant: item.variantName || '', quantity: item.qtd,
          unit_price: item.preco, line_total: item.preco * item.qtd,
          options: (item.options || []).map(option => ({
            name: option.name, group_name: option.groupName, quantity: option.quantity,
            included_quantity: option.includedQuantity, unit_price: option.unitPrice, line_total: option.lineTotal * item.qtd
          }))
        }))
      });
      localStorage.setItem(ORDERS_KEY, JSON.stringify(history.slice(-100)));
      orderModal.classList.remove('hidden');
      if (typeof carrinho !== 'undefined') carrinho = [];
      if (typeof atualizarCarrinho === 'function') atualizarCarrinho();
      if (typeof toggleCart === 'function') toggleCart(false);
    }

    categoryHost.addEventListener('click', event => {
      const button = event.target.closest('[data-ga-category]');
      if (!button) return;
      activeCategory = button.getAttribute('data-ga-category');
      renderCatalog();
    });
    grid.addEventListener('click', event => {
      const button = event.target.closest('[data-ga-product]');
      if (button) openConfigurator(button.getAttribute('data-ga-product'));
    });
    modal.addEventListener('click', event => {
      const size = event.target.closest('input[name="ga-preview-size"]');
      const option = event.target.closest('[data-ga-option]');
      if (size) { activeSize = size.value; renderConfigurator(''); return; }
      if (option) { changeOption(option.getAttribute('data-ga-option'), safeNumber(option.getAttribute('data-ga-delta'))); return; }
      if (event.target.closest('[data-ga-close]')) modal.classList.add('hidden');
      if (event.target.closest('[data-ga-add-config]')) addConfiguredItem();
      if (event.target === modal) modal.classList.add('hidden');
    });
    orderModal.addEventListener('click', event => {
      if (event.target === orderModal || event.target.closest('#ga-order-close')) closeModals();
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeModals(); });

    const checkoutForm = document.getElementById('checkout-form');
    if (checkoutForm) {
      checkoutForm.addEventListener('submit', event => {
        if (window.__activeStoreBrand !== 'good_acai') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!Array.isArray(carrinho) || !carrinho.length) {
          if (typeof mostrarToast === 'function') mostrarToast('Adicione pelo menos um produto.');
          return;
        }
        showDemoOrder();
      }, true);
    }

    window.renderGoodAcaiCatalog = renderCatalog;
    window.setGoodAcaiPreviewMode = setCheckoutMode;
    renderCatalog();
    setCheckoutMode(false);
  }

  function formatSizes(product) {
    return (product.sizes || []).map(size => size.name + ' | ' + Number(size.price).toFixed(2).replace('.', ',')).join('\n');
  }

  function formatOptions(product) {
    const lines = [];
    (product.groups || []).forEach(group => {
      (group.options || []).forEach(option => {
        lines.push([
          group.name, option.name,
          Number(option.price_per_unit || 0).toFixed(2).replace('.', ','),
          Number(option.max_quantity || 1),
          Number(group.minimum_selections || 0),
          Number(group.maximum_selections || 99),
          Number(group.free_quantity || 0)
        ].join(' | '));
      });
    });
    return lines.join('\n');
  }

  function parseMoney(value) {
    const normalized = String(value || '').trim().replace(/\s/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
    const number = Number(normalized);
    return Number.isFinite(number) ? number : NaN;
  }

  function slug(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'opcao';
  }

  function parseSizes(value) {
    return String(value || '').split('\n').map((line, index) => line.trim()).filter(Boolean).map((line, index) => {
      const pieces = line.split('|').map(piece => piece.trim());
      if (pieces.length < 2) throw new Error('Cada tamanho deve seguir o formato: Nome | preço.');
      const price = parseMoney(pieces[1]);
      if (!pieces[0] || !Number.isFinite(price) || price <= 0) throw new Error('Confira o nome e o preço dos tamanhos.');
      return { id: slug(pieces[0]) + '-' + index, name: pieces[0], price };
    });
  }

  function parseOptions(value) {
    const groups = new Map();
    String(value || '').split('\n').map(line => line.trim()).filter(Boolean).forEach(line => {
      const pieces = line.split('|').map(piece => piece.trim());
      if (pieces.length !== 7) throw new Error('Cada adicional deve seguir: Grupo | Opção | preço | máximo da opção | mínimo do grupo | máximo do grupo | quantidade grátis.');
      const groupName = pieces[0], optionName = pieces[1], unitPrice = parseMoney(pieces[2]);
      const maxQuantity = Number(pieces[3]), minimumSelections = Number(pieces[4]);
      const maximumSelections = Number(pieces[5]), freeQuantity = Number(pieces[6]);
      if (!groupName || !optionName || !Number.isFinite(unitPrice) || unitPrice < 0 ||
          !Number.isInteger(maxQuantity) || maxQuantity < 1 || maxQuantity > 99 ||
          !Number.isInteger(minimumSelections) || minimumSelections < 0 || minimumSelections > 99 ||
          !Number.isInteger(maximumSelections) || maximumSelections < 1 || maximumSelections > 99 || minimumSelections > maximumSelections ||
          !Number.isInteger(freeQuantity) || freeQuantity < 0 || freeQuantity > 99) {
        throw new Error('Revise preço, máximo da opção, limites do grupo e quantidade grátis.');
      }
      const key = slug(groupName);
      if (!groups.has(key)) groups.set(key, {
        id: key, name: groupName, minimum_selections: minimumSelections, maximum_selections: maximumSelections,
        free_quantity: freeQuantity, options: []
      });
      const group = groups.get(key);
      if (group.free_quantity !== freeQuantity || group.minimum_selections !== minimumSelections || group.maximum_selections !== maximumSelections) throw new Error('Repita os mesmos limites e a mesma quantidade grátis em todas as linhas do mesmo grupo.');
      group.options.push({
        // Inclui o grupo no identificador para impedir colisões quando duas categorias
        // diferentes usam o mesmo nome de adicional.
        id: key + '-' + slug(optionName) + '-' + group.options.length, name: optionName,
        price_per_unit: unitPrice, max_quantity: maxQuantity
      });
    });
    return Array.from(groups.values()).map(group => {
      const optionCapacity = group.options.reduce((sum, option) => sum + option.max_quantity, 0);
      if (group.maximum_selections > optionCapacity) group.maximum_selections = optionCapacity;
      if (group.minimum_selections > group.maximum_selections) throw new Error('O mínimo do grupo não pode superar a capacidade das opções.');
      return group;
    });
  }

  function setupAdmin() {
    const openButton = document.getElementById('brandsOpen');
    const view = document.getElementById('brandManagementView');
    if (!openButton || !view) return;

    let filter = 'all';
    let editingId = null;
    const $ = id => document.getElementById(id);

    function lanchesBemStats() {
      let orders = [];
      try { orders = typeof allOrders !== 'undefined' ? allOrders.filter(order => order.brand_id !== 'good_acai') : []; } catch (_) {}
      orders = orders.filter(order => !['cancelled', 'canceled'].includes(String(order.status || '').toLowerCase()));
      const revenue = orders.reduce((sum, order) => sum + safeNumber(order.subtotal != null ? order.subtotal : order.total), 0);
      return { orders: orders.length, revenue };
    }

    function goodAcaiStats() {
      const orders = readPreviewOrders();
      return {
        orders: orders.length,
        revenue: orders.reduce((sum, order) => sum + safeNumber(order.total), 0)
      };
    }

    function renderFinance() {
      const left = lanchesBemStats();
      const right = goodAcaiStats();
      const selected = filter === 'lanches_bem' ? [left] : filter === 'good_acai' ? [right] : [left, right];
      const revenue = selected.reduce((sum, item) => sum + item.revenue, 0);
      const orders = selected.reduce((sum, item) => sum + item.orders, 0);
      $('brandRevenue').textContent = money(revenue);
      $('brandOrders').textContent = String(orders);
      $('brandTicket').textContent = money(orders ? revenue / orders : 0);
      $('brandProfit').textContent = '—';
      $('brandProfitNote').textContent = 'Lucro não calculado: os custos reais por marca ainda não foram carregados nesta prévia.';
      const max = Math.max(left.revenue, right.revenue, 1);
      $('brandCompareChart').innerHTML = [
        { label: 'LANCHES BEM', value: left.revenue, color: '#c85a0a' },
        { label: 'Good Açaí', value: right.revenue, color: '#7c3aed' }
      ].map(row => '<div class="brand-bar-row"><div><strong>' + row.label + '</strong><span>' + money(row.value) + '</span></div><div class="brand-bar-track"><span style="width:' +
        Math.max(0, Math.min(100, row.value / max * 100)) + '%;background:' + row.color + '"></span></div></div>').join('');
      $('brandCompareTable').innerHTML = [
        { name: 'LANCHES BEM', data: left },
        { name: 'Good Açaí', data: right }
      ].map(row => '<tr><td>' + row.name + '</td><td class="num">' + row.data.orders + '</td><td class="num">' + money(row.data.revenue) +
        '</td><td class="num">' + money(row.data.orders ? row.data.revenue / row.data.orders : 0) + '</td></tr>').join('');
      $('brandDataNotice').textContent = 'LANCHES BEM: dados reais carregados pelo painel. Good Açaí: somente pedidos de demonstração deste navegador. O consolidado soma cada pedido uma única vez.';
    }

    function resetForm() {
      $('gaAdminProductForm').reset();
      $('gaAdminProductId').value = '';
      $('gaAdminSizes').value = '300 ml | 16,90\n500 ml | 22,90\n700 ml | 29,90';
      $('gaAdminOptions').value = 'Acompanhamentos | Banana | 0,00 | 3 | 0 | 3 | 3\nAcompanhamentos | Granola | 0,00 | 3 | 0 | 3 | 3\nAdicionais pagos | Leite condensado | 2,00 | 3 | 0 | 8 | 0\nAdicionais pagos | Creme de avelã | 4,00 | 2 | 0 | 8 | 0';
      $('gaAdminEmoji').value = '🍇';
      $('gaAdminAvailability').value = 'true';
      $('gaAdminVisibility').value = 'true';
      $('gaAdminFormTitle').textContent = 'Cadastrar produto Good Açaí';
      $('gaAdminSave').textContent = 'Salvar produto';
      editingId = null;
    }

    function renderProducts() {
      const rows = catalog.filter(product => filter === 'all' || filter === 'good_acai');
      $('gaAdminProductList').innerHTML = rows.map(product =>
        '<tr><td><strong>' + escapeHtml(product.name) + '</strong><br><small>' + escapeHtml(product.category) + '</small></td>' +
        '<td>' + product.sizes.map(size => escapeHtml(size.name) + ': ' + money(size.price)).join('<br>') + '</td>' +
        '<td>' + product.groups.reduce((sum, group) => sum + group.options.length, 0) + ' opções</td>' +
        '<td>' + (product.available === false ? 'Esgotado' : (product.visible === false ? 'Oculto' : 'Ativo')) + '</td>' +
        '<td><div class="actions"><button class="secondary" type="button" data-ga-admin-edit="' + escapeHtml(product.id) + '">Editar</button>' +
        '<button class="secondary" type="button" data-ga-admin-delete="' + escapeHtml(product.id) + '">Excluir</button></div></td></tr>'
      ).join('') || '<tr><td colspan="5" class="empty">Nenhum produto cadastrado.</td></tr>';
      $('gaAdminProductCount').textContent = rows.length + ' produto(s) na prévia local.';
    }

    function setFilter(next) {
      filter = next;
      document.querySelectorAll('[data-brand-filter]').forEach(button => {
        button.classList.toggle('active', button.getAttribute('data-brand-filter') === filter);
      });
      $('gaAdminEditorPanel').classList.toggle('hidden', filter === 'lanches_bem');
      $('gaAdminBrandHint').textContent = filter === 'lanches_bem'
        ? 'O catálogo LANCHES BEM continua sendo gerenciado pelo botão “Gerenciar cardápio”.'
        : filter === 'good_acai'
          ? 'Você está editando somente o catálogo Good Açaí desta prévia. As alterações ficam salvas no navegador, sem atingir a produção.'
          : 'Visão consolidada das duas marcas. Selecione Good Açaí para editar seus exemplos.';
      renderFinance();
      renderProducts();
    }

    function render() {
      setFilter(filter);
    }

    openButton.addEventListener('click', () => {
      ['mainDashboardView', 'productsView', 'expensesView', 'activityView', 'costingView'].forEach(id => {
        const node = $(id);
        if (node) node.classList.add('hidden');
      });
      view.classList.remove('hidden');
      render();
    });
    $('brandBack').addEventListener('click', () => {
      view.classList.add('hidden');
      $('mainDashboardView').classList.remove('hidden');
    });
    document.querySelectorAll('[data-brand-filter]').forEach(button => button.addEventListener('click', () => setFilter(button.getAttribute('data-brand-filter'))));
    $('gaAdminNew').addEventListener('click', () => { resetForm(); $('gaAdminProductName').focus(); });
    $('gaAdminCancel').addEventListener('click', resetForm);
    $('gaAdminProductList').addEventListener('click', event => {
      const edit = event.target.closest('[data-ga-admin-edit]');
      const remove = event.target.closest('[data-ga-admin-delete]');
      if (edit) {
        const product = catalog.find(item => item.id === edit.getAttribute('data-ga-admin-edit'));
        if (!product) return;
        editingId = product.id;
        $('gaAdminProductId').value = product.id;
        $('gaAdminProductName').value = product.name;
        $('gaAdminCategory').value = product.category;
        $('gaAdminDescription').value = product.description || '';

        $('gaAdminEmoji').value = product.emoji || '🍇';
        $('gaAdminImage').value = product.image_url || '';
        $('gaAdminSizes').value = formatSizes(product);
        $('gaAdminOptions').value = formatOptions(product);
        $('gaAdminAvailability').value = String(product.available !== false);
        $('gaAdminVisibility').value = String(product.visible !== false);
        $('gaAdminFormTitle').textContent = 'Editar produto Good Açaí';
        $('gaAdminSave').textContent = 'Salvar alterações';
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (remove) {
        const id = remove.getAttribute('data-ga-admin-delete');
        const product = catalog.find(item => item.id === id);
        if (!product || !confirm('Excluir "' + product.name + '" somente da prévia local?')) return;
        catalog = catalog.filter(item => item.id !== id);
        saveCatalog(catalog);
        window.goodAcaiPreviewCatalog = catalog;
        renderProducts();
      }
    });
    $('gaAdminProductForm').addEventListener('submit', event => {
      event.preventDefault();
      try {
        const name = $('gaAdminProductName').value.trim();
        const category = $('gaAdminCategory').value.trim();
        const sizes = parseSizes($('gaAdminSizes').value);
        const groups = parseOptions($('gaAdminOptions').value);
        if (!name || !category || !sizes.length) throw new Error('Informe nome, categoria e pelo menos um tamanho.');
        const id = editingId || ('ga-' + slug(name) + '-' + Date.now());
        const product = {
          id, name, category, description: $('gaAdminDescription').value.trim(),
          emoji: $('gaAdminEmoji').value.trim() || '🍇',
          image_url: $('gaAdminImage').value.trim(),
          available: $('gaAdminAvailability').value === 'true',
          visible: $('gaAdminVisibility').value === 'true',
          display_order: editingId ? safeNumber(catalog.find(item => item.id === editingId)?.display_order) : catalog.length * 10 + 10,
          sizes, price: sizes[0].price, groups
        };
        const existingIndex = catalog.findIndex(item => item.id === id);
        if (existingIndex >= 0) catalog[existingIndex] = product;
        else catalog.push(product);
        saveCatalog(catalog);
        window.goodAcaiPreviewCatalog = catalog;
        $('gaAdminMessage').textContent = 'Produto salvo na prévia local. Atualize a aba do cardápio para visualizar as alterações.';
        $('gaAdminMessage').style.color = '#18794e';
        resetForm();
        renderProducts();
      } catch (error) {
        $('gaAdminMessage').textContent = error.message;
        $('gaAdminMessage').style.color = '#b42318';
      }
    });
    $('gaAdminClearDemoOrders').addEventListener('click', () => {
      if (!confirm('Limpar somente os pedidos de demonstração salvos neste navegador?')) return;
      localStorage.removeItem(ORDERS_KEY);
      renderFinance();
    });
    $('gaAdminOpenLanches').addEventListener('click', () => $('productsOpen').click());
    resetForm();
    render();
  }

  setupStorefront();
  setupAdmin();
  window.addEventListener('storage', event => {
    if (event.key === CATALOG_KEY) {
      catalog = readCatalog();
      window.goodAcaiPreviewCatalog = catalog;
      if (typeof window.renderGoodAcaiCatalog === 'function') window.renderGoodAcaiCatalog();
    }
  });
})();