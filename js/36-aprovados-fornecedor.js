// Orçamentos Pendentes → "Aprovados por fornecedor": quanto foi aprovado (pelo coordenador e/ou liberado pelo
// gerente) num período, total por fornecedor e detalhe pedido a pedido. Em pedido dividido por produto,
// conta só a parte escolhida de cada fornecedor.
let _apfdLinhas = [];
const _apfdBRL = n => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const _apfdEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const _apfdIso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const _apfdData = v => v && v.toDate ? v.toDate() : (v ? new Date(v) : null);

function _apfdGarantirModal() {
  if (document.getElementById('modal-apfd')) return;
  const div = document.createElement('div');
  div.className = 'modal-overlay hidden';
  div.id = 'modal-apfd';
  div.innerHTML = `<div class="modal modal-wide" style="max-width:1100px;width:96vw;">
    <div class="modal-header"><div class="modal-title">💰 Aprovados por fornecedor</div><button class="modal-close" onclick="closeModal('modal-apfd')">×</button></div>
    <div class="modal-body">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px;">
        <div><label class="form-label">De</label><input type="date" class="form-input" id="apfd-de"></div>
        <div><label class="form-label">Até</label><input type="date" class="form-input" id="apfd-ate"></div>
        <button class="btn btn-outline btn-sm" onclick="apfdRapido('hoje')">Hoje</button>
        <button class="btn btn-outline btn-sm" onclick="apfdRapido('semana')">Esta semana</button>
        <button class="btn btn-primary btn-sm" onclick="apfdCarregar()">🔄 Buscar</button>
        <div><label class="form-label">Fornecedor</label><select class="form-select" id="apfd-forn" onchange="apfdRenderizar()"><option value="">Todos</option></select></div>
        <button class="btn btn-outline btn-sm" onclick="apfdExportar()">📥 Exportar planilha (Conta Azul)</button>
      </div>
      <div id="apfd-resumo" style="font-size:13px;margin-bottom:10px;"></div>
      <div id="apfd-chips" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;"></div>
      <div class="table-wrap"><table class="fin-table">
        <thead><tr><th>Fornecedor</th><th>Pedido</th><th>Casa</th><th>Categorias</th><th style="text-align:right;">Valor aprovado</th><th>Situação</th><th>Quando</th></tr></thead>
        <tbody id="apfd-tbody"></tbody>
      </table></div>
    </div>
  </div>`;
  document.body.appendChild(div);
}

function apfdAbrir() {
  _apfdGarantirModal();
  openModal('modal-apfd');
  if (!document.getElementById('apfd-de').value) apfdRapido('hoje'); else apfdCarregar();
}

function apfdRapido(tipo) {
  const hoje = new Date(), ini = new Date(hoje);
  if (tipo === 'semana') ini.setDate(hoje.getDate() - ((hoje.getDay() + 6) % 7));
  document.getElementById('apfd-de').value = _apfdIso(ini);
  document.getElementById('apfd-ate').value = _apfdIso(hoje);
  apfdCarregar();
}

function _apfdValor(q, o) {
  const dv = o && o.divisaoFornecedores;
  if (dv && dv.etapa === 'final' && Array.isArray(dv.partes)) {
    const p = dv.partes.find(x => x.quotationId === q.id);
    if (p) return parseFloat(p.valor) || 0;
  }
  if (dv && dv.porItem) {
    let tot = 0, n = 0;
    Object.entries(dv.porItem).forEach(([key, qid]) => {
      if (qid !== q.id) return;
      const it = (Array.isArray(q.itens) ? q.itens : []).find(i => i.catKey + '|' + i.prodId === key);
      if (it) { tot += (parseFloat(it.valorUnit) || 0) * (Number(it.qty) || 0); n++; }
    });
    if (n) return Math.round(tot * 100) / 100;
  }
  return parseFloat(q.valor) || 0;
}

async function apfdCarregar() {
  const tb = document.getElementById('apfd-tbody');
  tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">Carregando…</td></tr>';
  try {
    const de = new Date(document.getElementById('apfd-de').value + 'T00:00:00');
    const ate = new Date(document.getElementById('apfd-ate').value + 'T23:59:59');
    const busca = campo => db.collection('quotations').where('status', '==', 'aprovado').where(campo, '>=', de).where(campo, '<=', ate).get()
      .catch(e => { console.error('[apfd]', campo, e); return { docs: [] }; });
    const [porCoord, porLib] = await Promise.all([busca('coordenadorEm'), busca('approvedAt')]);
    const mapa = {};
    [...porCoord.docs, ...porLib.docs].forEach(d => { mapa[d.id] = { id: d.id, ...d.data() }; });
    const cots = Object.values(mapa);
    const orderIds = [...new Set(cots.map(q => q.orderId).filter(Boolean))];
    const pedMap = {};
    for (let i = 0; i < orderIds.length; i += 10) {
      const s = await db.collection('orders').where(firebase.firestore.FieldPath.documentId(), 'in', orderIds.slice(i, i + 10)).get();
      s.docs.forEach(d => { pedMap[d.id] = { id: d.id, ...d.data() }; });
    }
    _apfdLinhas = cots.filter(q => (pedMap[q.orderId] || {}).status !== 'cancelado').map(q => {
      const o = pedMap[q.orderId] || {};
      const quando = _apfdData(q.approvedAt) || _apfdData(q.coordenadorEm);
      const cats = (o.categories || []).map(c => (typeof CATEGORIAS !== 'undefined' && CATEGORIAS[c]) ? CATEGORIAS[c].nome : c).join(', ');
      return { forn: q.fornecedorNome || '—', fornId: q.fornecedorId || '', order: o, pedido: o.code || q.orderId || '', pedidoId: q.orderId, casa: o.house || '', cats,
        valor: _apfdValor(q, o), liberado: q.statusGerente === 'aprovado' || (!!o.status && o.status !== 'andamento' && o.status !== 'cancelado'), quando };   // pedido que já seguiu (liberado/concluído) não está mais aguardando o gerente, mesmo que o status da cotação tenha ficado 'pendente' (caminho antigo)
    });
    const sel = document.getElementById('apfd-forn'), atual = sel.value;
    const forns = [...new Set(_apfdLinhas.map(l => l.forn))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    sel.innerHTML = '<option value="">Todos</option>' + forns.map(f => `<option value="${_apfdEsc(f)}"${f === atual ? ' selected' : ''}>${_apfdEsc(f)}</option>`).join('');
    apfdRenderizar();
  } catch (e) {
    console.error('apfdCarregar', e);
    tb.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--danger);">Erro ao carregar: ${_apfdEsc(e.message)}</td></tr>`;
  }
}

function _apfdFiltradas() {
  const f = (document.getElementById('apfd-forn') || {}).value || '';
  return _apfdLinhas.filter(l => !f || l.forn === f)
    .sort((a, b) => a.forn.localeCompare(b.forn, 'pt-BR') || String(a.pedido).localeCompare(String(b.pedido)));
}

function apfdRenderizar() {
  const dados = _apfdFiltradas();
  const total = dados.reduce((s, l) => s + l.valor, 0), lib = dados.filter(l => l.liberado).reduce((s, l) => s + l.valor, 0);
  document.getElementById('apfd-resumo').innerHTML = `<b>${dados.length}</b> aprovação(ões) · Total aprovado <b>${_apfdBRL(total)}</b> · já liberado pelo gerente ${_apfdBRL(lib)} · aguardando gerente ${_apfdBRL(total - lib)}`;
  const porForn = {};
  dados.forEach(l => { (porForn[l.forn] = porForn[l.forn] || { n: 0, v: 0 }); porForn[l.forn].n++; porForn[l.forn].v += l.valor; });
  document.getElementById('apfd-chips').innerHTML = Object.entries(porForn).sort((a, b) => b[1].v - a[1].v).map(([f, x]) =>
    `<div style="border:1px solid var(--border);border-radius:10px;padding:8px 14px;min-width:170px;background:var(--surface,transparent);"><div style="font-size:12px;color:var(--text-muted);">${_apfdEsc(f)}</div><div style="font-size:18px;font-weight:800;color:var(--lumen);">${_apfdBRL(x.v)}</div><div style="font-size:11px;color:var(--text-muted);">${x.n} pedido(s)</div></div>`).join('');
  const tb = document.getElementById('apfd-tbody');
  if (!dados.length) { tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">Nenhuma aprovação encontrada nesse período.</td></tr>'; return; }
  tb.innerHTML = dados.map(l => `<tr>
    <td style="font-weight:700;">${_apfdEsc(l.forn)}</td>
    <td style="font-size:12px;color:var(--lumen);font-weight:700;">${_apfdEsc(l.pedido)}</td>
    <td style="font-size:12px;">${_apfdEsc(l.casa) || '—'}</td>
    <td style="font-size:12px;color:var(--text-muted);">${_apfdEsc(l.cats)}</td>
    <td style="text-align:right;font-weight:700;">${_apfdBRL(l.valor)}</td>
    <td>${l.liberado ? '<span class="badge badge-ok">Liberado</span>' : '<span class="badge badge-warn">Aguardando gerente</span>'}</td>
    <td style="font-size:11px;color:var(--text-muted);">${l.quando ? l.quando.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
  </tr>`).join('') + `<tr><td colspan="4" style="text-align:right;font-weight:800;">TOTAL</td><td style="text-align:right;font-weight:800;">${_apfdBRL(total)}</td><td colspan="2"></td></tr>`;
}

// Mesma planilha Conta Azul da aba Solicitar Pagamento. Usa o lançamento financeiro de cada pedido
// (valor, vencimento, categoria, centro de custo); só entram aprovações já liberadas pelo gerente.
async function apfdExportar() {
  const filtradas = _apfdFiltradas(), dados = filtradas.filter(l => l.liberado);
  if (!dados.length) { showToast(filtradas.length ? '⚠️ Nada liberado pelo gerente para exportar.' : 'Nada para exportar.'); return; }
  try {
    const ids = [...new Set(dados.map(l => l.pedidoId).filter(Boolean))];
    const lancs = [];
    for (let i = 0; i < ids.length; i += 10) {
      const snap = await db.collection('compras_financeiro').where('pedidoId', 'in', ids.slice(i, i + 10)).get();
      snap.docs.forEach(d => lancs.push({ id: d.id, ...d.data() }));
    }
    const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const mesmo = (l, x) => (l.fornId && x.fornecedorId === l.fornId) || norm(x.fornecedor) === norm(l.forn);
    const filtroForn = (document.getElementById('apfd-forn') || {}).value || '';
    const sel = lancs.filter(x => (!x.modulo || x.modulo === 'suprimentos') && (
      dados.some(l => l.pedidoId === x.pedidoId && mesmo(l, x))
      // NF complementar de outro fornecedor no mesmo pedido: entra quando não há filtro de fornecedor
      || (!filtroForn && !_apfdLinhas.some(l => l.pedidoId === x.pedidoId && mesmo(l, x)) && dados.some(l => l.pedidoId === x.pedidoId))));
    const semLanc = dados.filter(l => !sel.some(x => x.pedidoId === l.pedidoId && mesmo(l, x)));
    const jaEnviados = sel.filter(x => x.pagamentoSolicitadoEm || x.pago === 'Sim');
    const todos = sel.concat(semLanc.map(l => ({ pedidoId: l.pedidoId, pedidoRef: l.pedido, fornecedor: l.forn, fornecedorId: l.fornId,
      destinatario: l.casa, classificacao: l.cats, valor: l.valor, catKey: (l.order.categories || [])[0] })));
    await _caGarantirFornecedores();
    await _spgPreparar(todos);
    todos.sort((a, b) => String(a.fornecedor).localeCompare(String(b.fornecedor), 'pt-BR') || String(a.pedidoRef).localeCompare(String(b.pedidoRef)));
    const { linhas, semPrazo } = _spgLinhasContaAzul('sup', todos);
    if (!_caConferirDocs(linhas)) return;
    const lim = a => a.slice(0, 10).map(x => '• ' + x).join('\n') + (a.length > 10 ? `\n… e mais ${a.length - 10}` : '');
    const nomes = a => a.map(x => `${x.pedidoRef || x.pedido || ''} (${x.fornecedor || x.forn || ''})`);
    const avisos = [];
    const aguardando = filtradas.length - dados.length;
    if (aguardando) avisos.push(`ℹ️ ${aguardando} aguardando o gerente ficaram de fora.`);
    if (jaEnviados.length) avisos.push(`⚠️ ${jaEnviados.length} já com pagamento solicitado ou pago (cuidado para não lançar duas vezes no Conta Azul):\n${lim(nomes(jaEnviados))}`);
    if (semLanc.length) avisos.push(`⚠️ ${semLanc.length} sem lançamento financeiro (saiu o valor aprovado):\n${lim(nomes(semLanc))}`);
    const semCat = todos.filter(x => !x.categoriaConta || !(x.centroCustoId || x.centroCustoNome));
    if (semCat.length) avisos.push(`⚠️ ${semCat.length} sem Categoria ou Centro de custo (preencha em Solicitar Pagamento):\n${lim(nomes(semCat))}`);
    if (semPrazo.length) avisos.push(`⚠️ ${semPrazo.length} sem vencimento e sem prazo do fornecedor (saiu data do pedido + 7 dias):\n${lim(semPrazo)}`);
    if (avisos.length && !confirm('Confira antes de enviar ao financeiro:\n\n' + avisos.join('\n\n') + '\n\nBaixar a planilha mesmo assim?')) return;
    _spgBaixarContaAzul(linhas, `suprimentos-Aprovados-${new Date().toISOString().slice(0, 10)}.xlsx`);
  } catch (e) { console.error('apfdExportar', e); showToast('❌ Erro ao exportar: ' + e.message); }
}

window.apfdAbrir = apfdAbrir; window.apfdRapido = apfdRapido; window.apfdCarregar = apfdCarregar;
window.apfdRenderizar = apfdRenderizar; window.apfdExportar = apfdExportar;
