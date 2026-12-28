/* ══════════════════════════════════════════════════════════════════════
   js/18-erp.js — Shell do ERP unificado (U3)
   Alterna entre os módulos Suprimentos · Passagens · Fretes na sidebar.
   As seções da sidebar têm data-modulo; o CSS mostra só as do módulo ativo
   (nav#sidebar[data-mod="X"]). Aqui só trocamos o data-mod e navegamos para
   a primeira página visível do módulo escolhido. O login sempre começa em
   Suprimentos (definido em showApp, js/02-auth.js).
   ══════════════════════════════════════════════════════════════════════ */

// Botão "Hub Central" (Diretoria) — leva pra um sistema externo (fora do
// ERP), na mesma aba. URL ainda não recebida do usuário; preencher aqui
// quando chegar (só essa linha muda, nada mais no fluxo).
const HUB_CENTRAL_URL = 'https://painel-estrategico-lumen.vercel.app/';
function abrirHubCentral() {
  if (!HUB_CENTRAL_URL) { showToast('⚠️ URL do Hub Central ainda não configurada.'); return; }
  window.location.href = HUB_CENTRAL_URL;
}
window.abrirHubCentral = abrirHubCentral;

function selecionarModulo(m) {
  const nav = document.getElementById('sidebar');
  if (!nav) return;
  nav.dataset.mod = m;

  // botão ativo
  document.querySelectorAll('.modulo-btn').forEach(b => {
    b.classList.toggle('ativo', b.dataset.mod === m);
  });

  // vai para a 1ª página visível (seção não escondida por perfil) do módulo
  const secoes = nav.querySelectorAll(`.sidebar-section[data-modulo="${m}"]`);
  for (const sec of secoes) {
    if (sec.offsetParent === null) continue;           // seção escondida por perfil
    const item = [...sec.querySelectorAll('.sidebar-item[data-page]')].find(i => getComputedStyle(i).display !== 'none');
    if (item && item.dataset.page) { goPage(item.dataset.page); return; }
  }
}
window.selecionarModulo = selecionarModulo;

// Compras de Variedades é um módulo próprio. Quando alguém chega numa tela de variedades por
// um atalho de outro lugar (cartão do dashboard, busca global, notificação), a barra lateral
// acompanha: abre o módulo Variedades (e volta para Suprimentos ao sair dele).
function sincronizarModuloDaPagina(page) {
  const nav = document.getElementById('sidebar');
  if (!nav || !page) return;
  // Gerenciar Setores (var-setores) fica no módulo Coordenador; as demais telas var-* são do módulo Variedades
  const noCoord = nav.classList.contains('nivel-gestao') && ['users', 'produtividade', 'manage-cc', 'percapita-financeiro', 'inventario', 'consumo-alimentar'].includes(page);
  const alvo = (page === 'var-setores' || noCoord) ? 'coord' : String(page).startsWith('var-') ? 'variedades' : String(page).startsWith('pat-') ? 'patrimonio' : (nav.dataset.mod === 'variedades' ? 'suprimentos' : null);
  if (!alvo || nav.dataset.mod === alvo) return;
  nav.dataset.mod = alvo;
  document.querySelectorAll('.modulo-btn').forEach(b => b.classList.toggle('ativo', b.dataset.mod === alvo));
}
window.sincronizarModuloDaPagina = sincronizarModuloDaPagina;

/* ══════════════════════════════════════════════════════════════════════
   TELA INICIAL — escolha de módulo, aparece 1x por sessão logo após o
   login (antes disso o app sempre caía direto no módulo Suprimentos).
   Os botões espelham os módulos que o perfil tem acesso (mesma lista já
   filtrada por aplicarPermissoesSidebar em #modulo-switcher).
   ══════════════════════════════════════════════════════════════════════ */
function mostrarTelaInicio() {
  const tela = document.getElementById('inicio-screen');
  if (!tela) return;

  const saud = document.getElementById('inicio-saudacao');
  if (saud) {
    const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || '';
    saud.textContent = nome ? `Bem-vindo(a), ${nome}!` : 'Bem-vindo(a)!';
  }

  const logo = document.getElementById('inicio-logo');
  const logoLogin = document.querySelector('.login-logo-wrap img');
  if (logo && logoLogin) logo.src = logoLogin.src;

  const cont = document.getElementById('inicio-modulos');
  if (cont) {
    organizarModulos();   // mesma ordem alfabética da faixa de módulos
    const visiveis = [...document.querySelectorAll('#modulo-switcher .modulo-btn')]
      .filter(b => b.style.display !== 'none');
    cont.innerHTML = visiveis.map(b => {
      const texto = b.textContent.trim();
      const icone = texto.split(' ')[0];
      const label = texto.slice(icone.length).trim();
      return `<button class="inicio-modulo-btn" onclick="entrarModuloInicio('${b.dataset.mod}')">
        <span class="inicio-modulo-icone">${icone}</span><span>${frtEsc(label)}</span>
      </button>`;
    }).join('');
  }

  tela.style.display = 'flex';
  organizarModulos();     // só com a tela visível dá para medir a largura
}
window.mostrarTelaInicio = mostrarTelaInicio;

function entrarModuloInicio(m) {
  const tela = document.getElementById('inicio-screen');
  if (tela) tela.style.display = 'none';
  const nav = document.getElementById('sidebar');
  if (nav && nav.dataset.mod === m) {
    // já foi montado na página certa do perfil no login — só tira a tela de cima
    document.querySelectorAll('.modulo-btn').forEach(b => b.classList.toggle('ativo', b.dataset.mod === m));
    return;
  }
  selecionarModulo(m);
}
window.entrarModuloInicio = entrarModuloInicio;

/* ══════════════════════════════════════════════════════════════════════
   MÓDULO FRETES (nativo) — lê/grava as tabelas fretes / fretes_metas e os
   freteiros em suppliers (tipos contém 'frete'), via o shim js/00-db.js.
   ══════════════════════════════════════════════════════════════════════ */

// helpers locais
function frtBRL(n) {
  return 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function frtDataBR(v) {
  if (!v) return '—';
  if (v.toDate) v = v.toDate();
  if (v instanceof Date) return v.toLocaleDateString('pt-BR');
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
}
function frtEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function frtMesDaData(v) { // 'YYYY-MM' a partir do campo data/created_at do frete
  if (!v) return '';
  if (v.toDate) v = v.toDate();
  if (v instanceof Date) return v.toISOString().slice(0, 7);
  const m = String(v).match(/^(\d{4})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}` : '';
}
// "Parcial" não é um status à parte — é "pendente" com valorPago > 0. Sem
// terceiro estado, só a anotação de quanto já foi pago (mais simples de
// filtrar e de somar no saldo devedor). 'parcial' no map fica só por
// compatibilidade com dado antigo que porventura ainda tenha esse valor.
function frtBadgePag(sp, valorPago, valor) {
  if (sp === 'pago') return '<span style="font-weight:600;color:var(--ok,#16a34a);">✅ Pago</span>';
  if (sp === 'cancelado') return '<span style="font-weight:600;color:#DC2626;">❌ Cancelado</span>';
  const vp = Number(valorPago) || 0;
  if (vp > 0) return `<span style="font-weight:600;color:var(--lumen);">◑ Pendente — ${frtBRL(vp)} de ${frtBRL(valor)} pago</span>`;
  return '<span style="font-weight:600;color:var(--warn,#d97706);">⏳ Pendente</span>';
}
// Situação do frete (fluxo: solicitado → [aguardando_conferencia] → transporte → entregue; ou cancelado)
function frtStatusBadge(s) {
  const map = {
    solicitado: ['📋 Solicitado', '#0284C7'],
    aguardando_conferencia: ['📋 Aguard. conferência', '#7C3AED'],
    transporte: ['🚛 Em transporte', '#D97706'],
    entregue: ['✅ Entregue', '#059669'],
    cancelado: ['❌ Cancelado', '#DC2626'],
  };
  const [txt, cor] = map[s] || [s || '—', 'var(--text-muted)'];
  return `<span style="font-weight:600;color:${cor};">${txt}</span>`;
}

let _fretesCache = [];   // fretes carregados (objetos do shim, camelCase)

async function loadFrtLista() {
  const tb = document.getElementById('frt-tbody');
  if (tb) tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">Carregando…</td></tr>';
  try {
    const snap = await db.collection('fretes').get();
    _fretesCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    // ordena por data desc (fallback createdAt)
    _fretesCache.sort((a, b) => String(b.data || b.createdAt || '').localeCompare(String(a.data || a.createdAt || '')));
    // popula filtro de freteiros com os nomes presentes
    const nomes = [...new Set(_fretesCache.map(f => f.freteiroNome).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const sel = document.getElementById('frt-f-freteiro');
    if (sel) sel.innerHTML = '<option value="">Todos</option>' + nomes.map(n => `<option value="${frtEsc(n)}">${frtEsc(n)}</option>`).join('');
    renderFrtLista();
  } catch (e) {
    console.error('loadFrtLista', e);
    if (tb) tb.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--danger,#dc2626);">Erro ao carregar fretes: ${frtEsc(e.message)}</td></tr>`;
  }
}
window.loadFrtLista = loadFrtLista;

// Situação "pendente" de cada frete (usada pelos cards/filtro de sinalização acima da lista).
function frtFaltaConcluir(f) { return f.status !== 'entregue' && f.status !== 'cancelado'; }
function frtFaltaAvaliar(f)  { return f.status === 'entregue' && f.etapaStatus !== 'avaliado'; }
function frtFaltaPagar(f)    { return f.statusPag !== 'pago' && f.status !== 'cancelado'; }

function frtFiltrarSituacao(sit) {
  const sel = document.getElementById('frt-f-situacao');
  if (!sel) return;
  sel.value = sel.value === sit ? '' : sit; // clicar de novo no mesmo card desmarca o filtro
  frtListaPage = 1;
  renderFrtLista();
}
window.frtFiltrarSituacao = frtFiltrarSituacao;

let frtListaPage = 1;
function renderFrtLista() {
  const busca = (document.getElementById('frt-f-busca')?.value || '').toLowerCase().trim();
  const fpag = document.getElementById('frt-f-pag')?.value || '';
  const ffret = document.getElementById('frt-f-freteiro')?.value || '';
  const fmes = document.getElementById('frt-f-mes')?.value || '';
  const fsit = document.getElementById('frt-f-situacao')?.value || '';

  const sort = document.getElementById('frt-sort')?.value || 'data-desc';
  const listaSemSituacao = _fretesCache.filter(f => {
    // Cancelado nunca entra num filtro de pagamento (não há dívida real a
    // cobrar) — mesmo se algum dado antigo ficar com status_pag desalinhado.
    if (fpag && fpag !== 'cancelado' && f.status === 'cancelado') return false;
    if (fpag && (f.statusPag || '') !== fpag) return false;
    if (ffret && (f.freteiroNome || '') !== ffret) return false;
    if (fmes && frtMesDaData(f.data || f.createdAt) !== fmes) return false;
    if (busca) {
      const alvo = `${f.code || ''} ${f.freteiroNome || ''} ${f.origem || ''} ${f.destino || ''} ${f.motivo || ''}`.toLowerCase();
      if (!alvo.includes(busca)) return false;
    }
    return true;
  });

  // Contagens dos cards de sinalização — sempre sobre o filtro atual (exceto
  // a própria situação), pra atualizar junto com busca/freteiro/mês.
  document.getElementById('frt-kpi-a-concluir').textContent = listaSemSituacao.filter(frtFaltaConcluir).length;
  document.getElementById('frt-kpi-a-avaliar').textContent  = listaSemSituacao.filter(frtFaltaAvaliar).length;
  document.getElementById('frt-kpi-a-pagar').textContent    = listaSemSituacao.filter(frtFaltaPagar).length;
  ['a-concluir','a-avaliar','a-pagar'].forEach(k => {
    document.getElementById(`frt-kpi-card-${k}`)?.classList.toggle('stat-card-ativo', fsit === k.replace(/-/g,'_'));
  });

  let lista = listaSemSituacao.filter(f => {
    if (fsit === 'a_concluir') return frtFaltaConcluir(f);
    if (fsit === 'a_avaliar')  return frtFaltaAvaliar(f);
    if (fsit === 'a_pagar')    return frtFaltaPagar(f);
    return true;
  });
  lista = lista.slice().sort((a, b) => {
    if (sort === 'data-asc')   return String(a.data||a.createdAt||'').localeCompare(String(b.data||b.createdAt||''));
    if (sort === 'alpha')      return String(a.freteiroNome||'').localeCompare(String(b.freteiroNome||''), 'pt-BR');
    if (sort === 'valor-desc') return (Number(b.valor)||0) - (Number(a.valor)||0);
    if (sort === 'valor-asc')  return (Number(a.valor)||0) - (Number(b.valor)||0);
    return String(b.data||b.createdAt||'').localeCompare(String(a.data||a.createdAt||'')); // data-desc default
  });

  // KPIs (exclui cancelados dos totais financeiros)
  const listaFin = lista.filter(f => f.status !== 'cancelado');
  const total = listaFin.reduce((s, f) => s + (Number(f.valor) || 0), 0);
  // Pagamento parcial conta o que já foi pago (valorPago), não zero — senão
  // o "Pendente" do topo ficava maior que o real assim que alguém pagasse
  // só uma parte do frete.
  const pago = listaFin.reduce((s, f) => s + (f.statusPag === 'pago' ? (Number(f.valor) || 0) : (Number(f.valorPago) || 0)), 0);
  const pend = total - pago;
  document.getElementById('frt-kpi-qtd').textContent = lista.length;
  document.getElementById('frt-kpi-total').textContent = frtBRL(total);
  document.getElementById('frt-kpi-pago').textContent = frtBRL(pago);
  document.getElementById('frt-kpi-pendente').textContent = frtBRL(pend);

  const tb = document.getElementById('frt-tbody');
  if (!tb) return;
  if (!lista.length) {
    tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">Nenhum frete encontrado.</td></tr>';
    return;
  }
  const pagObjFrt = paginar(lista, frtListaPage);
  tb.innerHTML = pagObjFrt.itens.map(f => `
    <tr>
      <td>${frtEsc(f.code || '—')}</td>
      <td>${frtDataBR(f.data || f.createdAt)}</td>
      <td>${frtEsc(f.freteiroNome || '—')}</td>
      <td style="max-width:280px;">${frtEsc(f.origem || '—')} <span style="color:var(--text-muted);">→</span> ${frtEsc(f.destino || '—')}</td>
      <td style="text-align:right;">${f.valor > 0 ? frtBRL(f.valor) : '<span style="color:var(--warn);font-size:12px;">a informar</span>'}</td>
      <td>${frtStatusBadge(f.status)}<br><span style="font-size:11px;">${frtBadgePag(f.statusPag, f.valorPago, f.valor)}</span></td>
      <td style="text-align:right;white-space:nowrap;">
        <button class="btn btn-outline btn-sm" onclick="abrirFreteDetalhe('${f.id}')">Ver</button>
        ${f.status !== 'cancelado' && f.status !== 'entregue' ? `<button class="btn btn-outline btn-sm" onclick="frtCancelar('${f.id}')">Cancelar</button>` : ''}
      </td>
    </tr>`).join('') + `<tr><td colspan="7" style="padding:0;">${paginacaoHTML(pagObjFrt, 'frtListaGoToPage')}</td></tr>`;
}
window.renderFrtLista = renderFrtLista;
function frtListaGoToPage(p) { frtListaPage = p; renderFrtLista(); }
window.frtListaGoToPage = frtListaGoToPage;

// ── Solicitação de pagamento (processo semanal, antes não ficava registrado) ──
let _frtPagSelecionados = new Set();
async function loadFrtPagamento() {
  const tb = document.getElementById('frt-pag-tbody');
  if (tb) tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">Carregando…</td></tr>';
  _frtPagSelecionados = new Set();
  try {
    await loadFrtLista(); // popula/atualiza _fretesCache
    renderFrtPagamento();
  } catch (e) {
    console.error('loadFrtPagamento', e);
    if (tb) tb.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--danger,#dc2626);">Erro ao carregar: ${frtEsc(e.message)}</td></tr>`;
  }
}
window.loadFrtPagamento = loadFrtPagamento;

function frtPagPendentes() {
  return _fretesCache.filter(f => f.status !== 'cancelado' && f.freteiroNome && Number(f.valor) > 0 && !f.pagamentoSolicitadoEm)
    .sort((a, b) => String(a.data || a.createdAt || '').localeCompare(String(b.data || b.createdAt || '')));
}

function renderFrtPagamento() {
  const lista = frtPagPendentes();
  document.getElementById('frt-pag-kpi-qtd').textContent = lista.length;
  document.getElementById('frt-pag-kpi-total').textContent = frtBRL(lista.reduce((s, f) => s + (Number(f.valor) || 0), 0));

  const tb = document.getElementById('frt-pag-tbody');
  if (!tb) return;
  if (!lista.length) {
    tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">Nenhum frete pendente de solicitação de pagamento. 🎉</td></tr>';
  } else {
    tb.innerHTML = lista.map(f => `
      <tr>
        <td><input type="checkbox" class="frt-pag-check" data-id="${f.id}" ${_frtPagSelecionados.has(f.id) ? 'checked' : ''} onchange="frtPagToggleCheck('${f.id}', this.checked)"></td>
        <td>${frtEsc(f.code || '—')}</td>
        <td>${frtDataBR(f.data || f.createdAt)}</td>
        <td>${frtEsc(f.freteiroNome || '—')}</td>
        <td style="max-width:280px;">${frtEsc(f.origem || '—')} <span style="color:var(--text-muted);">→</span> ${frtEsc(f.destino || '—')}</td>
        <td style="text-align:right;">${frtBRL(f.valor)}</td>
        <td style="text-align:right;white-space:nowrap;"><button class="btn btn-outline btn-sm" onclick="abrirFreteDetalhe('${f.id}')">Ver</button></td>
      </tr>`).join('');
  }
  document.getElementById('frt-pag-marcar-todos').checked = lista.length > 0 && lista.every(f => _frtPagSelecionados.has(f.id));
  frtPagAtualizarBotao();
}

function frtPagToggleCheck(id, marcado) {
  if (marcado) _frtPagSelecionados.add(id); else _frtPagSelecionados.delete(id);
  const lista = frtPagPendentes();
  document.getElementById('frt-pag-marcar-todos').checked = lista.length > 0 && lista.every(f => _frtPagSelecionados.has(f.id));
  frtPagAtualizarBotao();
}
window.frtPagToggleCheck = frtPagToggleCheck;

function frtPagMarcarTodos(marcarTudo) {
  const lista = frtPagPendentes();
  if (marcarTudo) lista.forEach(f => _frtPagSelecionados.add(f.id));
  else lista.forEach(f => _frtPagSelecionados.delete(f.id));
  renderFrtPagamento();
}
window.frtPagMarcarTodos = frtPagMarcarTodos;

function frtPagAtualizarBotao() {
  const n = _frtPagSelecionados.size;
  const btn = document.getElementById('frt-pag-btn-solicitar');
  if (btn) { btn.textContent = `Marcar selecionados como solicitados (${n})`; btn.disabled = n === 0; }
  const btnPix = document.getElementById('frt-pag-btn-pix');
  if (btnPix) { btnPix.textContent = `💸 Pago via PIX (${n})`; btnPix.disabled = n === 0; }
  const btnExp = document.getElementById('frt-pag-btn-exportar');
  if (btnExp) { btnExp.textContent = `📊 Exportar planilha (${n})`; btnExp.disabled = n === 0; }
}

// Exporta os fretes selecionados no layout Conta Azul (mesmas colunas usadas
// pelo financeiro em NFs/Boletos — ver _caMontarLinhas em 12-financeiro-compras.js).
async function frtPagExportarPlanilha() {
  const ids = [..._frtPagSelecionados];
  if (!ids.length) return;
  const selecionados = _fretesCache.filter(f => ids.includes(f.id));

  await _caGarantirFornecedores();
  const mapaDocs = _caMapaDocs();

  const header = ['Data de Competência','Data de Vencimento','Data de Pagamento','Valor','Categoria','Descrição','Cliente/Fornecedor','CNPJ/CPF Cliente/Fornecedor','Centro de Custo','Observações'];
  const linhas = [header];
  selecionados.forEach(f => {
    let dataStr = f.data || f.createdAt || '';
    if (dataStr?.toDate) dataStr = dataStr.toDate().toISOString().slice(0,10);
    const dtComp = dataStr ? new Date(dataStr + 'T00:00:00') : null;
    const dtVenc = dtComp ? new Date(dtComp.getTime() + 7 * 86400000) : null;
    const desc = `Frete ${f.code || ''} — ${f.origem || ''} → ${f.destino || ''}`;
    const doc = _caDocPorNome(mapaDocs, f.freteiroNome);
    linhas.push([
      dtComp || '', dtVenc || '', '', -Math.abs(Number(f.valor) || 0),
      '2.4.3 Frete', desc, f.freteiroNome || '', doc,
      'Centro Administrativo', f.obs || '',
    ]);
  });

  if (!_caConferirDocs(linhas)) return;
  const ws = XLSX.utils.aoa_to_sheet(linhas, { cellDates: true });
  for (let r = 1; r < linhas.length; r++) {
    ['A','B'].forEach(col => { const c = ws[col + (r+1)]; if (c && c.v instanceof Date) { c.t='d'; c.z='dd/mm/yyyy'; } });
    const h = ws['H' + (r+1)];
    _caFmtCelulaDoc(h);
  }
  ws['!cols'] = [{wch:18},{wch:18},{wch:18},{wch:12},{wch:26},{wch:40},{wch:30},{wch:24},{wch:20},{wch:30}];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dados');
  XLSX.writeFile(wb, 'Fretes-Pagamento-' + new Date().toISOString().slice(0,10) + '.xlsx', { cellDates: true });
}
window.frtPagExportarPlanilha = frtPagExportarPlanilha;

// ═══════════════════════════════════════════════════════════════
// 🔗 SINCRONIZAÇÃO FRETES → FINANCEIRO
// Mesmo padrão de sincronizarSistema() (pedidos) e sincronizarPassagensFinanceiro()
// — Fretes tinha seu próprio cálculo de saldo devedor direto de fretes.valor/
// valorPago, diferente dos outros dois módulos, o que impedia o Saldo Devedor
// de cruzar tudo de forma consistente. Unifica em compras_financeiro também.
// Dedupe por pedidoRef (código do frete).
// ═══════════════════════════════════════════════════════════════
async function sincronizarFretesFinanceiro() {
  if (!confirm(
    '🔗 SINCRONIZAÇÃO FRETES → FINANCEIRO\n\n' +
    'Isso vai criar registros financeiros para todo frete com freteiro e valor definidos que ainda não tem lançamento.\n\n' +
    'Deseja continuar?'
  )) return;

  showToast('⏳ Sincronizando fretes, aguarde...');
  let criados = 0, ignorados = 0;

  try {
    const [frtSnap, finSnap, supSnap] = await Promise.all([
      db.collection('fretes').get(),
      db.collection('compras_financeiro').where('modulo','==','frete').get(),
      db.collection('suppliers').get(),
    ]);

    const jaLancados = new Set(finSnap.docs.map(d => d.data().pedidoRef).filter(Boolean));
    const supMap = {};
    supSnap.docs.forEach(d => { const s = d.data(); supMap[(s.nome||'').trim().toUpperCase()] = { id: d.id, ...s }; });

    const batch = db.batch();
    let batchCount = 0;

    for (const doc of frtSnap.docs) {
      const f = doc.data();
      if (f.status === 'cancelado' || !f.freteiroNome || !(Number(f.valor) > 0)) { ignorados++; continue; }
      if (jaLancados.has(f.code)) { ignorados++; continue; }

      const sup = supMap[(f.freteiroNome||'').trim().toUpperCase()];
      const refDate = f.data ? new Date(f.data + 'T00:00:00') : (f.createdAt?.toDate ? f.createdAt.toDate() : new Date());

      const newRef = db.collection('compras_financeiro').doc();
      batch.set(newRef, {
        fornecedor: sup?.nome || f.freteiroNome,
        fornecedorId: sup?.id || '',
        classificacao: 'Frete',
        destinatario: f.destino || '',
        mes: MESES_PT[refDate.getMonth()],
        ano: refDate.getFullYear(),
        dataCompraSerial: refDate.getTime(),
        valor: Number(f.valor) || 0,
        pago: f.statusPag === 'pago' ? 'Sim' : '',
        pedidoRef: f.code,
        pedidoId: doc.id,
        modulo: 'frete',
        obs: `Sincronizado automaticamente — ${f.code}`,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      criados++;
      batchCount++;
      if (batchCount >= 490) { await batch.commit(); batchCount = 0; }
    }
    if (batchCount > 0) await batch.commit();

    showToast(`✅ Sincronização concluída! ${criados} frete(s) lançado(s), ${ignorados} já estavam/sem dados.`);
  } catch(e) {
    console.error('sincronizarFretesFinanceiro error:', e);
    showToast('❌ Erro na sincronização: ' + e.message);
  }
}
window.sincronizarFretesFinanceiro = sincronizarFretesFinanceiro;

async function frtPagMarcarSolicitados() {
  const ids = [..._frtPagSelecionados];
  if (!ids.length) return;
  if (!confirm(`Marcar ${ids.length} frete(s) como "pagamento solicitado"?`)) return;
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  const agora = new Date().toISOString();
  const hist = { acao: 'Pagamento solicitado ao financeiro', por: nome, data: agora };
  const btn = document.getElementById('frt-pag-btn-solicitar');
  if (btn) { btn.disabled = true; btn.dataset.orig = btn.innerHTML; btn.innerHTML = '<div class="spinner"></div> Aguarde...'; }
  try {
    for (const id of ids) {
      await db.collection('fretes').doc(id).update({
        pagamentoSolicitadoEm: agora,
        historico: firebase.firestore.FieldValue.arrayUnion(hist),
        updatedBy: nome, updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      const f = _fretesCache.find(x => x.id === id);
      if (f) { f.pagamentoSolicitadoEm = agora; f.historico = [...(Array.isArray(f.historico) ? f.historico : []), hist]; }
    }
    showToast(`✅ ${ids.length} frete(s) marcado(s) como solicitado(s).`);
    _frtPagSelecionados = new Set();
    renderFrtPagamento();
  } catch (e) {
    console.error(e);
    showToast('❌ Erro: ' + e.message);
    frtPagAtualizarBotao();
  }
}
window.frtPagMarcarSolicitados = frtPagMarcarSolicitados;

// Frete pago via PIX: registra a solicitação E o pagamento — o frete fica "pago" e o lançamento do
// Financeiro (compras_financeiro, módulo frete) vai como pago, sem ficar em aberto.
async function frtPagPagoPix() {
  const ids = [..._frtPagSelecionados];
  if (!ids.length) return;
  const soma = ids.reduce((s, id) => s + (Number((_fretesCache.find(x => x.id === id) || {}).valor) || 0), 0);
  if (!confirm(`Registrar ${ids.length} frete(s) como PAGO VIA PIX (${frtBRL(soma)})?\n\nVão para o Financeiro já como pagos, sem ficar em aberto.`)) return;
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  const agora = new Date().toISOString();
  const hist = { acao: 'Pago via PIX (solicitação e pagamento registrados)', por: nome, data: agora };
  const btn = document.getElementById('frt-pag-btn-pix');
  if (btn) { btn.disabled = true; btn.innerHTML = '<div class="spinner"></div> Aguarde...'; }
  let ok = 0;
  try {
    for (const id of ids) {
      const f = _fretesCache.find(x => x.id === id);
      const valor = Number(f && f.valor) || 0;
      await db.collection('fretes').doc(id).update({
        pagamentoSolicitadoEm: agora, statusPag: 'pago', valorPago: valor,
        historico: firebase.firestore.FieldValue.arrayUnion(hist),
        updatedBy: nome, updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      // lançamento do Financeiro deste frete (se já existir): marca como pago
      const fin = await db.collection('compras_financeiro').where('modulo', '==', 'frete').where('pedidoId', '==', id).get();
      for (const d of fin.docs) {
        await d.ref.update({ pago: 'Sim', pagoEm: firebase.firestore.FieldValue.serverTimestamp() });
        if (typeof _ajustarLimiteFornecedor === 'function' && !(d.data().pago === 'Sim' || d.data().pago === 'Pago')) await _ajustarLimiteFornecedor(d.data().fornecedorId, -(Number(d.data().valor) || 0));
      }
      if (f) { f.pagamentoSolicitadoEm = agora; f.statusPag = 'pago'; f.valorPago = valor; f.historico = [...(Array.isArray(f.historico) ? f.historico : []), hist]; }
      ok++;
    }
    showToast(`✅ ${ok} frete(s) registrado(s) como pago via PIX.`);
    _frtPagSelecionados = new Set();
    renderFrtPagamento();
  } catch (e) {
    console.error('frtPagPagoPix', e);
    showToast(`❌ Erro (${ok} de ${ids.length} registrados): ` + e.message);
    _frtPagSelecionados = new Set(ids.slice(ok));
    renderFrtPagamento();
  }
}
window.frtPagPagoPix = frtPagPagoPix;

function abrirFreteDetalhe(id) {
  const f = _fretesCache.find(x => x.id === id);
  if (!f) return;
  document.getElementById('frt-det-titulo').textContent = `Frete ${f.code || ''}`.trim();
  const paradas = Array.isArray(f.paradas) ? f.paradas : [];
  const av = f.avaliacao || null;
  const hist = Array.isArray(f.historico) ? f.historico : [];
  const linha = (rot, val) => `<div style="min-width:0;overflow-wrap:break-word;"><span style="color:var(--text-muted);font-size:13px;">${rot}</span><br>${val}</div>`;

  const semFreteiro = !f.freteiroNome;
  const temTrajeto = f.origem && f.destino;

  // Botões do fluxo conforme a situação
  const acoes = [];
  if (f.status === 'aguardando_conferencia')
    acoes.push(`<button class="btn btn-primary btn-sm" onclick="abrirConferenciaCarga('${f.id}')">📋 Conferir Carga</button>`);
  if (f.status === 'transporte') acoes.push(`<button class="btn btn-primary btn-sm" onclick="frtMarcarEntregue('${f.id}')">📦 Marcar entregue</button>`);
  if (f.status === 'entregue' && f.etapaStatus !== 'avaliado') acoes.push(`<button class="btn btn-secondary btn-sm" onclick="abrirAvaliacaoFrete('${f.id}')">⭐ Avaliar</button>`);
  if (f.status !== 'cancelado' && f.status !== 'entregue') acoes.push(`<button class="btn btn-outline btn-sm" onclick="frtCancelar('${f.id}')">❌ Cancelar</button>`);
  if (f.status !== 'cancelado') acoes.push(f.reciboRecebido
    ? `<button class="btn btn-outline btn-sm" onclick="frtToggleRecibo('${f.id}')">↩️ Desfazer confirmação de recibo</button>`
    : `<button class="btn btn-secondary btn-sm" onclick="frtToggleRecibo('${f.id}')">📄 Confirmar recebimento do recibo</button>`);

  // Form de atribuição de freteiro (rota criada sem freteiro)
  const formAtrib = semFreteiro && f.status !== 'cancelado' ? `
    <div style="border-top:1px dashed var(--border);padding-top:8px;">
      <div style="font-weight:600;font-size:13px;margin-bottom:6px;">Atribuir freteiro e valor</div>
      <div style="display:grid;grid-template-columns:1fr 110px 140px auto;gap:8px;align-items:end;">
        <div><label class="form-label">Freteiro</label><select class="form-select" id="frt-atrib-forn"><option value="">Selecione…</option></select></div>
        <div><label class="form-label">Valor</label><input class="form-input" id="frt-atrib-valor" type="number" step="0.01" min="0" value="${f.valor || ''}"></div>
        <div><label class="form-label">Previsão entrega</label><input class="form-input" id="frt-atrib-previsao" type="date" value="${f.previsaoEntrega || ''}"></div>
        <div><button class="btn btn-primary btn-sm" onclick="frtAtribuirFreteiro('${f.id}')">Salvar</button></div>
      </div>
    </div>` : '';

  // Form de informar/alterar valor (freteiro já definido — quando não, quem
  // define o valor é o form de atribuição acima). Freteiros muitas vezes só
  // informam o valor depois do transporte.
  const formValor = (!semFreteiro && f.status !== 'cancelado') ? `
    <div style="border-top:1px dashed var(--border);padding-top:8px;">
      <div style="font-weight:600;font-size:13px;margin-bottom:6px;">${f.valor > 0 ? 'Alterar valor' : '💰 Informar valor do frete'}</div>
      <div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end;">
        <div><label class="form-label">Valor (R$)</label><input class="form-input" id="frt-det-valor" type="number" step="0.01" min="0" value="${f.valor || ''}"></div>
        <div><button class="btn btn-primary btn-sm" onclick="frtSalvarValor('${f.id}')">Salvar</button></div>
      </div>
    </div>` : '';

  // Form de informar/alterar previsão de entrega (enquanto ainda não foi entregue).
  const formPrevisao = (!semFreteiro && f.status !== 'cancelado' && f.status !== 'entregue') ? `
    <div style="border-top:1px dashed var(--border);padding-top:8px;">
      <div style="font-weight:600;font-size:13px;margin-bottom:6px;">${f.previsaoEntrega ? 'Alterar previsão de entrega' : '📅 Informar previsão de entrega'}</div>
      <div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end;">
        <div><label class="form-label">Previsão de entrega</label><input class="form-input" id="frt-det-previsao" type="date" value="${f.previsaoEntrega || ''}"></div>
        <div><button class="btn btn-primary btn-sm" onclick="frtSalvarPrevisao('${f.id}')">Salvar</button></div>
      </div>
    </div>` : '';

  // Uma vez entregue, mostra se cumpriu a previsão (comparando com a data
  // real registrada no histórico quando "Marcar entregue" foi clicado).
  // Taxa de cumprimento de carga
  let linhaCumprimento = '';
  if (f.taxaCumprimento != null) {
    const taxa = f.taxaCumprimento;
    const cor = taxa >= 95 ? 'var(--ok,#059669)' : taxa >= 70 ? 'var(--warn,#d97706)' : 'var(--danger,#dc2626)';
    linhaCumprimento = linha('Cumprimento de Carga', `<span style="font-weight:700;color:${cor};">${taxa}%</span> <span style="color:var(--text-muted);font-size:12px;">(${f.totalCarregado||0} de ${f.totalPlanejado||0} unidades carregadas)</span>`);
  }

  let linhaPrazo = '';
  if (f.status === 'entregue' && f.previsaoEntrega) {
    const histEntrega = hist.slice().reverse().find(h => h.status === 'entregue');
    const dataEntregaReal = histEntrega ? String(histEntrega.data || '').slice(0, 10) : null;
    if (dataEntregaReal) {
      const noPrazo = dataEntregaReal <= f.previsaoEntrega;
      linhaPrazo = linha('Cumprimento do prazo', `<span style="font-weight:700;color:${noPrazo ? 'var(--ok,#059669)' : 'var(--danger,#dc2626)'};">${noPrazo ? '✅ No prazo' : '⚠️ Atrasado'}</span> <span style="color:var(--text-muted);font-size:12px;">(entregue em ${frtDataBR(dataEntregaReal)}${f.previsaoEstimada ? ' — previsão estimada, frete antigo' : ''})</span>`);
    }
  }

  document.getElementById('frt-det-body').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
      ${linha('Situação', frtStatusBadge(f.status))}
      ${linha('Data', frtDataBR(f.data || f.createdAt))}
      ${linha('Freteiro', frtEsc(f.freteiroNome || '— (a definir)'))}
      ${linha('Valor', f.valor > 0 ? frtBRL(f.valor) : '<span style="color:var(--warn);">— (a informar)</span>')}
      ${linha('Pagamento', frtBadgePag(f.statusPag, f.valorPago, f.valor))}
      ${linha('Recibo', f.reciboRecebido
        ? `<span style="color:var(--ok,#059669);font-weight:700;">✅ Recebido${f.reciboRecebidoEm ? ' em ' + frtDataBR(f.reciboRecebidoEm) : ''}</span>`
        : '<span style="color:var(--warn,#d97706);font-weight:700;">⏳ Pendente</span>')}
      ${linha('Previsão de entrega', f.previsaoEntrega ? frtDataBR(f.previsaoEntrega) + (f.previsaoEstimada ? ' <span style="color:var(--text-muted);font-size:11px;">(estimada)</span>' : '') : '— (não informada)')}
    </div>
    ${linhaCumprimento}
    ${linhaPrazo}
    ${linha('Origem', frtEsc(f.origem || '—'))}
    ${paradas.length ? linha('Paradas', paradas.map(p => frtEsc(p)).join('<br>')) : ''}
    ${linha('Destino', frtEsc(f.destino || '—'))}
    ${temTrajeto ? `<div><a href="${rotaGoogleMapsUrl(f.origem, f.destino, paradas)}" target="_blank" rel="noopener" style="color:var(--lumen);font-weight:600;">🗺️ Ver rota no Google Maps</a></div>` : ''}
    ${f.motivo ? linha('Motivo', frtEsc(f.motivo)) : ''}
    ${f.obs ? linha('Observações', frtEsc(f.obs)) : ''}
    ${av ? linha('Avaliação', `⭐ ${av.media ?? '—'} ${av.comentario ? '— ' + frtEsc(av.comentario) : ''}`) : ''}
    ${hist.length ? linha('Histórico', hist.map(h => `• ${frtEsc(typeof h === 'string' ? h : (h.texto || h.acao || JSON.stringify(h)))}`).join('<br>')) : ''}
    ${formAtrib}
    ${formValor}
    ${formPrevisao}
    ${acoes.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">${acoes.join('')}</div>` : ''}
  `;
  openModal('modal-frete-detalhe');
  if (semFreteiro && f.status !== 'cancelado') popularSelectFreteiros('frt-atrib-forn');
}

// Lança (ou atualiza) o frete no financeiro assim que ele tem freteiro+valor
// definidos — chamado depois de toda gravação que pode ter mudado isso.
function frtSincronizarFinanceiro(id) {
  const f = _fretesCache.find(x => x.id === id);
  if (!f || f.status === 'cancelado' || !f.freteiroNome || !(Number(f.valor) > 0)) return;
  if (typeof _syncFinanceiroLancar !== 'function') return;
  _syncFinanceiroLancar({
    pedidoRef: f.code, pedidoId: id,
    fornecedor: f.freteiroNome, fornecedorId: f.freteiroId || '',
    classificacao: 'Frete', destinatario: f.destino || '',
    valor: Number(f.valor), pago: f.statusPag === 'pago' ? 'Sim' : '', valorPago: Number(f.valorPago) || 0,
    modulo: 'frete', dataRef: f.data ? new Date(f.data + 'T00:00:00').getTime() : Date.now(),
  }).catch(e => console.warn('sync financeiro (frete):', e));
}

async function frtSalvarValor(id) {
  const valor = Number(document.getElementById('frt-det-valor').value);
  if (!(valor > 0)) return showToast('⚠️ Informe um valor válido.');
  const f = _fretesCache.find(x => x.id === id);
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  try {
    const hist = { acao: `Valor ${f?.valor > 0 ? 'alterado' : 'definido'}: ${frtBRL(valor)}`, por: nome, data: new Date().toISOString() };
    await db.collection('fretes').doc(id).update({
      valor,
      historico: firebase.firestore.FieldValue.arrayUnion(hist),
      updatedBy: nome, updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    if (f) { f.valor = valor; f.historico = [...(Array.isArray(f.historico) ? f.historico : []), hist]; }
    frtSincronizarFinanceiro(id);
    showToast('✅ Valor atualizado.');
    abrirFreteDetalhe(id);
    renderFrtLista();
  } catch (e) { console.error(e); showToast('❌ Erro: ' + e.message); }
}
window.frtSalvarValor = frtSalvarValor;

async function frtSalvarPrevisao(id) {
  const previsaoEntrega = document.getElementById('frt-det-previsao').value;
  if (!previsaoEntrega) return showToast('⚠️ Informe uma data válida.');
  const f = _fretesCache.find(x => x.id === id);
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  try {
    const hist = { acao: `Previsão de entrega ${f?.previsaoEntrega ? 'alterada' : 'definida'}: ${frtDataBR(previsaoEntrega)}`, por: nome, data: new Date().toISOString() };
    await db.collection('fretes').doc(id).update({
      previsaoEntrega,
      historico: firebase.firestore.FieldValue.arrayUnion(hist),
      updatedBy: nome, updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    if (f) { f.previsaoEntrega = previsaoEntrega; f.historico = [...(Array.isArray(f.historico) ? f.historico : []), hist]; }
    showToast('✅ Previsão de entrega atualizada.');
    abrirFreteDetalhe(id);
  } catch (e) { console.error(e); showToast('❌ Erro: ' + e.message); }
}
window.frtSalvarPrevisao = frtSalvarPrevisao;

async function frtToggleRecibo(id) {
  const f = _fretesCache.find(x => x.id === id);
  if (!f) return;
  const novo = !f.reciboRecebido;
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  const reciboRecebidoEm = novo ? new Date().toISOString() : null;
  try {
    const hist = { acao: novo ? 'Recibo confirmado' : 'Confirmação de recibo desfeita', por: nome, data: new Date().toISOString() };
    await db.collection('fretes').doc(id).update({
      reciboRecebido: novo, reciboRecebidoEm,
      historico: firebase.firestore.FieldValue.arrayUnion(hist),
      updatedBy: nome, updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    Object.assign(f, { reciboRecebido: novo, reciboRecebidoEm });
    f.historico = [...(Array.isArray(f.historico) ? f.historico : []), hist];
    showToast(novo ? '✅ Recibo confirmado.' : 'Confirmação de recibo desfeita.');
    abrirFreteDetalhe(id);
    renderFrtLista();
  } catch (e) { console.error(e); showToast('❌ Erro: ' + e.message); }
}
window.frtToggleRecibo = frtToggleRecibo;

// Monta o link de direções do Google Maps a partir dos endereços (sem API)
function rotaGoogleMapsUrl(origem, destino, paradas) {
  const enc = s => encodeURIComponent(s || '');
  let url = 'https://www.google.com/maps/dir/?api=1&origin=' + enc(origem) + '&destination=' + enc(destino);
  const wp = (Array.isArray(paradas) ? paradas : []).filter(Boolean);
  if (wp.length) url += '&waypoints=' + wp.map(enc).join('%7C');
  return url;
}
window.rotaGoogleMapsUrl = rotaGoogleMapsUrl;

async function frtAtribuirFreteiro(id) {
  const sel = document.getElementById('frt-atrib-forn');
  const fid = sel.value;
  const fnome = sel.selectedOptions[0]?.dataset.nome || '';
  const valor = Number(document.getElementById('frt-atrib-valor').value);
  const previsaoEntrega = document.getElementById('frt-atrib-previsao').value || null;
  if (!fid) return showToast('⚠️ Selecione o freteiro.');
  if (!(valor > 0)) return showToast('⚠️ Informe o valor.');
  const f = _fretesCache.find(x => x.id === id);
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  // Se há transferências vinculadas, a carga precisa ser conferida antes de
  // liberar para transporte; caso contrário, segue direto como antes.
  const precisaConferencia = Array.isArray(f?.transferenciasIds) && f.transferenciasIds.length > 0;
  const novoStatus = precisaConferencia ? 'aguardando_conferencia' : 'transporte';
  try {
    const acao = precisaConferencia
      ? `Freteiro atribuído: ${fnome} (${frtBRL(valor)}) — aguardando conferência de carga`
      : `Freteiro atribuído: ${fnome} (${frtBRL(valor)}) — liberado para transporte`;
    const hist = { acao, status: novoStatus, por: nome, data: new Date().toISOString() };
    await db.collection('fretes').doc(id).update({
      freteiroId: fid, freteiroNome: fnome, valor, previsaoEntrega,
      status: novoStatus, etapaStatus: novoStatus, statusPag: 'pendente',
      historico: firebase.firestore.FieldValue.arrayUnion(hist),
      updatedBy: nome, updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    if (f) { f.freteiroId = fid; f.freteiroNome = fnome; f.valor = valor; f.previsaoEntrega = previsaoEntrega; f.status = novoStatus; f.etapaStatus = novoStatus; f.statusPag = 'pendente'; f.historico = [...(Array.isArray(f.historico) ? f.historico : []), hist]; }
    frtSincronizarFinanceiro(id);
    showToast(precisaConferencia ? '✅ Freteiro atribuído — confira a carga para liberar o transporte.' : '✅ Freteiro atribuído — frete em transporte.');
    abrirFreteDetalhe(id);
    renderFrtLista();
  } catch (e) { console.error(e); showToast('❌ Erro: ' + e.message); }
}
window.frtAtribuirFreteiro = frtAtribuirFreteiro;

// ── Novo Frete: ver o trajeto planejado no mapa antes de salvar ──
function frtVerNoMapaForm() {
  const o = document.getElementById('frt-n-origem').value.trim();
  const d = document.getElementById('frt-n-destino').value.trim();
  if (!o || !d) return showToast('⚠️ Informe origem e destino.');
  const paradas = document.getElementById('frt-n-paradas').value.split('\n').map(s => s.trim()).filter(Boolean);
  window.open(rotaGoogleMapsUrl(o, d, paradas), '_blank', 'noopener');
}
window.frtVerNoMapaForm = frtVerNoMapaForm;
window.abrirFreteDetalhe = abrirFreteDetalhe;

// ── Carrega transferências pendentes no form de Novo Frete (vincular a uma
// transferência de estoque já confirmada exige conferência de carga antes
// de liberar o transporte — ver frtAtribuirFreteiro/abrirConferenciaCarga) ──
let _transfPendentesCache = [];
async function frtCarregarTransfPendentes() {
  const wrap = document.getElementById('frt-n-transf-lista');
  const empty = document.getElementById('frt-n-transf-empty');
  if (!wrap) return;
  try {
    const snap = await db.collection('transferencias')
      .where('status', '==', 'confirmada').get();
    // Só entram as que ainda não foram vinculadas a nenhuma rota de frete e ainda não foram recebidas na casa destino
    _transfPendentesCache = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(t => !t.freteCode && !t.recebido);
    if (!_transfPendentesCache.length) {
      if (empty) empty.textContent = 'Nenhuma transferência confirmada pendente de rota.';
      return;
    }
    if (empty) empty.remove();
    wrap.innerHTML = _transfPendentesCache.map(t => {
      const qtd = Array.isArray(t.items) ? t.items.length : 0;
      const totalUnid = Array.isArray(t.items) ? t.items.reduce((s, i) => s + (Number(i.qtd) || 0), 0) : 0;
      return `<label style="display:flex;align-items:flex-start;gap:10px;padding:8px;border:1px solid var(--border);border-radius:6px;cursor:pointer;">
        <input type="checkbox" value="${t.id}" style="margin-top:2px;accent-color:var(--lumen);">
        <div>
          <div style="font-weight:600;font-size:13px;">${frtEsc(t.code || t.id)}</div>
          <div style="font-size:12px;color:var(--text-muted);">${frtEsc(t.origem||'?')} → ${frtEsc(t.destino||'?')} · ${qtd} produto(s) · ${totalUnid} unidade(s)</div>
        </div>
      </label>`;
    }).join('');
  } catch(e) {
    console.error('frtCarregarTransfPendentes', e);
    if (empty) empty.textContent = 'Erro ao carregar transferências.';
  }
}
window.frtCarregarTransfPendentes = frtCarregarTransfPendentes;

// ── Conferência de Carga ──
let _confFreteId = null;
let _confTransfItems = []; // { prodId, nome, cat, planejado }

async function abrirConferenciaCarga(freteId) {
  const f = _fretesCache.find(x => x.id === freteId);
  if (!f) return;
  _confFreteId = freteId;
  _confTransfItems = [];

  const wrap = document.getElementById('conf-carga-items');
  const resumo = document.getElementById('conf-carga-resumo');
  wrap.innerHTML = '<div style="color:var(--text-muted);font-size:13px;">Carregando itens…</div>';
  openModal('modal-conferencia-carga');

  try {
    const ids = Array.isArray(f.transferenciasIds) ? f.transferenciasIds : [];
    const snaps = await Promise.all(ids.map(tid => db.collection('transferencias').doc(tid).get()));
    const allItems = [];
    snaps.forEach(s => {
      if (!s.exists) return;
      (s.data().items || []).forEach(item => {
        const existing = allItems.find(x => x.prodId === item.prodId && x.cat === item.cat);
        if (existing) { existing.planejado += Number(item.qtd) || 0; }
        else allItems.push({ prodId: item.prodId, nome: item.nome || item.prodId, cat: item.cat || '', planejado: Number(item.qtd) || 0 });
      });
    });

    if (!allItems.length) {
      wrap.innerHTML = '<div style="color:var(--text-muted);font-size:13px;">Este frete não tem transferências vinculadas com itens. A conferência não é necessária.</div>';
      resumo.innerHTML = '';
      return;
    }
    _confTransfItems = allItems;

    wrap.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 100px 100px;gap:4px;padding:6px 8px;background:var(--surface2);border-radius:4px;font-size:11px;font-weight:600;color:var(--text-muted);letter-spacing:.05em;">
        <span>PRODUTO</span><span style="text-align:center;">PLANEJADO</span><span style="text-align:center;">CARREGADO</span>
      </div>
      ${allItems.map((item, i) => `
        <div style="display:grid;grid-template-columns:1fr 100px 100px;gap:4px;align-items:center;padding:6px 8px;border:1px solid var(--border);border-radius:6px;">
          <div>
            <div style="font-size:13px;font-weight:600;">${frtEsc(item.nome)}</div>
            <div style="font-size:11px;color:var(--text-muted);">${frtEsc(item.cat)}</div>
          </div>
          <div style="text-align:center;font-weight:700;color:var(--text-muted);">${item.planejado}</div>
          <div><input type="number" min="0" max="${item.planejado * 2}" value="${item.planejado}"
            id="conf-item-${i}" onchange="frtAtualizarResumoConf()"
            style="width:100%;padding:4px 8px;border:1px solid var(--border);border-radius:4px;text-align:center;background:var(--surface);color:var(--text);"></div>
        </div>`).join('')}`;

    frtAtualizarResumoConf();
  } catch(e) {
    console.error('abrirConferenciaCarga', e);
    wrap.innerHTML = `<div style="color:var(--danger);">Erro ao carregar itens: ${frtEsc(e.message)}</div>`;
  }
}
window.abrirConferenciaCarga = abrirConferenciaCarga;

function frtAtualizarResumoConf() {
  const resumo = document.getElementById('conf-carga-resumo');
  if (!resumo || !_confTransfItems.length) return;
  let totalPlan = 0, totalCarr = 0;
  _confTransfItems.forEach((item, i) => {
    totalPlan += item.planejado;
    totalCarr += Number(document.getElementById(`conf-item-${i}`)?.value || 0);
  });
  const taxa = totalPlan > 0 ? Math.round((totalCarr / totalPlan) * 100) : 100;
  const cor = taxa >= 95 ? 'var(--ok,#059669)' : taxa >= 70 ? 'var(--warn,#d97706)' : 'var(--danger,#dc2626)';
  resumo.innerHTML = `
    <div style="padding:10px;border:1px solid var(--border);border-radius:6px;">
      <div style="font-size:11px;color:var(--text-muted);margin-bottom:4px;">PLANEJADO</div>
      <div style="font-size:22px;font-weight:700;">${totalPlan}</div>
    </div>
    <div style="padding:10px;border:1px solid var(--border);border-radius:6px;">
      <div style="font-size:11px;color:var(--text-muted);margin-bottom:4px;">CARREGADO</div>
      <div style="font-size:22px;font-weight:700;">${totalCarr}</div>
    </div>
    <div style="padding:10px;border:1px solid ${cor};border-radius:6px;background:${cor}18;">
      <div style="font-size:11px;color:var(--text-muted);margin-bottom:4px;">CUMPRIMENTO</div>
      <div style="font-size:22px;font-weight:700;color:${cor};">${taxa}%</div>
    </div>`;
}
window.frtAtualizarResumoConf = frtAtualizarResumoConf;

async function salvarConferenciaCarga() {
  if (!_confFreteId || !_confTransfItems.length) return;
  const btn = document.getElementById('btn-salvar-conferencia');
  if (btn) { btn.disabled = true; btn.textContent = 'Salvando…'; }
  try {
    let totalPlan = 0, totalCarr = 0;
    const itensCarregados = _confTransfItems.map((item, i) => {
      const carregado = Number(document.getElementById(`conf-item-${i}`)?.value || 0);
      totalPlan += item.planejado;
      totalCarr += carregado;
      return { prodId: item.prodId, nome: item.nome, cat: item.cat, planejado: item.planejado, carregado };
    });
    const taxaCumprimento = totalPlan > 0 ? Math.round((totalCarr / totalPlan) * 100) : 100;
    const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
    const hist = { acao: `Carga conferida — ${taxaCumprimento}% de cumprimento (${totalCarr}/${totalPlan} unidades)`, etapa: 'conferencia', por: nome, data: new Date().toISOString() };
    await db.collection('fretes').doc(_confFreteId).update({
      itensCarregados, taxaCumprimento, totalPlanejado: totalPlan, totalCarregado: totalCarr,
      status: 'transporte', etapaStatus: 'transporte',
      historico: firebase.firestore.FieldValue.arrayUnion(hist),
      updatedBy: nome, updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    const f = _fretesCache.find(x => x.id === _confFreteId);
    if (f) { f.itensCarregados = itensCarregados; f.taxaCumprimento = taxaCumprimento; f.totalPlanejado = totalPlan; f.totalCarregado = totalCarr; f.status = 'transporte'; f.etapaStatus = 'transporte'; }
    showToast(`✅ Carga confirmada! Taxa de cumprimento: ${taxaCumprimento}%`);
    closeModal('modal-conferencia-carga');
    abrirFreteDetalhe(_confFreteId);
    renderFrtLista();
  } catch(e) {
    console.error('salvarConferenciaCarga', e);
    showToast('❌ Erro ao salvar: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '✅ Confirmar e liberar transporte'; }
  }
}
window.salvarConferenciaCarga = salvarConferenciaCarga;

// Muda a situação do frete e registra no histórico
async function frtMudarStatus(id, novoStatus, rotulo, extra) {
  const f = _fretesCache.find(x => x.id === id);
  if (!f) return;
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  try {
    const hist = { acao: rotulo, status: novoStatus, por: nome, data: new Date().toISOString() };
    await db.collection('fretes').doc(id).update({
      status: novoStatus,
      historico: firebase.firestore.FieldValue.arrayUnion(hist),
      updatedBy: nome,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      ...(extra || {}),
    });
    f.status = novoStatus;
    f.historico = [...(Array.isArray(f.historico) ? f.historico : []), hist];
    if (extra) Object.assign(f, extra);
    showToast('✅ ' + rotulo);
    closeModal('modal-frete-detalhe');
    renderFrtLista();
  } catch (e) { console.error(e); showToast('❌ Erro: ' + e.message); }
}
async function frtMarcarEntregue(id) {
  const f = _fretesCache.find(x => x.id === id);
  if (!confirm(`Confirmar a entrega do frete ${f?.code || ''}?`)) return;
  frtMudarStatus(id, 'entregue', 'Frete entregue');
}
async function frtCancelar(id) {
  const f = _fretesCache.find(x => x.id === id);
  if (!confirm(`Cancelar o frete ${f?.code || ''}? Esta ação registra o cancelamento.`)) return;
  await frtMudarStatus(id, 'cancelado', 'Frete cancelado', { statusPag: 'cancelado' });
  // Frete cancelado não gera pagamento: tira o lançamento (se ainda em aberto) do
  // Financeiro. Antes ele ficava lá e entrava no "Marcar Pagos" junto com os
  // demais do freteiro (LF-20261001-001 foi pago assim, já cancelado).
  try {
    const snap = await db.collection('compras_financeiro').where('pedidoRef', '==', f.code).get();
    for (const d of snap.docs) {
      const l = d.data();
      if (l.pago === 'Sim' || (Number(l.valorPago) || 0) > 0) showToast('⚠️ Frete cancelado, mas o lançamento no Financeiro já estava pago/parcial — confira o pagamento.');
      else await db.collection('compras_financeiro').doc(d.id).delete();
    }
  } catch (e) { console.warn('remover lançamento do frete cancelado:', e); }
}
window.frtMarcarEntregue = frtMarcarEntregue;
window.frtCancelar = frtCancelar;

// ── Avaliação do frete (4 critérios, 1–5 estrelas) ──
const _frtAvNotas = { pontualidade: 0, qualidade: 0, cuidado: 0, comunicacao: 0 };
function abrirAvaliacaoFrete(id) {
  document.getElementById('frt-av-id').value = id;
  Object.keys(_frtAvNotas).forEach(k => _frtAvNotas[k] = 0);
  document.querySelectorAll('#modal-avaliar-frete .frt-star').forEach(s => s.classList.remove('on'));
  document.getElementById('frt-av-media').textContent = '—';
  document.getElementById('frt-av-comentario').value = '';
  closeModal('modal-frete-detalhe');
  openModal('modal-avaliar-frete');
}
function frtSetEstrela(criterio, val) {
  _frtAvNotas[criterio] = val;
  const row = document.querySelector(`#modal-avaliar-frete .frt-star-row[data-criterio="${criterio}"]`);
  if (row) row.querySelectorAll('.frt-star').forEach(s => s.classList.toggle('on', parseInt(s.dataset.val) <= val));
  const vals = Object.values(_frtAvNotas).filter(v => v > 0);
  document.getElementById('frt-av-media').textContent = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';
}
async function salvarAvaliacaoFrete() {
  const id = document.getElementById('frt-av-id').value;
  const n = _frtAvNotas;
  if (!n.pontualidade || !n.qualidade || !n.cuidado || !n.comunicacao) return showToast('⚠️ Avalie todos os critérios.');
  const media = (n.pontualidade + n.qualidade + n.cuidado + n.comunicacao) / 4;
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  const f = _fretesCache.find(x => x.id === id);
  try {
    const hist = { acao: 'Frete avaliado — nota ' + media.toFixed(1), etapa: 'avaliado', por: nome, data: new Date().toISOString() };
    const avaliacao = { ...n, media, comentario: document.getElementById('frt-av-comentario').value.trim(), avaliadoPor: nome, avaliadoEm: new Date().toISOString() };
    await db.collection('fretes').doc(id).update({
      etapaStatus: 'avaliado', avaliacao,
      historico: firebase.firestore.FieldValue.arrayUnion(hist),
      updatedBy: nome, updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    if (f) { f.etapaStatus = 'avaliado'; f.avaliacao = avaliacao; f.historico = [...(Array.isArray(f.historico) ? f.historico : []), hist]; }
    showToast('⭐ Avaliação salva!');
    closeModal('modal-avaliar-frete');
    renderFrtLista();
  } catch (e) { console.error(e); showToast('❌ Erro: ' + e.message); }
}
window.abrirAvaliacaoFrete = abrirAvaliacaoFrete;
window.frtSetEstrela = frtSetEstrela;
window.salvarAvaliacaoFrete = salvarAvaliacaoFrete;

// Confirmação de pagamento (total ou parcial) só acontece no módulo
// Financeiro agora — ver finTogglePago/pagMarcarSelecionados em
// js/12-financeiro-compras.js, que já propagam pra cá via
// _syncFinanceiroParaOrigem (js/15-fornecedores-metas.js). O módulo Fretes
// só mostra o status (frtBadgePag), sem botão de ação.

// ── Novo frete ──
async function loadFrtNovoForm() {
  const d = document.getElementById('frt-n-data');
  if (d && !d.value) d.value = new Date().toISOString().slice(0, 10);
  await popularSelectFreteiros('frt-n-freteiro');
  await popularCasasFrete();
  await frtCarregarTransfPendentes();
}
window.loadFrtNovoForm = loadFrtNovoForm;

// Casas (nome + endereço) p/ sugerir em Origem/Destino (datalist) e Paradas (select).
async function popularCasasFrete() {
  try {
    const snap = await db.collection('houses').get();
    const casas = snap.docs.map(d => d.data())
      .filter(h => h.ativo !== false && h.nome)
      .map(h => ({ nome: h.nome, endereco: h.endereco || '' }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
    const rotulo = h => h.nome + (h.endereco ? ' — ' + h.endereco : '');

    const dl = document.getElementById('frt-n-casas-list');
    if (dl) dl.innerHTML = casas.map(h => `<option value="${frtEsc(rotulo(h))}">`).join('');

    const sel = document.getElementById('frt-n-parada-casa');
    if (sel) sel.innerHTML = '<option value="">Adicionar casa como parada…</option>' +
      casas.map(h => `<option value="${frtEsc(rotulo(h))}">${frtEsc(h.nome)}</option>`).join('');
  } catch (e) { console.error('popularCasasFrete', e); }
}

function frtAdicionarParada() {
  const sel = document.getElementById('frt-n-parada-casa');
  const val = sel?.value;
  if (!val) return;
  const ta = document.getElementById('frt-n-paradas');
  if (!ta) return;
  const linhas = ta.value.split('\n').map(s => s.trim()).filter(Boolean);
  if (!linhas.includes(val)) linhas.push(val);
  ta.value = linhas.join('\n');
  sel.value = '';
}
window.frtAdicionarParada = frtAdicionarParada;

async function popularSelectFreteiros(selId) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  try {
    const snap = await db.collection('suppliers').orderBy('nome').get();
    const fret = snap.docs.map(x => ({ id: x.id, ...x.data() })).filter(s => Array.isArray(s.tipos) && s.tipos.includes('frete'));
    sel.innerHTML = '<option value="">Selecione…</option>' +
      fret.map(s => `<option value="${s.id}" data-nome="${frtEsc(s.nome)}">${frtEsc(s.nome)}</option>`).join('');
  } catch (e) { console.error('popularSelectFreteiros', e); }
}

async function salvarNovoFrete() {
  const selF = document.getElementById('frt-n-freteiro');
  const freteiroId = selF.value;
  const freteiroNome = selF.selectedOptions[0]?.dataset.nome || '';
  const data = document.getElementById('frt-n-data').value;
  const previsaoEntrega = document.getElementById('frt-n-previsao').value || null;
  const origem = document.getElementById('frt-n-origem').value.trim();
  const destino = document.getElementById('frt-n-destino').value.trim();
  const valorRaw = document.getElementById('frt-n-valor').value;
  const valor = valorRaw ? Number(valorRaw) : 0;
  if (!data) return showToast('⚠️ Informe a data.');
  if (!origem || !destino) return showToast('⚠️ Informe origem e destino.');
  if (valorRaw && !(valor > 0)) return showToast('⚠️ Valor inválido.');
  // Freteiro é opcional: sem ele, o frete nasce como rota planejada
  // ("Solicitado") — dá pra atribuir freteiro (e valor) depois, na tela do
  // frete. Com freteiro, já nasce liberado — a menos que tenha transferência
  // de estoque vinculada, aí precisa de conferência de carga antes (mesma
  // regra de frtAtribuirFreteiro, pra não pular a checagem física da carga).

  const paradas = document.getElementById('frt-n-paradas').value.split('\n').map(s => s.trim()).filter(Boolean);
  const ymd = data.replace(/-/g, '');
  // código sequencial do dia: LF-AAAAMMDD-NNN
  let seq = 1;
  try {
    if (!_fretesCache.length) {
      const snap = await db.collection('fretes').get();
      _fretesCache = snap.docs.map(x => ({ id: x.id, ...x.data() }));
    }
    seq = _fretesCache.filter(f => (f.dateStr || '') === ymd).length + 1;
  } catch (e) { /* usa 1 */ }
  const code = `LF-${ymd}-${String(seq).padStart(3, '0')}`;

  const transfChecks = document.querySelectorAll('#frt-n-transf-lista input[type=checkbox]:checked');
  const transferenciasIds = Array.from(transfChecks).map(c => c.value);
  const temFreteiro = !!freteiroId;
  const temTransf = transferenciasIds.length > 0;
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;

  let status, etapaStatus, histAcao;
  if (!temFreteiro) {
    status = 'solicitado'; etapaStatus = 'rota_criada';
    histAcao = 'Rota criada e solicitada';
  } else if (temTransf) {
    status = 'aguardando_conferencia'; etapaStatus = 'aguardando_conferencia';
    histAcao = `Frete criado com freteiro ${freteiroNome} — aguardando conferência de carga`;
  } else {
    status = 'transporte'; etapaStatus = 'transporte';
    histAcao = 'Frete criado — liberado para transporte';
  }

  const btn = document.getElementById('frt-n-salvar');
  if (btn) { btn.disabled = true; btn.textContent = 'Salvando…'; }
  try {
    const novoFrete = await db.collection('fretes').add({
      code, data, dateStr: ymd, previsaoEntrega,
      freteiroId, freteiroNome,
      origem, destino, paradas,
      motivo: document.getElementById('frt-n-motivo').value.trim() || null,
      valor, valorPago: 0,
      status, statusPag: 'pendente', etapaStatus,
      formaPag: document.getElementById('frt-n-forma').value,
      transferenciasIds: transferenciasIds.length ? transferenciasIds : [],
      obs: document.getElementById('frt-n-obs').value.trim() || null,
      importado: false,
      createdBy: nome,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      historico: [{ acao: histAcao, etapa: etapaStatus, por: nome, data: new Date().toISOString() }],
    });
    // Vincula as transferências à rota (não mexe em "status" delas: já
    // reflete que o estoque foi movimentado na confirmação; freteCode só
    // rastreia qual rota está carregando cada uma).
    for (const tid of transferenciasIds) {
      await db.collection('transferencias').doc(tid).update({ freteCode: code });
    }
    // Lança sozinho no financeiro se já nasceu com valor (freteiro às vezes só
    // informa depois — nesse caso frtSalvarValor cuida do lançamento).
    if (valor > 0 && typeof _syncFinanceiroLancar === 'function') {
      _syncFinanceiroLancar({
        pedidoRef: code, pedidoId: novoFrete.id,
        fornecedor: freteiroNome, fornecedorId: freteiroId,
        classificacao: 'Frete', destinatario: destino,
        valor, pago: '', modulo: 'frete', dataRef: new Date(data + 'T00:00:00').getTime(),
      }).catch(e => console.warn('sync financeiro (frete novo):', e));
    }
    showToast(temFreteiro
      ? `✅ Frete ${code} criado.`
      : `✅ Rota ${code} salva! Atribua um freteiro depois na tela do frete.`);
    // limpa
    ['frt-n-origem', 'frt-n-destino', 'frt-n-paradas', 'frt-n-motivo', 'frt-n-valor', 'frt-n-obs', 'frt-n-previsao'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    _fretesCache = []; // força recarga
    goPage('frt-lista');
  } catch (e) {
    console.error(e); showToast('❌ Erro ao salvar: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Salvar frete'; }
  }
}
window.salvarNovoFrete = salvarNovoFrete;

// Freteiros: a tela dedicada foi removida — freteiros agora são cadastrados
// e editados no módulo Fornecedores (marcando o tipo "🚚 Fretes"). A lista
// usada ao atribuir freteiro a um frete continua em popularSelectFreteiros(),
// que lê suppliers com tipos incluindo 'frete' — sem mudança nenhuma aí.

// ── Metas do frete ──
async function loadFrtMetas() {
  const tb = document.getElementById('frt-metas-tbody');
  if (tb) tb.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--text-muted);">Carregando…</td></tr>';
  try {
    const snap = await db.collection('fretes_metas').get();
    const metas = snap.docs.map(x => ({ id: x.id, ...x.data() })).sort((a, b) => String(b.mes || '').localeCompare(String(a.mes || '')));
    if (!tb) return;
    tb.innerHTML = metas.length
      ? metas.map(m => `<tr><td>${frtEsc(m.mes || '—')}</td><td style="text-align:right;">${frtBRL(m.semanal)}</td><td style="text-align:right;">${frtBRL(m.mensal)}</td><td style="text-align:right;">${frtBRL(m.anual)}</td></tr>`).join('')
      : '<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--text-muted);">Nenhuma meta cadastrada.</td></tr>';
  } catch (e) {
    console.error('loadFrtMetas', e);
    if (tb) tb.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--danger,#dc2626);">Erro: ${frtEsc(e.message)}</td></tr>`;
  }
}
window.loadFrtMetas = loadFrtMetas;

async function salvarFrtMeta() {
  const mes = document.getElementById('frt-m-mes').value;
  if (!mes) return showToast('⚠️ Informe o mês.');
  try {
    await db.collection('fretes_metas').add({
      mes,
      semanal: Number(document.getElementById('frt-m-semanal').value) || 0,
      mensal: Number(document.getElementById('frt-m-mensal').value) || 0,
      anual: Number(document.getElementById('frt-m-anual').value) || 0,
      criadoPor: (typeof currentUserData !== 'undefined' && currentUserData?.name) || null,
      criadoEm: firebase.firestore.FieldValue.serverTimestamp(),
    });
    showToast('✅ Meta salva.');
    ['frt-m-semanal', 'frt-m-mensal', 'frt-m-anual'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    loadFrtMetas();
  } catch (e) { console.error(e); showToast('❌ Erro ao salvar: ' + e.message); }
}
window.salvarFrtMeta = salvarFrtMeta;

/* ══════════════════════════════════════════════════════════════════════
   MÓDULO PASSAGENS (enxuto) — lista das solicitações (passagens_solicitacoes),
   somente leitura + detalhe. O financeiro já está consolidado no Suprimentos.
   ══════════════════════════════════════════════════════════════════════ */

let _pasCache = [];

const _PAS_STATUS = {
  nova: ['🆕 Nova', 'var(--text-muted)'],
  em_analise: ['🔎 Em análise', 'var(--lumen)'],
  'Em Análise': ['🔎 Em análise', 'var(--lumen)'],
  aprovada: ['✅ Aprovada', 'var(--ok,#16a34a)'],
  comprada: ['🎫 Comprada', 'var(--ok,#16a34a)'],
  reprovada: ['⛔ Reprovada', 'var(--danger,#dc2626)'],
  cancelada: ['✖ Cancelada', 'var(--text-muted)'],
};
function pasBadge(s) {
  const [txt, cor] = _PAS_STATUS[s] || [s || '—', 'var(--text-muted)'];
  return `<span style="font-weight:600;color:${cor};">${txt}</span>`;
}

async function loadPasSolic() {
  const tb = document.getElementById('pas-tbody');
  if (tb) tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">Carregando…</td></tr>';
  try {
    const snap = await db.collection('passagens_solicitacoes').get();
    _pasCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    _pasCache.sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
    const status = [...new Set(_pasCache.map(s => s.status).filter(Boolean))];
    const sel = document.getElementById('pas-f-status');
    if (sel) sel.innerHTML = '<option value="">Todos</option>' + status.map(s => `<option value="${frtEsc(s)}">${frtEsc(s)}</option>`).join('');
    renderPasSolic();
  } catch (e) {
    console.error('loadPasSolic', e);
    if (tb) tb.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--danger,#dc2626);">Erro ao carregar: ${frtEsc(e.message)}</td></tr>`;
  }
}
window.loadPasSolic = loadPasSolic;

let pasSolicPage = 1;
// Lista já filtrada (busca + status) e ordenada como está na tela — usada pela tabela e pelo PDF.
function _pasListaFiltrada() {
  const busca = (document.getElementById('pas-f-busca')?.value || '').toLowerCase().trim();
  const fst = document.getElementById('pas-f-status')?.value || '';
  const sort = document.getElementById('pas-sort')?.value || 'data-desc';
  let lista = _pasCache.filter(s => {
    if (fst && (s.status || '') !== fst) return false;
    if (busca) {
      const alvo = `${s.codigo || ''} ${s.passageiro || ''} ${s.solicitante || ''} ${s.origem || ''} ${s.destino || ''}`.toLowerCase();
      if (!alvo.includes(busca)) return false;
    }
    return true;
  });
  lista = lista.slice().sort((a, b) => {
    if (sort === 'data-asc') return String(a.criadoEm||'').localeCompare(String(b.criadoEm||''));
    if (sort === 'alpha')    return String(a.passageiro||'').localeCompare(String(b.passageiro||''), 'pt-BR');
    return String(b.criadoEm||'').localeCompare(String(a.criadoEm||'')); // data-desc default
  });
  return lista;
}

function renderPasSolic() {
  const lista = _pasListaFiltrada();
  const tb = document.getElementById('pas-tbody');
  if (!tb) return;
  if (!lista.length) {
    tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">Nenhuma solicitação encontrada.</td></tr>';
    return;
  }
  const pagObjPas = paginar(lista, pasSolicPage);
  tb.innerHTML = pagObjPas.itens.map(s => `
    <tr>
      <td>${frtEsc(s.codigo || '—')}</td>
      <td>${frtDataBR(s.criadoEm)}</td>
      <td>${frtEsc(s.tipo || '—')}</td>
      <td>${frtEsc(s.passageiro || '—')}</td>
      <td style="max-width:260px;">${frtEsc(s.origem || '—')} <span style="color:var(--text-muted);">→</span> ${frtEsc(s.destino || '—')}</td>
      <td>${pasBadge(s.status)}</td>
      <td style="text-align:right;"><button class="btn btn-outline btn-sm" onclick="abrirPasDetalhe('${s.id}')">Ver</button></td>
    </tr>`).join('') + `<tr><td colspan="7" style="padding:0;">${paginacaoHTML(pagObjPas, 'pasSolicGoToPage')}</td></tr>`;
}
window.renderPasSolic = renderPasSolic;
function pasSolicGoToPage(p) { pasSolicPage = p; renderPasSolic(); }
window.pasSolicGoToPage = pasSolicGoToPage;

// PDF da lista filtrada (ex.: só as pendentes): data da solicitação, meio de transporte,
// passageiro, trajeto, data de partida, motivo, quem solicitou e menor orçamento/empresa.
function pasExportarPDF() {
  const lista = _pasListaFiltrada();
  if (!lista.length) return showToast('⚠️ Nenhuma solicitação na lista para exportar.');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const fst = document.getElementById('pas-f-status')?.value || '';
  const rotuloStatus = fst ? (document.getElementById('pas-f-status').selectedOptions[0]?.text || fst) : 'Todos os status';
  const meio = t => ({ aviao: 'Avião', onibus: 'Ônibus' }[String(t || '').toLowerCase()] || (t || '—'));
  const menorOrc = s => {
    const o = pasOrcamentosDe(s).filter(x => Number(x.valor) > 0).sort((a, b) => Number(a.valor) - Number(b.valor))[0];
    return o ? `${frtBRL(o.valor)} — ${o.fornecedorNome || o.fornecedor || o.empresa || '—'}` : '—';
  };
  doc.setFillColor(0, 56, 117); doc.rect(0, 0, 297, 20, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  doc.text('Obra Lumen — Solicitações de Passagens', 14, 9);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text(`${rotuloStatus} · ${lista.length} solicitação(ões) · gerado em ${new Date().toLocaleString('pt-BR')}`, 14, 15.5);
  doc.autoTable({
    startY: 25,
    head: [['Nº', 'Data solic.', 'Meio', 'Passageiro', 'Passagem de ida', 'Partida', 'Motivo', 'Quem solicitou', 'Menor orçamento / empresa']],
    body: lista.map((s, i) => [
      i + 1, frtDataBR(s.criadoEm), meio(s.tipo), s.passageiro || '—',
      `${s.origem || '—'} → ${s.destino || '—'}`, frtDataBR(s.saida), s.motivo || '—', s.pessoaSolicitou || s.solicitante || '—', menorOrc(s),
    ]),
    styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [0, 56, 117], textColor: 255 },
    alternateRowStyles: { fillColor: [244, 246, 250] },
    columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 1: { cellWidth: 22 }, 2: { cellWidth: 18 }, 5: { cellWidth: 22 }, 8: { cellWidth: 50 } },
    margin: { left: 10, right: 10 },
  });
  doc.save(`passagens-${(fst || 'todas')}-${new Date().toISOString().slice(0, 10)}.pdf`);
}
window.pasExportarPDF = pasExportarPDF;

let _pasDetId = null;   // solicitação aberta no detalhe
let _pasOrcSel = -1;    // índice da cotação selecionada

function pasOrcamentosDe(s) {
  return Array.isArray(s.orcamentos) ? s.orcamentos.filter(o => o && Object.keys(o).length) : [];
}

function abrirPasDetalhe(id) {
  const s = _pasCache.find(x => x.id === id);
  if (!s) return;
  _pasDetId = id;
  goPage('pas-detalhe');
  const hist = Array.isArray(s.historico) ? s.historico : [];
  const orcs = pasOrcamentosDe(s);
  _pasOrcSel = orcs.findIndex(o => o.selecionada);
  const vf = s.valorFinal && (s.valorFinal.valor ?? s.valorFinal);
  const podeEditar = ['pendente', 'em_analise', 'Em Análise'].includes(s.status);
  const linha = (rot, val) => `<div style="min-width:0;overflow-wrap:break-word;"><span style="color:var(--text-muted);font-size:13px;">${rot}</span><br>${val}</div>`;
  document.getElementById('pas-det-titulo').textContent = `Solicitação ${s.codigo || ''}`.trim();

  // Lista de cotações (com seleção quando editável)
  const orcHtml = orcs.length ? orcs.map((o, i) => {
    const nome = o.fornecedorNome || o.fornecedor || o.empresa || '—';
    const radio = podeEditar
      ? `<input type="radio" name="pas-orc-sel" value="${i}" ${o.selecionada ? 'checked' : ''} onclick="_pasOrcSel=${i}" style="cursor:pointer;">`
      : (o.selecionada ? '✅' : '');
    return `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);">
      ${radio}<div style="flex:1;">${frtEsc(nome)} — <b>${frtBRL(o.valor)}</b>${o.obs ? ` <span style="color:var(--text-muted);font-size:12px;">(${frtEsc(o.obs)})</span>` : ''}</div>
      ${podeEditar ? `<button class="btn btn-outline btn-sm" onclick="pasExcluirOrcamento(${i})" title="Excluir">✕</button>` : ''}
    </div>`;
  }).join('') : '<div style="color:var(--text-muted);font-size:13px;">Nenhuma cotação ainda.</div>';

  const formAdd = podeEditar ? `
    <div style="border-top:1px dashed var(--border);margin-top:8px;padding-top:8px;">
      <div style="font-weight:600;font-size:13px;margin-bottom:6px;">Adicionar cotação (${orcs.length} cadastrada${orcs.length === 1 ? '' : 's'})</div>
      <div style="display:grid;grid-template-columns:1fr 110px auto;gap:8px;align-items:end;">
        <div><label class="form-label">Fornecedor</label><select class="form-select" id="pas-orc-forn"><option value="">Selecione…</option></select></div>
        <div><label class="form-label">Valor</label><input class="form-input" id="pas-orc-valor" type="number" step="0.01" min="0"></div>
        <div><button class="btn btn-primary btn-sm" onclick="pasAddOrcamento()">+ Add</button></div>
      </div>
      <input class="form-input" id="pas-orc-obs" placeholder="Observação (opcional)" style="margin-top:6px;">
    </div>` : '';

  // Botões de ação por status
  const acoes = [];
  if (['pendente', 'em_analise', 'Em Análise'].includes(s.status)) {
    acoes.push(`<button class="btn btn-primary btn-sm" onclick="pasAprovarOrcamento()">✅ Aprovar selecionada</button>`);
    acoes.push(`<button class="btn btn-outline btn-sm" onclick="pasReprovar()">⛔ Reprovar</button>`);
  }
  if (s.status === 'aprovada') {
    acoes.push(`<button class="btn btn-primary btn-sm" onclick="pasMarcarComprada()">🎫 Marcar comprada</button>`);
    acoes.push(`<button class="btn btn-outline btn-sm" onclick="pasReprovar()">⛔ Reprovar</button>`);
  }

  document.getElementById('pas-det-body').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
      ${linha('Solicitante', frtEsc(s.solicitante || '—'))}
      ${linha('Pessoa que solicitou', frtEsc(s.pessoaSolicitou || '—'))}
      ${linha('Passageiro', frtEsc(s.passageiro || '—'))}
      ${linha('CPF', frtEsc(s.cpf || '—'))}
      ${linha('RG', frtEsc(s.rg || '—'))}
      ${linha('Data de nascimento', frtDataBR(s.dataNascimento))}
      ${linha('Tipo', frtEsc(s.tipo || '—'))}
      ${linha('Status', pasBadge(s.status))}
      ${linha('Saída', frtEsc(s.saida || '—'))}
      ${linha('Retorno', frtEsc(s.retorno) || '—')}
    </div>
    ${linha('Trajeto', `${frtEsc(s.origem || '—')} → ${frtEsc(s.destino || '—')}`)}
    ${s.motivo ? linha('Motivo', frtEsc(s.motivo)) : ''}
    ${s.obs ? linha('Observações', frtEsc(s.obs)) : ''}
    ${vf != null ? linha('Valor final', frtBRL(vf)) : ''}
    ${s.numBilhete ? linha('Bilhete', frtEsc(typeof s.numBilhete === 'object' ? (s.numBilhete.num || JSON.stringify(s.numBilhete)) : s.numBilhete)) : ''}
    ${s.motivoReprovacao ? linha('Motivo da reprovação', frtEsc(s.motivoReprovacao)) : ''}
    <div>
      <span style="color:var(--text-muted);font-size:13px;">Cotações</span>
      <div style="margin-top:4px;">${orcHtml}</div>
      ${formAdd}
    </div>
    ${hist.length ? linha('Histórico', hist.map(h => `• ${frtEsc(h.acao || h.texto || '')}${h.usuario ? ' — ' + frtEsc(h.usuario) : ''}`).join('<br>')) : ''}
    ${acoes.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;border-top:1px solid var(--border);padding-top:10px;">${acoes.join('')}</div>` : ''}
  `;
  if (podeEditar) pasPopularFornecedores('pas-orc-forn');
  pasRenderCalendarioComparacao(s);
}
window.abrirPasDetalhe = abrirPasDetalhe;

// Converte 'Cidade - UF' (formato usado pelo datalist de cidades do Brasil,
// js/cidades-brasil.js) no slug que o ClickBus usa nas URLs de rota
// (ex.: 'Fortaleza - CE' -> 'fortaleza-ce'). Retorna null se não bater
// no padrão (ex.: destino internacional digitado livre) -- nesse caso cai
// no fallback de busca do Google.
// IMPORTANTE: o slug NÃO leva sufixo '-todos' (isso é só a página genérica
// de destinos, sem comparação nenhuma) -- confirmado testando o formulário
// de busca real do site e capturando o link que ele gera: .../onibus/
// fortaleza-ce/salvador-ba?departureDate=2026-09-03. Sem o departureDate,
// a URL redireciona pra página genérica (a versão anterior deste código
// tinha esse bug -- só validei com HTTP 200 na época, sem checar que a
// página de fato mostrava a comparação, ver PR #51 vs este fix).
function pasSlugCidadeUF(nome) {
  const m = String(nome || '').trim().match(/^(.+?)\s*-\s*([A-Za-z]{2})$/);
  if (!m) return null;
  const SEM_ACENTO = new RegExp('[̀-ͯ]', 'g'); // marcas diacríticas pós-normalize('NFD')
  const cidade = m[1]
    .normalize('NFD').replace(SEM_ACENTO, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!cidade) return null;
  return `${cidade}-${m[2].toLowerCase()}`;
}

// Calendário "saída até +5 dias": pra cada dia, um botão que abre a busca
// real numa aba nova -- sem tentar extrair preço automaticamente (não existe
// API gratuita confiável de preço de passagem, nem ônibus nem avião; ver
// conversa com o usuário). Ônibus vai direto pro comparador de rota do
// ClickBus JÁ com a data (várias viações, preço e horário, sem anúncio no
// meio); se a cidade não estiver no formato 'Cidade - UF' (ex. destino
// internacional), cai no fallback de busca do Google. Avião usa o Google
// Flights, que aceita a rota em linguagem natural na própria URL.
function pasBuscaUrl(tipo, origem, destino, data) {
  const dataISO = data.toISOString().slice(0, 10);
  if (tipo === 'aviao') {
    const q = `Flights from ${origem} to ${destino} on ${dataISO}`;
    return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`;
  }
  const origemSlug = pasSlugCidadeUF(origem);
  const destinoSlug = pasSlugCidadeUF(destino);
  if (origemSlug && destinoSlug) {
    return `https://www.clickbus.com.br/onibus/${origemSlug}/${destinoSlug}?departureDate=${dataISO}`;
  }
  const dataBR = data.toLocaleDateString('pt-BR');
  const q = `passagem de ônibus ${origem} para ${destino} dia ${dataBR}`;
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

let _pasCalDias = []; // [{dataISO, tipo, origem, destino}] -- a última leva renderizada, usada por pasBuscarPrecos()

function pasRenderCalendarioComparacao(s) {
  const card = document.getElementById('pas-det-calendario-card');
  const cont = document.getElementById('pas-det-calendario');
  const btnBuscar = document.getElementById('pas-det-buscar-precos-btn');
  if (!card || !cont) return;

  // s.saida vem como 'YYYY-MM-DD': soma 'T00:00:00' pra virar meia-noite LOCAL
  // (sem isso, new Date('YYYY-MM-DD') é meia-noite UTC, que em fuso BR cai no
  // dia anterior — mesma armadilha já resolvida em outros lugares do app).
  const saida = s.saida ? pasParaData(String(s.saida).slice(0, 10) + 'T00:00:00') : null;
  if (!saida || !s.origem || !s.destino) { card.style.display = 'none'; return; }
  card.style.display = '';
  // Busca automática de preço só existe pra ônibus (ClickBus) -- avião
  // (Google Flights) não tem como ser lido de forma confiável hoje.
  if (btnBuscar) btnBuscar.style.display = s.tipo === 'aviao' ? 'none' : '';

  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const dias = [];
  for (let i = 0; i <= 5; i++) {
    const d = new Date(saida); d.setDate(d.getDate() + i);
    dias.push(d);
  }
  _pasCalDias = dias.map(d => ({ dataISO: d.toISOString().slice(0, 10), tipo: s.tipo, origem: s.origem, destino: s.destino }));

  cont.innerHTML = dias.map((d, i) => {
    const url = pasBuscaUrl(s.tipo, s.origem, s.destino, d);
    const ehDataSolicitada = i === 0;
    const passado = d < hoje;
    return `
      <div style="position:relative;">
        <a href="${url}" target="_blank" rel="noopener" style="text-decoration:none;">
          <div style="border:1.5px solid ${ehDataSolicitada ? 'var(--lumen)' : 'var(--border)'};border-radius:10px;padding:12px;text-align:center;transition:.15s;${passado ? 'opacity:.55;' : ''}"
               onmouseover="this.style.borderColor='var(--lumen)'" onmouseout="this.style.borderColor='${ehDataSolicitada ? 'var(--lumen)' : 'var(--border)'}'">
            <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.5px;">${ehDataSolicitada ? 'Data pedida' : `+${i} dia${i > 1 ? 's' : ''}`}</div>
            <div style="font-size:15px;font-weight:700;color:var(--text);margin:4px 0;">${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</div>
            <div style="font-size:11px;color:var(--text-muted);">${d.toLocaleDateString('pt-BR', { weekday: 'short' })}</div>
            <div style="margin-top:8px;font-size:12px;color:var(--lumen);font-weight:600;">🔍 Ver preços</div>
            <div id="pas-cal-preco-${i}" style="margin-top:6px;font-size:13px;min-height:18px;"></div>
          </div>
        </a>
      </div>`;
  }).join('');
}

// Chamado pelo botão "Buscar orçamentos": pede pro servidor (Puppeteer) ler
// o preço mais barato de cada um dos 6 dias no ClickBus e mostra embaixo do
// card correspondente. Ver api/passagens-precos.js pra detalhes/limitações.
async function pasBuscarPrecos() {
  const btn = document.getElementById('pas-det-buscar-precos-btn');
  if (!_pasCalDias.length || !_pasCalDias[0].origem) return;
  const { tipo, origem, destino } = _pasCalDias[0];
  if (tipo === 'aviao') return;

  const origemSlug = pasSlugCidadeUF(origem);
  const destinoSlug = pasSlugCidadeUF(destino);
  if (!origemSlug || !destinoSlug) {
    showToast('⚠️ Não foi possível identificar cidade/UF pra buscar automaticamente.');
    return;
  }

  // Isso demora de verdade (~1-2min, o ClickBus é lento) -- sem um contador
  // visível o botão parado parecia travado e o usuário desistia achando que
  // tinha quebrado. Mostra segundos passados pra deixar claro que está
  // progredindo de verdade.
  const t0 = Date.now();
  let intervalo = null;
  const atualizaContador = () => {
    if (btn) btn.textContent = `⏳ Buscando… (${Math.floor((Date.now() - t0) / 1000)}s, pode levar até 2 min)`;
  };
  if (btn) { btn.disabled = true; atualizaContador(); intervalo = setInterval(atualizaContador, 1000); }
  _pasCalDias.forEach((_, i) => {
    const el = document.getElementById(`pas-cal-preco-${i}`);
    if (el) el.innerHTML = `<span style="color:var(--text-muted);">buscando…</span>`;
  });

  try {
    const resp = await fetch('/api/passagens-precos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origemSlug, destinoSlug, datas: _pasCalDias.map(d => d.dataISO) }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Erro na busca');

    const precos = (data.resultados || []).filter(r => r.disponivel).map(r => r.precoMin);
    const menorGeral = precos.length ? Math.min(...precos) : null;

    (data.resultados || []).forEach((r, i) => {
      const el = document.getElementById(`pas-cal-preco-${i}`);
      if (!el) return;
      if (!r.disponivel) {
        el.innerHTML = `<span style="color:var(--text-muted);font-size:11px;">sem preço agora</span>`;
        return;
      }
      const ehMaisBarato = r.precoMin === menorGeral;
      el.innerHTML = `<span style="font-weight:700;color:${ehMaisBarato ? 'var(--ok,#16a34a)' : 'var(--text)'};">${frtBRL(r.precoMin)}</span>${ehMaisBarato ? ' 🏆' : ''}`;
    });
    showToast('✅ Orçamentos atualizados!');
  } catch (e) {
    console.error('pasBuscarPrecos', e);
    showToast('❌ Erro ao buscar orçamentos: ' + e.message);
    _pasCalDias.forEach((_, i) => {
      const el = document.getElementById(`pas-cal-preco-${i}`);
      if (el) el.innerHTML = '';
    });
  } finally {
    if (intervalo) clearInterval(intervalo);
    if (btn) { btn.disabled = false; btn.textContent = '🔎 Buscar orçamentos'; }
  }
}
window.pasBuscarPrecos = pasBuscarPrecos;

async function pasPopularFornecedores(selId) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  try {
    const snap = await db.collection('suppliers').orderBy('nome').get();
    const todos = snap.docs.map(x => ({ id: x.id, ...x.data() }));
    let forn = todos.filter(f => Array.isArray(f.tipos) && f.tipos.includes('passagens'));
    if (!forn.length) forn = todos;   // fallback: todos os fornecedores
    sel.innerHTML = '<option value="">Selecione…</option>' +
      forn.map(f => `<option value="${f.id}" data-nome="${frtEsc(f.nome)}">${frtEsc(f.nome)}</option>`).join('');
  } catch (e) { console.error('pasPopularFornecedores', e); }
}

// Atualiza a solicitação + registra no histórico + re-renderiza
async function pasAtualizar(id, patch, histAcao) {
  const s = _pasCache.find(x => x.id === id);
  if (!s) return;
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  try {
    const hist = { acao: histAcao, usuario: nome, ts: new Date().toISOString() };
    await db.collection('passagens_solicitacoes').doc(id).update({
      ...patch,
      historico: firebase.firestore.FieldValue.arrayUnion(hist),
    });
    Object.assign(s, patch);
    s.historico = [...(Array.isArray(s.historico) ? s.historico : []), hist];
    // Lança sozinho no financeiro assim que a passagem é marcada como
    // comprada — sem isso o Saldo Devedor só cresceria via botão "Sincronizar".
    if (patch.status === 'comprada' && Number(s.valorFinal) > 0 && typeof _syncFinanceiroLancar === 'function') {
      _syncFinanceiroLancar({
        pedidoRef: s.codigo, pedidoId: id,
        fornecedor: s.fornecedor?.nome || '', fornecedorId: s.fornecedor?.id || '',
        classificacao: 'Passagem', destinatario: s.passageiro || '',
        valor: Number(s.valorFinal), pago: '', modulo: 'passagens', dataRef: Date.now(),
        vencimentoStr: (() => {   // fornecedor com prazo "por período da compra" (ex.: Skyline)
          const f = (typeof suppliersCache !== 'undefined' ? suppliersCache : []).find(x => x.id === s.fornecedor?.id)
            || (typeof suppliersCache !== 'undefined' ? suppliersCache : []).find(x => (x.nome || '').trim().toLowerCase() === String(s.fornecedor?.nome || '').trim().toLowerCase());
          return f && f.prazo === 'periodo' && typeof vencimentoPorRegra === 'function'
            ? vencimentoPorRegra(s.dataCompra || new Date().toISOString().slice(0, 10), f.prazoRegra) : '';
        })(),
      }).catch(e => console.warn('sync financeiro (passagem):', e));
    }
    showToast('✅ ' + histAcao);
    abrirPasDetalhe(id);
    renderPasSolic();
  } catch (e) { console.error(e); showToast('❌ Erro: ' + e.message); }
}

async function pasAddOrcamento() {
  const s = _pasCache.find(x => x.id === _pasDetId);
  if (!s) return;
  const selF = document.getElementById('pas-orc-forn');
  const fornId = selF.value;
  const fornNome = selF.selectedOptions[0]?.dataset.nome || '';
  const valor = Number(document.getElementById('pas-orc-valor').value);
  const obs = document.getElementById('pas-orc-obs').value.trim();
  if (!fornId) return showToast('⚠️ Selecione o fornecedor.');
  if (!(valor > 0)) return showToast('⚠️ Informe um valor válido.');
  const orcs = pasOrcamentosDe(s);
  orcs.push({ fornecedorId: fornId, fornecedorNome: fornNome, valor, obs, selecionada: false, manual: true });
  const patch = { orcamentos: orcs };
  if (s.status === 'pendente') patch.status = 'em_analise';
  await pasAtualizar(_pasDetId, patch, `Cotação adicionada: ${fornNome} ${frtBRL(valor)}`);
}
window.pasAddOrcamento = pasAddOrcamento;

async function pasExcluirOrcamento(idx) {
  const s = _pasCache.find(x => x.id === _pasDetId);
  if (!s) return;
  const orcs = pasOrcamentosDe(s);
  if (!orcs[idx]) return;
  if (!confirm('Excluir esta cotação?')) return;
  orcs.splice(idx, 1);
  await pasAtualizar(_pasDetId, { orcamentos: orcs }, 'Cotação removida');
}
window.pasExcluirOrcamento = pasExcluirOrcamento;

async function pasAprovarOrcamento() {
  const s = _pasCache.find(x => x.id === _pasDetId);
  if (!s) return;
  const orcs = pasOrcamentosDe(s);
  if (_pasOrcSel == null || _pasOrcSel < 0 || !orcs[_pasOrcSel]) return showToast('⚠️ Selecione uma cotação para aprovar.');
  orcs.forEach((o, i) => o.selecionada = (i === _pasOrcSel));
  const sel = orcs[_pasOrcSel];
  await pasAtualizar(_pasDetId, {
    orcamentos: orcs, status: 'aprovada',
    valorFinal: sel.valor, fornecedor: { id: sel.fornecedorId, nome: sel.fornecedorNome },
  }, `Cotação aprovada: ${sel.fornecedorNome} ${frtBRL(sel.valor)}`);
}
window.pasAprovarOrcamento = pasAprovarOrcamento;

async function pasReprovar() {
  const motivo = prompt('Motivo da reprovação:');
  if (motivo == null) return;
  await pasAtualizar(_pasDetId, { status: 'reprovada', motivoReprovacao: motivo.trim() }, 'Solicitação reprovada');
}
window.pasReprovar = pasReprovar;

async function pasMarcarComprada() {
  const s = _pasCache.find(x => x.id === _pasDetId);
  if (!s) return;
  const num = (prompt('Número do bilhete / localizador (opcional):') || '').trim();
  const orcs = pasOrcamentosDe(s);
  const sel = orcs.find(o => o.selecionada);
  const vf = (s.valorFinal != null) ? s.valorFinal : (sel ? sel.valor : null);
  await pasAtualizar(_pasDetId, {
    status: 'comprada',
    dataCompra: new Date().toISOString().slice(0, 10),
    numBilhete: num || null,
    valorFinal: vf,
  }, 'Passagem comprada' + (num ? ` — bilhete ${num}` : ''));
}
window.pasMarcarComprada = pasMarcarComprada;

/* ══════════════════════════════════════════════════════════════════════
   PAINÉIS / INDICADORES (Fretes e Passagens) — agregações client-side
   ══════════════════════════════════════════════════════════════════════ */
function _erpStat(label, val, sub, cls) {
  return `<div class="stat-card${cls ? ' ' + cls : ''}"><div class="stat-label">${label}</div><div class="stat-value">${val}</div>${sub ? `<div class="stat-sub">${sub}</div>` : ''}</div>`;
}
function _erpBarras(pares, fmt) {
  fmt = fmt || (x => x);
  const max = Math.max(1, ...pares.map(p => Number(p[1]) || 0));
  return pares.map(([lab, val]) => `
    <div style="margin-bottom:8px;">
      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:2px;gap:8px;"><span>${frtEsc(lab)}</span><b>${fmt(val)}</b></div>
      <div style="height:8px;background:var(--border);border-radius:4px;overflow:hidden;"><div style="height:100%;width:${((Number(val) || 0) / max * 100).toFixed(1)}%;background:var(--lumen);"></div></div>
    </div>`).join('');
}
const _erpGrid = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px;';
// compras_financeiro.pago vem com convenções diferentes por módulo (Suprimentos
// grava 'Sim'/'Não', Passagens grava 'Pago'/'Pendente') — normaliza aqui.
const _erpPago = (v) => v === 'Sim' || v === 'Pago';

// ── Painel do Frete (indicadores) ───────────────────────────────────────────────────────────
// Visão por período (este mês / 3 meses / ano / tudo) com comparação com o período anterior,
// meta do mês (Metas do Frete), gasto dos últimos 12 meses, ranking único de freteiros, rotas,
// motivos, cumprimento de carga e uma faixa "Atenção" com o que precisa de ação.
// Fretes cancelados não entram em nenhum número. Imprimir/PDF: botão do topo (window.print).
let _frtIndPer = 'mes';
const _FRT_MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const _frtP2 = n => String(n).padStart(2, '0');
const _frtYmd = d => `${d.getFullYear()}-${_frtP2(d.getMonth() + 1)}-${_frtP2(d.getDate())}`;
const _frtYm = (a, m) => { const d = new Date(a, m, 1); return `${d.getFullYear()}-${_frtP2(d.getMonth() + 1)}`; };
const _frtMesRot = ym => { const [a, m] = ym.split('-'); return `${_FRT_MESES[+m - 1]}/${a.slice(2)}`; };
const _frtPct = (v, t) => (t > 0 ? Math.round(v / t * 100) : null);
const _frtMil = n => { n = Number(n) || 0; return n >= 1000 ? (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : String(Math.round(n)); };

function _frtDia(f) { // 'YYYY-MM-DD' do frete (data do frete; sem ela, a de criação)
  let v = f.data || f.createdAt;
  if (!v) return '';
  if (v.toDate) { try { v = v.toDate(); } catch (e) { return ''; } }
  if (v instanceof Date) return isNaN(v) ? '' : _frtYmd(v);
  const m = String(v).match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : '';
}
// Entregue no prazo? (mesmo critério do KPI da Diretoria: data real de entrega no histórico × previsão)
function _frtNoPrazo(f) {
  if (f.status !== 'entregue' || !f.previsaoEntrega) return null;
  const hist = Array.isArray(f.historico) ? f.historico : [];
  const ent = hist.slice().reverse().find(h => h && h.status === 'entregue');
  const real = ent ? String(ent.data || '').slice(0, 10) : '';
  if (!real) return null;
  return real <= String(f.previsaoEntrega).slice(0, 10);
}
function _frtFaixas(p) {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth();
  if (p === 'mes') return { ini: _frtYm(y, m) + '-01', fim: _frtYm(y, m) + '-31', aIni: _frtYm(y, m - 1) + '-01', aFim: _frtYm(y, m - 1) + '-31', rotAnt: 'mês anterior', titulo: `${_frtMesRot(_frtYm(y, m))}` };
  if (p === '3m') return { ini: _frtYm(y, m - 2) + '-01', fim: _frtYm(y, m) + '-31', aIni: _frtYm(y, m - 5) + '-01', aFim: _frtYm(y, m - 3) + '-31', rotAnt: '3 meses anteriores', titulo: `${_frtMesRot(_frtYm(y, m - 2))} a ${_frtMesRot(_frtYm(y, m))}` };
  if (p === 'ano') return { ini: `${y}-01-01`, fim: `${y}-12-31`, aIni: `${y - 1}-01-01`, aFim: `${y - 1}-12-31`, rotAnt: 'ano anterior', titulo: String(y) };
  return { ini: '0000-01-01', fim: '9999-12-31', aIni: null, aFim: null, rotAnt: '', titulo: 'todo o histórico' };
}
function _frtResumo(list) {
  const r = { qtd: list.length, total: 0, aPagar: 0, aPagarQtd: 0, ok: 0, tot: 0 };
  list.forEach(f => {
    const v = Number(f.valor) || 0; r.total += v;
    if (frtFaltaPagar(f)) { const rest = Math.max(0, v - (Number(f.valorPago) || 0)); if (rest > 0) { r.aPagar += rest; r.aPagarQtd++; } }
    const np = _frtNoPrazo(f); if (np != null) { r.tot++; if (np) r.ok++; }
  });
  r.ticket = r.qtd ? r.total / r.qtd : 0;
  return r;
}
function _frtDelta(at, ant, subeRuim) {
  if (ant == null || !(ant > 0)) return '';
  const d = (at - ant) / ant * 100;
  if (Math.abs(d) < 0.5) return '<span class="frtp-delta">= igual</span>';
  const sobe = d > 0, cls = subeRuim == null ? '' : (sobe === subeRuim ? 'ruim' : 'bom');
  return `<span class="frtp-delta ${cls}">${sobe ? '▲' : '▼'} ${Math.abs(Math.round(d))}%</span>`;
}
const _frtCorPct = (v, ok = 90, medio = 70) => (v >= ok ? 'var(--ok)' : v >= medio ? 'var(--warn)' : 'var(--danger)');
function _frtKpi(rotulo, valor, sub) {
  return `<div class="frtp-kpi"><div class="l">${rotulo}</div><div class="v">${valor}</div><div class="s">${sub || '&nbsp;'}</div></div>`;
}
function _frtLista(pares, fmt, cor) { // [[rótulo, valor, sub?]] → barras horizontais
  if (!pares.length) return '<div class="frtp-vazio">Sem dados no período.</div>';
  const max = Math.max(1, ...pares.map(p => Number(p[1]) || 0));
  return pares.map(([lab, val, sub, c]) => `<div class="frtp-li">
    <div class="t"><span title="${frtEsc(lab)}">${frtEsc(lab)}${sub ? ` <small>${frtEsc(sub)}</small>` : ''}</span><b>${fmt(val)}</b></div>
    <div class="b"><div style="width:${((Number(val) || 0) / max * 100).toFixed(1)}%;background:${c || cor || 'var(--lumen)'};"></div></div></div>`).join('');
}
function frtIndPeriodo(p) { _frtIndPer = p; loadFrtIndicadores(); }
function frtIndAtualizar() { _fretesCache = []; loadFrtIndicadores(); }
function frtIndImprimir() {
  const escuro = document.body.classList.contains('dark-mode');
  document.body.classList.add('frt-imprimindo');
  if (escuro) document.body.classList.remove('dark-mode');
  const volta = () => { document.body.classList.remove('frt-imprimindo'); if (escuro) document.body.classList.add('dark-mode'); window.removeEventListener('afterprint', volta); };
  window.addEventListener('afterprint', volta);
  setTimeout(() => window.print(), 150);
}
Object.assign(window, { frtIndPeriodo, frtIndAtualizar, frtIndImprimir });

async function loadFrtIndicadores() {
  const cont = document.getElementById('frt-ind-conteudo');
  if (!cont) return;
  try {
    if (!_fretesCache.length) { const snap = await db.collection('fretes').get(); _fretesCache = snap.docs.map(d => ({ id: d.id, ...d.data() })); }
    let metas = [];
    try { const ms = await db.collection('fretes_metas').get(); metas = ms.docs.map(d => d.data()).filter(m => m.mes).sort((a, b) => String(a.mes).localeCompare(String(b.mes))); } catch (e) { console.warn('painel frete: sem metas', e); }
    // Meta mensal de um mês = a do próprio mês; sem ela, vale a última cadastrada antes (a meta segue valendo até mudar).
    const metaDe = ym => { let v = 0; metas.forEach(m => { if (String(m.mes) <= ym && Number(m.mensal) > 0) v = Number(m.mensal); }); return v; };

    const ativos = _fretesCache.filter(f => f.status !== 'cancelado');
    const hoje = _frtYmd(new Date());
    const fx = _frtFaixas(_frtIndPer);
    const noPer = (f, a, b) => { const d = _frtDia(f); return d && d >= a && d <= b; };
    const per = ativos.filter(f => noPer(f, fx.ini, fx.fim));
    const ant = fx.aIni ? ativos.filter(f => noPer(f, fx.aIni, fx.aFim)) : null;
    const R = _frtResumo(per), A = ant ? _frtResumo(ant) : null;
    const n = new Date(), y = n.getFullYear(), m = n.getMonth(), mesAtual = _frtYm(y, m);

    // ── Meta do mês corrente ──
    const gastoMes = ativos.filter(f => _frtDia(f).slice(0, 7) === mesAtual).reduce((s, f) => s + (Number(f.valor) || 0), 0);
    const metaMes = metaDe(mesAtual), pctMeta = _frtPct(gastoMes, metaMes);
    const corMeta = pctMeta == null ? 'var(--lumen)' : pctMeta > 100 ? 'var(--danger)' : pctMeta >= 80 ? 'var(--warn)' : 'var(--ok)';
    const kMeta = metaMes > 0
      ? `<div class="frtp-kpi"><div class="l">🎯 Meta de ${_frtMesRot(mesAtual)}</div><div class="v" style="color:${corMeta};">${pctMeta}%</div>
          <div class="frtp-prog"><div style="width:${Math.min(100, pctMeta)}%;background:${corMeta};"></div></div>
          <div class="s">${frtBRL(gastoMes)} de ${frtBRL(metaMes)}${gastoMes <= metaMes ? ` · restam ${frtBRL(metaMes - gastoMes)}` : ` · estourou ${frtBRL(gastoMes - metaMes)}`}</div></div>`
      : _frtKpi('🎯 Meta do mês', '—', 'Sem meta cadastrada (Metas do Frete)');
    const pPrazo = _frtPct(R.ok, R.tot), pPrazoAnt = A ? _frtPct(A.ok, A.tot) : null;

    const kpis = `<div class="frtp-kpis">
      ${_frtKpi('💰 Gasto no período', frtBRL(R.total), `${_frtDelta(R.total, A && A.total, true)}${A ? ` <span class="frtp-vs">vs ${fx.rotAnt}</span>` : ''}`)}
      ${kMeta}
      ${_frtKpi('🚚 Fretes', R.qtd.toLocaleString('pt-BR'), `ticket médio ${frtBRL(R.ticket)} ${A ? _frtDelta(R.ticket, A.ticket, true) : ''}`)}
      ${_frtKpi('⏳ A pagar', frtBRL(R.aPagar), R.aPagarQtd ? `${R.aPagarQtd} ${R.aPagarQtd === 1 ? 'frete' : 'fretes'} em aberto` : 'tudo em dia')}
      ${_frtKpi('⏱️ Entregas no prazo', pPrazo == null ? '—' : `<span style="color:${_frtCorPct(pPrazo)};">${pPrazo}%</span>`, pPrazo == null ? 'sem entregas com previsão' : `${R.ok} de ${R.tot} entregas${pPrazoAnt != null ? ` · antes ${pPrazoAnt}%` : ''}`)}
    </div>`;

    // ── Atenção ──
    const alertas = [];
    const lim30 = new Date(); lim30.setDate(lim30.getDate() - 30); const dia30 = _frtYmd(lim30);
    const venc = ativos.filter(f => frtFaltaPagar(f) && (Number(f.valor) || 0) - (Number(f.valorPago) || 0) > 0 && _frtDia(f) && _frtDia(f) < dia30);
    if (venc.length) alertas.push(`<a class="frtp-al danger" onclick="goPageMobile('frt-pagamento')" title="Ir para Solicitar Pagamento">💸 <b>${venc.length}</b> ${venc.length === 1 ? 'frete' : 'fretes'} com pagamento em aberto há mais de 30 dias · ${frtBRL(venc.reduce((s, f) => s + (Number(f.valor) || 0) - (Number(f.valorPago) || 0), 0))}</a>`);
    const atras = ativos.filter(f => ['solicitado', 'aguardando_conferencia', 'transporte'].includes(f.status) && f.previsaoEntrega && String(f.previsaoEntrega).slice(0, 10) < hoje);
    if (atras.length) alertas.push(`<a class="frtp-al warn" onclick="goPageMobile('frt-lista')" title="Ir para a lista de fretes">🚛 <b>${atras.length}</b> ${atras.length === 1 ? 'frete atrasado' : 'fretes atrasados'} (previsão vencida): ${frtEsc(atras.slice(0, 4).map(f => f.code || '—').join(', '))}${atras.length > 4 ? '…' : ''}</a>`);

    // ── Gasto por mês (12 meses, independe do filtro) ──
    const meses12 = Array.from({ length: 12 }, (_, i) => _frtYm(y, m - 11 + i));
    const porMes = {}; ativos.forEach(f => { const k = _frtDia(f).slice(0, 7); if (k) porMes[k] = (porMes[k] || 0) + (Number(f.valor) || 0); });
    const maxV = Math.max(1, ...meses12.map(k => Math.max(porMes[k] || 0, metaDe(k))));
    const colunas = meses12.map(k => {
      const v = porMes[k] || 0, mt = metaDe(k), acima = mt > 0 && v > mt;
      return `<div class="frtp-col" title="${_frtMesRot(k)}: ${frtBRL(v)}${mt ? ` · meta ${frtBRL(mt)}` : ''}">
        <div class="area">${mt ? `<div class="meta" style="bottom:${(mt / maxV * 88).toFixed(1)}%;"></div>` : ''}<div class="bar${acima ? ' acima' : ''}" style="height:${(v / maxV * 88).toFixed(1)}%;">${v ? `<span>${_frtMil(v)}</span>` : ''}</div></div>
        <div class="lab${k === mesAtual ? ' atual' : ''}">${_frtMesRot(k)}</div></div>`;
    }).join('');

    // ── Ranking de freteiros (no período) ──
    const porF = {};
    per.forEach(f => {
      const nome = f.freteiroNome || '—', o = porF[nome] || (porF[nome] = { nome, qtd: 0, v: 0, ok: 0, tot: 0, av: [] });
      o.qtd++; o.v += Number(f.valor) || 0;
      const np = _frtNoPrazo(f); if (np != null) { o.tot++; if (np) o.ok++; }
      const a = f.avaliacao && Number(f.avaliacao.media); if (a > 0) o.av.push(a);
    });
    const rank = Object.values(porF).sort((a, b) => b.v - a.v);
    const linhaRank = (o, i) => {
      const pp = _frtPct(o.ok, o.tot), av = o.av.length ? o.av.reduce((s, x) => s + x, 0) / o.av.length : null;
      return `<tr class="${i >= 8 ? 'frtp-extra' : ''}"><td>${frtEsc(o.nome)}</td><td class="n">${o.qtd}</td>
        <td class="n"><b>${frtBRL(o.v)}</b> <small>${_frtPct(o.v, R.total) ?? 0}%</small></td><td class="n">${frtBRL(o.v / o.qtd)}</td>
        <td class="n">${pp == null ? '<span class="frtp-mudo">—</span>' : `<b style="color:${_frtCorPct(pp)};">${pp}%</b> <small>${o.ok}/${o.tot}</small>`}</td>
        <td class="n">${av == null ? '<span class="frtp-mudo">—</span>' : '⭐ ' + av.toFixed(1)}</td></tr>`;
    };
    const tabRank = rank.length ? `<table class="frtp-tab"><thead><tr><th>Freteiro</th><th class="n">Fretes</th><th class="n">Valor</th><th class="n">Ticket</th><th class="n">No prazo</th><th class="n">Avaliação</th></tr></thead>
      <tbody>${rank.map(linhaRank).join('')}</tbody></table>
      ${rank.length > 8 ? `<button class="btn btn-outline btn-sm frtp-more frt-no-print" onclick="const t=this.previousElementSibling;t.classList.toggle('aberto');this.textContent=t.classList.contains('aberto')?'Mostrar só os 8 maiores':'Ver os outros ${rank.length - 8} freteiros'">Ver os outros ${rank.length - 8} freteiros</button>` : ''}` : '<div class="frtp-vazio">Nenhum frete no período.</div>';

    // ── Rotas e motivos ──
    const agrupa = (fn) => { const g = {}; per.forEach(f => { const k = fn(f); const kk = k.trim().toLowerCase(); const o = g[kk] || (g[kk] = { lab: k.trim(), v: 0, q: 0 }); o.v += Number(f.valor) || 0; o.q++; }); return Object.values(g).sort((a, b) => b.v - a.v).slice(0, 6).map(o => [o.lab, o.v, `${o.q}×`]); };
    const rotas = agrupa(f => `${f.origem || '—'} → ${f.destino || '—'}`);
    const motivos = agrupa(f => f.motivo || 'Não informado');

    // ── Cumprimento de carga (Conferência de Carga) no período ──
    let cargaHTML = '<div class="frtp-vazio">Nenhuma conferência de carga no período.</div>', faltantesHTML = '', cargasBaixas = 0, mediaCarga = null;
    try {
      const conferidos = per.filter(f => f.taxaCumprimento != null && Array.isArray(f.transferenciasIds) && f.transferenciasIds.length);
      if (conferidos.length) {
        const ids = [...new Set(conferidos.flatMap(f => f.transferenciasIds))];
        const snaps = await Promise.all(ids.map(tid => db.collection('transferencias').doc(tid).get()));
        const tmap = {}; snaps.forEach(s => { if (s.exists) tmap[s.id] = s.data(); });
        const porCasa = {}, falt = [];
        conferidos.forEach(f => {
          const ts = f.transferenciasIds.map(id => tmap[id]).filter(Boolean);
          const origens = [...new Set(ts.map(t => t.origem || '—'))], criadores = [...new Set(ts.map(t => t.criadaPor || '—'))];
          const casa = origens.length === 1 ? origens[0] : 'Múltiplas origens', resp = criadores.length === 1 ? criadores[0] : 'Múltiplos responsáveis';
          const al = porCasa[casa] || (porCasa[casa] = { s: 0, c: 0 }); al.s += Number(f.taxaCumprimento) || 0; al.c++;
          if ((Number(f.taxaCumprimento) || 0) < 95) cargasBaixas++;
          (f.itensCarregados || []).forEach(it => { if ((Number(it.carregado) || 0) < (Number(it.planejado) || 0)) falt.push({ data: f.data, code: f.code, casa, resp, nome: it.nome, pl: it.planejado, ca: it.carregado }); });
        });
        mediaCarga = Math.round(conferidos.reduce((s, f) => s + (Number(f.taxaCumprimento) || 0), 0) / conferidos.length);
        const pares = Object.entries(porCasa).map(([casa, v]) => [casa, Math.round(v.s / v.c), `${v.c}×`, _frtCorPct(Math.round(v.s / v.c), 95, 70)]).sort((a, b) => a[1] - b[1]);
        cargaHTML = _frtLista(pares, v => v + '%');
        if (falt.length) faltantesHTML = `<details class="frtp-card frtp-det"><summary>⚠️ Itens não carregados no período (${falt.length})</summary>
          <div class="table-wrap"><table class="frtp-tab"><thead><tr><th>Data</th><th>Frete</th><th>Origem</th><th>Responsável</th><th>Produto</th><th class="n">Planejado</th><th class="n">Carregado</th><th class="n">Faltou</th></tr></thead><tbody>
          ${falt.sort((a, b) => String(b.data || '').localeCompare(String(a.data || ''))).map(it => `<tr><td>${frtEsc(frtDataBR(it.data))}</td><td>${frtEsc(it.code || '—')}</td><td>${frtEsc(it.casa)}</td><td>${frtEsc(it.resp)}</td><td>${frtEsc(it.nome)}</td><td class="n">${it.pl}</td><td class="n">${it.ca}</td><td class="n" style="color:var(--danger);font-weight:700;">${it.pl - it.ca}</td></tr>`).join('')}
          </tbody></table></div></details>`;
      }
    } catch (e) { console.warn('painel frete: carga', e); cargaHTML = '<div class="frtp-vazio">Não foi possível ler as conferências de carga.</div>'; }
    if (cargasBaixas) alertas.push(`<span class="frtp-al warn">📋 <b>${cargasBaixas}</b> ${cargasBaixas === 1 ? 'carga conferida' : 'cargas conferidas'} abaixo de 95% no período</span>`);
    const faixaAtencao = alertas.length ? `<div class="frtp-alertas">${alertas.join('')}</div>` : `<div class="frtp-alertas"><span class="frtp-al ok">✅ Nada pedindo atenção agora</span></div>`;

    const seg = [['mes', 'Este mês'], ['3m', '3 meses'], ['ano', 'Este ano'], ['tudo', 'Tudo']].map(([k, t]) => `<button class="${_frtIndPer === k ? 'on' : ''}" onclick="frtIndPeriodo('${k}')">${t}</button>`).join('');
    cont.innerHTML = `
      <div class="frtp-head">
        <div class="frtp-seg frt-no-print">${seg}</div>
        <div class="frt-no-print" style="display:flex;gap:6px;"><button class="btn btn-outline btn-sm" onclick="frtIndAtualizar()" title="Recarregar os dados">🔄 Atualizar</button><button class="btn btn-outline btn-sm" onclick="frtIndImprimir()" title="Imprimir ou salvar em PDF">🖨️ Imprimir / PDF</button></div>
      </div>
      <div class="frtp-print-only"><h2 style="margin:0 0 2px;">🚚 Painel do Frete</h2><div style="font-size:12px;color:#555;margin-bottom:10px;">Período: ${frtEsc(fx.titulo)} · gerado em ${new Date().toLocaleDateString('pt-BR')} · fretes cancelados não entram</div></div>
      ${kpis}
      ${faixaAtencao}
      <div class="frtp-card"><div class="frtp-title">Gasto por mês <small>últimos 12 meses · ${metas.length ? 'linha tracejada = meta mensal · barra âmbar = acima da meta' : 'cadastre metas em "Metas do Frete" para ver a linha'}</small></div>
        <div class="frtp-chart">${colunas}</div></div>
      <div class="frtp-card"><div class="frtp-title">Freteiros <small>${frtEsc(fx.titulo)}</small></div>${tabRank}</div>
      <div class="frtp-grid">
        <div class="frtp-card"><div class="frtp-title">Rotas que mais gastam <small>${frtEsc(fx.titulo)}</small></div>${_frtLista(rotas, frtBRL)}</div>
        <div class="frtp-card"><div class="frtp-title">Gasto por motivo <small>${frtEsc(fx.titulo)}</small></div>${_frtLista(motivos, frtBRL)}</div>
        <div class="frtp-card"><div class="frtp-title">Cumprimento de carga${mediaCarga != null ? ` <small>média ${mediaCarga}%</small>` : ''}</div>${cargaHTML}</div>
      </div>
      ${faltantesHTML}`;
  } catch (e) { cont.innerHTML = `<div class="card"><div class="card-body" style="color:var(--danger,#dc2626);">Erro: ${frtEsc(e.message)}</div></div>`; }
}
window.loadFrtIndicadores = loadFrtIndicadores;

// Converte campo de data (ISO string, jsonb-wrapped string, ou timestamp
// Firestore-like com .toDate()) num objeto Date, ou null se não der.
function pasParaData(v) {
  if (!v) return null;
  if (v.toDate) { try { return v.toDate(); } catch (e) { return null; } }
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

// Filtra pelas datas de #pas-ind-ini/#pas-ind-fim (vazio = sem limite).
// "Solicitações" usa a data do pedido (criadoEm); tudo que é dinheiro (valor
// comprado, gasto por agência, meta) usa a data da COMPRA (dataCompra) — uma
// solicitação pode ter sido pedida num mês e comprada só no seguinte, e é o
// mês da compra que importa pra bater com a meta daquele mês.
function pasIndSetQuick(btn, days) {
  document.querySelectorAll('#page-pas-indicadores .hist-qbtn').forEach(b => b.classList.remove('active'));
  if (btn) { btn.classList.add('active'); }
  else {
    const personalizado = [...document.querySelectorAll('#page-pas-indicadores .hist-qbtn')].find(b => b.textContent.trim() === 'Personalizado');
    if (personalizado) personalizado.classList.add('active');
  }
  if (days === -1) return; // Personalizado — datas ficam como o usuário deixou
  if (days === 0) {
    document.getElementById('pas-ind-ini').value = '';
    document.getElementById('pas-ind-fim').value = '';
  } else {
    const fim = new Date();
    const ini = new Date(); ini.setDate(ini.getDate() - days);
    document.getElementById('pas-ind-fim').value = fim.toISOString().split('T')[0];
    document.getElementById('pas-ind-ini').value = ini.toISOString().split('T')[0];
  }
  loadPasIndicadores();
}
window.pasIndSetQuick = pasIndSetQuick;

async function loadPasIndicadores() {
  const cont = document.getElementById('pas-ind-conteudo');
  if (!cont) return;
  try {
    if (!_pasCache.length) { const snap = await db.collection('passagens_solicitacoes').get(); _pasCache = snap.docs.map(d => ({ id: d.id, ...d.data() })); }
    if (!window._pasMetasCache) { const snap = await db.collection('passagens_metas').get(); window._pasMetasCache = snap.docs.map(d => d.data()); }
    const metas = window._pasMetasCache;
    const metaPorMes = {}; metas.forEach(m => { if (m.mes) metaPorMes[m.mes] = Number(m.mensal) || 0; });

    const iniStr = v('pas-ind-ini'), fimStr = v('pas-ind-fim');
    // Data em 'T00:00:00Z' (UTC), não local — combina com pasParaData(), que
    // parseia string 'YYYY-MM-DD' pura (dataCompra, criadoEm vindo do import)
    // como meia-noite UTC. Misturar limite local com dado em UTC empurra
    // registros do dia 1 pro mês anterior em fusos negativos (Brasil).
    const iniDt = iniStr ? new Date(iniStr + 'T00:00:00Z') : null;
    const fimDt = fimStr ? new Date(fimStr + 'T23:59:59Z') : null;
    const dentro = (data) => { if (!data) return false; if (iniDt && data < iniDt) return false; if (fimDt && data > fimDt) return false; return true; };

    const ps = iniDt || fimDt ? _pasCache.filter(s => dentro(pasParaData(s.criadoEm))) : _pasCache;
    const porStatus = {}; ps.forEach(s => { const st = s.status || '—'; porStatus[st] = (porStatus[st] || 0) + 1; });

    const compradasTodas = _pasCache.filter(s => s.status === 'comprada');
    const compradas = iniDt || fimDt ? compradasTodas.filter(s => dentro(pasParaData(s.dataCompra))) : compradasTodas;
    const valorComprado = compradas.reduce((a, s) => { const vf = s.valorFinal && (s.valorFinal.valor ?? s.valorFinal); return a + (Number(vf) || 0); }, 0);
    const custoMedio = compradas.length ? valorComprado / compradas.length : 0;
    const porMotivo = {}; ps.forEach(s => { const m = s.motivo || '—'; porMotivo[m] = (porMotivo[m] || 0) + 1; });
    const porTipo = {}; ps.forEach(s => { const t = s.tipo || '—'; porTipo[t] = (porTipo[t] || 0) + 1; });
    const statusPares = Object.entries(porStatus).sort((a, b) => b[1] - a[1]);
    const motivoPares = Object.entries(porMotivo).sort((a, b) => b[1] - a[1]);
    const tipoPares = Object.entries(porTipo).sort((a, b) => b[1] - a[1]);

    // Gasto por agência (fornecedor) — só compradas, mesmo valor usado no total.
    const porAgencia = {};
    compradas.forEach(s => {
      const nome = (s.fornecedor && s.fornecedor.nome) || '—';
      const vf = s.valorFinal && (s.valorFinal.valor ?? s.valorFinal);
      porAgencia[nome] = (porAgencia[nome] || 0) + (Number(vf) || 0);
    });
    const agenciaPares = Object.entries(porAgencia).sort((a, b) => b[1] - a[1]).slice(0, 8);

    // Top solicitantes — quem mais pede passagem (todas as solicitações, não só compradas).
    const porSolicitante = {};
    ps.forEach(s => { const n = s.solicitante || '—'; porSolicitante[n] = (porSolicitante[n] || 0) + 1; });
    const solicitantePares = Object.entries(porSolicitante).sort((a, b) => b[1] - a[1]).slice(0, 8);

    // Tempo médio entre solicitação (criadoEm) e compra (dataCompra) — só
    // onde as duas datas existem (histórico importado sem solicitação real
    // não entra, pois criadoEm foi setado = data da solicitação na planilha
    // e dataCompra também vem de lá, então segue válido pro histórico todo).
    const prazos = compradas.map(s => {
      const ini = pasParaData(s.criadoEm);
      const fim = pasParaData(s.dataCompra);
      if (!ini || !fim) return null;
      const dias = (fim - ini) / (1000 * 60 * 60 * 24);
      return dias >= 0 ? dias : null;
    }).filter(v => v != null);
    const tempoMedio = prazos.length ? prazos.reduce((a, b) => a + b, 0) / prazos.length : null;

    // Gasto por mês (dataCompra) x meta cadastrada naquele mês — só entram
    // meses que TÊM meta cadastrada (senão "ultrapassou" não quer dizer nada).
    const gastoPorMes = {};
    compradas.forEach(s => {
      const dt = pasParaData(s.dataCompra);
      if (!dt) return;
      const mesKey = `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}`;
      const vf = s.valorFinal && (s.valorFinal.valor ?? s.valorFinal);
      gastoPorMes[mesKey] = (gastoPorMes[mesKey] || 0) + (Number(vf) || 0);
    });
    const mesesComMeta = Object.keys(metaPorMes).filter(mes => gastoPorMes[mes] !== undefined || dentro(new Date(mes + '-01T12:00:00')));
    const comparativoMeses = mesesComMeta
      .filter(mes => metaPorMes[mes] > 0)
      .map(mes => ({ mes, gasto: gastoPorMes[mes] || 0, meta: metaPorMes[mes], pct: (gastoPorMes[mes] || 0) / metaPorMes[mes] * 100 }))
      .sort((a, b) => b.mes.localeCompare(a.mes));
    const mesesAcima = comparativoMeses.filter(m => m.gasto > m.meta).length;
    const pctMesesAcima = comparativoMeses.length ? (mesesAcima / comparativoMeses.length * 100) : null;
    const fmtMes = mes => { const [y,m] = mes.split('-'); return new Date(Number(y), Number(m)-1, 1).toLocaleDateString('pt-BR',{month:'short',year:'numeric'}); };

    cont.innerHTML = `
      <div style="${_erpGrid}">
        ${_erpStat('📋 Solicitações', ps.length)}
        ${_erpStat('🎫 Compradas', compradas.length, '', 'stat-card-ok')}
        ${_erpStat('💰 Valor comprado', frtBRL(valorComprado))}
        ${_erpStat('⏳ Em aberto', (porStatus.pendente || 0) + (porStatus.em_analise || 0) + (porStatus['Em Análise'] || 0), '', 'stat-card-warn')}
        ${_erpStat('🎫 Custo médio', frtBRL(custoMedio))}
        ${_erpStat('⏱️ Solicitação → compra', tempoMedio != null ? tempoMedio.toFixed(1) + ' dias' : '—', prazos.length ? `${prazos.length} com as 2 datas` : 'sem dados suficientes')}
        ${_erpStat('🎯 Meses acima da meta', pctMesesAcima != null ? pctMesesAcima.toFixed(0) + '%' : '—', comparativoMeses.length ? `${mesesAcima} de ${comparativoMeses.length} meses com meta` : 'nenhum mês com meta cadastrada no período', pctMesesAcima > 0 ? 'stat-card-warn' : '')}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;">
        <div class="card"><div class="card-header"><b>Por status</b></div><div class="card-body">${statusPares.length ? _erpBarras(statusPares) : '—'}</div></div>
        <div class="card"><div class="card-header"><b>Por motivo</b></div><div class="card-body">${motivoPares.length ? _erpBarras(motivoPares) : '—'}</div></div>
        <div class="card"><div class="card-header"><b>Por tipo</b></div><div class="card-body">${tipoPares.length ? _erpBarras(tipoPares) : '—'}</div></div>
        <div class="card"><div class="card-header"><b>Gasto por agência</b></div><div class="card-body">${agenciaPares.length ? _erpBarras(agenciaPares, frtBRL) : '—'}</div></div>
        <div class="card"><div class="card-header"><b>Top solicitantes</b></div><div class="card-body">${solicitantePares.length ? _erpBarras(solicitantePares) : '—'}</div></div>
        <div class="card">
          <div class="card-header"><b>Gasto x Meta por mês</b></div>
          <div class="card-body">
            ${comparativoMeses.length ? comparativoMeses.map(m => {
              const cor = m.pct > 100 ? 'var(--danger,#dc2626)' : m.pct >= 80 ? 'var(--warn,#d97706)' : 'var(--ok,#16a34a)';
              return `<div style="margin-bottom:8px;">
                <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:2px;gap:8px;">
                  <span>${frtEsc(fmtMes(m.mes))}</span>
                  <b style="color:${cor};">${frtBRL(m.gasto)} / ${frtBRL(m.meta)} (${m.pct.toFixed(0)}%)</b>
                </div>
                <div style="height:8px;background:var(--border);border-radius:4px;overflow:hidden;"><div style="height:100%;width:${Math.min(100,m.pct).toFixed(1)}%;background:${cor};"></div></div>
              </div>`;
            }).join('') : 'Nenhum mês com meta cadastrada no período (cadastre em Passagens → Metas).'}
          </div>
        </div>
      </div>`;
  } catch (e) { cont.innerHTML = `<div class="card"><div class="card-body" style="color:var(--danger,#dc2626);">Erro: ${frtEsc(e.message)}</div></div>`; }
}
window.loadPasIndicadores = loadPasIndicadores;

// ── Indicadores Gerais (transversal — Suprimentos + Passagens + Fretes) ──
async function loadIndGeral() {
  const cont = document.getElementById('ind-geral-conteudo');
  if (!cont) return;
  try {
    const [finSnap, fretesSnap, pasSnap] = await Promise.all([
      db.collection('compras_financeiro').get(),
      db.collection('fretes').get(),
      db.collection('passagens_solicitacoes').get(),
    ]);
    const porModulo = {
      suprimentos: { total: 0, pago: 0, qtd: 0 },
      passagens:   { total: 0, pago: 0, qtd: 0 },
      frete:       { total: 0, pago: 0, qtd: 0 },
    };
    // compras_financeiro cobre Suprimentos e Passagens; Fretes tem seu próprio
    // financeiro na tabela 'fretes' (não foi migrado p/ compras_financeiro).
    finSnap.docs.forEach(d => {
      const f = d.data();
      const m = porModulo[f.modulo || 'suprimentos'];
      if (!m) return;
      const val = Number(f.valor) || 0;
      m.total += val; m.qtd += 1;
      if (_erpPago(f.pago)) m.pago += val;
    });
    fretesSnap.docs.forEach(d => {
      const f = d.data();
      const val = Number(f.valor) || 0;
      porModulo.frete.total += val; porModulo.frete.qtd += 1;
      if (f.statusPag === 'pago') porModulo.frete.pago += val;
    });
    const totalGeral = porModulo.suprimentos.total + porModulo.passagens.total + porModulo.frete.total;
    const pagoGeral  = porModulo.suprimentos.pago  + porModulo.passagens.pago  + porModulo.frete.pago;

    const fretesQtd = fretesSnap.size;
    const pasQtd = pasSnap.size;
    const pasCompradas = pasSnap.docs.filter(d => d.data().status === 'comprada').length;

    const modPares = [
      ['📦 Suprimentos', porModulo.suprimentos.total],
      ['✈️ Passagens', porModulo.passagens.total],
      ['🚚 Fretes', porModulo.frete.total],
    ];
    const qtdPares = [
      ['📦 Suprimentos', porModulo.suprimentos.qtd],
      ['✈️ Passagens', porModulo.passagens.qtd],
      ['🚚 Fretes', porModulo.frete.qtd],
    ];

    cont.innerHTML = `
      <div style="${_erpGrid}">
        ${_erpStat('💰 Financeiro total (3 módulos)', frtBRL(totalGeral))}
        ${_erpStat('✅ Pago', frtBRL(pagoGeral), '', 'stat-card-ok')}
        ${_erpStat('⏳ Pendente', frtBRL(totalGeral - pagoGeral), '', 'stat-card-warn')}
        ${_erpStat('🚚 Fretes cadastrados', fretesQtd)}
        ${_erpStat('✈️ Passagens', pasQtd, pasCompradas + ' compradas')}
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;">
        <div class="card"><div class="card-header"><b>Financeiro por módulo</b></div><div class="card-body">${_erpBarras(modPares, frtBRL)}</div></div>
        <div class="card"><div class="card-header"><b>Lançamentos financeiros por módulo</b></div><div class="card-body">${_erpBarras(qtdPares)}</div></div>
      </div>`;
  } catch (e) {
    cont.innerHTML = `<div class="card"><div class="card-body" style="color:var(--danger,#dc2626);">Erro: ${frtEsc(e.message)}</div></div>`;
  }
}
window.loadIndGeral = loadIndGeral;

/* ══════════════════════════════════════════════════════════════════════
   PLANO DE AÇÃO / PENDÊNCIAS — módulo transversal novo (quadro de tarefas
   compartilhado entre os 3 módulos; todos veem e criam)
   ══════════════════════════════════════════════════════════════════════ */
let _planoAcaoCache = [];
const PL_STATUS_LABEL = { a_fazer: '⬜ A fazer', em_andamento: '🔵 Em andamento', concluido: '✅ Concluído' };
const PL_MODULO_LABEL = { geral: 'Geral', suprimentos: '📦 Suprimentos', passagens: '✈️ Passagens', frete: '🚚 Fretes' };

async function loadPlanoAcao() {
  const tb = document.getElementById('pl-tbody');
  if (tb) tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-muted);">Carregando…</td></tr>';
  try {
    const [plSnap, usersSnap] = await Promise.all([
      db.collection('plano_acao').get(),
      db.collection('users').get(),
    ]);
    _planoAcaoCache = plSnap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(a.prazo || '9999').localeCompare(String(b.prazo || '9999')));

    const sel = document.getElementById('pl-responsavel');
    if (sel) {
      const aprovados = usersSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(u => u.status === 'approved').sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      sel.innerHTML = '<option value="">—</option>' + aprovados.map(u => `<option value="${u.id}">${frtEsc(u.name || u.email || u.id)}</option>`).join('');
    }
    filtrarPlanoAcao();
  } catch (e) {
    console.error('loadPlanoAcao', e);
    if (tb) tb.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--danger,#dc2626);">Erro: ${frtEsc(e.message)}</td></tr>`;
  }
}
window.loadPlanoAcao = loadPlanoAcao;

let _planoAcaoFiltrados = [];
function filtrarPlanoAcao() {
  const status = document.getElementById('pl-filtro-status')?.value || '';
  const modulo = document.getElementById('pl-filtro-modulo')?.value || '';
  _planoAcaoFiltrados = _planoAcaoCache.filter(t => (!status || t.status === status) && (!modulo || t.modulo === modulo));
  plPage = 1;
  renderPlanoAcao(_planoAcaoFiltrados);
}
window.filtrarPlanoAcao = filtrarPlanoAcao;

let plPage = 1;
function plGoToPage(p) { plPage = p; renderPlanoAcao(_planoAcaoFiltrados); }
window.plGoToPage = plGoToPage;

function renderPlanoAcao(tarefas) {
  const tb = document.getElementById('pl-tbody');
  if (!tb) return;
  if (!tarefas.length) {
    tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-muted);">Nenhuma tarefa encontrada.</td></tr>';
    return;
  }
  const hoje = new Date().toISOString().slice(0, 10);
  const pagObjPl = paginar(tarefas, plPage);
  tb.innerHTML = pagObjPl.itens.map(t => {
    const atrasada = t.status !== 'concluido' && t.prazo && t.prazo < hoje;
    const statusOpts = Object.entries(PL_STATUS_LABEL).map(([k, v]) => `<option value="${k}"${t.status === k ? ' selected' : ''}>${v}</option>`).join('');
    return `<tr style="${atrasada ? 'background:rgba(198,40,40,0.07);' : ''}">
      <td style="font-weight:700;">${frtEsc(t.titulo || '—')}${t.descricao ? `<div style="font-size:11px;color:var(--text-muted);font-weight:400;">${frtEsc(t.descricao)}</div>` : ''}</td>
      <td>${frtEsc(t.responsavelNome || '—')}</td>
      <td style="font-size:12px;${atrasada ? 'color:var(--danger,#dc2626);font-weight:700;' : ''}">${t.prazo || '—'}</td>
      <td>${PL_MODULO_LABEL[t.modulo] || t.modulo || '—'}</td>
      <td><select class="form-select" style="font-size:12px;padding:4px 8px;" onchange="plAtualizarStatus('${t.id}',this.value)">${statusOpts}</select></td>
      <td style="text-align:center;"><button class="btn btn-outline btn-sm" onclick="plExcluir('${t.id}')" title="Excluir">🗑️</button></td>
    </tr>`;
  }).join('') + `<tr><td colspan="6" style="padding:0;">${paginacaoHTML(pagObjPl, 'plGoToPage')}</td></tr>`;
}

async function salvarPlanoAcao() {
  const titulo = document.getElementById('pl-titulo').value.trim();
  if (!titulo) return showToast('⚠️ Informe o título.');
  const selResp = document.getElementById('pl-responsavel');
  const responsavelId = selResp.value || null;
  const responsavelNome = responsavelId ? selResp.options[selResp.selectedIndex].textContent : null;
  try {
    await db.collection('plano_acao').add({
      titulo,
      descricao: document.getElementById('pl-descricao').value.trim() || null,
      responsavelId,
      responsavelNome,
      prazo: document.getElementById('pl-prazo').value || null,
      modulo: document.getElementById('pl-modulo').value || 'geral',
      status: 'a_fazer',
      criadoPor: (typeof currentUserData !== 'undefined' && currentUserData?.name) || null,
    });
    showToast('✅ Tarefa criada.');
    ['pl-titulo', 'pl-descricao', 'pl-prazo'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    document.getElementById('pl-responsavel').value = '';
    document.getElementById('pl-modulo').value = 'geral';
    loadPlanoAcao();
  } catch (e) { console.error(e); showToast('❌ Erro ao salvar: ' + e.message); }
}
window.salvarPlanoAcao = salvarPlanoAcao;

async function plAtualizarStatus(id, status) {
  try {
    await db.collection('plano_acao').doc(id).update({ status, atualizadoEm: firebase.firestore.FieldValue.serverTimestamp() });
    const t = _planoAcaoCache.find(x => x.id === id); if (t) t.status = status;
    showToast('✅ Status atualizado.');
  } catch (e) { console.error(e); showToast('❌ Erro: ' + e.message); loadPlanoAcao(); }
}
window.plAtualizarStatus = plAtualizarStatus;

async function plExcluir(id) {
  if (!confirm('Excluir esta tarefa?')) return;
  try {
    await db.collection('plano_acao').doc(id).delete();
    showToast('🗑️ Tarefa excluída.');
    loadPlanoAcao();
  } catch (e) { console.error(e); showToast('❌ Erro: ' + e.message); }
}
window.plExcluir = plExcluir;

/* ══ Calendário de Passagens (por data de saída) ══ */
let _pasCalMes = null;   // 'YYYY-MM' em exibição
function pasCalCor(status) {
  return { comprada: '#059669', aprovada: '#0D9488', pendente: '#D97706', em_analise: '#0284C7', 'Em Análise': '#0284C7', reprovada: '#DC2626', cancelada: '#6B7280' }[status] || '#6B7280';
}
async function loadPasCalendario() {
  if (!_pasCache.length) {
    try { const snap = await db.collection('passagens_solicitacoes').get(); _pasCache = snap.docs.map(d => ({ id: d.id, ...d.data() })); } catch (e) { console.error(e); }
  }
  if (!_pasCalMes) _pasCalMes = new Date().toISOString().slice(0, 7);
  renderPasCalendario();
}
window.loadPasCalendario = loadPasCalendario;

function pasCalMudar(delta) {
  const [y, m] = (_pasCalMes || new Date().toISOString().slice(0, 7)).split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  _pasCalMes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  renderPasCalendario();
}
window.pasCalMudar = pasCalMudar;

function renderPasCalendario() {
  const grid = document.getElementById('pas-cal-grid');
  if (!grid) return;
  const [ano, mes] = _pasCalMes.split('-').map(Number);
  const nomeMes = new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const tit = document.getElementById('pas-cal-titulo');
  if (tit) tit.textContent = nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1);

  // agrupa por dia (saída) dentro do mês
  const porDia = {};
  _pasCache.forEach(s => {
    const saida = (s.saida || '').slice(0, 10);
    if (saida.startsWith(_pasCalMes)) {
      const dia = parseInt(saida.slice(8, 10), 10);
      (porDia[dia] = porDia[dia] || []).push(s);
    }
  });

  const primeiroDiaSemana = new Date(ano, mes - 1, 1).getDay();  // 0=Dom
  const diasNoMes = new Date(ano, mes, 0).getDate();
  const hojeStr = new Date().toISOString().slice(0, 10);
  const dow = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  let html = '<div class="pas-cal">' + dow.map(d => `<div class="pas-cal-dow">${d}</div>`).join('');
  for (let i = 0; i < primeiroDiaSemana; i++) html += '<div class="pas-cal-cell vazia"></div>';
  for (let dia = 1; dia <= diasNoMes; dia++) {
    const dataStr = `${_pasCalMes}-${String(dia).padStart(2, '0')}`;
    const evs = porDia[dia] || [];
    const eventos = evs.map(s => `<div class="pas-cal-ev" style="background:${pasCalCor(s.status)};" title="${frtEsc(s.passageiro || '')} — ${frtEsc(s.destino || '')}" onclick="abrirPasDetalhe('${s.id}')">${frtEsc(s.passageiro || s.codigo || '—')}</div>`).join('');
    html += `<div class="pas-cal-cell${dataStr === hojeStr ? ' hoje' : ''}"><div class="pas-cal-dia">${dia}</div>${eventos}</div>`;
  }
  html += '</div>';
  grid.innerHTML = html;
}
window.renderPasCalendario = renderPasCalendario;

// ── Nova solicitação de passagem (portado do sistema antigo) ──
async function loadPasNovaForm() {
  const sol = document.getElementById('pas-n-solicitante');
  if (sol) sol.value = (typeof currentUserData !== 'undefined' && currentUserData?.name) || '';
  await popularPessoasPassagensList();
  popularCidadesBrasilList();
  const pas = document.getElementById('pas-n-passageiro');
  if (pas && !pas.dataset.dadosLigado) { pas.dataset.dadosLigado = '1'; ['input', 'change'].forEach(ev => pas.addEventListener(ev, pasPreencherDadosPassageiro)); }
}
window.loadPasNovaForm = loadPasNovaForm;

// Sugestões de Origem/Destino: municípios do Brasil (lista estática, js/cidades-
// brasil.js). O campo continua aceitando texto livre — quem for pra fora do país
// só digita o destino normalmente, sem estar preso à lista.
let _cidadesBrasilPopuladas = false;
function popularCidadesBrasilList() {
  if (_cidadesBrasilPopuladas) return;
  const dl = document.getElementById('pas-n-cidades-list');
  if (!dl || !Array.isArray(window.CIDADES_BRASIL)) return;
  dl.innerHTML = window.CIDADES_BRASIL.map(c => `<option value="${frtEsc(c)}">`).join('');
  _cidadesBrasilPopuladas = true;
}
window.popularCidadesBrasilList = popularCidadesBrasilList;

// ── Lista de pessoas (planilha "Lista Geral Acolhidos e Coords Lumen 2026",
// aba LISTA GERAL) — alimenta o datalist do campo "Nome do passageiro".
// Cache em pessoas_passagens (Supabase); sincroniza via api/sync-passageiros
// (proxy server-side, evita CORS) sob demanda (botão) ou automaticamente
// se o cache tiver mais de 24h quando a tela é aberta.
// nome (minúsculo) → { cpf, rg, data_nascimento } da lista de pessoas; preenche CPF/RG/nascimento ao escolher o passageiro
let _pasPessoas = new Map();
function pasPreencherDadosPassageiro() {
  const p = _pasPessoas.get(String(document.getElementById('pas-n-passageiro')?.value || '').trim().toLowerCase());
  if (!p) return;
  document.getElementById('pas-n-cpf').value = p.cpf || '';
  document.getElementById('pas-n-rg').value = p.rg || '';
  document.getElementById('pas-n-nascimento').value = String(p.data_nascimento || '').slice(0, 10);
}
window.pasPreencherDadosPassageiro = pasPreencherDadosPassageiro;

async function popularPessoasPassagensList() {
  const dl = document.getElementById('pas-n-pessoas-list');
  const info = document.getElementById('pas-n-sync-info');
  try {
    const { data, error } = await window._sb.from('pessoas_passagens').select('nome, cpf, rg, data_nascimento, sincronizado_em').order('nome');
    if (error) throw error;
    _pasPessoas = new Map((data || []).map(p => [String(p.nome || '').trim().toLowerCase(), p]));
    if (dl) dl.innerHTML = (data || []).map(p => `<option value="${frtEsc(p.nome)}">`).join('');
    const ultima = data && data.length ? data[0].sincronizado_em : null;
    if (info) info.textContent = ultima ? `Lista atualizada em ${frtDataBR(ultima)}` : 'Lista de pessoas ainda não sincronizada — clique em 🔄';
    // Sincroniza sozinho se o cache estiver velho (>24h) ou vazio — silencioso.
    const velha = !ultima || (Date.now() - new Date(ultima).getTime()) > 24 * 60 * 60 * 1000;
    if (velha) sincronizarPessoasPassagens(true);
  } catch (e) {
    console.error('popularPessoasPassagensList', e);
    if (info) info.textContent = 'Não foi possível carregar a lista de pessoas.';
  }
}
window.popularPessoasPassagensList = popularPessoasPassagensList;

async function sincronizarPessoasPassagens(silencioso) {
  const btn = document.getElementById('pas-n-sync-btn');
  const info = document.getElementById('pas-n-sync-info');
  if (btn) btn.disabled = true;
  if (!silencioso && info) info.textContent = 'Sincronizando com a planilha…';
  try {
    const resp = await fetch('/api/sync-passageiros');
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.error || 'Erro ao ler a planilha.');

    const agora = new Date().toISOString();
    const linhas = json.pessoas.map(p => ({
      nome: p.nome, cpf: p.cpf, rg: p.rg, data_nascimento: p.dataNascimento,
      status: p.status, sincronizado_em: agora,
    }));

    // Cache = espelho da planilha: substitui tudo a cada sincronização.
    const { error: errDel } = await window._sb.from('pessoas_passagens').delete().not('id', 'is', null);
    if (errDel) throw errDel;
    if (linhas.length) {
      const { error: errIns } = await window._sb.from('pessoas_passagens').insert(linhas);
      if (errIns) throw errIns;
    }

    if (!silencioso) showToast(`✅ ${linhas.length} pessoas sincronizadas da planilha.`);
    await popularPessoasPassagensList();
  } catch (e) {
    console.error('sincronizarPessoasPassagens', e);
    if (!silencioso) showToast('❌ Erro ao sincronizar: ' + e.message);
    if (info && !silencioso) info.textContent = 'Erro ao sincronizar.';
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.sincronizarPessoasPassagens = sincronizarPessoasPassagens;

function pasGerarCodigo() { return 'PASS-' + Math.floor(1000 + Math.random() * 9000); }

async function salvarPasSolicitacao() {
  const tipo = document.querySelector('input[name="pas-tipo"]:checked')?.value || 'onibus';
  const passageiro = document.getElementById('pas-n-passageiro').value.trim();
  const origem = document.getElementById('pas-n-origem').value.trim();
  const destino = document.getElementById('pas-n-destino').value.trim();
  const saida = document.getElementById('pas-n-saida').value;
  const turno = document.getElementById('pas-n-turno').value;
  const motivo = document.getElementById('pas-n-motivo').value;
  const pessoaSolicitou = document.getElementById('pas-n-pessoa-solicitou').value.trim();
  if (!passageiro || !pessoaSolicitou || !origem || !destino || !saida || !turno || !motivo) {
    return showToast('⚠️ Preencha todos os campos obrigatórios (*).');
  }
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || '';
  const btn = document.getElementById('pas-n-salvar');
  if (btn) { btn.disabled = true; btn.textContent = 'Enviando…'; }
  try {
    await db.collection('passagens_solicitacoes').add({
      codigo: pasGerarCodigo(), tipo,
      solicitante: nome,
      solicitanteUid: (typeof currentUserData !== 'undefined' && currentUserData?.id) || null,
      passageiro, pessoaSolicitou,
      cpf: document.getElementById('pas-n-cpf').value.trim(),
      rg: document.getElementById('pas-n-rg').value.trim(),
      dataNascimento: document.getElementById('pas-n-nascimento').value || '',
      origem, destino, saida,
      retorno: document.getElementById('pas-n-retorno').value || '',
      turno, motivo,
      bagagem: document.getElementById('pas-n-bagagem').value,
      pix: document.getElementById('pas-n-pix').value.trim(),
      obs: document.getElementById('pas-n-obs').value.trim(),
      status: 'pendente',
      orcamentos: [{}, {}, {}],
      historico: [{ acao: 'Solicitação criada', usuario: nome, ts: new Date().toISOString() }],
      valorFinal: null, fornecedor: null, dataCompra: null, ticketImg: null, numBilhete: null,
      criadoEm: firebase.firestore.FieldValue.serverTimestamp(),
    });
    showToast('✅ Solicitação enviada! ✈️');
    ['pas-n-passageiro', 'pas-n-pessoa-solicitou', 'pas-n-cpf', 'pas-n-rg', 'pas-n-nascimento', 'pas-n-origem', 'pas-n-destino', 'pas-n-saida', 'pas-n-retorno', 'pas-n-pix', 'pas-n-obs'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    _pasCache = []; // força recarga da lista
    goPage('pas-solicitacoes');
  } catch (e) {
    console.error(e); showToast('❌ Erro ao salvar: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '✈️ Enviar solicitação'; }
  }
}
window.salvarPasSolicitacao = salvarPasSolicitacao;

// ── Metas de Passagens por mês (coleção passagens_metas, igual a fretes_metas) ──
async function loadPasOrcamento() {
  const mesEl = document.getElementById('pas-orc-mes');
  if (mesEl && !mesEl.value) {
    const d = new Date();
    mesEl.value = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
  }
  const tb = document.getElementById('pas-orc-tbody');
  if (tb) tb.innerHTML = '<tr><td colspan="2" style="text-align:center;padding:24px;color:var(--text-muted);">Carregando…</td></tr>';
  try {
    const snap = await db.collection('passagens_metas').get();
    const metas = snap.docs.map(x => ({ id: x.id, ...x.data() }))
      .sort((a, b) => String(b.mes || '').localeCompare(String(a.mes || '')));
    if (!tb) return;
    const fmt = mes => {
      const [y, m] = (mes || '').split('-');
      if (!y || !m) return mes || '—';
      return new Date(Number(y), Number(m)-1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    };
    tb.innerHTML = metas.length
      ? metas.map(m => `<tr><td>${frtEsc(fmt(m.mes))}</td><td style="text-align:right;">${frtBRL(m.mensal)}</td></tr>`).join('')
      : '<tr><td colspan="2" style="text-align:center;padding:24px;color:var(--text-muted);">Nenhuma meta cadastrada ainda.</td></tr>';
  } catch (e) {
    console.error('loadPasOrcamento', e);
    if (tb) tb.innerHTML = `<tr><td colspan="2" style="text-align:center;padding:24px;color:var(--danger,#dc2626);">Erro: ${frtEsc(e.message)}</td></tr>`;
  }
}
window.loadPasOrcamento = loadPasOrcamento;

async function salvarPasOrcamento() {
  const mes = document.getElementById('pas-orc-mes').value;
  const mensal = Number(document.getElementById('pas-orc-mensal').value);
  if (!mes) return showToast('⚠️ Informe o mês.');
  if (!(mensal > 0)) return showToast('⚠️ Informe a meta mensal.');
  try {
    // Verifica se já existe meta para o mês e atualiza, senão cria
    const snap = await db.collection('passagens_metas').where('mes','==',mes).get();
    if (snap.docs.length) {
      await db.collection('passagens_metas').doc(snap.docs[0].id).update({ mensal });
    } else {
      await db.collection('passagens_metas').add({ mes, mensal });
    }
    showToast('✅ Meta salva.');
    document.getElementById('pas-orc-mensal').value = '';
    loadPasOrcamento();
  } catch (e) { console.error(e); showToast('❌ Erro ao salvar: ' + e.message); }
}
window.salvarPasOrcamento = salvarPasOrcamento;

/* ══════════════════════════════════════════════════════════════════════
   U4 — PERMISSÕES EDITÁVEIS (perfil × página)
   Fonte da verdade: tabela role_permissions (uma linha por perfil, lista de
   páginas). Carregada no login em window.PERMISSOES. Se o banco não estiver
   disponível (tabela ainda não criada), cai para FALLBACK_PERMS = o mesmo
   acesso de hoje — então nada quebra antes da migração ser aplicada.
   O perfil 'admin' tem acesso total garantido no código.
   ══════════════════════════════════════════════════════════════════════ */

// páginas dos módulos (hoje abertas a todos; o admin restringe na tela)
const _MOD_PAGES = ['pas-sol-pagamento', 'pas-solicitacoes', 'pas-nova', 'pas-detalhe', 'pas-indicadores', 'pas-calendario', 'frt-lista', 'frt-pagamento', 'frt-novo', 'frt-metas', 'frt-indicadores', 'ind-geral', 'plano-acao', 'diretoria-dashboard', 'diretoria-percapita'];
// todas as páginas do Suprimentos (perfis de gestão têm tudo)
const _SUP_PAGES = ['dashboard', 'users', 'houses', 'manage-houses', 'manage-cities', 'manage-products',
  'manage-cats', 'percapita-financeiro', 'manage-cc', 'all-orders', 'produtividade', 'kanban',
  'coord-dashboard', 'coord-compras', 'importar-precos', 'new-order', 'movement', 'stock-view', 'inventario', 'transferencias', 'orcamento-financeiro', 'orc-pendentes',
  'fornecedores-cadastro', 'fornecedores-consulta', 'my-orders', 'prices', 'percapita', 'calc-real',
  'financeiro-compras', 'indicadores', 'irmaos', 'ind-fornecedores', 'metas',
  'var-solicitacoes', 'var-orcamento', 'var-proposta', 'var-historico', 'var-setores', 'solicitar-ajuste',
  'pas-orcamento', 'seg-lista', 'seg-sol-pagamento', 'sup-sol-pagamento', 'var-sol-pagamento', 'consumo-alimentar', 'coord-ferias', 'coord-rotina'];
const _TODAS_PAGES = [..._SUP_PAGES, ..._MOD_PAGES];

// Matriz padrão = espelha o comportamento atual (js/04-percapita.js antigo)
// + páginas de módulo abertas a todos. NÃO inclui 'permissoes' (só admin).
window.FALLBACK_PERMS = {
  diretor: _TODAS_PAGES, gerente: _TODAS_PAGES, coordenador: _TODAS_PAGES,
  compras: ['new-order', 'movement', 'all-orders', 'prices', 'orcamento-financeiro', 'orc-pendentes',
    'fornecedores-cadastro', 'fornecedores-consulta', 'kanban', 'houses', 'manage-houses', 'manage-cities', 'manage-products',
    'manage-cats', 'manage-cc', 'financeiro-compras', 'percapita', 'stock-view', 'transferencias',
    'calc-real', 'my-orders', 'var-solicitacoes', 'sup-sol-pagamento', 'var-sol-pagamento', 'consumo-alimentar', ..._MOD_PAGES],
  estoque: ['new-order', 'movement', 'all-orders', 'prices', 'orcamento-financeiro', 'orc-pendentes',
    'fornecedores-cadastro', 'fornecedores-consulta', 'kanban', 'stock-view', 'inventario', 'transferencias', 'percapita', 'my-orders',
    'var-solicitacoes', ..._MOD_PAGES],
  financeiro: ['financeiro-compras', 'fornecedores-cadastro', 'fornecedores-consulta', 'var-solicitacoes', ..._MOD_PAGES],
  escritorio: ['var-solicitacoes', ..._MOD_PAGES],
  csl: ['new-order', 'movement', 'all-orders', 'stock-view', 'my-orders', 'solicitar-ajuste', ..._MOD_PAGES],
  coord_csl: ['new-order', 'movement', 'all-orders', 'stock-view', 'my-orders', ..._MOD_PAGES],
  usuario: ['movement', 'my-orders', 'new-order', ..._MOD_PAGES],
};

// Perfis editáveis na tela (admin fica de fora = acesso total)
const _ROLES_EDIT = ['diretor', 'gerente', 'coordenador', 'compras', 'estoque', 'financeiro', 'escritorio', 'csl', 'coord_csl', 'usuario'];
const _ROLES_ROTULO = { diretor: 'Diretor', gerente: 'Gerente', coordenador: 'Coordenador', compras: 'Compras', estoque: 'Estoque', financeiro: 'Financeiro', escritorio: 'Escritório', csl: 'CSL', coord_csl: 'Coord. CSL', usuario: 'Usuário' };

// Conjunto de páginas permitidas p/ um perfil: banco → fallback. 'ALL' p/ admin.
// Se existe snapshot salvo no banco pro perfil, ele é a fonte da verdade
// inteira (inclusive páginas de módulo) — a tela Permissões monta os
// checkboxes a partir da própria sidebar, então qualquer página nova já
// aparece lá (desmarcada) na primeira vez que o admin abrir a tela; não
// precisa mais forçar _MOD_PAGES sempre aberta por baixo dos panos, e isso
// permitia desmarcar Passagens/Fretes/Diretoria sem efeito nenhum.
// O Painel de Fornecedores acompanha a Consulta (permissões salvas antes dele não o listam).
const _comPainelForn = ps => { if (ps?.has('fornecedores-consulta')) ps.add('fornecedores-painel'); return ps; };
function permSetDe(role) {
  if (role === 'admin') return 'ALL';
  // Perfil criado na tela Usuários → Perfis: só as abas marcadas (se não carregou, nada).
  if (String(role).startsWith('p_')) return _comPainelForn(new Set(window.PERFIS?.[role]?.paginas || []));
  const ajuste = window.PERFIS?.[role];
  if (ajuste && Object.keys(ajuste.modulos || {}).length) {
    // Perfil antigo com abas escolhidas na tela; o que não é escolhível (usuários etc.) continua como era.
    const ps = new Set(ajuste.paginas || []), padrao = _permPadrao(role);
    ['users', 'produtividade', 'minha-rotina', 'permissoes'].forEach(p => { if (padrao?.has(p)) ps.add(p); });
    return _comPainelForn(ps);
  }
  return _permPadrao(role);
}
function _permPadrao(role) {
  const m = window.PERMISSOES;
  const fb = window.FALLBACK_PERMS && window.FALLBACK_PERMS[role];
  const base = m && m[role] ? m[role] : fb;         // Set vindo do banco, senão a matriz padrão
  if (!base) return null;                           // perfil desconhecido: não bloqueia
  const ps = new Set(base);
  // Patrimônio: regra fixa (só direção, gerência e coordenação), igual à do banco.
  const pat = ['diretor', 'gerente', 'coordenador'].includes(role);
  ['pat-painel', 'pat-inventario', 'pat-locais', 'pat-tipos'].forEach(p => (pat ? ps.add(p) : ps.delete(p)));
  return _comPainelForn(ps);
}
window.permSetDe = permSetDe;

async function carregarPermissoes() {
  if (typeof carregarPerfis === 'function') await carregarPerfis();
  try {
    const snap = await db.collection('role_permissions').get();
    const map = {};
    snap.docs.forEach(d => {
      const pages = d.data().pages;
      map[d.id] = new Set(Array.isArray(pages) ? pages : []);
    });
    window.PERMISSOES = map;                         // {} se a tabela estiver vazia
  } catch (e) {
    console.warn('Permissões: usando matriz padrão (tabela indisponível).', e.message);
    window.PERMISSOES = null;                        // força fallback
  }
}
window.carregarPermissoes = carregarPermissoes;

// Aplica as permissões à barra lateral: esconde itens não permitidos, seções
// vazias e botões de módulo sem nenhuma página liberada. Roda DEPOIS do showApp.
function aplicarPermissoesSidebar(role) {
  const livre = typeof usrPerfilAjustado === 'function' && usrPerfilAjustado(role);   // abas escolhidas em Usuários → Perfis
  const mods = livre ? usrModulos(window.PERFIS?.[role]) : {};
  const vePat = livre ? !!mods.patrimonio : ['admin', 'diretor', 'gerente', 'coordenador'].includes(role);
  document.body.classList.toggle('pat-so-ver', livre && !!mods.patrimonio && mods.patrimonio !== 'alterar');
  ['btn-mod-patrimonio', 'sidebar-patrimonio'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = vePat ? '' : 'none'; });
  const ps = permSetDe(role);
  if (ps === 'ALL' || ps == null) return;           // admin/desconhecido: showApp decide
  if (livre) return _aplicarPerfilLivre(ps, mods, role);
  document.querySelectorAll('#sidebar .sidebar-item[data-page]').forEach(it => {
    it.style.display = (ps.has(it.dataset.page) || it.dataset.page === 'minha-rotina') ? '' : 'none';
  });
  document.querySelectorAll('#sidebar .sidebar-section').forEach(sec => {
    const algum = [...sec.querySelectorAll('.sidebar-item[data-page]')].some(it => it.style.display !== 'none');
    if (!algum) sec.style.display = 'none';          // some se ficou sem itens p/ o perfil
  });
  document.querySelectorAll('.modulo-btn').forEach(btn => {
    if (btn.id === 'btn-mod-coord') return; // visibilidade controlada pelo 02-auth.js por perfil
    const mod = btn.dataset.mod;
    const paginas = [...document.querySelectorAll(`#sidebar .sidebar-section[data-modulo="${mod}"] .sidebar-item[data-page]`)].map(i => i.dataset.page);
    btn.style.display = paginas.some(p => ps.has(p)) ? '' : 'none';
  });
}
window.aplicarPermissoesSidebar = aplicarPermissoesSidebar;

// Abas escolhidas na tela: ignora as regras fixas por cargo e mostra exatamente o marcado, no módulo marcado.
function _aplicarPerfilLivre(ps, mods, role) {
  const gestao = ['diretor', 'gerente', 'coordenador'].includes(role);
  const fixas = ['users', 'produtividade', 'permissoes'];
  // Centro de custo, consumo etc. têm cópia em Suprimentos: só viram módulo Coordenador se houver algo exclusivo dele.
  const gemeas = new Set([...document.querySelectorAll('#sidebar .sidebar-item.so-operacional')].map(i => i.dataset.page));
  const soCoord = [...document.querySelectorAll('#sidebar .sidebar-section[data-modulo="coord"] .sidebar-item[data-page]')]
    .some(i => ps.has(i.dataset.page) && !gemeas.has(i.dataset.page) && !fixas.includes(i.dataset.page));
  const comoGestao = gestao || (!!mods.coord && (soCoord || !mods.suprimentos));
  document.getElementById('sidebar')?.classList.toggle('nivel-gestao', comoGestao);
  const comItens = new Set(), vistas = new Set();   // vistas: não repete a mesma aba no módulo
  document.querySelectorAll('#sidebar .sidebar-section').forEach(sec => {
    if (sec.id === 'sidebar-minha-rotina') { if (sec.style.display !== 'none' && !role.startsWith('p_')) comItens.add(sec.dataset.modulo); return; }
    const mod = sec.dataset.modulo;
    const repetida = sec.id === 'sidebar-usuario' || sec.id === 'sidebar-csl';   // cópias das telas de Suprimentos
    let algum = false;
    sec.querySelectorAll('.sidebar-item').forEach(it => {
      const pg = it.dataset.page;
      // itens sem data-page não são escolhíveis: só a gestão continua vendo, como antes
      let ver = !repetida && (!pg ? gestao && !!mods[mod] : fixas.includes(pg) ? ps.has(pg) : !!mods[mod] && ps.has(pg));
      const oculto = it.classList.contains(comoGestao ? 'so-operacional' : 'so-gestao');
      if (ver && pg && !oculto) { if (vistas.has(mod + pg)) ver = false; else vistas.add(mod + pg); }
      it.style.display = ver ? '' : 'none';
      if (ver && !oculto) { algum = true; comItens.add(mod); }
    });
    sec.style.display = algum ? '' : 'none';
  });
  document.querySelectorAll('.modulo-btn').forEach(btn => { btn.style.display = comItens.has(btn.dataset.mod) ? '' : 'none'; });
}

// ── Tela de gestão de permissões (admin) ──
function loadPermissoesUI() {
  const cont = document.getElementById('permissoes-conteudo');
  if (!cont) return;

  // páginas a partir da própria sidebar (dedupe global; ignora 'permissoes')
  const vistas = new Set();
  const grupos = [];
  document.querySelectorAll('#sidebar .sidebar-section').forEach(sec => {
    const titulo = sec.querySelector('.sidebar-section-title')?.textContent.trim() || '—';
    const itens = [];
    sec.querySelectorAll('.sidebar-item[data-page]').forEach(it => {
      const pg = it.dataset.page;
      if (pg === 'permissoes' || vistas.has(pg)) return;
      vistas.add(pg);
      itens.push({ page: pg, label: it.textContent.trim().replace(/\s+/g, ' ') });
    });
    if (itens.length) grupos.push({ titulo, itens });
  });

  // Todos os perfis (os mesmos de Usuários → Perfis), menos os excluídos.
  const perfis = _usrTodos().filter(r => !window.PERFIS?.[r]?.oculto);
  // Perfil com abas escolhidas em Usuários → Perfis (e o Admin) aparece aqui só para consulta.
  const travado = r => r === 'admin' || usrPerfilAjustado(r);
  const acesso = {}; perfis.forEach(r => acesso[r] = permSetDe(r));
  const tem = (r, pg) => r === 'admin' || !!acesso[r]?.has(pg);

  let html = `<div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
    <label style="font-weight:700;">Ver perfil:</label>
    <select class="form-select" id="perm-perfil" style="width:auto;min-width:220px;" onchange="permFiltrar()"><option value="">Todos os perfis</option>${perfis.map(r => `<option value="${r}">${usrIcone(r)} ${frtEsc(usrRotulo(r))}</option>`).join('')}</select>
    <label id="perm-so-wrap" style="display:none;gap:6px;align-items:center;"><input type="checkbox" id="perm-so" onchange="permFiltrar()"> Mostrar só o que ele acessa</label>
    <button class="btn btn-outline btn-sm" id="perm-editar" style="display:none;" onclick="usrEditarPerfil(document.getElementById('perm-perfil').value)">✏️ Editar este perfil</button>
  </div>
  <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;">Colunas com 🔒 são só para consulta aqui: esses perfis são ajustados em Editar.</div>
  <div class="perm-scroll"><table class="perm-table"><thead><tr><th class="perm-pg">Página</th>`;
  perfis.forEach(r => html += `<th data-col="${r}">${frtEsc(usrRotulo(r))}${travado(r) ? ' 🔒' : ''}</th>`);
  html += '</tr></thead><tbody>';
  grupos.forEach(g => {
    html += `<tr class="perm-sec"><td colspan="${perfis.length + 1}">${frtEsc(g.titulo)}</td></tr>`;
    g.itens.forEach(it => {
      html += `<tr class="perm-linha" data-page="${it.page}"><td class="perm-pg">${frtEsc(it.label)}<div class="perm-key">${it.page}</div></td>`;
      perfis.forEach(r => {
        // Patrimônio segue regra própria nos perfis antigos: muda-se em Editar.
        const fixo = travado(r) || it.page.startsWith('pat-');
        html += `<td data-col="${r}"><input type="checkbox" data-role="${r}" data-page="${it.page}"${tem(r, it.page) ? ' checked' : ''}${fixo ? ' disabled' : ''}></td>`;
      });
      html += '</tr>';
    });
  });
  html += '</tbody></table></div>';
  cont.innerHTML = html;
}
// Mostra um perfil de cada vez (só esconde colunas: o que foi marcado e não salvo continua).
function permFiltrar() {
  const cont = document.getElementById('permissoes-conteudo');
  const r = document.getElementById('perm-perfil').value;
  const so = !!r && document.getElementById('perm-so').checked;
  document.getElementById('perm-so-wrap').style.display = r ? 'flex' : 'none';
  document.getElementById('perm-editar').style.display = r ? '' : 'none';
  cont.querySelectorAll('[data-col]').forEach(el => { el.style.display = !r || el.dataset.col === r ? '' : 'none'; });
  cont.querySelector('.perm-table').style.minWidth = r ? '0' : '';
  cont.querySelectorAll('tr.perm-linha').forEach(tr => {
    const marcada = !so || tr.querySelector(`input[data-role="${r}"]`).checked;
    tr.style.display = marcada ? '' : 'none';
  });
  // título de grupo sem nenhuma linha visível some junto
  cont.querySelectorAll('tr.perm-sec').forEach(sec => {
    let tr = sec.nextElementSibling, algum = false;
    while (tr && !tr.classList.contains('perm-sec')) { if (tr.style.display !== 'none') algum = true; tr = tr.nextElementSibling; }
    sec.style.display = algum ? '' : 'none';
    sec.firstElementChild.colSpan = r ? 2 : sec.parentElement.parentElement.querySelectorAll('thead th').length;
  });
}
window.permFiltrar = permFiltrar;
window.loadPermissoesUI = loadPermissoesUI;

async function salvarPermissoes() {
  const btn = document.getElementById('perm-salvar');
  if (btn) { btn.disabled = true; btn.textContent = 'Salvando…'; }
  try {
    // Só os perfis editáveis nesta tela (os com 🔒 não são regravados).
    const porRole = {};
    document.querySelectorAll('#permissoes-conteudo input[type=checkbox][data-role]').forEach(cb => {
      const r = cb.dataset.role;
      if (r === 'admin' || usrPerfilAjustado(r)) return;
      porRole[r] = porRole[r] || [];
      if (cb.checked) porRole[r].push(cb.dataset.page);
    });
    for (const r of Object.keys(porRole)) {
      await db.collection('role_permissions').doc(r).set({
        pages: porRole[r],
        atualizadoPor: (typeof currentUserData !== 'undefined' && currentUserData?.name) || null,
        atualizadoEm: firebase.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    await carregarPermissoes();
    showToast('✅ Permissões salvas. Cada usuário verá a mudança no próximo login.');
  } catch (e) {
    console.error(e);
    showToast('❌ Erro ao salvar: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Salvar permissões'; }
  }
}
window.salvarPermissoes = salvarPermissoes;

// Altura real da faixa de módulos (ela quebra em várias linhas em telas estreitas): o menu lateral e a página começam abaixo dela.
(function () {
  const bar = document.getElementById('modbar');
  if (!bar) return;
  const ajustar = () => document.documentElement.style.setProperty('--modbar-h', bar.offsetHeight + 'px');
  if (window.ResizeObserver) new ResizeObserver(ajustar).observe(bar);
  window.addEventListener('resize', ajustar);
  ajustar();
})();

/* ══ Módulos em ordem alfabética, todos do mesmo tamanho e com as linhas equilibradas ══ */
// Quantas colunas usar: de preferência um divisor da quantidade (todas as linhas iguais).
function colunasModulos(qtd, largura, minima, vao) {
  const max = Math.max(1, Math.min(qtd, Math.floor((largura + vao) / (minima + vao))));
  for (let c = max; c >= Math.ceil(max / 2); c--) if (qtd % c === 0) return c;
  return Math.ceil(qtd / Math.ceil(qtd / max));   // quantidade que não divide: diferença mínima entre as linhas
}
function organizarModulos() {
  const faixa = document.getElementById('modulo-switcher');
  if (!faixa) return;
  const nome = b => b.textContent.trim().replace(/^[^\p{L}]+/u, '');
  const atuais = [...faixa.querySelectorAll('.modulo-btn')];
  const ordem = [...atuais].sort((a, b) => nome(a).localeCompare(nome(b), 'pt-BR'));
  if (ordem.some((b, i) => b !== atuais[i])) ordem.forEach(b => faixa.appendChild(b));
  const visiveis = ordem.filter(b => b.style.display !== 'none').length;
  if (!visiveis) return;
  const estreita = window.innerWidth <= 768;
  [[faixa, estreita ? 100 : 150, 8], [document.getElementById('inicio-modulos'), 140, 14]].forEach(([el, min, vao]) => {
    if (el && el.clientWidth) el.style.setProperty('--mod-cols', colunasModulos(visiveis, el.clientWidth, min, vao));
  });
}
window.organizarModulos = organizarModulos;
(function () {
  const faixa = document.getElementById('modulo-switcher');
  if (!faixa) return;
  // permissões mostram/escondem botões depois do login: recalcula quando isso acontece
  new MutationObserver(ms => { if (ms.some(m => m.target !== faixa)) organizarModulos(); })
    .observe(faixa, { subtree: true, attributes: true, attributeFilter: ['style'] });
  if (window.ResizeObserver) new ResizeObserver(() => organizarModulos()).observe(faixa);
  window.addEventListener('resize', organizarModulos);
  organizarModulos();
})();
