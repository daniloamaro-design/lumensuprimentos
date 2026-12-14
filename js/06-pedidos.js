// Extraído de index.html (pedidos: novo/todos/entrega/meus + PDF + email) em 2026-07-27
// ─────────────────────────────────────────────
// 📋  NEW ORDER
// ─────────────────────────────────────────────
async function onOrderHouseChange() {
  const house = v('order-house');
  if (!house) {
    document.getElementById('order-house-details').style.display='none';
    document.getElementById('order-people-info').style.display='none';
    return;
  }

  // Load house data
  const snap = await db.collection('houses').where('name','==',house).get();
  if (snap.empty) {
    currentHousePeople = 0;
    currentHouseData = null;
  } else {
    currentHouseData = snap.docs[0].data();
    currentHouseData.id = snap.docs[0].id;
    currentHousePeople = currentHouseData.currentPeople || 0;
  }

  // Load percapita for this house from Firestore
  const pcSnap = await db.collection('percapitas').where('house','==',house).get();
  if (!pcSnap.empty) {
    housePercapitas[house] = pcSnap.docs[0].data().values || JSON.parse(JSON.stringify(PERCAPITAS_PADRAO));
  } else {
    housePercapitas[house] = JSON.parse(JSON.stringify(PERCAPITAS_PADRAO));
  }

  // Load current stock for this house
  currentHouseStockData = {};
  const movSnap = await db.collection('movements').where('house','==',house).get();
  movSnap.docs.forEach(d => {
    const m = d.data();
    (m.items || []).forEach(item => {
      const key = `${item.catKey}__${item.prodId}`;
      if (!currentHouseStockData[key]) currentHouseStockData[key] = 0;
      if (m.type === 'entrada') currentHouseStockData[key] += item.qty;
      else currentHouseStockData[key] -= item.qty;
    });
  });

  // Load prices for this house's city
  const city = CASAS_CIDADES[house] || '';
  currentHousePrices = {};
  if (city) {
    const prSnap = await db.collection('prices').where('city','==',city).get();
    prSnap.docs.forEach(d => {
      const p = d.data();
      currentHousePrices[`${p.cat}__${p.prodId}`] = p.price;
    });
  }

  const today = new Date().toISOString().slice(0,10);
  document.getElementById('order-people-display').value = currentHousePeople;
  document.getElementById('order-date-start').value = today;
  document.getElementById('order-duration-days').value = 7;
  onOrderDurationChange();

  document.getElementById('order-house-details').style.display = 'grid';
  document.getElementById('order-people-info').style.display = currentHousePeople > 0 ? 'block' : 'none';

  // Show city info
  const city2 = CASAS_CIDADES[house];
  const cityEl = document.getElementById('order-city-info');
  if (cityEl) cityEl.textContent = city2 ? `Cidade: ${city2} — preços carregados automaticamente` : '';

  renderOrderProducts();
}

function onOrderDurationChange() {
  const days = parseInt(document.getElementById('order-duration-days').value) || 7;
  const startDate = new Date(document.getElementById('order-date-start').value);
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + days);
  document.getElementById('order-date-end').value = endDate.toISOString().slice(0,10);
  renderOrderProducts();
}

function setOrderCat(cat) {
  currentOrderCat = cat;
  document.querySelectorAll('.cat-tab').forEach(t => t.classList.toggle('active', t.dataset.cat === cat));
  const info = CATEGORIAS[cat];
  document.getElementById('order-cat-header').querySelector('.card-header-title').textContent = `${info.icon} ${info.nome}`;
  renderOrderProducts();
}

function renderOrderProducts() {
  // Regenera abas dinamicamente para incluir categorias custom
  const orderTabsEl = document.querySelector('#page-new-order .cat-tabs');
  if (orderTabsEl) {
    orderTabsEl.innerHTML = Object.entries(CATEGORIAS).map(([k,c]) => `
      <button class="cat-tab ${k===currentOrderCat?'active':''}" data-cat="${k}" onclick="setOrderCat('${k}')">
        ${c.icon} ${c.nome} <span class="cat-count" id="count-${k}">0</span>
      </button>`).join('');
  }
  // Garante que orderItems tem chaves para todas as categorias
  Object.keys(CATEGORIAS).forEach(k => { if (!orderItems[k]) orderItems[k] = {}; });

  const cat = currentOrderCat;
  const prods2 = CATEGORIAS[cat].produtos;
  const el = document.getElementById('order-products-list');
  const house = v('order-house');
  const days = parseInt(document.getElementById('order-duration-days')?.value) || 7;
  const percapitas = housePercapitas[house] || PERCAPITAS_PADRAO;

  el.innerHTML = prods2.map(p => {
    const isChecked = orderItems[cat][p.id] !== undefined;
    const qty = orderItems[cat][p.id] || '';

    // Sugestão baseada em percapita
    let suggested = null;
    if (currentHousePeople > 0 && percapitas[cat] && percapitas[cat][p.id] !== undefined) {
      const ppc = percapitas[cat][p.id];
      if (ITENS_HIGIENE_ESPECIAL.includes(p.id)) {
        suggested = Math.ceil(currentHousePeople * 1.25);
      } else {
        suggested = Math.ceil(days * currentHousePeople * ppc);
      }
    }

    // Estoque atual da casa
    const stockKey = `${cat}__${p.id}`;
    const stockQty = currentHouseStockData[stockKey];
    const hasStock = stockQty !== undefined;
    const stockColor = hasStock
      ? (stockQty <= 0 ? 'color:var(--danger);font-weight:700;' : stockQty < (suggested || 5) * 0.3 ? 'color:var(--warn);font-weight:600;' : 'color:var(--ok);')
      : 'color:var(--text-muted);';

    // Preço da cidade
    const priceKey = `${cat}__${p.id}`;
    const unitPrice = currentHousePrices[priceKey];
    const totalPrice = unitPrice && qty ? (parseFloat(qty) * unitPrice).toFixed(2) : null;

    return `<div class="prod-row" onclick="toggleOrderItem(event,'${cat}','${p.id}')">
      <div class="prod-checkbox ${isChecked ? 'checked' : ''}" id="chk-${cat}-${p.id}"></div>
      <div class="prod-name">${p.nome}</div>
      <span class="prod-unit">${p.unidade}</span>
      <span style="font-size:11px;min-width:70px;text-align:right;${stockColor}">
        ${hasStock ? `Estq: ${stockQty.toFixed(1)}` : '—'}
      </span>
      ${suggested !== null
        ? `<span class="prod-suggested" style="min-width:80px;">Sug: ${suggested}</span>`
        : '<span style="min-width:80px;"></span>'
      }
      ${unitPrice ? `<span style="font-size:11px;color:var(--text-muted);min-width:70px;text-align:right;">R$ ${unitPrice.toFixed(2)}</span>` : '<span style="min-width:70px;"></span>'}
      ${isChecked
        ? `<input class="prod-qty-input" type="number" min="1" value="${qty}" onclick="event.stopPropagation()" onchange="setOrderQty('${cat}','${p.id}',this.value)" placeholder="Qtd">`
        : '<span style="width:70px;"></span>'
      }
      ${isChecked && totalPrice ? `<span style="font-size:11px;font-weight:700;color:var(--lumen);min-width:70px;text-align:right;">R$ ${totalPrice}</span>` : '<span style="min-width:70px;"></span>'}
    </div>`;
  }).join('');

  updateOrderSummary();
}

function toggleOrderItem(event, cat, prodId) {
  if (event.target.tagName === 'INPUT') return;
  if (orderItems[cat][prodId] !== undefined) {
    delete orderItems[cat][prodId];
  } else {
    const p = CATEGORIAS[cat].produtos.find(x => x.id === prodId);
    const house = v('order-house');
    const days = parseInt(document.getElementById('order-duration-days').value) || 7;
    const percapitas = housePercapitas[house] || PERCAPITAS_PADRAO;
    const ppc = percapitas[cat] && percapitas[cat][p.id] !== undefined ? percapitas[cat][p.id] : 0;
    
    let suggested = 1;
    if (currentHousePeople > 0 && ppc !== undefined) {
      if (ITENS_HIGIENE_ESPECIAL.includes(p.id)) {
        suggested = Math.ceil(currentHousePeople * 1.25);
      } else if (cat === 'proteina') {
        suggested = Math.ceil(days * currentHousePeople * ppc);
      } else {
        suggested = Math.ceil(days * currentHousePeople * ppc);
      }
    }
    // Descontar estoque atual da casa
    const stockKey2 = `${cat}__${prodId}`;
    const stockQty2 = currentHouseStockData[stockKey2];
    if (stockQty2 !== undefined && stockQty2 > 0) {
      suggested = Math.max(0, suggested - stockQty2);
    }
    orderItems[cat][prodId] = suggested;
  }
  renderOrderProducts();
}

function setOrderQty(cat, prodId, val) {
  orderItems[cat][prodId] = parseFloat(val) || 0;
  updateOrderSummary();
}

function autoFillSuggested() {
  if (currentHousePeople <= 0) { showToast('Salve a quantidade de pessoas da casa primeiro!'); return; }
  const cat = currentOrderCat;
  const house = v('order-house');
  const days = parseInt(document.getElementById('order-duration-days').value) || 7;
  const percapitas = housePercapitas[house] || PERCAPITAS_PADRAO;
  
  CATEGORIAS[cat].produtos.forEach(p => {
    if (orderItems[cat][p.id] === undefined) {
      const ppc = percapitas[cat] && percapitas[cat][p.id] !== undefined ? percapitas[cat][p.id] : 0;
      let suggested = 1;
      if (currentHousePeople > 0 && ppc !== undefined) {
        if (ITENS_HIGIENE_ESPECIAL.includes(p.id)) {
          suggested = Math.ceil(currentHousePeople * 1.25);
        } else if (cat === 'proteina') {
          suggested = Math.ceil(days * currentHousePeople * ppc);
        } else {
          suggested = Math.ceil(days * currentHousePeople * ppc);
        }
      }
      // Descontar estoque atual da casa
      const stockKeyAF = `${cat}__${p.id}`;
      const stockQtyAF = currentHouseStockData[stockKeyAF];
      if (stockQtyAF !== undefined && stockQtyAF > 0) {
        suggested = Math.max(0, suggested - stockQtyAF);
      }
      orderItems[cat][p.id] = suggested;
    }
  });
  renderOrderProducts();
}

function updateOrderSummary() {
  let total = 0;
  Object.values(orderItems).forEach(cat => { total += Object.keys(cat).length; });
  document.getElementById('order-total-summary').textContent = `${total} item(s) selecionado(s)`;
  document.getElementById('btn-submit-order').disabled = total === 0;

  // Update cat counts
  Object.entries(CATEGORIAS).forEach(([catKey]) => {
    const count = Object.keys(orderItems[catKey] || {}).length;
    const el = document.getElementById(`count-${catKey}`);
    if (el) el.textContent = count > 0 ? count : '';
  });
}

function clearOrder() {
  orderItems = initItemObjects();
  renderOrderProducts();
  const ccSel = document.getElementById('order-centro-custo');
  if (ccSel) ccSel.value = '';
  // "Limpar tudo" também sai do modo edição — volta a tela pro estado normal
  // de Nova Solicitação, pra não ficar preso editando um pedido sem querer.
  editingOrderId = null;
  const title = document.getElementById('new-order-page-title');
  const sub   = document.getElementById('new-order-page-sub');
  const btn   = document.getElementById('btn-submit-order');
  if (title) title.textContent = 'Nova Solicitação de Compra';
  if (sub)   sub.textContent   = 'Selecione os itens necessários e envie a solicitação';
  if (btn)   btn.textContent   = 'Enviar Solicitação';
}

function previewOrder() {
  const house = v('order-house');
  if (!house) { showToast('Selecione a casa!'); return; }
  document.getElementById('modal-preview-body').innerHTML = buildOrderHTML(house, orderItems, false);
  openModal('modal-preview');
}


// Gera sigla da casa para o código do pedido
// Estratégia: iniciais de todas as palavras (sem artigos/preposições curtas)
// Palavra única: 4 primeiras letras. 2+ palavras: iniciais, máx 4 chars.
function siglaCasa(nome) {
  if (!nome) return 'XX';
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const normU = s => norm(s).toUpperCase();
  // Remove sufixos geográficos somente se 3 letras maiúsculas após hífen: "- SP", "- SSA"
  const semSufixo = nome.replace(/\s*-\s*[A-Z]{2,3}\s*$/,'').trim();
  // Filtra apenas artigos/preposições de até 2 letras
  const skip = new Set(['de','da','do','e','a','o']);
  const palavras = semSufixo.split(/[\s.]+/).filter(p => p.length >= 1 && !skip.has(norm(p)));
  let sigla;
  if (palavras.length === 0) {
    sigla = normU(semSufixo.replace(/\s/g,'')).slice(0,4);
  } else if (palavras.length === 1) {
    sigla = normU(palavras[0]).slice(0,4);
  } else {
    sigla = palavras.map(p => normU(p)[0]).join('').slice(0,4);
  }
  return sigla;
}

// Id do pedido em edição (setado por editarPedido()) — quando preenchido,
// submitOrder() atualiza esse pedido em vez de criar um novo.
let editingOrderId = null;

async function submitOrder() {
  closeModal('modal-preview');
  const house = v('order-house');
  const recipient = v('order-recipient');
  if (!house) { showToast('Selecione a casa antes de enviar!'); return; }

  let totalItems = 0;
  Object.values(orderItems).forEach(c => { totalItems += Object.keys(c).length; });
  if (totalItems === 0) { showToast('Adicione ao menos um item!'); return; }

  setBtnLoading('btn-submit-order', true);

  const catsUsed = Object.entries(orderItems).filter(([,v]) => Object.keys(v).length > 0).map(([k]) => k);

  const ccSel  = document.getElementById('order-centro-custo');
  const ccId   = ccSel?.value || '';
  const ccNome = ccSel?.options[ccSel.selectedIndex]?.getAttribute('data-nome') || '';

  // ── Modo edição: atualiza o pedido existente, sem trocar código nem status ──
  if (editingOrderId) {
    const orderIdSendoEditado = editingOrderId;
    try {
      // A tela de detalhe de um pedido já avaliado pelo estoque é montada a partir de
      // stockEval (e a transferência automática já baixou o estoque), não de items —
      // então a avaliação antiga precisa ser desfeita, senão a edição não aparece.
      const atual = await db.collection('orders').doc(orderIdSendoEditado).get();
      const reavaliar = !!(atual.exists && atual.data().stockEval);
      if (reavaliar) await _estornarTransferenciasDoPedido(orderIdSendoEditado);

      await db.collection('orders').doc(orderIdSendoEditado).update({
        house,
        categories: catsUsed,
        items: orderItems,
        people: currentHousePeople,
        observations: v('order-obs'),
        recipient: recipient || '',
        centroCustoId:   ccId,
        centroCustoNome: ccNome,
        ...(reavaliar ? { stockEval: null, stockEvalBy: null, stockEvalAt: null, stockEvalEstoque: null, purchaseItems: null, status: 'aguardando_estoque' } : {}),
        editedAt: firebase.firestore.FieldValue.serverTimestamp(),
        editedBy: currentUserData.name,
      });
      editingOrderId = null;
      clearOrder();
      showToast(reavaliar
        ? '✅ Pedido editado! A avaliação de estoque anterior foi desfeita — avalie o estoque de novo.'
        : '✅ Pedido editado com sucesso!');
      goPage('all-orders');
      showOrderDetail(orderIdSendoEditado);
    } catch(e) {
      console.error(e);
      showToast('Erro ao salvar edição. Verifique o console.');
    }
    setBtnLoading('btn-submit-order', false);
    return;
  }

  const catType = catsUsed.length > 1 ? 'MIX' : catsUsed[0].toUpperCase().slice(0,3);
  const dateStr = new Date().toISOString().slice(0,10).replace(/-/g,'');

  // Get next sequence for today
  const todayOrders = await db.collection('orders')
    .where('dateStr','==',dateStr).get();
  const seq    = String(todayOrders.size + 1).padStart(3,'0');
  const prefix = siglaCasa(house); // sigla da casa substitui "LM"
  const code   = `OB-${prefix}-${catType}-${dateStr}-${seq}`;

  const orderData = {
    code,
    house,
    dateStr,
    categories: catsUsed,
    items: orderItems,
    people: currentHousePeople,
    observations: v('order-obs'),
    requesterUid:  currentUser.uid,
    requesterName: currentUserData.name,
    requesterEmail:currentUser.email,
    recipient: recipient || '',
    centroCustoId:   ccId,
    centroCustoNome: ccNome,
    status: 'aguardando_estoque',
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  try {
    await db.collection('orders').add(orderData);

    // O pedido já foi criado — a tela não pode mais ficar travada esperando
    // nada depois disso. O e-mail é só um aviso extra (EmailJS às vezes
    // trava sem erro nem timeout se a rede engasgar); dispara por fora,
    // sem "await" no caminho principal, pra nunca prender o usuário numa
    // tela presa mesmo com o pedido já salvo no banco.
    clearOrder();
    showToast(`✅ Pedido ${code} enviado com sucesso!`);
    if (!['admin','diretor','gerente','coordenador'].includes(currentUserData.role)) goPage('my-orders');
    else { goPage('all-orders'); loadDashboard(); }
  } catch(e) {
    console.error(e);
    showToast('Erro ao enviar pedido. Verifique o console.');
  }
  setBtnLoading('btn-submit-order', false);
}

// Estorna as transferências automáticas confirmadas geradas pela avaliação de estoque
// do pedido (mesmo estorno de cancelarTransferencia(): movimentos inversos + status cancelada).
async function _estornarTransferenciasDoPedido(orderId, motivo = 'editado') {
  const snap = await db.collection('transferencias').where('orderId', '==', orderId).where('status', '==', 'confirmada').get();
  if (snap.empty) return;
  if (!TRANSF_CANCEL_ROLES.includes(currentUserData.role)) {
    throw new Error('Este pedido já teve transferência de estoque. Só gestão, compras e estoque podem editá-lo (precisa estornar a transferência).');
  }
  const hoje = new Date().toISOString().slice(0, 10), hojeStr = hoje.replace(/-/g, '');
  const batch = db.batch();
  snap.docs.forEach(d => {
    const t = d.data();
    const base = { date: hoje, dateStr: hojeStr, items: t.items || [], registeredBy: currentUserData.name, registeredUid: currentUser.uid, isTransferencia: true, isEstorno: true, createdAt: firebase.firestore.FieldValue.serverTimestamp() };
    batch.set(db.collection('movements').doc(), { ...base, code: `${t.code}-EST-ENT`, house: t.origem, type: 'entrada', obs: `Estorno da transferência ${t.code} (pedido ${t.orderCode} ${motivo})` });
    batch.set(db.collection('movements').doc(), { ...base, code: `${t.code}-EST-SAI`, house: t.destino, type: 'saida', obs: `Estorno da transferência ${t.code} (pedido ${t.orderCode} ${motivo})` });
    batch.update(db.collection('transferencias').doc(d.id), { status: 'cancelada', canceladoEm: firebase.firestore.FieldValue.serverTimestamp(), canceladoPor: currentUserData.name || '', canceladoPorUid: currentUser.uid });
  });
  await batch.commit();
}

// Abre o pedido atualmente em detalhe (detailOrderData) na tela de Nova
// Solicitação, pré-preenchido, em modo edição. Só chamado pelo botão
// "✏️ Editar Pedido" — que já fica escondido fora da janela permitida
// (status aguardando_estoque), mas confere de novo aqui por segurança.
async function editarPedido() {
  const o = detailOrderData;
  if (!o || !o.id) return;
  const statusEditavel = ['aguardando_estoque', 'aberto', 'pendente_pag'].includes(o.status || 'aguardando_estoque');
  if (!statusEditavel) {
    showToast('⚠️ Esse pedido já passou da Avaliação de Estoque — não dá mais pra editar.');
    return;
  }
  if (o.stockEval && !confirm('Este pedido já tem Avaliação de Estoque.\n\nAo salvar a edição, a avaliação será desfeita (a transferência automática, se houver, é estornada) e o pedido volta para "Análise de Estoque" para ser avaliado de novo com as novas quantidades.\n\nContinuar?')) return;

  editingOrderId = o.id;
  closeModal('modal-order-detail');
  goPage('new-order');

  // Preenche a casa e espera carregar estoque/preços/percapita daquela casa
  // antes de jogar os itens salvos — onOrderHouseChange() termina chamando
  // renderOrderProducts(), então só preenche orderItems depois dela resolver.
  const houseSel = document.getElementById('order-house');
  if (houseSel) houseSel.value = o.house || '';
  await onOrderHouseChange();

  orderItems = JSON.parse(JSON.stringify(o.items || {}));
  Object.keys(CATEGORIAS).forEach(k => { if (!orderItems[k]) orderItems[k] = {}; });
  currentOrderCat = Object.keys(CATEGORIAS).find(k => Object.keys(orderItems[k] || {}).length > 0) || Object.keys(CATEGORIAS)[0];

  const obsEl = document.getElementById('order-obs');
  const recEl = document.getElementById('order-recipient');
  const ccSel = document.getElementById('order-centro-custo');
  if (obsEl) obsEl.value = o.observations || '';
  if (recEl) recEl.value = o.recipient || '';
  if (ccSel) ccSel.value = o.centroCustoId || '';

  const title = document.getElementById('new-order-page-title');
  const sub   = document.getElementById('new-order-page-sub');
  const btn   = document.getElementById('btn-submit-order');
  if (title) title.textContent = `✏️ Editando Pedido ${o.code}`;
  if (sub)   sub.textContent   = 'Ajuste os itens e salve — isso atualiza o pedido já enviado, sem criar um novo.';
  if (btn)   btn.textContent   = 'Salvar Edição';

  renderOrderProducts();
  showToast(`✏️ Editando ${o.code} — ajuste os itens e clique em "Salvar Edição".`);
}
window.editarPedido = editarPedido;

// ─────────────────────────────────────────────
// 📋  ALL ORDERS
// ─────────────────────────────────────────────
let currentOrderStatusFilter = '';

function setOrderStatusFilter(btn, status) {
  currentOrderStatusFilter = status;
  document.querySelectorAll('.status-filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  allOrdersPage = 1;
  loadAllOrders();
}

function getStatusBadge(status) {
  const map = {
    'aberto':              ['badge-status-estoque',     '🏪 Análise Estoque'],
    'aguardando_estoque':  ['badge-status-estoque',     '🏪 Análise Estoque'],
    'estoque_avaliado':    ['badge-status-stk-ok',      '✅ Estoque Avaliado'],
    'aguardando_compra':   ['badge-status-progress',    '📊 Análise Orçam.'],
    'andamento':           ['badge-status-progress',    '📊 Análise Orçam.'],
    'concluido':           ['badge-status-done',        '🟢 Concluído'],
    'cancelado':           ['badge-status-cancelled',   '⚫ Cancelado'],
    'aguardando_nf':       ['badge-status-estoque',     '🏪 Análise Estoque'],
    'pendente_pag':        ['badge-status-pending-pay', '🔴 Pend. Pag.'],
    'pedido_liberado':     ['badge-status-liberado',    '🟩 Pedido Liberado'],
    'compra_realizada':    ['badge-status-progress',    '🛍 Compra Realizada'],
  };
  const [cls, label] = map[status] || ['badge-gray','🔵 Em aberto'];
  return `<span class="badge ${cls}">${label}</span>`;
}

// ─── Pipeline de status (para exibir barra de progresso) ───
const ORDER_PIPELINE = [
  { key: 'aguardando_estoque', label: 'Análise Estoque', icon: '🏪' },
  { key: 'estoque_avaliado',   label: 'Avaliado',        icon: '✅' },
  { key: 'andamento',          label: 'Análise Orçam.',  icon: '📊' },
  { key: 'pedido_liberado',    label: 'Ped. Liberado',   icon: '🟩' },
  { key: 'concluido',          label: 'Concluído',       icon: '🟢' },
];

function buildPipelineBar(currentStatus) {
  if (currentStatus === 'cancelado') {
    return `<div style="padding:8px 0;text-align:center;">
      <span class="badge badge-status-cancelled">⚫ Cancelado</span>
    </div>`;
  }
  // Mapeia status legados para o pipeline atual
  if (currentStatus === 'aberto' || currentStatus === 'pendente_pag') currentStatus = 'aguardando_estoque';
  if (currentStatus === 'aguardando_nf') currentStatus = 'pedido_liberado';
  if (currentStatus === 'aguardando_compra') currentStatus = 'andamento';
  const steps = ORDER_PIPELINE;
  const curIdx = steps.findIndex(s => s.key === currentStatus);
  return `<div class="pipeline-bar">
    ${steps.map((s, i) => {
      const done = i < curIdx;
      const active = i === curIdx;
      return `<div class="pipeline-step ${done ? 'done' : ''} ${active ? 'active' : ''}">
        <div class="pipeline-dot">${done ? '✓' : s.icon}</div>
        <div class="pipeline-label">${s.label}</div>
      </div>${i < steps.length - 1 ? '<div class="pipeline-connector ' + (done ? 'done' : '') + '"></div>' : ''}`;
    }).join('')}
  </div>`;
}

// ─────────────────────────────────────────────
// 📦  TOGGLE ENTREGA
// ─────────────────────────────────────────────
async function toggleDelivery(orderId, isCurrentlyDelivered) {
  const novoEstado = !isCurrentlyDelivered;
  try {
    await db.collection('orders').doc(orderId).update({
      entregue: novoEstado,
      entregueAt: novoEstado ? firebase.firestore.FieldValue.serverTimestamp() : null,
      entregueBy: novoEstado ? (currentUser?.displayName || currentUser?.email || 'Usuário') : null
    });
    showToast(novoEstado ? '✅ Pedido marcado como entregue!' : '📦 Marcado como pendente.');
    loadAllOrders();
  } catch(e) {
    showToast('Erro ao atualizar entrega: ' + e.message);
  }
}

let allOrdersPage = 1;
let _allOrdersDocsAtuais = []; // já filtrados/ordenados — o que loadAllOrders() deixa pronto pra renderAllOrdersTable() paginar sem rebuscar do banco

async function loadAllOrders() {
  const tbody = document.getElementById('all-orders-tbody');
  // Só mostra o spinner no primeiro carregamento: em atualizações automáticas
  // (onSnapshot a cada 30s) trocar o conteúdo por um placeholder colapsa a
  // altura da tabela e "puxa" a página pra cima — parece o scroll se mexendo
  // sozinho enquanto o usuário está rolando a lista.
  if (!tbody.dataset.loaded) {
    tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;padding:24px;"><div class="loading-state"><div class="spinner spinner-dark"></div>Carregando...</div></td></tr>';
  }

  // Lista de categorias do filtro vem do cadastro (CATEGORIAS), não fixa no
  // HTML — a fixa deixava de fora Variedades, Gás de cozinha, Higiene Pessoal.
  const selCat = document.getElementById('filter-cat');
  if (selCat && selCat.dataset.n !== String(Object.keys(CATEGORIAS).length)) {
    const atual = selCat.value;
    selCat.innerHTML = '<option value="">Todas</option>' +
      Object.entries(CATEGORIAS).map(([k, c]) => `<option value="${k}">${c.icon || '📦'} ${c.nome}</option>`).join('') +
      '<option value="mix">Mix (várias)</option>';
    selCat.value = atual;
    selCat.dataset.n = String(Object.keys(CATEGORIAS).length);
  }

  let query = db.collection('orders').orderBy('createdAt','desc');
  const filterHouse = v('filter-house');
  const filterCat   = v('filter-cat');
  if (filterHouse) query = query.where('house','==',filterHouse);

  const snap = await query.get();
  let docs = snap.docs;
  if (filterCat) {
    if (filterCat === 'mix') {
      docs = docs.filter(d => (d.data().categories || []).length > 1);
    } else {
      docs = docs.filter(d => (d.data().categories || []).includes(filterCat));
    }
  }
  if (currentOrderStatusFilter) {
    docs = docs.filter(d => (d.data().status || 'aberto') === currentOrderStatusFilter);
  }
  const filterEntrega = (document.getElementById('filter-entrega') || {}).value || '';
  if (filterEntrega === 'entregue') {
    docs = docs.filter(d => d.data().entregue === true);
  } else if (filterEntrega === 'pendente') {
    docs = docs.filter(d => d.data().entregue !== true);
  }

  // Update status counts
  const allDocs = snap.docs;
  const statuses = ['aguardando_estoque','estoque_avaliado','andamento','pedido_liberado','compra_realizada','concluido','cancelado'];
  document.getElementById('cnt-all').textContent = allDocs.length;
  statuses.forEach(s => {
    const el = document.getElementById(`cnt-${s}`);
    if (el) el.textContent = allDocs.filter(d => (d.data().status || 'aberto') === s).length;
  });

  if (docs.length === 0) {
    tbody.innerHTML = '<tr><td colspan="11" class="text-muted" style="text-align:center;padding:24px;">Nenhum pedido encontrado.</td></tr>';
    tbody.dataset.loaded = '1';
    window._allOrdersCache = [];
    comprasSelecionadas.clear();
    updateComprasExportBtn();
    return;
  }

  window._allOrdersCache = docs.map(d => ({ id: d.id, ...d.data() }));
  // Remove da seleção qualquer pedido que não esteja mais na lista atual (ex: mudou o filtro)
  const idsAtuais = new Set(window._allOrdersCache.map(o => o.id));
  [...comprasSelecionadas].forEach(id => { if (!idsAtuais.has(id)) comprasSelecionadas.delete(id); });

  // Fallback para bug conhecido: quando a aprovação da cotação não pegou o pedido
  // com status==='andamento' no momento exato, o fornecedorNome nunca é gravado no
  // pedido, mesmo com uma cotação aprovada existindo em `quotations`. Aqui a gente
  // detecta isso só para efeito de seleção/exportação — NÃO grava nada no pedido.
  try {
    const idsParaChecar = window._allOrdersCache
      .filter(o => !(o.fornecedorNome && o.fornecedorNome.trim()))
      .map(o => o.id);
    const cotacaoPorPedido = {};
    const CHUNK = 10; // limite do operador 'in' do Firestore
    for (let i = 0; i < idsParaChecar.length; i += CHUNK) {
      const chunk = idsParaChecar.slice(i, i + CHUNK);
      if (chunk.length === 0) continue;
      const qSnap = await db.collection('quotations')
        .where('orderId', 'in', chunk)
        .where('status', '==', 'aprovado')
        .get();
      qSnap.docs.forEach(qd => {
        const q = qd.data();
        const atual = cotacaoPorPedido[q.orderId];
        if (!atual || (q.createdAt?.seconds || 0) > (atual.createdAt?.seconds || 0)) {
          cotacaoPorPedido[q.orderId] = q;
        }
      });
    }
    window._allOrdersCache.forEach(o => {
      const temDireto = !!(o.fornecedorNome && o.fornecedorNome.trim());
      const cot = cotacaoPorPedido[o.id];
      o._fornecedorNomeEfetivo = temDireto ? o.fornecedorNome : (cot?.fornecedorNome || '');
      o._fornecedorIdEfetivo   = o.fornecedorId || cot?.fornecedorId || '';
      o._fornecedorViaCotacaoOrfa = !temDireto && !!cot;
    });
  } catch(e) {
    console.warn('Erro ao checar cotações aprovadas órfãs:', e);
    window._allOrdersCache.forEach(o => { o._fornecedorNomeEfetivo = (o.fornecedorNome && o.fornecedorNome.trim()) ? o.fornecedorNome : ''; });
  }

  // Ordenação client-side após filtros
  const orderSort = document.getElementById('orders-sort')?.value || 'data-desc';
  if (orderSort === 'data-asc') {
    docs = docs.slice().sort((a, b) => String(a.data().createdAt||'').localeCompare(String(b.data().createdAt||'')));
  } else if (orderSort === 'alpha') {
    docs = docs.slice().sort((a, b) => String(a.data().house||'').localeCompare(String(b.data().house||''), 'pt-BR'));
  }
  // data-desc já vem ordenado do Firestore (orderBy createdAt desc)

  tbody.dataset.loaded = '1';
  _allOrdersDocsAtuais = docs;
  renderAllOrdersTable();
}

function renderAllOrdersTable() {
  const tbody = document.getElementById('all-orders-tbody');
  if (!tbody) return;
  const efetivoPorId = {};
  window._allOrdersCache.forEach(o => { efetivoPorId[o.id] = o; });
  const pagObj = paginar(_allOrdersDocsAtuais, allOrdersPage);
  tbody.innerHTML = pagObj.itens.map(d => {
    const o = d.data();
    const itemCount = Object.values(o.items || {}).reduce((a,c) => a + Object.keys(c).length, 0);
    const status = o.status || 'aberto';
    // Estimate total value from prices
    let estimatedTotal = 0;
    Object.entries(o.items || {}).forEach(([catKey, prods]) => {
      Object.entries(prods).forEach(([prodId, qty]) => {
        const priceKey = `${catKey}__${prodId}`;
        const p = (o.prices || {})[priceKey];
        if (p) estimatedTotal += parseFloat(qty) * p;
      });
    });
    // "NF anexada" (verde) exige arquivo de verdade (nfFileURL) — um valor
    // preenchido sem arquivo não é uma nota fiscal, é só um número (às vezes
    // o valor orçado da cotação) e não pode ser confundido com "tem NF" na
    // hora de conciliar com o financeiro. Antes considerava nfValor sozinho
    // como prova de NF, o que também estava errado (mesmo motivo).
    const temArquivo = !!o.nfFileURL;
    const temValorSemArquivo = !temArquivo && parseFloat(o.nfValor) > 0;
    const valorFmt = v => 'R$ ' + parseFloat(v).toLocaleString('pt-BR',{minimumFractionDigits:2});
    const extraSuffix = (o.nfExtras && o.nfExtras.length) ? ` +${o.nfExtras.length}` : '';
    const nfStr = temArquivo
      ? `<span style="font-size:11px;font-weight:700;color:var(--ok);">📎 ${o.nfNumero ? 'NF ' + o.nfNumero : 'NF anexada'}${extraSuffix}</span><br><span style="font-size:11px;color:var(--text-muted);">${parseFloat(o.nfValor) > 0 ? valorFmt(o.nfValor) : 'sem valor'}</span>`
      : temValorSemArquivo
        ? `<span style="font-size:11px;font-weight:700;color:var(--warn);">⚠️ Sem NF</span><br><span style="font-size:11px;color:var(--text-muted);">${valorFmt(o.nfValor)} (orçado)</span>`
        : '<span style="font-size:11px;color:var(--text-muted);">—</span>';
    const hasAttach = ''; // incorporado na coluna NF
    const entregue = o.entregue === true;
    const entregaBtn = entregue
      ? `<button class="btn btn-sm delivery-btn delivered" onclick="toggleDelivery('${d.id}', true)" title="Clique para marcar como não entregue" style="background:var(--ok-bg);color:var(--ok);border:1.5px solid var(--ok);min-width:0;padding:3px 8px;font-size:11px;">✅ Entregue</button>`
      : `<button class="btn btn-sm delivery-btn" onclick="toggleDelivery('${d.id}', false)" title="Clique para confirmar entrega" style="background:var(--warn-bg);color:var(--warn);border:1.5px solid var(--warn);min-width:0;padding:3px 8px;font-size:11px;">📦 Pendente</button>`;
    const oEfetivo = efetivoPorId[d.id] || o;
    const temFornecedor = !!(oEfetivo._fornecedorNomeEfetivo && oEfetivo._fornecedorNomeEfetivo.trim());
    const tituloOrfa = oEfetivo._fornecedorViaCotacaoOrfa
      ? ` title="Fornecedor recuperado da cotação aprovada (${oEfetivo._fornecedorNomeEfetivo}) — o pedido não teve o campo sincronizado automaticamente"`
      : '';
    const checkboxCompra = temFornecedor
      ? `<input type="checkbox" class="compra-row-check" data-id="${d.id}" ${comprasSelecionadas.has(d.id) ? 'checked' : ''} onchange="comprasToggleCheck('${d.id}', this.checked)"${tituloOrfa}>`
      : `<input type="checkbox" disabled title="Sem fornecedor definido — finalize o orçamento antes de incluir no PDF de compras">`;
    return `<tr style="${entregue ? 'opacity:0.7;' : ''}">
      <td class="tc-check">${checkboxCompra}</td>
      <td data-label="Pedido" style="white-space:nowrap;"><span class="order-code" title="${o.code}" style="display:inline-block;line-height:1.25;padding:2px 6px;">${codigoEm2Linhas(o.code)}</span> ${hasAttach}</td>
      <td data-label="Casa">${o.house}</td>
      <td data-label="Categorias">${formatCats(o.categories)}</td>
      <td data-label="Itens">${itemCount} itens</td>
      <td data-label="Solicitante">${o.requesterName || '—'}</td>
      <td data-label="Data">${formatDate(o.createdAt)}</td>
      <td data-label="Status">${getStatusBadge(status)}</td>
      <td data-label="NF">${nfStr}</td>
      <td data-label="Entrega" style="text-align:center;">${entregaBtn}</td>
      <td data-label="Ações"><div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;">
        ${pedBotoesRapidos(d.id, status)}<button class="btn btn-secondary btn-sm" style="width:auto;flex:none;padding:3px 8px;font-size:11px;" onclick="showOrderDetail('${d.id}')">Ver</button>
      </div></td>
    </tr>`;
  }).join('') + `<tr class="no-hover"><td colspan="11" style="padding:0;">${paginacaoHTML(pagObj, 'allOrdersGoToPage')}</td></tr>`;

  const headerCheck = document.getElementById('all-orders-check-all');
  if (headerCheck) {
    const selecionaveis = window._allOrdersCache.filter(o => o._fornecedorNomeEfetivo && o._fornecedorNomeEfetivo.trim());
    headerCheck.checked = selecionaveis.length > 0 && selecionaveis.every(o => comprasSelecionadas.has(o.id));
  }
  updateComprasExportBtn();
}

// Código do pedido em 2 linhas (ex.: OB-C-MB-GAS / 20261109-020) para ocupar menos largura
function codigoEm2Linhas(code) {
  const c = String(code || '');
  const m = c.match(/^(.*)-(\d{8}-\d+)$/);
  return m ? `${m[1]}<br>${m[2]}` : c;
}

// ── Botão rápido por pedido: avança a etapa (cada papel só a sua) ──
// Etapas com regra própria (avaliação de estoque, orçamento) abrem o pedido
// na tela certa; as simples (compra realizada, concluído) avançam direto.
function pedBotoesRapidos(id, status) {
  const role = currentUserData?.role || 'usuario';
  const gestao = ['admin', 'diretor', 'gerente', 'coordenador'].includes(role);
  const compras = gestao || role === 'compras';
  const estoque = gestao || ['compras', 'estoque'].includes(role);
  const btn = (txt, acao, cls, tip) => `<button class="btn ${cls} btn-sm" title="${tip}" style="width:auto;flex:none;padding:3px 8px;font-size:11px;white-space:nowrap;" onclick="pedAcaoRapida('${id}','${acao}')">${txt}</button>`;
  let h = '';
  if (['aberto', 'aguardando_estoque', 'pendente_pag'].includes(status)) {
    if (estoque) h += btn('🏪 Avaliar', 'estoque', 'btn-primary', 'Abrir a avaliação de estoque');
  } else if (['estoque_avaliado', 'andamento', 'aguardando_compra'].includes(status)) {
    if (compras) h += btn('💰 Orçar', 'orcar', 'btn-primary', 'Abrir os orçamentos deste pedido');
  } else if (['pedido_liberado', 'aguardando_nf'].includes(status)) {
    if (compras) h += btn('🛍 Compra', 'compra_realizada', 'btn-primary', 'Marcar como compra realizada');
  } else if (status === 'compra_realizada') {
    if (compras) h += btn('🏁 Concluir', 'concluido', 'btn-primary', 'Marcar como concluído');
  }
  if (gestao && (status === 'compra_realizada' || status === 'concluido')) {
    h += btn('↩', 'voltar', 'btn-secondary', 'Voltar uma etapa');
  }
  return h;
}

async function pedAcaoRapida(id, acao) {
  try {
    if (acao === 'estoque') { await showOrderDetail(id); openStockEvalModal(); return; }
    if (acao === 'orcar')   { await showOrderDetail(id); openQuotationModal(); return; }
    const snap = await db.collection('orders').doc(id).get();
    if (!snap.exists) { showToast('Pedido não encontrado.'); return; }
    const o = snap.data();
    const atual = o.status === 'aguardando_nf' ? 'pedido_liberado' : o.status;
    const volta = { concluido: 'compra_realizada', compra_realizada: 'pedido_liberado' };
    const novo = acao === 'voltar' ? volta[atual] : acao;
    if (!novo || (acao !== 'voltar' && ((atual === 'pedido_liberado' && novo !== 'compra_realizada') || (atual === 'compra_realizada' && novo !== 'concluido')))) {
      showToast('Este pedido mudou de etapa. Atualizando a lista…'); loadAllOrders(); return;
    }
    const nomes = { compra_realizada: 'Compra Realizada', concluido: 'Concluído', pedido_liberado: 'Pedido Liberado' };
    if (!confirm(`${acao === 'voltar' ? 'Voltar' : 'Avançar'} o pedido ${o.code} para "${nomes[novo]}"?`)) return;
    await db.collection('orders').doc(id).update({ status: novo, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    if (typeof registrarAuditoria === 'function') registrarAuditoria('orders', id, 'status_alterado', `${atual} → ${novo}${acao === 'voltar' ? ' (voltou)' : ''}`);
    showToast(`✅ ${o.code}: ${nomes[novo]}`);
    loadAllOrders();
  } catch (e) { showToast('Erro ao mudar etapa: ' + e.message); }
}
window.pedAcaoRapida = pedAcaoRapida;

function allOrdersGoToPage(p) { allOrdersPage = p; renderAllOrdersTable(); }
window.allOrdersGoToPage = allOrdersGoToPage;

// ── Seleção múltipla de pedidos p/ PDF de compras em lote ──
let comprasSelecionadas = new Set();

function comprasToggleCheck(orderId, checked) {
  if (checked) comprasSelecionadas.add(orderId); else comprasSelecionadas.delete(orderId);
  updateComprasExportBtn();
  const headerCheck = document.getElementById('all-orders-check-all');
  if (headerCheck) {
    const selecionaveis = (window._allOrdersCache||[]).filter(o => o._fornecedorNomeEfetivo && o._fornecedorNomeEfetivo.trim());
    headerCheck.checked = selecionaveis.length > 0 && selecionaveis.every(o => comprasSelecionadas.has(o.id));
  }
}

function comprasToggleAll(checked) {
  const selecionaveis = (window._allOrdersCache||[]).filter(o => o._fornecedorNomeEfetivo && o._fornecedorNomeEfetivo.trim());
  selecionaveis.forEach(o => { if (checked) comprasSelecionadas.add(o.id); else comprasSelecionadas.delete(o.id); });
  document.querySelectorAll('.compra-row-check').forEach(cb => { cb.checked = checked; });
  updateComprasExportBtn();
}

function updateComprasExportBtn() {
  const btn = document.getElementById('btn-compras-export-pdf');
  if (!btn) return;
  const n = comprasSelecionadas.size;
  btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg> 📦 PDF Compras (${n})`;
  btn.disabled = n === 0;
  btn.style.opacity = n === 0 ? '0.5' : '1';
}

// ── PDF de compras em lote (mesma lógica visual do PDF de transferências) ──
// Nota: não mostro "autorizado por" o orçamento porque esse dado vive numa coleção
// separada (quotations) e exigiria uma consulta extra por pedido; mostro quem
// solicitou o pedido (campo já existente em orders), que é o dado confiável que tenho aqui.
function desenharCompraNoPDF(doc, order, itensCompra) {
  const blue = [0, 56, 117];
  const gray = [107, 114, 128];

  // Header
  doc.setFillColor(...blue);
  doc.rect(0, 0, 210, 30, 'F');
  doc.setTextColor(255,255,255);
  doc.setFontSize(15); doc.setFont('helvetica','bold');
  doc.text('Suprimentos Obra Lumen — Compra de Produtos', 14, 13);
  doc.setFontSize(9); doc.setFont('helvetica','normal');
  doc.text(`Pedido: ${order.code}   |   Data: ${formatDate(order.createdAt)}`, 14, 21);
  doc.text(`Solicitante: ${order.requesterName || '—'}`, 14, 27);

  let y = 42;
  doc.setTextColor(0,0,0);

  const colW = 86;
  const leftX = 14, rightX = 14 + colW + 14;
  doc.setFillColor(245,247,250);
  doc.roundedRect(leftX, y-6, colW, 20, 2, 2, 'F');
  doc.roundedRect(rightX, y-6, colW, 20, 2, 2, 'F');
  doc.setFontSize(8); doc.setFont('helvetica','bold'); doc.setTextColor(...gray);
  doc.text('FORNECEDOR (ORIGEM)', leftX + 4, y);
  doc.text('DESTINATÁRIO', rightX + 4, y);
  doc.setFontSize(12); doc.setFont('helvetica','bold'); doc.setTextColor(...blue);
  doc.text(order.fornecedorNome || order._fornecedorNomeEfetivo || '—', leftX + 4, y + 8);
  doc.text(order.house || '—', rightX + 4, y + 8);

  const midX = leftX + colW + 7;
  doc.setDrawColor(...blue); doc.setLineWidth(0.8);
  doc.line(midX - 4, y + 1, midX + 4, y + 1);
  doc.triangle(midX + 4, y - 1.5, midX + 4, y + 3.5, midX + 7, y + 1, 'F');

  y += 24;

  const cats = {};
  itensCompra.forEach(item => {
    if (!cats[item.catKey]) cats[item.catKey] = [];
    cats[item.catKey].push(item);
  });

  if (Object.keys(cats).length === 0) {
    doc.setFontSize(10); doc.setFont('helvetica','italic'); doc.setTextColor(...gray);
    doc.text('Nenhum item de compra encontrado (avaliação de estoque não realizada para este pedido).', 14, y);
    y += 10;
  }

  Object.entries(cats).forEach(([catKey, items]) => {
    const cat = _catSegura(catKey);
    if (y > 250) { doc.addPage(); y = 20; }

    doc.setFillColor(...blue);
    doc.rect(12, y-5, 186, 9, 'F');
    doc.setTextColor(255,255,255);
    doc.setFontSize(10); doc.setFont('helvetica','bold');
    doc.text(`${cat?.nome || catKey}`, 16, y+1);
    y += 11;

    doc.setFillColor(230,238,248);
    doc.rect(12, y-4, 186, 8, 'F');
    doc.setTextColor(...gray);
    doc.setFontSize(8); doc.setFont('helvetica','bold');
    doc.text('PRODUTO', 16, y+1);
    doc.text('QUANTIDADE', 160, y+1);
    y += 8;

    items.forEach((i, idx) => {
      if (y > 270) { doc.addPage(); y = 20; }
      if (idx % 2 === 0) { doc.setFillColor(250,251,252); doc.rect(12, y-4, 186, 8, 'F'); }
      doc.setTextColor(0,0,0); doc.setFont('helvetica','normal'); doc.setFontSize(9);
      doc.text(i.prodNome, 16, y+1);
      doc.setFont('helvetica','bold'); doc.setTextColor(...blue);
      doc.text(`${i.qty} ${i.unidade}`, 160, y+1);
      y += 8;
    });
    y += 6;
  });

  if (y > 240) { doc.addPage(); y = 20; }
  y += 14;
  doc.setDrawColor(180,180,180); doc.setLineWidth(0.3);
  doc.line(14, y, 110, y);
  doc.setFontSize(8); doc.setTextColor(...gray); doc.setFont('helvetica','normal');
  doc.text('Assinatura de quem recebeu', 14, y + 5);

  y += 18;
  doc.setFontSize(10); doc.setTextColor(0,0,0); doc.setFont('helvetica','normal');
  doc.text('(   ) Coordenador(a)', 14, y);
  doc.text('(   ) Ponto de Luz', 84, y);
  doc.text('(   ) Acolhido(a)', 150, y);
}

async function exportarComprasSelecionadasPDF() {
  if (comprasSelecionadas.size === 0) { showToast('Selecione ao menos um pedido.'); return; }

  const selecionadas = (window._allOrdersCache || []).filter(o => comprasSelecionadas.has(o.id) && o._fornecedorNomeEfetivo && o._fornecedorNomeEfetivo.trim());
  if (selecionadas.length === 0) { showToast('Nenhum pedido selecionado tem fornecedor definido.'); return; }

  const btn = document.getElementById('btn-compras-export-pdf');
  if (btn) { btn.disabled = true; btn.textContent = 'Gerando PDF...'; }

  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    let algumTemItens = false;

    selecionadas.forEach((o, i) => {
      const itensCompra = o.stockEval
        ? Object.values(o.stockEval)
            .filter(ev => seQtdComprar(ev) > 0)
            .map(ev => {
              const cat = CATEGORIAS[ev.catKey];
              const p = cat?.produtos.find(x => x.id === ev.prodId);
              if (!p) return null;
              return { catKey: ev.catKey, prodNome: p.nome, unidade: p.unidade, qty: seQtdComprar(ev) };
            })
            .filter(Boolean)
        : [];
      if (itensCompra.length > 0) algumTemItens = true;
      if (i > 0) doc.addPage();
      desenharCompraNoPDF(doc, o, itensCompra);
    });

    // Footer
    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8); doc.setTextColor(150,150,150);
      doc.text(`Suprimentos Obra Lumen — Página ${i} de ${pageCount}`, 14, doc.internal.pageSize.height - 8);
      doc.text(new Date().toLocaleString('pt-BR'), 140, doc.internal.pageSize.height - 8);
    }

    // Nome do arquivo: COMP-DATA-CASA(S)-CATEGORIA(S), mesmo esquema de dedupe/teto usado nas transferências
    const sanitizarNomeArquivo = s => (s || '').toString().replace(/[\/\\:*?"<>|]/g, '').replace(/\s+/g, '_').trim();
    const agora = new Date();
    const dataExport = agora.toISOString().slice(0,10).replace(/-/g,'');
    const MAX_CASAS_NO_NOME = 3;
    const casasUnicas = [...new Set(selecionadas.map(o => o.house).filter(Boolean))];
    const casaNome = casasUnicas.length <= MAX_CASAS_NO_NOME
      ? casasUnicas.join('-')
      : `${casasUnicas.slice(0, MAX_CASAS_NO_NOME).join('-')}-e-mais-${casasUnicas.length - MAX_CASAS_NO_NOME}casas`;

    const catsPorPedido = selecionadas.map(o => (o.categories || []).map(k => CATEGORIAS[k]?.nome || k).slice().sort().join(','));
    const catsIguais = catsPorPedido.every(c => c === catsPorPedido[0]);
    const categoriaStr = catsIguais && catsPorPedido[0] ? catsPorPedido[0].replace(/,/g,'-') : 'Diversas-Categorias';

    const nomeArquivo = `COMP-${dataExport}-${sanitizarNomeArquivo(casaNome)}-${sanitizarNomeArquivo(categoriaStr)}.pdf`;
    doc.save(nomeArquivo);

    showToast(algumTemItens
      ? `✅ PDF gerado com ${selecionadas.length} pedido(s) de compra.`
      : '⚠️ PDF gerado, mas nenhum item de compra foi encontrado (avaliação de estoque pendente nesses pedidos?).');
  } catch(e) {
    console.error(e);
    showToast('Erro ao gerar PDF: ' + e.message);
  }

  updateComprasExportBtn();
}

// ── BACKFILL: corrige pedidos com cotação aprovada mas fornecedorNome vazio ──
// Isso NÃO relança nada no financeiro (compras_financeiro, boletoVencimento) —
// só grava fornecedorNome/fornecedorId/cotacaoFornecedor/cotacaoValor no pedido,
// que é exatamente o campo que ficou órfão pelo bug de sincronização.
// Rode window.backfillFornecedorNomeOrfaos() no console (modo dry-run por padrão,
// só lista o que seria corrigido). Rode window.backfillFornecedorNomeOrfaos(true)
// pra aplicar de verdade, depois de revisar a lista impressa.
window.backfillFornecedorNomeOrfaos = async function(aplicar = false) {
  console.log(`Iniciando checagem (${aplicar ? 'MODO APLICAR' : 'MODO DRY-RUN — nada será gravado'})...`);

  const qSnap = await db.collection('quotations').where('status', '==', 'aprovado').get();
  const cotacaoPorPedido = {};
  qSnap.docs.forEach(qd => {
    const q = qd.data();
    if (!q.orderId) return;
    const atual = cotacaoPorPedido[q.orderId];
    if (!atual || (q.createdAt?.seconds || 0) > (atual.createdAt?.seconds || 0)) {
      cotacaoPorPedido[q.orderId] = q;
    }
  });

  const orderIds = Object.keys(cotacaoPorPedido);
  const candidatos = [];
  for (const orderId of orderIds) {
    const orderSnap = await db.collection('orders').doc(orderId).get();
    if (!orderSnap.exists) continue;
    const o = orderSnap.data();
    if (o.fornecedorNome && o.fornecedorNome.trim()) continue; // já está ok, não mexe
    const cot = cotacaoPorPedido[orderId];
    candidatos.push({ orderId, code: o.code, house: o.house, status: o.status, fornecedorNome: cot.fornecedorNome, fornecedorId: cot.fornecedorId, valor: cot.valor });
  }

  if (candidatos.length === 0) {
    console.log('✅ Nenhum pedido órfão encontrado. Nada a corrigir.');
    return candidatos;
  }

  console.table(candidatos);
  console.log(`${candidatos.length} pedido(s) com cotação aprovada mas fornecedorNome vazio no documento do pedido.`);

  if (!aplicar) {
    console.log('Modo dry-run: nada foi gravado. Revise a lista acima e rode backfillFornecedorNomeOrfaos(true) para aplicar.');
    return candidatos;
  }

  const batch = db.batch();
  candidatos.forEach(c => {
    batch.update(db.collection('orders').doc(c.orderId), {
      fornecedorNome: c.fornecedorNome || '',
      fornecedorId: c.fornecedorId || '',
      cotacaoFornecedor: c.fornecedorNome || '',
      cotacaoValor: parseFloat(c.valor) || 0,
    });
  });
  await batch.commit();
  console.log(`✅ ${candidatos.length} pedido(s) corrigido(s). Lembre-se: isso NÃO cria lançamento em compras_financeiro — verifique manualmente se esses pedidos já têm registro financeiro antes de assumir que está tudo certo.`);
  return candidatos;
};

// ─────────────────────────────────────────────
// 📋  MY ORDERS
// ─────────────────────────────────────────────
async function loadMyOrders() {
  const tbody = document.getElementById('my-orders-tbody');
  tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;"><div class="loading-state"><div class="spinner spinner-dark"></div>Carregando...</div></td></tr>';

  const snap = await db.collection('orders')
    .where('requesterUid','==',currentUser.uid)
    .orderBy('createdAt','desc').get();

  if (snap.empty) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-muted" style="text-align:center;padding:24px;">Nenhum pedido realizado ainda.</td></tr>';
    return;
  }
  tbody.innerHTML = snap.docs.map(d => {
    const o = d.data();
    const itemCount = Object.values(o.items || {}).reduce((a,c) => a + Object.keys(c).length, 0);
    const status = o.status || 'aguardando_estoque';
    return `<tr>
      <td style="white-space:nowrap;"><span class="order-code" title="${o.code}" style="display:inline-block;line-height:1.25;padding:2px 6px;">${codigoEm2Linhas(o.code)}</span></td>
      <td>${o.house}</td>
      <td>${formatCats(o.categories)}</td>
      <td>${itemCount} itens</td>
      <td>${getStatusBadge(status)}</td>
      <td>${formatDate(o.createdAt)}</td>
      <td><button class="btn btn-secondary btn-sm" onclick="showOrderDetail('${d.id}')">Ver</button></td>
    </tr>`;
  }).join('');
}

// ─────────────────────────────────────────────
// 🔍  ORDER DETAIL
// ─────────────────────────────────────────────
let currentDetailOrderId = null;

async function showOrderDetail(docId) {
  currentDetailOrderId = docId;
  document.getElementById('modal-order-detail-body').innerHTML = '<div class="loading-state"><div class="spinner spinner-dark"></div>Carregando...</div>';
  openModal('modal-order-detail');

  const snap = await db.collection('orders').doc(docId).get();
  if (!snap.exists) {
    closeModal('modal-order-detail');
    showToast('Pedido não encontrado.');
    return;
  }
  const o = snap.data();
  o.id = docId; // Firestore não inclui o id em .data() — guarda aqui pra evitar essa
                // mesma armadilha em código futuro que use detailOrderData.id
  detailOrderData = o;
  document.getElementById('modal-order-detail-title').textContent = o.code;

  // Build pipeline bar + order HTML
  // Se já foi avaliado pelo estoque, mostra só os itens a comprar no corpo do pedido
  const pipelineHTML = buildPipelineBar(o.status || 'aberto');
  let orderBodyItems = o.items;
  let purchaseNotice = '';

  if (o.stockEval) {
    // Reconstrói apenas os itens que vão para compra
    const purchaseMap = {};
    Object.values(o.stockEval).forEach(ev => {
      const buyQty = seQtdComprar(ev);
      if (buyQty > 0) {
        if (!purchaseMap[ev.catKey]) purchaseMap[ev.catKey] = {};
        purchaseMap[ev.catKey][ev.prodId] = buyQty;
      }
    });
    const hasAnyPurchase = Object.values(purchaseMap).some(c => Object.keys(c).length > 0);
    orderBodyItems = hasAnyPurchase ? purchaseMap : {};

    // Conta os itens transferidos
    const transfCount = Object.values(o.stockEval).filter(ev => ev.transfer && ev.qty > 0).length;
    if (transfCount > 0) {
      purchaseNotice = `<div class="info-box" style="margin-bottom:12px;background:var(--ok-bg);border-color:rgba(26,122,68,0.3);">
        ✅ <strong>${transfCount} item(s)</strong> já foram encaminhados para <strong>Transferência automática</strong> do estoque.
        O conteúdo abaixo mostra apenas os itens a <strong>comprar externamente</strong>.
      </div>`;
    }
  }

  const editedNotice = o.editedAt
    ? `<div class="info-box" style="margin-bottom:12px;background:var(--warn-bg,#fff3cd);border-color:rgba(217,119,6,0.3);color:var(--warn,#856404);font-size:12.5px;">
        ✏️ Pedido editado por <strong>${o.editedBy || '—'}</strong> em ${o.editedAt?.toDate ? o.editedAt.toDate().toLocaleString('pt-BR') : ''} — a lista abaixo já reflete a edição.
      </div>`
    : '';
  document.getElementById('modal-order-detail-body').innerHTML = pipelineHTML + editedNotice + purchaseNotice + buildOrderHTML(o.house, orderBodyItems, true, o);

  // Show transfer/purchase summary if evaluated
  if (o.stockEval) {
    const evalDiv = buildStockEvalSummaryHTML(o.stockEval, o.items);
    document.getElementById('modal-order-detail-body').insertAdjacentHTML('beforeend', evalDiv);
  }

  // Set current status
  const sel = document.getElementById('order-status-select');
  if (sel) sel.value = o.status || 'aberto';

  // Preenche e pré-seleciona o select de Centro de Custo
  const ccSel = document.getElementById('order-detail-cc');
  if (ccSel) {
    ccSel.setAttribute('data-current', o.centroCustoId || '');
    await _ccPopularSelects();
    if (o.centroCustoId) ccSel.value = o.centroCustoId;
  }

  // Preenche e pré-seleciona o select de Categoria
  const catSel = document.getElementById('order-detail-cat');
  if (catSel) {
    catSel.setAttribute('data-current', o.categoriaId || '');
    await _cccatPopularSelects();
    if (o.categoriaId) catSel.value = o.categoriaId;
  }

  // Button visibility based on role
  const role = currentUserData?.role || 'usuario';
  const btnEval = document.getElementById('btn-eval-stock');
  const btnQuot = document.getElementById('btn-open-quotation');
  const btnNF   = document.getElementById('btn-attach-nf');
  const btnEdit = document.getElementById('btn-edit-order');
  if (btnEval) btnEval.style.display = ['admin','diretor','gerente','coordenador','estoque','compras'].includes(role) ? 'inline-flex' : 'none';
  if (btnQuot) btnQuot.style.display = ['admin','diretor','gerente','coordenador','compras'].includes(role) ? 'inline-flex' : 'none';
  if (btnNF)   btnNF.style.display   = ['admin','diretor','gerente','coordenador','compras'].includes(role) ? 'inline-flex' : 'none';
  // Editar só é permitido ENQUANTO o estoque ainda não avaliou o pedido —
  // depois disso a avaliação/cotação já foi feita em cima da lista atual de
  // itens, e editar destravaria uma inconsistência (avaliação de uma lista
  // que não existe mais). Quem pediu (mesmo sem cargo de gestão) também pode
  // corrigir o próprio pedido nessa janela.
  const statusEditavel = ['aguardando_estoque', 'aberto', 'pendente_pag'].includes(o.status || 'aguardando_estoque');
  const podeEditar = statusEditavel && (['admin','diretor','gerente','coordenador','estoque','compras'].includes(role) || o.requesterUid === currentUser?.uid);
  if (btnEdit) btnEdit.style.display = podeEditar ? 'inline-flex' : 'none';
  if (sel)     sel.style.display     = ['admin','diretor','gerente','coordenador','compras','estoque'].includes(role) ? 'inline-flex' : 'none';

  // Show NF info if present
  if (o.nfNumero || o.nfFileURL || o.boletoFileURL || o.boletoVencimento) {
    const _esc = (s) => String(s || '').replace(/'/g, "\\'");
    const btnNFVer = o.nfFileURL
      ? `<button type="button" onclick="verArquivoPedido('${_esc(o.nfFileURL)}')" class="btn btn-secondary btn-sm">👁 Ver NF</button>`
      : '';
    const btnNFBaixar = o.nfFileURL
      ? `<button type="button" onclick="verArquivoPedido('${_esc(o.nfFileURL)}','${_esc(o.nfFileName||'nota-fiscal')}',true)" class="btn btn-outline btn-sm">⬇ Baixar</button>`
      : '';
    const btnBoletoVer = o.boletoFileURL
      ? `<button type="button" onclick="verArquivoPedido('${_esc(o.boletoFileURL)}')" class="btn btn-secondary btn-sm">👁 Ver Boleto</button>`
      : '';
    const btnBoletoBaixar = o.boletoFileURL
      ? `<button type="button" onclick="verArquivoPedido('${_esc(o.boletoFileURL)}','${_esc(o.boletoFileName||'boleto')}',true)" class="btn btn-outline btn-sm">⬇ Baixar</button>`
      : '';

    const attachInfo = `
      <div style="margin-top:16px;border:1px solid var(--border);border-radius:12px;overflow:hidden;">
        <div style="padding:10px 16px;background:var(--lumen-lt);border-bottom:1px solid var(--border);font-size:12px;font-weight:700;color:var(--lumen);text-transform:uppercase;letter-spacing:.5px;">
          📎 Documentos Anexados
        </div>
        ${o.nfNumero || o.nfFileURL ? `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--border);flex-wrap:wrap;gap:8px;">
          <div>
            <div style="font-size:13px;font-weight:700;color:var(--text);">📄 Nota Fiscal</div>
            <div style="font-size:12px;color:var(--text-muted);">
              ${o.nfNumero ? `NF ${o.nfNumero}` : ''}
              ${o.nfValor ? ` — R$ ${parseFloat(o.nfValor).toLocaleString('pt-BR',{minimumFractionDigits:2})}` : ''}
              ${o.nfFileName ? ` <span style="color:var(--lumen);">(${o.nfFileName})</span>` : ''}
              ${!o.nfFileURL && o.nfFileName ? ' <span style="color:var(--warn);font-size:11px;">⚠️ arquivo não enviado ao servidor</span>' : ''}
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            ${btnNFVer}${btnNFBaixar}
          </div>
        </div>` : ''}
        ${o.boletoVencimento || o.boletoFileURL ? `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;flex-wrap:wrap;gap:8px;">
          <div>
            <div style="font-size:13px;font-weight:700;color:var(--text);">🗓 Boleto</div>
            <div style="font-size:12px;color:var(--text-muted);">
              ${o.boletoVencimento ? `Vencimento: <strong>${new Date(o.boletoVencimento+'T00:00:00').toLocaleDateString('pt-BR')}</strong>` : ''}
              ${o.boletoFileName ? ` <span style="color:var(--lumen);">(${o.boletoFileName})</span>` : ''}
              ${!o.boletoFileURL && o.boletoFileName ? ' <span style="color:var(--warn);font-size:11px;">⚠️ arquivo não enviado ao servidor</span>' : ''}
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            ${btnBoletoVer}${btnBoletoBaixar}
          </div>
        </div>` : ''}
        ${(o.nfExtras || []).map((ex, i) => `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--border);flex-wrap:wrap;gap:8px;">
          <div>
            <div style="font-size:13px;font-weight:700;color:var(--text);">📄 Nota Fiscal adicional ${i+1}</div>
            <div style="font-size:12px;color:var(--text-muted);">
              ${ex.numero ? `NF ${ex.numero}` : ''}
              ${ex.valor ? ` — R$ ${parseFloat(ex.valor).toLocaleString('pt-BR',{minimumFractionDigits:2})}` : ''}
              ${ex.fileName ? ` <span style="color:var(--lumen);">(${ex.fileName})</span>` : ''}
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            ${ex.fileUrl ? `<button type="button" onclick="verArquivoPedido('${_esc(ex.fileUrl)}')" class="btn btn-secondary btn-sm">👁 Ver</button><button type="button" onclick="verArquivoPedido('${_esc(ex.fileUrl)}','${_esc(ex.fileName||'nota-fiscal')}',true)" class="btn btn-outline btn-sm">⬇ Baixar</button>` : ''}
          </div>
        </div>`).join('')}
        ${(o.boletoExtras || []).map((ex, i) => `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--border);flex-wrap:wrap;gap:8px;">
          <div>
            <div style="font-size:13px;font-weight:700;color:var(--text);">🗓 Boleto adicional ${i+1}</div>
            <div style="font-size:12px;color:var(--text-muted);">
              ${ex.vencimento ? `Vencimento: <strong>${new Date(ex.vencimento+'T00:00:00').toLocaleDateString('pt-BR')}</strong>` : ''}
              ${ex.fileName ? ` <span style="color:var(--lumen);">(${ex.fileName})</span>` : ''}
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            ${ex.fileUrl ? `<button type="button" onclick="verArquivoPedido('${_esc(ex.fileUrl)}')" class="btn btn-secondary btn-sm">👁 Ver</button><button type="button" onclick="verArquivoPedido('${_esc(ex.fileUrl)}','${_esc(ex.fileName||'boleto')}',true)" class="btn btn-outline btn-sm">⬇ Baixar</button>` : ''}
          </div>
        </div>`).join('')}
        ${o.fornecedorNome || o.attachObs ? `
        <div style="padding:8px 16px;background:var(--bg);font-size:12px;color:var(--text-muted);">
          ${o.fornecedorNome ? `🏪 ${o.fornecedorNome}` : ''}
          ${o.attachObs ? ` · 💬 ${o.attachObs}` : ''}
        </div>` : ''}
      </div>`;
    document.getElementById('modal-order-detail-body').insertAdjacentHTML('beforeend', attachInfo);
  }
}

async function updateOrderStatus() {
  if (!currentDetailOrderId) return;
  const sel = document.getElementById('order-status-select');
  const status = sel.value;
  const statusAnterior = (detailOrderData && detailOrderData.status) || 'aguardando_estoque';
  const voltarSelect = () => { if (sel) sel.value = statusAnterior; };
  try {
    // Cancelar o pedido com transferência de estoque já confirmada: avisa e cancela tudo junto
    // (movimentos inversos devolvem os itens à origem). Se não confirmar, o pedido NÃO é cancelado.
    if (status === 'cancelado' && statusAnterior !== 'cancelado') {
      const tSnap = await db.collection('transferencias').where('orderId', '==', currentDetailOrderId).where('status', '==', 'confirmada').get();
      if (!tSnap.empty) {
        if (!TRANSF_CANCEL_ROLES.includes(currentUserData.role)) {
          showToast('⛔ Este pedido já teve transferência de estoque. Só gestão, compras e estoque podem cancelá-lo.');
          voltarSelect(); return;
        }
        const lista = tSnap.docs.map(d => { const t = d.data(); return `• ${t.code}: ${t.origem} → ${t.destino}`; }).join('\n');
        const aviso = 'Este pedido já teve transferência de estoque confirmada:\n\n' + lista + '\n\n'
          + 'Ao cancelar o pedido, ' + (tSnap.size > 1 ? 'essas transferências serão canceladas' : 'essa transferência será cancelada')
          + ' junto: os itens voltam ao estoque da origem e saem do estoque do destino.\n\nCancelar o pedido e estornar tudo?';
        if (!confirm(aviso)) {
          voltarSelect(); showToast('Nada foi alterado.'); return;
        }
        await _estornarTransferenciasDoPedido(currentDetailOrderId, 'cancelado');
      }
    }
    await db.collection('orders').doc(currentDetailOrderId).update({ status, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    showToast(`✅ Status atualizado: ${status}`);
    loadAllOrders();
  } catch(e) { voltarSelect(); showToast('Erro ao atualizar status: ' + e.message); }
}

// ─────────────────────────────────────────────
// 🏪  AVALIAÇÃO DE ESTOQUE
// ─────────────────────────────────────────────
let stockEvalData = {}; // { catKey__prodId: { transfer: bool, qty: number } }
let centralStockData = {}; // estoque central: só a casa CASA_ESTOQUE_CENTRAL (depósito de distribuição)
const CASA_ESTOQUE_CENTRAL = 'Estoque - Céu';

async function openStockEvalModal() {
  if (!detailOrderData) return;
  const role = currentUserData?.role || 'usuario';
  if (!['admin','diretor','gerente','coordenador','estoque','compras'].includes(role)) {
    showToast('⛔ Apenas Estoque, Compras ou Admin podem avaliar.');
    return;
  }

  stockEvalData = {};
  centralStockData = {};
  document.getElementById('modal-se-code').textContent = detailOrderData.code;
  document.getElementById('stock-eval-body').innerHTML = '<div class="loading-state"><div class="spinner spinner-dark"></div>Carregando estoque central...</div>';
  document.getElementById('btn-export-transfer-pdf').style.display = 'none';
  document.getElementById('btn-export-purchase-pdf').style.display = 'none';
  openModal('modal-stock-eval');

  // Se já tem avaliação salva, pré-carregar
  const existingEval = detailOrderData.stockEval || null;

  // Carregar estoque central: SÓ os movimentos da casa "Estoque - Céu" (o
  // depósito de distribuição). Antes somava o estoque de TODAS as casas
  // exceto a solicitante — mas a transferência real, quando confirmada
  // (saveStockEval → casaEstoque), sempre sai do Estoque - Céu especificamente.
  // Contar o estoque de outras casas aqui era enganoso: mostrava disponível
  // um total que nunca sairia dali, e escondia o risco de retirar de uma
  // casa que precisa daquele estoque pra seu próprio consumo.
  // Usa svCarregarMovements() (07-estoque-ia-form.js) em vez de db.collection('movements').get():
  // o select=*,movement_items(*) embutido trava com "statement timeout" no Supabase quando a
  // tabela cresce (mesmo problema já corrigido na tela Estoque Atual — ver PR #44/#45). Sem essa
  // troca, o erro era engolido pelo catch abaixo e TODO item aparecia com estoque 0.0, mesmo
  // tendo saldo real, fazendo a caixinha de transferência ficar sempre desabilitada.
  try {
    const movSnap = await svCarregarMovements();
    movSnap.docs.forEach(d => {
      const m = d.data();
      if (m.house !== CASA_ESTOQUE_CENTRAL) return;
      (m.items || []).forEach(item => {
        const key = `${item.catKey}__${item.prodId}`;
        if (!centralStockData[key]) centralStockData[key] = 0;
        if (m.type === 'entrada') centralStockData[key] += (item.qty || 0);
        else centralStockData[key] -= (item.qty || 0);
      });
    });
  } catch(e) { console.warn('Erro ao carregar estoque central:', e); }

  renderStockEvalBody(existingEval);
}

function renderStockEvalBody(existingEval) {
  const items = detailOrderData.items || {};
  let totalItems = 0;
  Object.values(items).forEach(c => { totalItems += Object.keys(c).length; });

  if (totalItems === 0) {
    document.getElementById('stock-eval-body').innerHTML = '<div class="empty-state"><div class="empty-state-icon">📋</div><div class="empty-state-title">Nenhum item nesta solicitação</div></div>';
    return;
  }

  // Escapa pra uso seguro dentro de atributo HTML (data-catkey/data-prodid) —
  // catKey/prodId vêm do cadastro de produtos (categorias.key / produtos.id) e
  // podiam conter aspas ou outros caracteres que quebravam o onchange="...('${..}')"
  // antigo: o checkbox ficava com aparência normal mas o clique não disparava
  // nada, porque o atributo virava JS inválido.
  const escAttr = s => String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');

  let html = '';
  let rowIdx = 0;
  Object.entries(items).forEach(([catKey, prods]) => {
    const keys = Object.keys(prods);
    if (!keys.length) return;
    const cat = _catSegura(catKey);
    html += `<div class="stk-section-title">${cat.icon} ${cat.nome}</div>`;

    keys.forEach(prodId => {
      const p = cat.produtos.find(x => x.id === prodId);
      if (!p) return;
      const needed = parseFloat(prods[prodId]) || 0;
      const stockKey = `${catKey}__${prodId}`;
      const avail = Math.max(0, centralStockData[stockKey] || 0);
      const maxTransfer = Math.min(needed, avail);
      // "canTransfer" indicava estoque central > 0 e travava a caixinha quando
      // zerado. Quem avalia pode saber de estoque que o cálculo automático não
      // capturou (ex.: acabou de chegar), então a seleção fica sempre liberada
      // — avail continua exibido só como referência, não bloqueia mais nada.
      const hasStock = avail > 0;

      // Pre-fill from existing eval
      const prevEval = existingEval?.[stockKey];
      const isChecked = prevEval ? prevEval.transfer : hasStock;
      const prevQty = prevEval ? prevEval.qty : (hasStock ? maxTransfer : needed);

      const stockColor = avail <= 0 ? 'color:var(--danger);font-weight:700;' : avail < needed ? 'color:var(--warn);font-weight:600;' : 'color:var(--ok);';

      // id único por índice de renderização — evita colisão de ids que a
      // normalização antiga (regex sobre o id do produto) podia causar.
      const rid = rowIdx++;
      const dataAttrs = `data-catkey="${escAttr(catKey)}" data-prodid="${escAttr(prodId)}"`;

      html += `<div class="stk-eval-row ${isChecked ? 'transferable' : (hasStock ? '' : 'no-stock')}" id="se-row-${rid}">
        <input type="checkbox" class="stk-eval-check" id="se-chk-${rid}" ${dataAttrs}
          ${isChecked ? 'checked' : ''}
          onchange="onSeCheckChange(this)">
        <div class="stk-eval-name">${p.nome} <span style="font-size:11px;color:var(--text-muted);">${p.unidade}</span></div>
        <div class="stk-eval-stock" style="${stockColor}">Estq: ${avail.toFixed(1)}</div>
        <div class="stk-eval-needed" style="color:var(--text-muted);">Solicit: ${needed}</div>
        <input type="number" class="form-input stk-eval-qty" id="se-qty-${rid}" ${dataAttrs}
          min="0" max="${needed}" step="0.1" value="${prevQty.toFixed(1)}"
          onchange="onSeQtyChange(this)"
          onclick="event.stopPropagation()">
        ${!hasStock ? '<span class="purchase-tag">Comprar</span>' : ''}
        ${hasStock && avail < needed ? '<span style="font-size:10px;color:var(--warn);font-weight:600;">Parcial</span>' : ''}
      </div>`;

      // Initialize stockEvalData
      stockEvalData[stockKey] = {
        transfer: isChecked,
        qty: prevQty,
        needed,
        avail,
        catKey,
        prodId
      };
    });
  });

  document.getElementById('stock-eval-body').innerHTML = html;
  document.getElementById('stock-eval-summary-bar').style.display = 'flex';
  document.getElementById('btn-export-transfer-pdf').style.display = 'inline-flex';
  document.getElementById('btn-export-purchase-pdf').style.display = 'inline-flex';
  updateSeCounters();
}

function onSeCheckChange(chk) {
  const { catkey: catKey, prodid: prodId } = chk.dataset;
  const stockKey = `${catKey}__${prodId}`;
  const row = chk.closest('.stk-eval-row');
  if (!stockEvalData[stockKey]) return;
  stockEvalData[stockKey].transfer = chk.checked;
  if (chk.checked) row.classList.add('transferable');
  else row.classList.remove('transferable');
  updateSeCounters();
}

function onSeQtyChange(inp) {
  const { catkey: catKey, prodid: prodId } = inp.dataset;
  const stockKey = `${catKey}__${prodId}`;
  if (!stockEvalData[stockKey]) return;
  stockEvalData[stockKey].qty = parseFloat(inp.value) || 0;
  updateSeCounters();
}

// Quanto de um item avaliado ainda precisa ser COMPRADO: solicitado menos o que o
// estoque transfere. Transferência parcial (ex.: pediu 40, estoque cobre 20) deixa o resto para compra.
function seQtdComprar(ev) {
  const transf = ev.transfer && ev.qty > 0 ? Number(ev.qty) : 0;
  return Math.max(0, (Number(ev.needed) || 0) - transf);
}

function updateSeCounters() {
  let transfer = 0, purchase = 0;
  const total = Object.keys(stockEvalData).length;
  Object.values(stockEvalData).forEach(ev => {
    if (ev.transfer && ev.qty > 0) transfer++;
    if (seQtdComprar(ev) > 0) purchase++;
  });
  document.getElementById('se-count-transfer').textContent = transfer;
  document.getElementById('se-count-purchase').textContent = purchase;
  document.getElementById('se-count-total').textContent = total;
}

async function saveStockEval() {
  if (!currentDetailOrderId) return;
  setBtnLoading('btn-save-stock-eval', true);
  try {
    const evalToSave = {};
    Object.entries(stockEvalData).forEach(([key, ev]) => {
      evalToSave[key] = { transfer: ev.transfer, qty: ev.qty, needed: ev.needed, avail: ev.avail, catKey: ev.catKey, prodId: ev.prodId };
    });

    const transferItems = Object.values(evalToSave).filter(ev => ev.transfer && ev.qty > 0);
    const purchaseItems = Object.values(evalToSave).filter(ev => seQtdComprar(ev) > 0);
    // Elemento 'se-estoque-select' nunca existiu no HTML (bug antigo): o fallback
    // sempre caía num nome fantasma 'Estoque', separado da casa real onde as
    // doações são recebidas e redistribuídas. Fixado no nome real da casa.
    const casaEstoque   = CASA_ESTOQUE_CENTRAL;

    // Avança para "estoque_avaliado" — vira "andamento" (Análise de Orçamento)
    // só quando Compras de fato começa a cotar (1ª cotação salva, ver
    // saveQuotation). Antes pulava direto pra "andamento" e a etapa
    // "Estoque Avaliado" nunca aparecia pro usuário.
    const newStatus = 'estoque_avaliado';

    // Mapa dos itens a comprar
    const purchaseItemsMap = {};
    purchaseItems.forEach(ev => {
      if (!purchaseItemsMap[ev.catKey]) purchaseItemsMap[ev.catKey] = {};
      purchaseItemsMap[ev.catKey][ev.prodId] = seQtdComprar(ev);
    });

    const o = detailOrderData;

    // ── 1. Salva avaliação no pedido ────────────────────────
    await db.collection('orders').doc(currentDetailOrderId).update({
      stockEval: evalToSave,
      stockEvalBy: currentUserData.name,
      stockEvalEstoque: casaEstoque,
      stockEvalAt: firebase.firestore.FieldValue.serverTimestamp(),
      purchaseItems: purchaseItemsMap,
      status: newStatus,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    // ── 2. Gera transferência AUTOMÁTICA (sem trabalho extra) ─
    if (transferItems.length > 0) {
      const transfItemsFormatted = transferItems.map(ev => {
        const cat = CATEGORIAS[ev.catKey];
        const p = cat?.produtos.find(x => x.id === ev.prodId);
        return {
          catKey: ev.catKey,
          prodId: ev.prodId,
          prodNome: p?.nome || ev.prodId,
          unidade: p?.unidade || '',
          qty: ev.qty
        };
      });

      const dataTransf = new Date().toISOString().slice(0, 10);
      const dateStrTransf = dataTransf.replace(/-/g, '');
      const transfCode = 'OB-TRF-' + dateStrTransf + '-' + Math.random().toString(36).slice(2,6).toUpperCase();
      await db.collection('transferencias').add({
        code: transfCode,
        orderId: currentDetailOrderId,
        orderCode: o.code,
        origem: casaEstoque,
        destino: o.house,
        items: transfItemsFormatted,
        status: 'confirmada',   // já confirmada automaticamente
        geradaAutomaticamente: true,
        criadaPor: currentUserData.name,
        data: dataTransf,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });

      // Baixa de verdade o estoque (mesmo par saída/entrada que a confirmação
      // manual de transferência cria — sem isso a transferência ficava marcada
      // "confirmada" mas o estoque de nenhuma das duas casas era alterado).
      await db.collection('movements').add({
        code: `${transfCode}-SAI`,
        house: casaEstoque, type: 'saida', date: dataTransf, dateStr: dateStrTransf,
        items: transfItemsFormatted,
        obs: `Transferência ${transfCode} → ${o.house} (avaliação de estoque do pedido ${o.code})`,
        registeredBy: currentUserData.name,
        registeredUid: currentUser.uid,
        isTransferencia: true,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      await db.collection('movements').add({
        code: `${transfCode}-ENT`,
        house: o.house, type: 'entrada', date: dataTransf, dateStr: dateStrTransf,
        items: transfItemsFormatted,
        obs: `Transferência ${transfCode} ← ${casaEstoque} (avaliação de estoque do pedido ${o.code})`,
        registeredBy: currentUserData.name,
        registeredUid: currentUser.uid,
        isTransferencia: true,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });

      const msg = purchaseItems.length > 0
        ? `✅ Transferência ${transfCode} gerada automaticamente! ${purchaseItems.length} item(s) encaminhado(s) para Compras.`
        : `✅ Transferência ${transfCode} gerada! Todos os itens serão transferidos do estoque.`;
      showToast(msg);
    } else {
      showToast(`✅ Avaliação salva! ${purchaseItems.length} item(s) encaminhado(s) para Compras.`);
    }

    detailOrderData = { ...detailOrderData, stockEval: evalToSave, purchaseItems: purchaseItemsMap, stockEvalEstoque: casaEstoque, status: newStatus };
    closeModal('modal-stock-eval');
    showOrderDetail(currentDetailOrderId);
    loadAllOrders();
  } catch(e) {
    showToast('Erro ao salvar: ' + e.message);
    console.error(e);
  }
  setBtnLoading('btn-save-stock-eval', false);
}

function buildStockEvalSummaryHTML(evalData, orderItems) {
  const transferItems = [], purchaseItems = [];
  Object.entries(evalData).forEach(([key, ev]) => {
    const cat = CATEGORIAS[ev.catKey];
    const p = cat?.produtos.find(x => x.id === ev.prodId);
    if (!p) return;
    const entry = { nome: p.nome, unidade: p.unidade, needed: ev.needed, qty: ev.qty, cat: cat.nome };
    if (ev.transfer && ev.qty > 0) transferItems.push(entry);
    const comprar = seQtdComprar(ev);
    if (comprar > 0) purchaseItems.push({ ...entry, needed: comprar });
  });

  let html = `<div style="margin-top:20px;">
    <div style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:12px;">📊 Resultado da Avaliação de Estoque</div>`;

  if (transferItems.length) {
    html += `<div style="background:var(--ok-bg);border:1px solid rgba(26,122,68,0.2);border-radius:10px;padding:12px;margin-bottom:12px;">
      <div style="font-size:12px;font-weight:700;color:var(--ok);margin-bottom:8px;">📦 Itens para TRANSFERÊNCIA (${transferItems.length})</div>
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <tr style="border-bottom:1px solid rgba(26,122,68,0.2);"><th style="text-align:left;padding:4px 6px;color:var(--ok);">Produto</th><th style="text-align:right;padding:4px 6px;color:var(--ok);">Qtd Transferir</th><th style="text-align:right;padding:4px 6px;color:var(--ok);">Solicitado</th></tr>
        ${transferItems.map(i => `<tr><td style="padding:5px 6px;">${i.nome} <span style="color:var(--text-muted);font-size:10px;">${i.unidade}</span></td><td style="text-align:right;padding:5px 6px;font-weight:700;color:var(--ok);">${i.qty}</td><td style="text-align:right;padding:5px 6px;color:var(--text-muted);">${i.needed}</td></tr>`).join('')}
      </table>
    </div>`;
  }

  if (purchaseItems.length) {
    html += `<div style="background:var(--danger-bg);border:1px solid rgba(192,57,43,0.2);border-radius:10px;padding:12px;">
      <div style="font-size:12px;font-weight:700;color:var(--danger);margin-bottom:8px;">🛒 Itens para COMPRA (${purchaseItems.length})</div>
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <tr style="border-bottom:1px solid rgba(192,57,43,0.2);"><th style="text-align:left;padding:4px 6px;color:var(--danger);">Produto</th><th style="text-align:right;padding:4px 6px;color:var(--danger);">Qtd Necessária</th></tr>
        ${purchaseItems.map(i => `<tr><td style="padding:5px 6px;">${i.nome} <span style="color:var(--text-muted);font-size:10px;">${i.unidade}</span></td><td style="text-align:right;padding:5px 6px;font-weight:700;color:var(--danger);">${i.needed}</td></tr>`).join('')}
      </table>
    </div>`;
  }

  html += `</div>`;
  return html;
}

function exportTransferPDF() {
  const transferItems = Object.values(stockEvalData).filter(ev => ev.transfer && ev.qty > 0);
  if (!transferItems.length) { showToast('Nenhum item marcado para transferência!'); return; }
  makeTransferPDF(detailOrderData, transferItems, stockEvalData);
}

function exportTransferPDFFromView() {
  if (!detailOrderData?.stockEval) return;
  const items = Object.values(detailOrderData.stockEval).filter(ev => ev.transfer && ev.qty > 0);
  makeTransferPDF(detailOrderData, items, detailOrderData.stockEval);
}

function makeTransferPDF(order, transferItems, evalData) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const green = [26, 122, 68]; const gray = [107, 114, 128]; const blue = [0,56,117];

  doc.setFillColor(...green);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15); doc.setFont('helvetica', 'bold');
  doc.text('Obra Lumen — Pedido de Transferência de Estoque', 14, 13);
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text(`Ref. Pedido: ${order.code}   |   Casa Destino: ${order.house}   |   Data: ${new Date().toLocaleDateString('pt-BR')}`, 14, 22);
  if (order.stockEvalBy) doc.text(`Avaliado por: ${order.stockEvalBy}`, 14, 29);

  let y = 44;
  doc.setFillColor(230, 245, 236);
  doc.rect(12, y-5, 186, 10, 'F');
  doc.setTextColor(...green); doc.setFontSize(9); doc.setFont('helvetica', 'bold');
  doc.text('PRODUTO', 16, y+2);
  doc.text('QTD TRANSFERIR', 120, y+2);
  doc.text('SOLICITADO', 158, y+2);
  doc.text('UNIDADE', 185, y+2);
  y += 12;

  // Group by cat
  const byCat = {};
  transferItems.forEach(ev => {
    if (!byCat[ev.catKey]) byCat[ev.catKey] = [];
    byCat[ev.catKey].push(ev);
  });

  Object.entries(byCat).forEach(([catKey, evs]) => {
    if (y > 240) { doc.addPage(); y = 20; }
    const cat = _catSegura(catKey);
    doc.setFillColor(...blue);
    doc.rect(12, y-5, 186, 9, 'F');
    doc.setTextColor(255,255,255); doc.setFontSize(9); doc.setFont('helvetica','bold');
    doc.text(`${cat.nome}`, 16, y+1);
    y += 12;

    evs.forEach((ev, idx) => {
      if (y > 265) { doc.addPage(); y = 20; }
      const p = cat.produtos.find(x => x.id === ev.prodId);
      if (!p) return;
      if (idx % 2 === 0) { doc.setFillColor(245, 251, 247); doc.rect(12, y-4, 186, 8, 'F'); }
      doc.setTextColor(0, 0, 0); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.text(p.nome, 16, y+1);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...green);
      doc.text(String(ev.qty), 130, y+1);
      doc.setTextColor(...gray); doc.setFont('helvetica', 'normal');
      doc.text(String(ev.needed), 165, y+1);
      doc.text(p.unidade, 185, y+1);
      y += 8;
    });
    y += 4;
  });

  doc.setTextColor(...gray); doc.setFontSize(7);
  doc.text('Gerado pelo Sistema Suprimentos Obra Lumen — lumenserfeliz.org', 14, 290);
  doc.save(`LM-Transferencia-${order.house.replace(/\s/g,'-')}-${new Date().toISOString().slice(0,10)}.pdf`);
  showToast('✅ PDF de Transferência gerado!');
}

function exportPurchaseOnlyPDF() {
  const purchaseItems = Object.values(stockEvalData).filter(ev => seQtdComprar(ev) > 0).map(ev => ({ ...ev, needed: seQtdComprar(ev) }));
  if (!purchaseItems.length) { showToast('Nenhum item para compra!'); return; }
  makePurchasePDF(detailOrderData, purchaseItems);
}

function exportPurchaseOnlyPDFFromView() {
  if (!detailOrderData?.stockEval) return;
  const items = Object.values(detailOrderData.stockEval).filter(ev => seQtdComprar(ev) > 0).map(ev => ({ ...ev, needed: seQtdComprar(ev) }));
  makePurchasePDF(detailOrderData, items);
}

function makePurchasePDF(order, purchaseItems) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const red = [192, 57, 43]; const gray = [107, 114, 128]; const blue = [0,56,117];

  doc.setFillColor(...red);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255,255,255);
  doc.setFontSize(15); doc.setFont('helvetica', 'bold');
  doc.text('Obra Lumen — Itens para Compra', 14, 13);
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text(`Ref. Pedido: ${order.code}   |   Casa: ${order.house}   |   Data: ${new Date().toLocaleDateString('pt-BR')}`, 14, 22);
  doc.text('Estes itens NÃO estão disponíveis no estoque central e devem ser adquiridos.', 14, 29);

  let y = 44;
  doc.setFillColor(253, 237, 236);
  doc.rect(12, y-5, 186, 10, 'F');
  doc.setTextColor(...red); doc.setFontSize(9); doc.setFont('helvetica', 'bold');
  doc.text('PRODUTO', 16, y+2);
  doc.text('QUANTIDADE NECESSÁRIA', 120, y+2);
  doc.text('UNIDADE', 185, y+2);
  y += 12;

  const byCat = {};
  purchaseItems.forEach(ev => {
    if (!byCat[ev.catKey]) byCat[ev.catKey] = [];
    byCat[ev.catKey].push(ev);
  });

  Object.entries(byCat).forEach(([catKey, evs]) => {
    if (y > 240) { doc.addPage(); y = 20; }
    const cat = _catSegura(catKey);
    doc.setFillColor(...blue);
    doc.rect(12, y-5, 186, 9, 'F');
    doc.setTextColor(255,255,255); doc.setFontSize(9); doc.setFont('helvetica','bold');
    doc.text(`${cat.nome}`, 16, y+1);
    y += 12;

    evs.forEach((ev, idx) => {
      if (y > 265) { doc.addPage(); y = 20; }
      const p = cat.produtos.find(x => x.id === ev.prodId);
      if (!p) return;
      if (idx % 2 === 0) { doc.setFillColor(255, 250, 250); doc.rect(12, y-4, 186, 8, 'F'); }
      doc.setTextColor(0, 0, 0); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.text(p.nome, 16, y+1);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...red);
      doc.text(String(ev.needed), 135, y+1);
      doc.setTextColor(...gray); doc.setFont('helvetica', 'normal');
      doc.text(p.unidade, 185, y+1);
      y += 8;
    });
    y += 4;
  });

  doc.setTextColor(...gray); doc.setFontSize(7);
  doc.text('Gerado pelo Sistema Suprimentos Obra Lumen — lumenserfeliz.org', 14, 290);

  // Nome: LM-Compras-[Casa]-[Categoria do Pedido]-[Data]-[Código].pdf
  const normalizeStr = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'');
  const housePart = normalizeStr(order.house);
  const orderCats = (order.categories || []);
  const catsPart  = orderCats.length > 0 ? orderCats.map(k => normalizeStr(CATEGORIAS[k]?.nome || k)).join('-') : '';
  const datePart  = new Date().toISOString().slice(0,10).replace(/-/g,'');
  const rawCode   = order.code || '';
  const codePart  = rawCode.match(/(\d+)$/) ? rawCode.match(/(\d+)$/)[1].padStart(3,'0') : normalizeStr(rawCode);
  const parts = ['LM-Compras', housePart, catsPart, datePart, codePart].filter(Boolean);
  doc.save(parts.join('-') + '.pdf');
  showToast('✅ PDF de Compras gerado!');
}

let currentQuotationOrderId = null;

function openQuotationModal() {
  cotMatrizAbrir(); // js/26-cotacao-matriz.js
}

// Attach NF/Boleto — NFs e boletos complementares (além do principal)
const _attachEscAttr = s => String(s || '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
let _attachNfExtras = [];     // {id, numero, valor, vencimento, fornecedorId, obs, fileUrl, fileName, file, boletoUrl, boletoName, boletoFile}
let _attachBoletoExtras = []; // {id, vencimento, fileUrl, fileName, file}
let _attachExtraSeq = 0;

function _renderAttachExtras() {
  // A lista de fornecedores só era carregada ao abrir a tela de Fornecedores; sem isso o seletor da NF 2+ ficava só com
  // "Mesmo fornecedor da NF principal". Carrega sob demanda e redesenha.
  if (typeof suppliersCache !== 'undefined' && !suppliersCache.length && !window._attachSupLoading) {
    window._attachSupLoading = true;
    db.collection('suppliers').orderBy('nome').get()
      .then(snap => { suppliersCache = snap.docs.map(d => ({ id: d.id, ...d.data() })); })
      .catch(e => console.warn('suppliers (anexar NF)', e))
      .finally(() => { window._attachSupLoading = false; if (suppliersCache.length) _renderAttachExtras(); });
  }
  const nfEl = document.getElementById('attach-nf-extras-list');
  if (nfEl) nfEl.innerHTML = _attachNfExtras.map((r, i) => {
    const optsForn = '<option value="">Mesmo fornecedor da NF principal</option>' + (typeof suppliersCache !== 'undefined' ? suppliersCache : [])
      .map(sp => `<option value="${_attachEscAttr(sp.id)}" ${sp.id === r.fornecedorId ? 'selected' : ''}>${_attachEscAttr(sp.nome)}</option>`).join('');
    const linkAtual = (url, nome) => url ? `<div style="font-size:11px;margin-bottom:4px;"><a href="#" onclick="event.preventDefault();verArquivoPedido('${_attachEscAttr(url)}')">👁 ${_attachEscAttr(nome || 'ver atual')}</a></div>` : '';
    return `
    <div style="margin-bottom:14px;padding:12px;border:1px solid var(--border);border-radius:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div style="font-weight:700;font-size:13px;">NF ${i + 2}</div>
        <button type="button" class="btn btn-outline btn-sm" onclick="_removeAttachExtra('nf',${r.id})">✕ Remover</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:10px;">
        <div class="form-group" style="margin:0;"><label class="form-label">Número da NF</label>
          <input type="text" class="form-input" value="${_attachEscAttr(r.numero)}" oninput="_updAttachExtra('nf',${r.id},'numero',this.value)"></div>
        <div class="form-group" style="margin:0;"><label class="form-label">Valor da Nota (R$)</label>
          <input type="text" inputmode="decimal" placeholder="0,00" class="form-input" value="${_attachEscAttr(r.valor)}" oninput="_updAttachExtra('nf',${r.id},'valor',this.value)"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:10px;">
        <div class="form-group" style="margin:0;"><label class="form-label">Vencimento do Boleto</label>
          <input type="date" class="form-input" value="${_attachEscAttr(r.vencimento)}" oninput="_updAttachExtra('nf',${r.id},'vencimento',this.value)"></div>
        <div class="form-group" style="margin:0;"><label class="form-label">Fornecedor da Compra</label>
          <select class="form-select" onchange="_updAttachExtra('nf',${r.id},'fornecedorId',this.value)">${optsForn}</select></div>
      </div>
      <div class="form-group" style="margin:0 0 10px;"><label class="form-label">Observações</label>
        <input type="text" class="form-input" placeholder="Informações adicionais..." value="${_attachEscAttr(r.obs)}" oninput="_updAttachExtra('nf',${r.id},'obs',this.value)"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div><label class="form-label">Arquivo NF (PDF/imagem)</label>
          ${r.file ? '' : linkAtual(r.fileUrl, r.fileName)}
          <input type="file" accept=".pdf,.jpg,.jpeg,.png" onchange="_updAttachExtraFile('nf',${r.id},this.files[0])" style="font-size:12px;">
          ${r.file ? `<div style="font-size:11px;color:var(--lumen);">${_attachEscAttr(r.file.name)}</div>` : ''}</div>
        <div><label class="form-label">Arquivo Boleto (PDF/imagem)</label>
          ${r.boletoFile ? '' : linkAtual(r.boletoUrl, r.boletoName)}
          <input type="file" accept=".pdf,.jpg,.jpeg,.png" onchange="_updAttachExtraFile('nfboleto',${r.id},this.files[0])" style="font-size:12px;">
          ${r.boletoFile ? `<div style="font-size:11px;color:var(--lumen);">${_attachEscAttr(r.boletoFile.name)}</div>` : ''}</div>
      </div>
    </div>`;
  }).join('');

  const bolEl = document.getElementById('attach-boleto-extras-list');
  if (bolEl) bolEl.innerHTML = _attachBoletoExtras.map(r => `
    <div style="display:grid;grid-template-columns:1fr 1.4fr auto;gap:8px;align-items:end;margin-bottom:8px;padding:8px;border:1px solid var(--border);border-radius:8px;">
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:11px;">Vencimento</label>
        <input type="date" class="form-input" value="${_attachEscAttr(r.vencimento)}" oninput="_updAttachExtra('boleto',${r.id},'vencimento',this.value)">
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:11px;">Arquivo</label>
        ${r.fileUrl && !r.file ? `<div style="font-size:11px;margin-bottom:4px;"><a href="#" onclick="event.preventDefault();verArquivoPedido('${_attachEscAttr(r.fileUrl)}')">👁 ${_attachEscAttr(r.fileName||'ver atual')}</a></div>` : ''}
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" onchange="_updAttachExtraFile('boleto',${r.id},this.files[0])" style="font-size:11px;">
        ${r.file ? `<div style="font-size:11px;color:var(--lumen);">${_attachEscAttr(r.file.name)}</div>` : ''}
      </div>
      <button type="button" class="btn btn-outline btn-sm" onclick="_removeAttachExtra('boleto',${r.id})">✕</button>
    </div>`).join('');
}

function _extraList(type) { return type === 'nf' ? _attachNfExtras : _attachBoletoExtras; }
function addNfExtraRow() { _attachNfExtras.push({ id: ++_attachExtraSeq, numero: '', valor: '', vencimento: '', fornecedorId: '', obs: '' }); _renderAttachExtras(); }
function addBoletoExtraRow() { _attachBoletoExtras.push({ id: ++_attachExtraSeq, vencimento: '' }); _renderAttachExtras(); }
function _updAttachExtra(type, id, field, value) {
  const row = _extraList(type).find(r => r.id === id);
  if (row) row[field] = value;
}
function _updAttachExtraFile(type, id, file) {
  if (type === 'nfboleto') {   // boleto da própria NF complementar
    const rn = _attachNfExtras.find(r => r.id === id);
    if (rn) rn.boletoFile = file || null;
    _renderAttachExtras();
    return;
  }
  const row = _extraList(type).find(r => r.id === id);
  if (row) row.file = file || null;
  _renderAttachExtras();
}
function _removeAttachExtra(type, id) {
  if (type === 'nf') _attachNfExtras = _attachNfExtras.filter(r => r.id !== id);
  else _attachBoletoExtras = _attachBoletoExtras.filter(r => r.id !== id);
  _renderAttachExtras();
}

// Pedido dividido entre fornecedores (Aprovar por produto): cada parte tem a
// própria NF/boleto, guardada em divisaoFornecedores.partes[i].anexos. A parte
// 0 (maior valor, fornecedor principal) também é espelhada nos campos antigos
// do pedido (nfNumero, nfValor…), que o resto do sistema ainda lê.
let _attachParteIdx = null;
function _attachDividido() {
  const d = detailOrderData?.divisaoFornecedores;
  return !!(d && d.etapa === 'final' && Array.isArray(d.partes) && d.partes.length > 1);
}
function _attachParteView(idx) {
  const o = detailOrderData || {};
  const parte = o.divisaoFornecedores?.partes?.[idx] || {};
  const an = parte.anexos || (idx === 0 ? {
    nfNumero: o.nfNumero, nfValor: o.nfValor, nfFileName: o.nfFileName, nfFileURL: o.nfFileURL, nfExtras: o.nfExtras,
    boletoVencimento: o.boletoVencimento, boletoFileName: o.boletoFileName, boletoFileURL: o.boletoFileURL, boletoExtras: o.boletoExtras, obs: o.attachObs,
  } : {});
  return {
    nfNumero: an.nfNumero || '', nfValor: an.nfValor || 0, nfFileName: an.nfFileName, nfFileURL: an.nfFileURL, nfExtras: an.nfExtras || [],
    boletoVencimento: an.boletoVencimento || parte.vencimento || '', boletoFileName: an.boletoFileName, boletoFileURL: an.boletoFileURL, boletoExtras: an.boletoExtras || [],
    attachObs: an.obs || '', fornecedorId: parte.fornecedorId || '', fornecedorNome: parte.fornecedorNome || '',
  };
}
function _attachParteViewComoAnexos() {
  const o = detailOrderData || {};
  return { nfFileName: o.nfFileName, nfFileURL: o.nfFileURL, boletoFileName: o.boletoFileName, boletoFileURL: o.boletoFileURL };
}
function attachTrocarParte(idx) { _attachParteIdx = Number(idx) || 0; openAttachModal(); }
window.attachTrocarParte = attachTrocarParte;

function openAttachModal() {
  const dividido = _attachDividido();
  if (!dividido) _attachParteIdx = null;
  else if (_attachParteIdx == null || _attachParteIdx >= detailOrderData.divisaoFornecedores.partes.length) _attachParteIdx = 0;
  const src = dividido ? _attachParteView(_attachParteIdx) : detailOrderData;
  const wrapParte = document.getElementById('attach-parte-wrap');
  if (wrapParte) {
    wrapParte.style.display = dividido ? '' : 'none';
    if (dividido) {
      const sp = document.getElementById('attach-parte');
      sp.innerHTML = detailOrderData.divisaoFornecedores.partes.map((pt, i) => `<option value="${i}" ${i === _attachParteIdx ? 'selected' : ''}>${pt.fornecedorNome} — R$ ${(Number(pt.valor) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (${pt.pedidoRef})</option>`).join('');
    }
  }
  populateSupplierSelect('attach-supplier');
  document.getElementById('attach-nf-num').value        = src?.nfNumero || '';
  // nfValor é o TOTAL (NF principal + extras somados em saveAttachment()) —
  // não o valor só da nota principal. Pré-preencher o campo com o total e
  // salvar de novo somaria os extras uma 2ª vez (bug já visto em produção:
  // reabrir e salvar dobrava o valor da NF extra no total). Reconstrói aqui
  // só a parte da principal, subtraindo os extras já contabilizados.
  const somaExtrasAtual = (src?.nfExtras || []).reduce((s, ex) => s + (parseFloat(ex.valor) || 0), 0);
  const nfValorPrincipal = Math.round(((parseFloat(src?.nfValor) || 0) - somaExtrasAtual) * 100) / 100;   // sem sobra de ponto flutuante (399,80000000000007)
  document.getElementById('attach-nf-valor').value      = nfValorPrincipal > 0 ? _valorBRtxt(nfValorPrincipal) : (src?.nfValor ? _valorBRtxt(src.nfValor) : '');
  document.getElementById('attach-boleto-venc').value   = src?.boletoVencimento || '';
  document.getElementById('attach-obs').value           = src?.attachObs || '';

  // Limpa inputs de arquivo para não persistir NF/boleto de outro pedido.
  // Zerar input.value NÃO dispara o evento 'change' sozinho — sem isso,
  // o nome do arquivo mostrado (attach-*-filename), a classe 'has-file' e
  // o botão "Ler NF com IA" ficavam presos no arquivo do pedido anterior,
  // mesmo com o input já vazio de verdade (risco de confundir e ler/anexar
  // a NF errada). Reseta tudo isso manualmente aqui.
  const _nfInput  = document.getElementById('attach-nf-file');
  const _bolInput = document.getElementById('attach-boleto-file');
  if (_nfInput)  _nfInput.value  = '';
  if (_bolInput) _bolInput.value = '';
  const _nfLbl  = document.getElementById('attach-nf-label');
  const _bolLbl = document.getElementById('attach-boleto-label');
  if (_nfLbl && !src?.nfFileURL)   _nfLbl.textContent  = 'Clique para selecionar';
  if (_bolLbl && !src?.boletoFileURL) _bolLbl.textContent = 'Clique para selecionar';
  ['nf', 'boleto'].forEach(type => {
    const nameEl = document.getElementById(`attach-${type}-filename`);
    const area   = document.getElementById(`attach-${type}-area`);
    if (nameEl) nameEl.textContent = '';
    if (area)   area.classList.remove('has-file');
  });
  const _btnIA = document.getElementById('btn-attach-ia');
  const _stIA  = document.getElementById('attach-ia-status');
  if (_btnIA) { _btnIA.style.display = 'none'; _btnIA.disabled = true; }
  if (_stIA)  _stIA.style.display = 'none';

  // Mostra arquivos já anexados
  const nfExisting     = document.getElementById('attach-nf-existing');
  const boletoExisting = document.getElementById('attach-boleto-existing');

  if (src?.nfFileURL) {
    nfExisting.style.display = 'flex';
    document.getElementById('attach-nf-existing-name').textContent  = src.nfFileName || 'nota-fiscal';
    { const _l = document.getElementById('attach-nf-existing-link'); const _p = src.nfFileURL;
      _l.href = '#'; _l.onclick = (e) => { e.preventDefault(); verArquivoPedido(_p); }; }
    document.getElementById('attach-nf-label').textContent = 'Substituir arquivo';
  } else {
    nfExisting.style.display = 'none';
    document.getElementById('attach-nf-label').textContent = 'Clique para selecionar';
  }

  if (src?.boletoFileURL) {
    boletoExisting.style.display = 'flex';
    document.getElementById('attach-boleto-existing-name').textContent = src.boletoFileName || 'boleto';
    { const _l = document.getElementById('attach-boleto-existing-link'); const _p = src.boletoFileURL;
      _l.href = '#'; _l.onclick = (e) => { e.preventDefault(); verArquivoPedido(_p); }; }
    document.getElementById('attach-boleto-label').textContent = 'Substituir arquivo';
  } else {
    boletoExisting.style.display = 'none';
    document.getElementById('attach-boleto-label').textContent = 'Clique para selecionar';
  }

  // Restaura fornecedor salvo
  const fornId = src?.fornecedorId || '';
  const _selSup = document.getElementById('attach-supplier'); if (_selSup) _selSup.disabled = dividido;
  if (fornId) {
    setTimeout(() => {
      const sel = document.getElementById('attach-supplier');
      if (sel) sel.value = fornId;
    }, 200);
  }

  // Carrega NFs/boletos complementares já salvos neste pedido
  _attachExtraSeq = 0;
  _attachNfExtras = (src?.nfExtras || []).map(ex => ({ id: ++_attachExtraSeq, numero: ex.numero || '', valor: ex.valor ? _valorBRtxt(ex.valor) : '', fileUrl: ex.fileUrl || '', fileName: ex.fileName || '',
    vencimento: ex.vencimento || '', fornecedorId: ex.fornecedorId || '', obs: ex.obs || '', boletoUrl: ex.boletoFileUrl || '', boletoName: ex.boletoFileName || '' }));
  _attachBoletoExtras = (src?.boletoExtras || []).map(ex => ({ id: ++_attachExtraSeq, vencimento: ex.vencimento || '', fileUrl: ex.fileUrl || '', fileName: ex.fileName || '' }));
  _renderAttachExtras();

  openModal('modal-attach');
}

function onAttachFileChange(type) {
  const file = document.getElementById(`attach-${type}-file`).files[0];
  const area = document.getElementById(`attach-${type}-area`);
  const nameEl = document.getElementById(`attach-${type}-filename`);
  if (file) {
    area.classList.add('has-file');
    nameEl.textContent = file.name;
  } else {
    area.classList.remove('has-file');
    nameEl.textContent = '';
  }
  // Mostra botão de IA quando NF for selecionada
  if (type === 'nf') {
    const btnIA = document.getElementById('btn-attach-ia');
    const stIA  = document.getElementById('attach-ia-status');
    if (btnIA) { btnIA.style.display = file ? '' : 'none'; btnIA.disabled = !file; }
    if (stIA)  stIA.style.display = 'none';
  }
}

// Valor digitado no formato brasileiro → número. Aceita "1.826,30", "1826,30", "1826.30", "R$ 419,10".
// (O <input type="number"> lia "1.826,30" como 1,8263 — valor gravado 1.000x menor, sem aviso.)
function parseValorBR(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  let t = String(v == null ? '' : v).replace(/[^\d.,-]/g, '');
  if (!t) return 0;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');                         // vírgula = decimal; pontos = milhar
  else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\.(?=.*\.)/g, '');         // 1.826.300 → só o último ponto fica
  else if (/^-?\d{1,3}\.\d{3}$/.test(t)) t = t.replace('.', '');                         // 1.826 → 1826 (ponto de milhar)
  const n = parseFloat(t);
  return isFinite(n) ? n : 0;
}
const _valorBRtxt = n => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2).replace('.', ',');

async function saveAttachment() {
  if (!currentDetailOrderId) return;
  const orderId = currentDetailOrderId; // captura já aqui: currentDetailOrderId pode mudar
                                         // (usuário abre outro pedido) enquanto o upload roda
  // NF complementar sem valor não vira lançamento no Financeiro (fica de fora
  // sem aviso) — exige o valor antes de salvar.
  const nfExtraSemValor = _attachNfExtras.findIndex(r => (r.file || r.fileName) && !(parseValorBR(r.valor) > 0));
  if (nfExtraSemValor >= 0) {
    showToast(`⚠️ Informe o valor da NF complementar ${nfExtraSemValor + 2} — sem valor ela não entra no Financeiro.`);
    return;
  }
  setBtnLoading('btn-save-attach', true);
  const parteIdx = _attachDividido() ? _attachParteIdx : null;
  const parteAtual = parteIdx != null ? detailOrderData.divisaoFornecedores.partes[parteIdx] : null;
  const nfNumero   = document.getElementById('attach-nf-num').value.trim();
  const nfValor    = document.getElementById('attach-nf-valor').value;
  const nfValorPrincipal = Math.round(parseValorBR(nfValor) * 100) / 100; // só a NF principal, sem somar as complementares — usado pra sincronizar o Financeiro NF a NF
  const boletoVenc = document.getElementById('attach-boleto-venc').value;
  const attachObs  = document.getElementById('attach-obs').value;
  const supSel         = document.getElementById('attach-supplier');
  const fornecedorId   = parteAtual ? (parteAtual.fornecedorId || '') : (supSel.value || '');
  const fornecedorNome = parteAtual ? (parteAtual.fornecedorNome || '') : (fornecedorId
    ? (supSel.options[supSel.selectedIndex]?.text || '')
    : (detailOrderData?.fornecedorNome || ''));

  const update = {
    nfNumero, nfValor: parseValorBR(nfValor),
    boletoVencimento: boletoVenc || null,
    fornecedorId, fornecedorNome, attachObs,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  // Upload de arquivos para Firebase Storage
  const nfFile     = document.getElementById('attach-nf-file').files[0];
  const boletoFile = document.getElementById('attach-boleto-file').files[0];

  // Remove caracteres inválidos para chave de Storage (apenas letras, números, -, _, .)
  const _safeName = name => name
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // remove acentos
    .replace(/[^a-zA-Z0-9._-]/g, '_')                  // substitui inválidos por _
    .replace(/_+/g, '_');                               // colapsa múltiplos _

  try {
    const storage = firebase.storage();
    if (nfFile) {
      const nfRef = storage.ref(`pedidos/${orderId}/nf_${Date.now()}_${_safeName(nfFile.name)}`);
      const snap = await nfRef.put(nfFile);
      update.nfFileName = nfFile.name;
      update.nfFileURL  = await snap.ref.getDownloadURL();
    }
    if (boletoFile) {
      const bolRef = storage.ref(`pedidos/${orderId}/boleto_${Date.now()}_${_safeName(boletoFile.name)}`);
      const snap = await bolRef.put(boletoFile);
      update.boletoFileName = boletoFile.name;
      update.boletoFileURL  = await snap.ref.getDownloadURL();
    }

    // NFs complementares: sobe arquivo novo (se houver) e mantém o já salvo caso contrário
    const nfExtrasFinal = [];
    for (const r of _attachNfExtras) {
      let fileUrl = r.fileUrl || '', fileName = r.fileName || '';
      if (r.file) {
        const ref = storage.ref(`pedidos/${orderId}/nf_extra_${Date.now()}_${_safeName(r.file.name)}`);
        const snap = await ref.put(r.file);
        fileName = r.file.name;
        fileUrl  = await snap.ref.getDownloadURL();
      }
      let boletoFileUrl = r.boletoUrl || '', boletoFileName = r.boletoName || '';
      if (r.boletoFile) {
        const refB = storage.ref(`pedidos/${orderId}/boleto_nf_extra_${Date.now()}_${_safeName(r.boletoFile.name)}`);
        const snapB = await refB.put(r.boletoFile);
        boletoFileName = r.boletoFile.name;
        boletoFileUrl  = await snapB.ref.getDownloadURL();
      }
      const fornEx = r.fornecedorId ? (suppliersCache.find(sp => sp.id === r.fornecedorId) || null) : null;
      nfExtrasFinal.push({
        numero: r.numero || '', valor: parseValorBR(r.valor), fileUrl, fileName,
        vencimento: r.vencimento || '', obs: r.obs || '',
        fornecedorId: r.fornecedorId || '', fornecedorNome: fornEx ? fornEx.nome : '',
        boletoFileUrl, boletoFileName,
      });
    }
    update.nfExtras = nfExtrasFinal;

    const boletoExtrasFinal = [];
    for (const r of _attachBoletoExtras) {
      let fileUrl = r.fileUrl || '', fileName = r.fileName || '';
      if (r.file) {
        const ref = storage.ref(`pedidos/${orderId}/boleto_extra_${Date.now()}_${_safeName(r.file.name)}`);
        const snap = await ref.put(r.file);
        fileName = r.file.name;
        fileUrl  = await snap.ref.getDownloadURL();
      }
      boletoExtrasFinal.push({ vencimento: r.vencimento || '', fileUrl, fileName });
    }
    update.boletoExtras = boletoExtrasFinal;

    // nf_valor passa a refletir a NF principal + eventuais complementares
    const somaExtras = nfExtrasFinal.reduce((s, ex) => s + (parseFloat(ex.valor) || 0), 0);
    update.nfValor = Math.round((parseValorBR(nfValor) + somaExtras) * 100) / 100;
  } catch(storageErr) {
    console.warn('Storage upload error (saving metadata only):', storageErr);
    if (nfFile)     update.nfFileName     = nfFile.name;
    if (boletoFile) update.boletoFileName = boletoFile.name;
  }

  // Pedido dividido: grava na parte escolhida; só a parte 0 espelha nos campos
  // antigos do pedido (e nunca troca o fornecedor do pedido).
  let updateOrder = update;
  if (parteAtual) {
    const div = JSON.parse(JSON.stringify(detailOrderData.divisaoFornecedores));
    const antes = div.partes[parteIdx].anexos || (parteIdx === 0 ? _attachParteViewComoAnexos() : {});
    div.partes[parteIdx].anexos = {
      nfNumero: update.nfNumero, nfValor: update.nfValor, nfExtras: update.nfExtras || [],
      nfFileName: update.nfFileName || antes.nfFileName || '', nfFileURL: update.nfFileURL || antes.nfFileURL || '',
      boletoVencimento: update.boletoVencimento, boletoExtras: update.boletoExtras || [],
      boletoFileName: update.boletoFileName || antes.boletoFileName || '', boletoFileURL: update.boletoFileURL || antes.boletoFileURL || '',
      obs: update.attachObs || '',
    };
    if (parteIdx === 0) {
      const { fornecedorId: _f1, fornecedorNome: _f2, ...resto } = update;
      updateOrder = { ...resto, divisaoFornecedores: div };
    } else {
      updateOrder = { divisaoFornecedores: div, updatedAt: update.updatedAt };
    }
  }
  await db.collection('orders').doc(orderId).update(updateOrder);
  // Lança sozinho no financeiro assim que a NF tem valor — sem isso o Saldo
  // Devedor só cresceria quando alguém clicasse em "Sincronizar Pedidos".
  // Cada NF (principal + complementares) vira o PRÓPRIO lançamento no
  // Financeiro — antes entrava tudo somado num lançamento só, e não dava
  // pra conferir/pagar nota por nota como o pedido realmente recebeu.
  if (typeof _syncFinanceiroLancar === 'function') {
    const cats = (detailOrderData?.categories || []);
    const classificacaoBase = cats.map(c => CATEGORIAS[c]?.nome || c).join(', ') || 'Pedido';
    const fornecedorSync   = parteAtual ? parteAtual.fornecedorNome : (update.fornecedorNome || detailOrderData?.fornecedorNome);
    const fornecedorIdSync = parteAtual ? parteAtual.fornecedorId   : (update.fornecedorId   || detailOrderData?.fornecedorId);
    const destinatarioSync = detailOrderData?.house;
    const codeBase         = parteAtual ? parteAtual.pedidoRef : detailOrderData?.code;

    if (nfValorPrincipal > 0) {
      _syncFinanceiroLancar({
        pedidoRef: codeBase, pedidoId: orderId,
        fornecedor: fornecedorSync, fornecedorId: fornecedorIdSync,
        classificacao: classificacaoBase, destinatario: destinatarioSync,
        valor: nfValorPrincipal, pago: '', modulo: 'suprimentos', dataRef: Date.now(),
        vencimentoStr: boletoVenc || '', obs: attachObs || '',
      }).catch(e => console.warn('sync financeiro (pedido, NF principal):', e));
    }

    (update.nfExtras || []).forEach((ex, i) => {
      if (!(ex.valor > 0)) return;
      _syncFinanceiroLancar({
        // pedidoRef próprio por NF complementar — precisa ser distinto do
        // pedidoRef principal pra virar um lançamento separado no Financeiro.
        pedidoRef: `${codeBase}-NF${i + 2}`, pedidoId: orderId,
        // fornecedor próprio da NF complementar (ou o da principal quando não escolhido)
        fornecedor: ex.fornecedorNome || fornecedorSync, fornecedorId: ex.fornecedorId || fornecedorIdSync,
        classificacao: classificacaoBase, destinatario: destinatarioSync,
        valor: ex.valor, pago: '', modulo: 'suprimentos', dataRef: Date.now(),
        vencimentoStr: ex.vencimento || '', obs: ex.obs || '',
      }).catch(e => console.warn('sync financeiro (pedido, NF complementar):', e));
    });
  }
  // Só sincroniza o painel/detalhe aberto se ainda for o mesmo pedido;
  // se o usuário já trocou de pedido, não mexe no que está na tela agora.
  if (currentDetailOrderId === orderId) {
    detailOrderData = { ...detailOrderData, ...updateOrder };
    showOrderDetail(orderId);
  }
  showToast('✅ Informações de NF/Boleto salvas com sucesso!');
  closeModal('modal-attach');
  loadAllOrders();
  setBtnLoading('btn-save-attach', false);
}

function buildOrderHTML(house, items, compact, orderMeta) {
  const date = new Date().toLocaleDateString('pt-BR');
  let html = `<div style="margin-bottom:16px;">
    <div style="font-size:13px;color:#6B7280;margin-bottom:4px;">Casa: <strong>${house}</strong></div>
    ${orderMeta ? `<div style="font-size:13px;color:#6B7280;">Código: <span style="font-family:monospace;font-weight:700;color:#003875;">${orderMeta.code}</span></div>` : ''}
    ${orderMeta ? `<div style="font-size:13px;color:#6B7280;">Solicitante: ${orderMeta.requesterName}</div>` : ''}
    ${orderMeta?.observations ? `<div style="font-size:13px;color:#6B7280;margin-top:4px;"><strong>Obs:</strong> ${orderMeta.observations}</div>` : ''}
  </div>`;

  Object.entries(items).forEach(([catKey, prods]) => {
    const keys = Object.keys(prods);
    if (keys.length === 0) return;
    const cat = _catSegura(catKey);
    html += `<div style="margin-bottom:16px;">
      <div style="background:#E6EEF8;padding:8px 12px;border-radius:6px;font-weight:700;font-size:13px;color:#003875;margin-bottom:8px;">${cat.icon} ${cat.nome}</div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <tr style="background:#f8f9fa;"><th style="padding:7px 10px;text-align:left;border-bottom:1px solid #e0e0e0;font-weight:600;font-size:11px;color:#6B7280;text-transform:uppercase;">Produto</th><th style="padding:7px 10px;text-align:right;border-bottom:1px solid #e0e0e0;font-weight:600;font-size:11px;color:#6B7280;text-transform:uppercase;">Qtd</th><th style="padding:7px 10px;text-align:left;border-bottom:1px solid #e0e0e0;font-weight:600;font-size:11px;color:#6B7280;text-transform:uppercase;">Unid.</th></tr>
        ${keys.map(prodId => {
          const p = cat.produtos.find(x => x.id === prodId) || (cat._inativa ? { nome: prodId.replace(/_/g, ' ') } : null);
          if (!p) return '';
          return `<tr><td style="padding:8px 10px;border-bottom:1px solid #eee;">${p.nome}</td><td style="padding:8px 10px;text-align:right;border-bottom:1px solid #eee;font-weight:700;color:#003875;">${prods[prodId]}</td><td style="padding:8px 10px;border-bottom:1px solid #eee;color:#6B7280;">${p.unidade}</td></tr>`;
        }).join('')}
      </table>
    </div>`;
  });
  return html;
}

// ─────────────────────────────────────────────
// 📄  PDF GENERATION
// ─────────────────────────────────────────────
function generatePDFFromDetail() {
  if (!detailOrderData) return;

  // Se já foi avaliado pelo estoque → PDF só com itens a comprar
  if (detailOrderData.stockEval) {
    // Sempre recalcula a partir do stockEval: o purchaseItems salvo em avaliações antigas
    // ignorava o restante de transferências parciais.
    const purchaseMap = {};
    Object.values(detailOrderData.stockEval).forEach(ev => {
      const buyQty = seQtdComprar(ev);
      if (buyQty <= 0) return;
      if (!purchaseMap[ev.catKey]) purchaseMap[ev.catKey] = {};
      purchaseMap[ev.catKey][ev.prodId] = buyQty;
    });

    // Verifica se há itens de compra
    const hasItems = Object.values(purchaseMap).some(cat => Object.keys(cat).length > 0);
    if (!hasItems) {
      showToast('✅ Todos os itens foram transferidos pelo estoque — nada a comprar!');
      return;
    }

    makePDF(detailOrderData.house, purchaseMap, detailOrderData, true);
  } else {
    makePDF(detailOrderData.house, detailOrderData.items, detailOrderData, false);
  }
}

function generatePDF() { makePDF(v('order-house'), orderItems, null, false); }

function makePDF(house, items, meta, isPurchaseOnly) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const blue = [0, 56, 117];
  const orange = [192, 57, 43];
  const headerColor = isPurchaseOnly ? orange : blue;
  const gray = [107, 114, 128];
  const dateStr = meta ? (meta.createdAt?.toDate ? meta.createdAt.toDate().toLocaleDateString('pt-BR') : new Date().toLocaleDateString('pt-BR')) : new Date().toLocaleDateString('pt-BR');

  // Header
  doc.setFillColor(...headerColor);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255,255,255);
  doc.setFontSize(15); doc.setFont('helvetica','bold');
  doc.text(isPurchaseOnly ? 'Obra Lumen — Itens para COMPRA' : 'Obra Lumen — Solicitação de Compras', 14, 13);
  doc.setFontSize(9); doc.setFont('helvetica','normal');
  doc.text(`Casa: ${house}   |   Data: ${dateStr}${meta ? `   |   Código: ${meta.code}` : ''}`, 14, 22);
  const endCasa = (typeof CASAS_ENDERECOS !== 'undefined' && CASAS_ENDERECOS[house]) || '';
  let yBase = 29;
  if (endCasa) {
    doc.text(`End.: ${endCasa}`, 14, 28);
    yBase = 34;
  }
  if (meta?.requesterName) { doc.text(`Solicitante: ${meta.requesterName}`, 14, yBase); yBase += 6; }
  if (isPurchaseOnly) {
    doc.setFontSize(8);
    doc.text('⚠ Itens não disponíveis no estoque — necessário adquirir externamente', 14, yBase);
    yBase += 6;
  }

  let y = yBase + 4;
  doc.setTextColor(0,0,0);

  Object.entries(items).forEach(([catKey, prods]) => {
    const keys = Object.keys(prods);
    if (keys.length === 0) return;
    const cat = _catSegura(catKey);

    if (y > 240) { doc.addPage(); y = 20; }

    // Category header
    doc.setFillColor(...headerColor);
    doc.rect(12, y-5, 186, 10, 'F');
    doc.setTextColor(255,255,255);
    doc.setFontSize(10); doc.setFont('helvetica','bold');
    doc.text(`${cat.nome}`, 16, y+2);
    y += 12;

    // Table header
    doc.setFillColor(isPurchaseOnly ? 253 : 230, isPurchaseOnly ? 237 : 238, isPurchaseOnly ? 236 : 248);
    doc.rect(12, y-4, 186, 8, 'F');
    doc.setTextColor(...gray);
    doc.setFontSize(8); doc.setFont('helvetica','bold');
    doc.text('PRODUTO', 16, y+1);
    doc.text('QTD A COMPRAR', 140, y+1);
    doc.text('UNIDADE', 176, y+1);
    y += 8;

    keys.forEach((prodId, idx) => {
      if (y > 265) { doc.addPage(); y = 20; }
      const p = cat.produtos.find(x => x.id === prodId);
      if (!p) return;
      if (idx % 2 === 0) { doc.setFillColor(250,251,252); doc.rect(12, y-4, 186, 8, 'F'); }
      doc.setTextColor(0,0,0); doc.setFont('helvetica','normal'); doc.setFontSize(9);
      doc.text(p.nome, 16, y+1);
      doc.setFont('helvetica','bold');
      doc.setTextColor(...(isPurchaseOnly ? orange : blue));
      doc.text(String(prods[prodId]), 158, y+1, { align: 'right' });
      doc.setFont('helvetica','normal'); doc.setTextColor(...gray);
      doc.text(p.unidade, 176, y+1);
      y += 8;
    });
    y += 8;
  });

  // Footer
  const label = isPurchaseOnly ? 'Documento de COMPRA — apenas itens não cobertos pelo estoque' : 'Gerado pelo Sistema Suprimentos Obra Lumen — lumenserfeliz.org';
  doc.setTextColor(...gray); doc.setFontSize(8);
  doc.text(label, 14, 285);
  doc.text('lumenserfeliz.org', 14, 290);

  const prefix = isPurchaseOnly ? 'LM-COMPRA' : 'LM-Pedido';
  const normalize = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'');
  const housePart = normalize(house);
  const orderCats = (meta?.categories || []);
  const catsPart  = orderCats.length > 0 ? orderCats.map(k => normalize(CATEGORIAS[k]?.nome || k)).join('-') : '';
  const datePart  = new Date().toISOString().slice(0,10).replace(/-/g,'');
  const rawCode   = meta?.code || '';
  const codePart  = rawCode.match(/(\d+)$/) ? rawCode.match(/(\d+)$/)[1].padStart(3,'0') : normalize(rawCode);
  const fileParts = [prefix, housePart, catsPart, datePart, codePart].filter(Boolean);
  doc.save(fileParts.join('-') + '.pdf');
}

// ─────────────────────────────────────────────
// 📧  EMAIL SENDING (via Vercel Function + Resend)
// ─────────────────────────────────────────────
async function sendAlertEmail(subject, body) {
  try {
    await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, {
      to_email:  ADMIN_EMAIL,
      to_name:   'Administrador',
      from_name: 'Sistema Lumen',
      reply_to:  ADMIN_EMAIL,
      subject:   subject,
      message:   body,
    });
  } catch(e) {
    console.warn('Erro ao enviar alerta:', e);
  }
}

async function notifyAdminNewUser(name, email) {
  try {
    await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, {
      to_email:  ADMIN_EMAIL,
      to_name:   'Administrador',
      from_name: 'Sistema Lumen',
      reply_to:  ADMIN_EMAIL,
      subject:   '🆕 Novo usuário aguardando aprovação — ' + name,
      message:   `Novo usuário cadastrado:\nNome: ${name}\nE-mail: ${email}\n\nAcesse o sistema para aprovar ou recusar e atribuir a casa.`,
    });
  } catch(e) {
    console.warn('Notif admin err:', e);
  }
}

// ─────────────────────────────────────────────
// 🛠️  UTILITIES
// ─────────────────────────────────────────────
function v(id) { return document.getElementById(id)?.value?.trim() || ''; }

function showAlert(id, msg, type) {
  const el = document.getElementById(id);
  el.textContent = msg;
  el.className = `alert alert-${type} visible`;
}
function hideAlert(id) { document.getElementById(id)?.classList.remove('visible'); }

function setBtnLoading(id, loading) {
  const btn = document.getElementById(id);
  if (!btn) return;
  if (loading) {
    btn.disabled = true;
    btn.dataset.orig = btn.innerHTML;
    btn.innerHTML = '<div class="spinner"></div> Aguarde...';
  } else {
    btn.disabled = false;
    btn.innerHTML = btn.dataset.orig || btn.innerHTML;
  }
}

function openModal(id)  { document.getElementById(id).classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

function formatDate(ts) {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' });
}

// ── Extração de preços da NF via Gemini ──
async function attachExtrairPrecosIA() {
  const file = document.getElementById('attach-nf-file')?.files[0];
  if (!file) return;

  const btn = document.getElementById('btn-attach-ia');
  const st  = document.getElementById('attach-ia-status');
  const orig = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '⏳ Analisando NF...';
  st.style.display = 'none';

  try {
    // Monta lista de itens do pedido atual
    const itens = [];
    const items = detailOrderData?.items || {};
    Object.entries(items).forEach(([catKey, prods]) => {
      const cat = CATEGORIAS?.[catKey];
      Object.entries(prods || {}).forEach(([prodId, qty]) => {
        const p = cat?.produtos?.find(x => x.id === prodId);
        if (p) itens.push({ catKey, prodId, nome: p.nome, unidade: p.unidade || '', qty });
      });
    });
    if (!itens.length) throw new Error('Pedido sem itens identificados.');

    // Converte arquivo para base64
    const base64 = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = e => res(e.target.result.split(',')[1]);
      r.onerror = rej;
      r.readAsDataURL(file);
    });
    const mimeType = file.type || 'application/pdf';

    const listaComId = itens.map(i => `prodId="${i.prodId}" | ${i.nome} (${i.unidade})`).join('\n');
    const prompt = `Analise esta nota fiscal brasileira (NF-e ou cupom fiscal) e extraia o preço unitário de cada produto listado abaixo, o número da nota e o valor total da nota.

PRODUTOS PARA ENCONTRAR:
${listaComId}

INSTRUÇÕES:
- Procure na coluna "Valor Unit.", "Vl. Unit.", "Preço Unit." ou similar da nota
- Use o prodId exato de cada linha acima
- Se o produto não estiver na nota, omita-o
- Valores em reais, use ponto como decimal (ex: 3.89)
- Se a nota tiver apenas valor total por item, divida pela quantidade para obter o unitário
- "numeroNota": o número da NF-e/cupom (campo "Número", "Nº" ou similar); se não achar, omita
- "valorTotal": o valor TOTAL da nota (campo "Valor Total da Nota", "Total a Pagar" ou similar — não é a soma dos itens que você está calculando, é o valor impresso na nota); se não achar, omita

Retorne APENAS este JSON, sem texto adicional:
{"itens":[{"prodId":"id_exato","precoUnitario":valor_numerico}],"numeroNota":"texto_ou_omitido","valorTotal":valor_numerico_ou_omitido}`;

    const payload = {
      contents: [{ parts: [
        { inline_data: { mime_type: mimeType, data: base64 } },
        { text: prompt }
      ]}],
      generationConfig: { temperature: 0.1 }
    };

    const resp = await geminiFetch({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!resp.ok) { const e = await resp.json().catch(()=>({})); throw new Error(e?.error?.message || `HTTP ${resp.status}`); }

    const data = await resp.json();
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawText.replace(/```json|```/g,'').trim());

    if (!parsed.itens?.length) throw new Error('IA não encontrou preços na nota. Verifique se o arquivo está legível.');

    // Preenche número e valor total da NF no formulário PRIMEIRO — é o mais
    // importante pra quem está anexando, e não pode depender do histórico de
    // preços (abaixo) dar certo. Os campos continuam editáveis: se a IA
    // errar (nota borrada, layout atípico), dá pra corrigir antes de salvar.
    const campoNum = document.getElementById('attach-nf-num');
    const campoValor = document.getElementById('attach-nf-valor');
    let avisoValor = '';
    if (parsed.numeroNota && campoNum) campoNum.value = parsed.numeroNota;
    if (parsed.valorTotal > 0 && campoValor) {
      campoValor.value = _valorBRtxt(parsed.valorTotal);
    } else if (campoValor) {
      // IA não achou o total impresso — soma os itens que ela conseguiu ler,
      // como estimativa (avisa que é estimativa, não o valor real da nota).
      const somaItens = parsed.itens.reduce((s, it) => {
        const item = itens.find(i => i.prodId === it.prodId);
        return s + (Number(it.precoUnitario) || 0) * (Number(item?.qty) || 0);
      }, 0);
      if (somaItens > 0) { campoValor.value = _valorBRtxt(somaItens); avisoValor = ' Valor total é uma estimativa (soma dos itens lidos) — confira antes de salvar.'; }
    }

    // Salva em prices_historico — best effort: se isso falhar (ex.: preço
    // fora do esperado, erro de rede), o número/valor já preenchidos acima
    // continuam valendo. Não deixa um problema aqui derrubar a leitura.
    let salvos = 0;
    try {
      const city = detailOrderData?.city || CASAS_CIDADES?.[detailOrderData?.house] || '';
      const dataCompra = new Date();
      const batch = db.batch();
      parsed.itens.forEach(({ prodId, precoUnitario }) => {
        if (!prodId || !precoUnitario || precoUnitario <= 0) return;
        const item = itens.find(i => i.prodId === prodId);
        if (!item) return;
        const ref = db.collection('prices_historico').doc();
        // Só grava fornecedorNome se um fornecedor de verdade foi escolhido
        // (select.value não vazio) — senão pega o texto do placeholder
        // "Selecione o fornecedor..." como se fosse um nome real (bug já
        // visto em produção, corrigido em 2026-09-14).
        const _supSel = document.getElementById('attach-supplier');
        const _fornecedorNome = _supSel?.value ? (_supSel.options[_supSel.selectedIndex]?.text || '') : '';
        batch.set(ref, {
          prodId, cat: item.catKey, city, price: Number(precoUnitario),
          savedAt: firebase.firestore.Timestamp.fromDate(dataCompra),
          savedBy: currentUserData?.name || '',
          pedidoCode: detailOrderData?.code || '',
          fornecedorNome: _fornecedorNome,
          nfNumero: document.getElementById('attach-nf-num')?.value || '',
        });
        salvos++;
      });
      await batch.commit();
    } catch (histErr) {
      console.error('attachExtrairPrecosIA — erro ao salvar prices_historico (não bloqueia a leitura):', histErr);
      salvos = 0;
      avisoValor += ' (histórico de preços não foi salvo — número e valor da NF continuam preenchidos.)';
    }

    st.style.display = 'block';
    st.style.background = 'rgba(22,163,74,.12)';
    st.style.borderLeft = '3px solid #16a34a';
    st.innerHTML = salvos > 0
      ? `✅ <b>${salvos} preço(s)</b> extraído(s) e salvos no histórico automaticamente.${avisoValor}`
      : `✅ Número e valor da NF preenchidos.${avisoValor}`;

  } catch(e) {
    st.style.display = 'block';
    st.style.background = 'rgba(220,38,38,.1)';
    st.style.borderLeft = '3px solid #dc2626';
    st.innerHTML = '❌ ' + e.message;
  }

  btn.disabled = false;
  btn.innerHTML = orig;
}
window.attachExtrairPrecosIA = attachExtrairPrecosIA;

function formatCats(cats) {
  if (!cats?.length) return '—';
  return cats.map(c => CATEGORIAS[c]?.icon + ' ' + CATEGORIAS[c]?.nome).join(', ');
}

function showToast(msg) {
  const t = document.createElement('div');
  t.textContent = msg;
  Object.assign(t.style, {
    position:'fixed', bottom:'24px', right:'24px', background:'#1a1f2e', color:'#fff',
    padding:'12px 20px', borderRadius:'8px', fontSize:'13px', fontWeight:'600',
    zIndex:'9999', boxShadow:'0 4px 16px rgba(0,0,0,0.2)', maxWidth:'320px',
    animation:'none', transition:'opacity 0.3s'
  });
  document.body.appendChild(t);
  setTimeout(() => { t.style.opacity='0'; setTimeout(() => t.remove(), 400); }, 3000);
}

