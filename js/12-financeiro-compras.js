// Extraído de index.html (financeiro compras + pagamentos + conta azul + theme toggle) em 2026-07-27
// ─────────────────────────────────────────────
// 💰  MÓDULO FINANCEIRO — COMPRAS
// ─────────────────────────────────────────────

let finDados = [];         // todos os registros carregados
let finFiltrados = [];     // após filtros
let finChartForn = null;
let finChartClass = null;
let finChartMensal = null;
let finPreviewDados = [];  // dados lidos do Excel antes de importar

const FMT_FIN = v => 'R$ ' + (parseFloat(v)||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});

// compras_financeiro.pago vem com convenções diferentes por módulo (Suprimentos
// grava 'Sim'/'Não'; Passagens, migrado da coleção antiga, grava 'Pago'/'Pendente').
// Normaliza toda LEITURA por aqui — a escrita continua canônica ('Sim'/'').
const FIN_PAGO = v => v === 'Sim' || v === 'Pago';

const _FIN_MESES_UP = ['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'];
function _finDataBR(v) {
  if (!v) return '';
  const s = String(v.toDate ? v.toDate().toISOString() : v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}
const FIN_CLASS_MAP = {
  'Proteína': 'Alimentação - Proteínas - Casas',
  'Proteina': 'Alimentação - Proteínas - Casas',
  'Cereal':   'Alimentação - Cereais - Casas',
  'Higiene':  'Mat de Limpeza e Higiene - Casas e Centros S',
  'Diverso':  'Diversos',
  'Diversas': 'Diversos',
  'Gás':      'Alimentação - Cereais - Casas',
  'Gas':      'Alimentação - Cereais - Casas',
};

function excelSerialToDate(serial) {
  if (!serial || isNaN(serial)) return null;
  const date = new Date((serial - 25569) * 86400 * 1000);
  return date;
}

// Vencimento novo é gravado como ISO (aaaa-mm-dd); na tela sempre dd/mm/aaaa.
function vencBR(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (s || '');
}
window.vencBR = vencBR;

function excelDateToStr(serial) {
  const d = excelSerialToDate(serial);
  if (!d) return '—';
  return d.toLocaleDateString('pt-BR');
}

// Padroniza o mês pro mesmo formato usado em todo o sistema (nome completo,
// maiúsculo — ver _FIN_MESES_UP). Prioriza derivar da data de compra (sempre
// confiável) em vez do texto da planilha, que já veio em formatos diferentes
// ("set.", "SETEMBRO", "Setembro") e quebrava o filtro por mês (comparação
// é exata — "SET." nunca bate com a opção "SETEMBRO" do filtro).
const _FIN_MES_ABREV = {
  'JAN':'JANEIRO','JAN.':'JANEIRO', 'FEV':'FEVEREIRO','FEV.':'FEVEREIRO',
  'MAR':'MARÇO','MAR.':'MARÇO', 'ABR':'ABRIL','ABR.':'ABRIL',
  'MAI':'MAIO','MAI.':'MAIO', 'JUN':'JUNHO','JUN.':'JUNHO',
  'JUL':'JULHO','JUL.':'JULHO', 'AGO':'AGOSTO','AGO.':'AGOSTO',
  'SET':'SETEMBRO','SET.':'SETEMBRO', 'OUT':'OUTUBRO','OUT.':'OUTUBRO',
  'NOV':'NOVEMBRO','NOV.':'NOVEMBRO', 'DEZ':'DEZEMBRO','DEZ.':'DEZEMBRO',
};
function _finNormalizarMes(rawMes, dataSerial) {
  const d = excelSerialToDate(dataSerial);
  if (d && !isNaN(d.getTime())) return _FIN_MESES_UP[d.getMonth()];
  const up = String(rawMes || '').toUpperCase().trim();
  return _FIN_MES_ABREV[up] || up;
}

// Data do lançamento em ms, qualquer que seja o formato gravado: ISO (dataCompra),
// texto dd/mm/aaaa ou m/d/aa (Passagens), ou dataCompraSerial — que veio em
// serial Excel (dias) da importação e em ms dos lançamentos automáticos.
function _finDataMs(d) {
  if (d.dataCompra) {
    const t = new Date(String(d.dataCompra)).getTime();
    if (!isNaN(t)) return t;
  }
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(String(d.dataCompraStr || '').trim());
  if (m) {
    let a = +m[1], b = +m[2], y = +m[3];
    const curto = m[3].length === 2;
    if (curto) y += 2000;
    const usa = a > 12 ? false : b > 12 ? true : curto;
    const t = new Date(y, (usa ? a : b) - 1, usa ? b : a).getTime();
    if (!isNaN(t)) return t;
  }
  const s = Number(d.dataCompraSerial);
  if (s > 0) return s > 1e7 ? s : (s - 25569) * 86400000;
  return 0;
}

// Mês/ano do lançamento: o gravado, ou derivado da data quando vier vazio
// (sem isso o lançamento some de qualquer filtro de mês/ano).
function _finMes(d) {
  const raw = String(d.mes || '').toUpperCase().trim();
  if (raw) return _FIN_MES_ABREV[raw] || raw;
  const t = _finDataMs(d);
  return t ? _FIN_MESES_UP[new Date(t).getMonth()] : '';
}
function _finAno(d) {
  if (d.ano) return String(d.ano);
  const t = _finDataMs(d);
  return t ? String(new Date(t).getFullYear()) : '';
}
// Dia em que o pedido foi realizado: a data embutida no código (OB-...-AAAAMMDD-NNN) tem prioridade;
// sem ela, usa a data da compra do lançamento. '' se não houver nenhuma.
function _finDiaPedido(d) {
  const m = /-(20\d{2})(\d{2})(\d{2})-\d+/.exec(String(d.pedidoRef || ''));
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return `${m[3]}/${m[2]}/${m[1]}`;
  const t = _finDataMs(d);
  return t ? new Date(t).toLocaleDateString('pt-BR') : '';
}
function _finDataExibicao(d) {
  const t = _finDataMs(d);
  return t ? new Date(t).toLocaleDateString('pt-BR') : (d.dataCompraStr || '—');
}

// Classificação chega com variações de acento/caixa/plural ("Proteína"/
// "Proteina", "Gás"/"GÁS", "Diverso"/"Diversas"/"Diversos").
function _finClassNorm(s) {
  const n = String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  return /^divers[oa]s?$/.test(n) ? 'diversos' : n;
}

// Dias de atraso de um lançamento, pela DATA do vencimento (texto ISO; senão o serial) contra o dia LOCAL de hoje.
// >0 atrasado · 0 vence hoje · <0 ainda no prazo · null sem vencimento. Antes comparava o serial inteiro com a hora
// corrente em UTC: às vezes marcava vencido antes da hora e linhas com o mesmo vencimento ficavam com cores diferentes.
function _finHojeSerial() { const n = new Date(); return Math.floor(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / 86400000) + 25569; }
function _finDiasAtraso(d) {
  let ser = null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d.vencimentoStr || ''));
  if (m) ser = Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) + 25569;
  else if (d.vencimentoSerial) ser = Math.floor(Number(d.vencimentoSerial));
  return ser == null ? null : _finHojeSerial() - ser;
}

// ── Inicializa a página ────────────────────────────────────
async function initFinanceiroCompras() {
  finSetTab('painel', document.getElementById('fin-tab-painel'));
  // Sempre recarrega: o cache só era preenchido uma vez por sessão, então um
  // fornecedor cadastrado depois (ex.: Jean Veleiros) não aparecia no filtro.
  if (typeof suppliersCache !== 'undefined') {
    try { const snap = await db.collection('suppliers').orderBy('nome').get(); suppliersCache = snap.docs.map(d => ({ id: d.id, ...d.data() })); }
    catch (e) { console.error('suppliers (limite de crédito):', e); }
  }
  await finCarregarDados();
  await finCarregarNFs();
  pagInicializar();
}

// Mostra limite/utilizado/disponível do fornecedor selecionado no filtro —
// pra saber, na hora de decidir um pagamento, se ainda há crédito com ele.
// suppliers.limite/utilizado é cadastro manual (Suprimentos > Fornecedores);
// não é recalculado a partir do financeiro real, só exibido aqui.
function finAtualizarCreditoFornecedor() {
  const painel = document.getElementById('fin-forn-credito');
  if (!painel) return;
  const nomeSel = v('fin-filtro-forn');
  if (!nomeSel || typeof suppliersCache === 'undefined') { painel.style.display = 'none'; return; }
  const s = suppliersCache.find(x => (x.nome || '').trim().toLowerCase() === nomeSel.trim().toLowerCase());
  if (!s) { painel.style.display = 'none'; return; }

  const limite = parseFloat(s.limite) || 0;
  const utilizado = parseFloat(s.utilizado) || 0;
  const disponivel = limite - utilizado;
  const pct = limite > 0 ? Math.min(100, (utilizado / limite) * 100) : 0;

  document.getElementById('fin-forn-credito-nome').textContent = s.nome;
  document.getElementById('fin-forn-credito-limite').textContent = limite > 0 ? FMT_FIN(limite) : 'Sem limite cadastrado';
  document.getElementById('fin-forn-credito-utilizado').textContent = FMT_FIN(utilizado);
  const elDisp = document.getElementById('fin-forn-credito-disponivel');
  elDisp.textContent = limite > 0 ? FMT_FIN(disponivel) : '—';
  elDisp.style.color = limite > 0 && disponivel < 0 ? 'var(--danger,#dc2626)' : '';
  const bar = document.getElementById('fin-forn-credito-bar');
  bar.style.width = pct.toFixed(1) + '%';
  bar.style.background = pct >= 100 ? 'var(--danger,#dc2626)' : pct >= 80 ? 'var(--warn,#d97706)' : 'var(--lumen)';
  painel.style.display = '';
}

function finSetTab(tab, btn) {
  ['painel','upload','nfs','conf','pagamentos','saldo'].forEach(t => {
    const content = document.getElementById('fin-tab-content-' + t);
    if (content) content.style.display = t === tab ? '' : 'none';
  });
  if (tab === 'conf' && typeof confNFAbrir === 'function') confNFAbrir();
  if (tab === 'saldo' && typeof finCarregarSaldoDevedor === 'function') finCarregarSaldoDevedor();
  document.querySelectorAll('.fin-tab-btn').forEach(b => {
    b.style.color = 'var(--text-muted)';
    b.style.fontWeight = '600';
    b.style.borderBottom = '2px solid transparent';
  });
  if (btn) {
    btn.style.color = 'var(--lumen)';
    btn.style.fontWeight = '700';
    btn.style.borderBottom = '2px solid var(--lumen)';
  }
}

// Completa o vencimento de cada lançamento, só em memória (não grava nada):
//  1) lançamento novo só tem vencimentoStr (data) e não o número de série que as contas usam para "vencido"
//     e "próximo vencimento" → calcula o número a partir da data;
//  2) lançamento sem vencimento nenhum → estima: data da compra + prazo do cadastro do fornecedor
//     (marcado como _vencEstimado, e a tela mostra "estimado").
function _finCompletarVencimentos(lista) {
  const serialDeData = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 86400000) + 25569;
  const isoDeSerial = s => { const dt = new Date(Math.round((s - 25569) * 86400000)); return dt.toISOString().slice(0, 10); };
  const sups = (typeof suppliersCache !== 'undefined' && Array.isArray(suppliersCache)) ? suppliersCache : [];
  const prazoDe = d => {
    let s = d.fornecedorId ? sups.find(x => x.id === d.fornecedorId) : null;
    if (!s) { const nome = _finNomeResolvido(d.fornecedor); s = sups.find(x => _finNomeResolvido(x.nome) === nome || x.nome === d.fornecedor); }
    if (s && s.prazo != null && s.prazo !== '') return s.prazo === 'a_vista' ? 0 : (parseInt(s.prazo) || 0);
    return parseInt(d.diasPrazo) || null;
  };
  lista.forEach(d => {
    d._vencOrig = d.vencimentoStr || ''; d._vencSerOrig = d.vencimentoSerial || null;   // valores gravados, antes do cálculo em memória
    // A data que aparece na tela é a do TEXTO (vencimentoStr); o serial gravado podia ficar velho quando o vencimento era
    // alterado só no texto (NF/boleto), e aí a ordenação e as cores "atrasado" divergiam do que o usuário via.
    const str = String(d.vencimentoStr || '').trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
    if (m) { d.vencimentoSerial = serialDeData(+m[1], +m[2], +m[3]); return; }
    m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str);
    if (m) { d.vencimentoSerial = serialDeData(+m[3], +m[2], +m[1]); return; }
    if (d.vencimentoSerial) return;
    if (str && str !== '—') return;
    const dias = prazoDe(d);
    if (dias == null) return;
    // Base = dia do PEDIDO (data embutida no código OB-...-AAAAMMDD-NNN), igual à planilha de Solicitar Pagamento.
    // A "data da compra" gravada no lançamento é o dia em que a NF foi lançada, que pode ser semanas depois do pedido.
    let base = 0;
    const mp = /-(20\d{2})(\d{2})(\d{2})-\d+/.exec(String(d.pedidoRef || ''));
    if (mp && +mp[2] >= 1 && +mp[2] <= 12 && +mp[3] >= 1 && +mp[3] <= 31) base = serialDeData(+mp[1], +mp[2], +mp[3]);
    if (!base) { const ms = _finDataMs(d); if (ms > 0) { const t = new Date(ms); base = serialDeData(t.getFullYear(), t.getMonth() + 1, t.getDate()); } }
    if (!base) { const c = d.createdAt && d.createdAt.toDate ? d.createdAt.toDate() : (d.createdAt ? new Date(d.createdAt) : null); if (c && !isNaN(c)) base = c.getTime() / 86400000 + 25569; }
    if (!base) return;
    d.vencimentoSerial = Math.floor(base) + dias;
    d.vencimentoStr = isoDeSerial(d.vencimentoSerial);
    d._vencEstimado = true;
  });
}

// ── Carrega dados do Firestore ─────────────────────────────
async function finCarregarDados() {
  try {
    const snap = await db.collection('compras_financeiro').orderBy('dataCompraSerial','asc').get();
    // Fretes já entra aqui direto (sincronizado por sincronizarFretesFinanceiro/
    // frtSincronizarFinanceiro em compras_financeiro, modulo='frete') — não
    // precisa mais de uma view paralela lida direto de 'fretes': isso duplicava
    // cada frete (a linha sincronizada de verdade + uma linha fantasma cujo id
    // não existia em compras_financeiro, então marcar pago nela não fazia nada).
    // Lançamentos de Suprimentos/Passagens (a partir de 10/10/2026) só chegam ao Financeiro
    // depois de "Solicitar Pagamento" no módulo de origem (migration 046).
    finDados = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(d => !(d.aguardaSolicitacao && !d.pagamentoSolicitadoEm));
    // Precisa dos fornecedores carregados ANTES de popular/filtrar por nome
    // resolvido — sem isso "Grandes Viagens" e "GRANDES VIAGENS TURISMO LTDA"
    // aparecem como opções (e filtros) separados, mesmo já sendo o mesmo
    // fornecedor no Saldo Devedor.
    await _caGarantirFornecedores();
    _finCompletarVencimentos(finDados);
    finPopularFiltrosDinamicos();
    finAplicarFiltros();
  } catch(e) {
    console.error('finCarregarDados:', e);
    const tb = document.getElementById('fin-tbody');
    if (e.code === 'permission-denied' || (e.message && e.message.includes('permission'))) {
      if (tb) tb.innerHTML = `<tr><td colspan="10" style="text-align:center;padding:32px;">
        <div style="color:var(--danger);font-weight:700;font-size:15px;margin-bottom:8px;">⚠️ Sem permissão de acesso</div>
        <div style="color:var(--text-muted);font-size:13px;">A coleção <b>compras_financeiro</b> ainda não tem regras de acesso no Firebase.<br>
        Adicione a regra abaixo no <b>Firestore → Regras</b> do console Firebase:<br><br>
        <code style="background:var(--bg);padding:6px 10px;border-radius:6px;font-size:12px;display:inline-block;text-align:left;">
match /compras_financeiro/{doc} {<br>
&nbsp;&nbsp;allow read, write: if request.auth != null;
<br>}</code></div>
      </td></tr>`;
      showToast('⚠️ Sem permissão no Firebase. Verifique as Regras do Firestore.');
    } else {
      if (tb) tb.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:20px;color:var(--danger);">Erro ao carregar dados. Importe o histórico primeiro.</td></tr>';
    }
    finAtualizarStats([]);
  }
}

// Nome resolvido (cadastro canônico via CNPJ/apelidos/aliases — mesma lógica
// do Saldo Devedor, _cdNomeResolvido em js/22-coord-dashboard.js) por trás de
// cada texto livre gravado em compras_financeiro.fornecedor. Sem isso, cada
// grafia diferente do mesmo fornecedor vira uma opção de filtro separada.
function _finNomeResolvido(nomeTexto) {
  return typeof _cdNomeResolvido === 'function' ? _cdNomeResolvido(nomeTexto, suppliersCache || []) : nomeTexto;
}

function finPopularFiltrosDinamicos() {
  // Todos os fornecedores do cadastro entram no filtro, mesmo sem lançamento
  // ainda, mais os nomes em texto livre que aparecem nos lançamentos.
  const cadastrados = (typeof suppliersCache !== 'undefined' ? suppliersCache : []).map(s => (s.nome || '').trim());
  const forns = [...new Set([...finDados.map(d => _finNomeResolvido(d.fornecedor)), ...cadastrados].filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const casas  =[...new Set(finDados.map(d => d.destinatario).filter(Boolean))].sort();

  const selF = document.getElementById('fin-filtro-forn');
  const selC = document.getElementById('fin-filtro-casa');
  const selNFc = document.getElementById('fin-nf-casa');
  if (selF) {
    const atual = selF.value;
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    selF.innerHTML = '<option value="">Todos</option>' + forns.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('');
    if (atual && forns.includes(atual)) selF.value = atual;
  }
  if (selC) { const atualC = selC.value; selC.innerHTML = '<option value="">Todas</option>' + casas.map(c => `<option>${c}</option>`).join(''); if (atualC && casas.includes(atualC)) selC.value = atualC; }
  if (selNFc) { selNFc.innerHTML = '<option value="">Todas</option>' + casas.map(c => `<option>${c}</option>`).join(''); }

  // Ano e Classificação saíam de listas fixas (2024–2026 / 6 classes) que não
  // cobriam os dados reais — lançamentos de Passagem, Frete, Material de
  // Limpeza etc. nunca eram filtráveis e 2027 não existiria.
  const anos = [...new Set([...finDados.map(_finAno).filter(Boolean), String(new Date().getFullYear())])].sort();
  ['fin-filtro-ano', 'pag-filtro-ano'].forEach(id => {
    const el = document.getElementById(id); if (!el) return;
    const atual = el.value;
    el.innerHTML = '<option value="">Todos</option>' + anos.map(a => `<option>${a}</option>`).join('');
    if (atual && anos.includes(atual)) el.value = atual;
  });
  const selCls = document.getElementById('fin-filtro-class');
  if (selCls) {
    const porChave = new Map();
    finDados.forEach(d => {
      const c = String(d.classificacao || '').trim(); if (!c) return;
      const k = _finClassNorm(c);
      if (!porChave.has(k) || (/[^\x00-\x7f]/.test(c) && !/[^\x00-\x7f]/.test(porChave.get(k)))) porChave.set(k, c);
    });
    const opts = [...porChave.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const atual = selCls.value;
    selCls.innerHTML = '<option value="">Todas</option>' + opts.map(c => `<option>${c}</option>`).join('');
    if (atual && opts.includes(atual)) selCls.value = atual;
  }
}

function v(id) { const el = document.getElementById(id); return el ? el.value : ''; }

function finFiltrarBase(dados, { semModulo } = {}) {
  const mes    = v('fin-filtro-mes');
  const ano    = v('fin-filtro-ano');
  const forn   = v('fin-filtro-forn');
  const casa   = v('fin-filtro-casa');
  const cls    = v('fin-filtro-class');
  const pago   = v('fin-filtro-pago');
  const modulo = semModulo ? '' : v('fin-filtro-modulo');

  return dados.filter(d => {
    if (mes  && _finMes(d) !== mes)  return false;
    if (ano  && _finAno(d) !== String(ano)) return false;
    if (forn && _finNomeResolvido(d.fornecedor) !== forn) return false;
    if (casa && d.destinatario !== casa) return false;
    if (cls  && _finClassNorm(d.classificacao) !== _finClassNorm(cls))  return false;
    if (pago === 'Sim' && !FIN_PAGO(d.pago)) return false;
    if (pago === 'nao' && FIN_PAGO(d.pago)) return false;
    if (modulo && (d.modulo || 'suprimentos') !== modulo) return false;
    return true;
  });
}

function finAplicarFiltros() {
  finFiltrados = finFiltrarBase(finDados);

  finAtualizarStats(finFiltrados);
  finAtualizarStatsModulo(finFiltrarBase(finDados, { semModulo: true }));
  finRenderizarTabela(finFiltrados);
  finAtualizarGraficos(finFiltrados);
  finAtualizarCreditoFornecedor();
}

function finAtualizarStatsModulo(dados) {
  // Fretes agora entra em `dados` como linha de verdade (ver finCarregarDados),
  // então passa a respeitar os mesmos filtros de período/situação que
  // Suprimentos e Passagens já respeitavam.
  const porModulo = { suprimentos: { total: 0, qtd: 0 }, passagens: { total: 0, qtd: 0 }, frete: { total: 0, qtd: 0 } };
  dados.forEach(d => {
    const mod = d.modulo || 'suprimentos';
    if (!porModulo[mod]) return;
    porModulo[mod].total += parseFloat(d.valor) || 0;
    porModulo[mod].qtd += 1;
  });
  Object.entries(porModulo).forEach(([mod, { total, qtd }]) => {
    const elV = document.getElementById('fin-mod-' + mod);
    const elQ = document.getElementById('fin-mod-' + mod + '-qtd');
    if (elV) elV.textContent = FMT_FIN(total);
    if (elQ) elQ.textContent = qtd + ' registros';
  });
}

function finLimparFiltros() {
  ['fin-filtro-mes','fin-filtro-ano','fin-filtro-forn','fin-filtro-casa','fin-filtro-class','fin-filtro-pago','fin-filtro-modulo'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  finPage = 1;
  finAplicarFiltros();
}

function finAtualizarStats(dados) {
  const total = dados.reduce((s,d) => s + (parseFloat(d.valor)||0), 0);
  const pago  = dados.filter(d => FIN_PAGO(d.pago)).reduce((s,d) => s + (parseFloat(d.valor)||0), 0);
  const pend  = total - pago;
  const pctPago = total > 0 ? (pago/total*100) : 0;
  const pctPend = total > 0 ? (pend/total*100) : 0;

  const el = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  const elStyle = (id, p, v) => { const e = document.getElementById(id); if (e) e.style[p] = v; };

  el('fin-s-total', FMT_FIN(total));
  el('fin-s-qtd', dados.length + ' registros');
  el('fin-s-pago', FMT_FIN(pago));
  el('fin-s-pend', FMT_FIN(pend));
  el('fin-s-filtrados', dados.length);
  elStyle('fin-s-pago-bar', 'width', pctPago.toFixed(1) + '%');
  elStyle('fin-s-pend-bar', 'width', pctPend.toFixed(1) + '%');

  // Período
  const meses = [...new Set(dados.map(_finMes).filter(Boolean))];
  const anos  = [...new Set(dados.map(_finAno).filter(Boolean))];
  const el2 = document.getElementById('fin-s-periodo');
  if (el2) el2.textContent = meses.length > 0 ? meses.join(', ') + ' / ' + anos.join(', ') : '—';

  const cnt = document.getElementById('fin-table-count');
  if (cnt) cnt.textContent = dados.length + ' registros';
}

let finPage = 1;
function finRenderizarTabela(dados) {
  const tb = document.getElementById('fin-tbody');
  if (!tb) return;
  if (dados.length === 0) {
    tb.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:32px;color:var(--text-muted);">Nenhum registro encontrado para os filtros selecionados.</td></tr>';
    return;
  }
  const sort = document.getElementById('fin-sort')?.value || 'data-desc';
  dados = dados.slice().sort((a, b) => {
    if (sort === 'data-asc')   return _finDataMs(a) - _finDataMs(b);
    if (sort === 'alpha')      return String(a.fornecedor||'').localeCompare(String(b.fornecedor||''), 'pt-BR');
    if (sort === 'valor-desc') return (Number(b.valor)||0) - (Number(a.valor)||0);
    if (sort === 'valor-asc')  return (Number(a.valor)||0) - (Number(b.valor)||0);
    return _finDataMs(b) - _finDataMs(a); // data-desc
  });
  const pagObj = paginar(dados, finPage);
  tb.innerHTML = pagObj.itens.map(d => {
    const isPago = FIN_PAGO(d.pago);
    const badge = isPago
      ? `<button onclick="finTogglePago('${d.id}',false)" title="Clique para marcar como pendente"
           style="background:var(--ok-bg);color:var(--ok);border:1px solid var(--ok);border-radius:20px;padding:4px 12px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;">✅ Pago</button>`
      : `<button onclick="finTogglePago('${d.id}',true)" title="Clique para marcar como pago"
           style="background:var(--warn-bg);color:var(--warn);border:1px solid var(--warn);border-radius:20px;padding:4px 12px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;">⏳ Pendente</button>`;
    const badgeSP = d.lancadoSP === 'Sim'
      ? '<span class="fin-badge-pago">✅</span>'
      : '<span style="color:var(--text-muted);font-size:11px;">—</span>';
    const rowBg = !isPago && (_finDiasAtraso(d) != null) && _finDiasAtraso(d) >= 0 ? 'background:rgba(198,40,40,0.07);' : '';
    return `<tr style="${rowBg}">
      <td style="font-weight:700;">${d.fornecedor||'—'} <button onclick="finVerOrigem('${d.id}')" title="Ver detalhes do pedido" style="background:var(--surface);border:1px solid var(--border);border-radius:5px;cursor:pointer;font-size:13px;padding:2px 6px;vertical-align:middle;color:#fff;">👁️ Ver</button> <button onclick="finAbrirEdicaoLancamento('${d.id}')" title="Editar lançamento" style="background:var(--surface);border:1px solid var(--border);border-radius:5px;cursor:pointer;font-size:13px;padding:2px 6px;vertical-align:middle;color:#fff;">✏️ Editar</button></td>
      <td><span class="block-badge">${d.classificacao||'—'}</span></td>
      <td>${d.destinatario||'—'}</td>
      <td style="font-size:11px;color:var(--text-muted);">${_finMes(d)}/${_finAno(d)}</td>
      <td style="font-size:11px;">${_finDataExibicao(d)}</td>
      <td style="font-size:11px;">${vencBR(d.vencimentoStr)||'—'}</td>
      <td style="text-align:center;font-size:11px;color:var(--text-muted);">${d.diasPrazo||'—'}d</td>
      <td class="td-r" style="color:var(--lumen);">${FMT_FIN(d.valor)}</td>
      <td style="text-align:center;">${badge}</td>
      <td style="text-align:center;">${badgeSP}</td>
    </tr>`;
  }).join('') + `<tr><td colspan="10" style="padding:0;">${paginacaoHTML(pagObj, 'finGoToPage')}</td></tr>`;
}
function finGoToPage(p) { finPage = p; finRenderizarTabela(finFiltrados); }
window.finGoToPage = finGoToPage;

function finAtualizarGraficos(dados) {
  // Gráfico por Fornecedor
  const porForn = {};
  dados.forEach(d => { porForn[d.fornecedor||'Outros'] = (porForn[d.fornecedor||'Outros']||0) + (parseFloat(d.valor)||0); });
  const fornEntries = Object.entries(porForn).sort((a,b) => b[1]-a[1]).slice(0,8);

  const ctx1 = document.getElementById('fin-chart-forn');
  if (ctx1) {
    if (finChartForn) finChartForn.destroy();
    finChartForn = new Chart(ctx1, {
      type: 'bar',
      data: {
        labels: fornEntries.map(([k]) => k),
        datasets: [{ label: 'Total (R$)', data: fornEntries.map(([,v]) => v),
          backgroundColor: ['#2B9FA8','#3BB5BF','#E8C832','#1A7A44','#C0392B','#7B68EE','#FF8C00','#20B2AA'] }]
      },
      options: { responsive: true, plugins: { legend: { display: false } },
        scales: { y: { ticks: { callback: v => 'R$'+Math.round(v/1000)+'k' } } } }
    });
  }

  // Gráfico por Classificação
  const porClass = {};
  dados.forEach(d => { porClass[d.classificacao||'Outros'] = (porClass[d.classificacao||'Outros']||0) + (parseFloat(d.valor)||0); });
  const classEntries = Object.entries(porClass).sort((a,b) => b[1]-a[1]);

  const ctx2 = document.getElementById('fin-chart-class');
  if (ctx2) {
    if (finChartClass) finChartClass.destroy();
    finChartClass = new Chart(ctx2, {
      type: 'doughnut',
      data: {
        labels: classEntries.map(([k]) => k),
        datasets: [{ data: classEntries.map(([,v]) => v),
          backgroundColor: ['#2B9FA8','#E8C832','#1A7A44','#C0392B','#7B68EE','#FF8C00'] }]
      },
      options: { responsive: true, plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } } }
    });
  }

  // Gráfico mensal
  const ORDEM_MESES = ['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'];
  const porMes = {};
  dados.forEach(d => {
    if (!_finMes(d) || !_finAno(d)) return;
    const chave = _finMes(d) + '/' + _finAno(d);
    porMes[chave] = (porMes[chave]||0) + (parseFloat(d.valor)||0);
  });
  const mensalEntries = Object.entries(porMes).sort(([a],[b]) => {
    const [ma, ya] = a.split('/'); const [mb, yb] = b.split('/');
    const ia = parseInt(ya)*12 + ORDEM_MESES.indexOf(ma);
    const ib = parseInt(yb)*12 + ORDEM_MESES.indexOf(mb);
    return ia - ib;
  });

  const ctx3 = document.getElementById('fin-chart-mensal');
  if (ctx3) {
    if (finChartMensal) finChartMensal.destroy();
    finChartMensal = new Chart(ctx3, {
      type: 'line',
      data: {
        labels: mensalEntries.map(([k]) => k),
        datasets: [{ label: 'Total mensal (R$)', data: mensalEntries.map(([,v]) => v),
          borderColor: '#2B9FA8', backgroundColor: 'rgba(43,159,168,0.1)',
          tension: 0.3, fill: true, pointRadius: 4 }]
      },
      options: { responsive: true, plugins: { legend: { display: false } },
        scales: { y: { ticks: { callback: v => 'R$'+Math.round(v/1000)+'k' } } } }
    });
  }
}

// ── UPLOAD E IMPORTAÇÃO ────────────────────────────────────
function finHandleDrop(event) {
  event.preventDefault();
  document.getElementById('fin-drop-area').classList.remove('dragover');
  const file = event.dataTransfer.files[0];
  if (file) finLerArquivo(file);
}

function finLerArquivo(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const wb = XLSX.read(e.target.result, { type: 'array' });
      // Tenta ler a aba 2025 primeiro, depois 2024, depois a primeira
      let sheetName = wb.SheetNames.find(s => s === '2025') ||
                      wb.SheetNames.find(s => s === '2024') ||
                      wb.SheetNames[0];
      const ws = wb.Sheets[sheetName];
      const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

      // Achar a linha de cabeçalho (que contém "Fornecedor" ou "Empresa")
      let headerRow = -1;
      for (let i = 0; i < Math.min(raw.length, 10); i++) {
        if (raw[i].some(c => {
          const s = String(c).toLowerCase();
          return s.includes('fornecedor') || s === 'empresa' || s === 'la';
        })) { headerRow = i; break; }
      }
      if (headerRow < 0) { showToast('❌ Cabeçalho não encontrado. Verifique o arquivo.'); return; }

      const headers = raw[headerRow].map(h => String(h).trim());
      const dataRows = raw.slice(headerRow + 1).filter(r => r.some(c => c !== ''));

      // Mapear colunas (compatível com aba 2025 e 2024)
      const colIdx = {};
      const COL_MAP = {
        fornecedor: ['fornecedor', 'empresa', 'la'],
        classificacao: ['classificação', 'classificacao'],
        destinatario: ['destinatário', 'destinatario'],
        valor: ['valor'],
        valorNF: ['valor na nf', 'valornf'],
        dataCompra: ['data de compra', 'datacompra'],
        diasPrazo: ['dias de prazo', 'dias prazo'],
        vencimento: ['vencimento'],
        pedidoRealizado: ['pedido realizado'],
        nfRecebidas: ['nf recebidas'],
        lancadoHYB: ['lançado hyb', 'lancado hyb'],
        lancadoSP: ['lançado sp', 'lancado sp'],
        pago: ['pago'],
        mes: ['mês', 'mes'],
        ano: ['ano'],
      };
      Object.entries(COL_MAP).forEach(([key, aliases]) => {
        const idx = headers.findIndex(h => aliases.some(a => h.toLowerCase().includes(a)));
        if (idx >= 0) colIdx[key] = idx;
      });

      finPreviewDados = dataRows.map(row => {
        const d = {};
        Object.entries(colIdx).forEach(([key, idx]) => { d[key] = row[idx] !== undefined ? row[idx] : ''; });
        return d;
      }).filter(d => d.fornecedor);

      // Preview
      document.getElementById('fin-upload-info').textContent = `Aba: ${sheetName} — ${finPreviewDados.length} registros encontrados`;
      document.getElementById('fin-upload-detail').textContent = `Colunas mapeadas: ${Object.keys(colIdx).join(', ')}`;

      const pt = document.getElementById('fin-preview-table');
      const cols = ['fornecedor','classificacao','destinatario','mes','ano','valor','pago'];
      pt.innerHTML = '<thead><tr>' + cols.map(c => `<th style="padding:6px 10px;font-size:10px;background:var(--bg);text-transform:uppercase;">${c}</th>`).join('') + '</tr></thead>' +
        '<tbody>' + finPreviewDados.slice(0,10).map(d =>
          '<tr>' + cols.map(c => `<td style="padding:6px 10px;font-size:11px;border-bottom:1px solid var(--border);">${d[c]||'—'}</td>`).join('') + '</tr>'
        ).join('') + '</tbody>';

      document.getElementById('fin-upload-preview').style.display = '';
      document.getElementById('fin-drop-area').style.display = 'none';
    } catch(err) {
      console.error(err);
      showToast('❌ Erro ao ler o arquivo: ' + err.message);
    }
  };
  reader.readAsArrayBuffer(file);
}

function finCancelarUpload() {
  document.getElementById('fin-upload-preview').style.display = 'none';
  document.getElementById('fin-drop-area').style.display = '';
  document.getElementById('fin-file-input').value = '';
  finPreviewDados = [];
}

// ── GERAÇÃO DE CHAVE ÚNICA POR REGISTRO ───────────────────────────────────────
// A chave é composta por fornecedor + data de compra + valor + destinatário.
// Isso garante que o mesmo registro nunca seja inserido duas vezes.
function finGerarChaveUnica(d) {
  const forn  = String(d.fornecedor  || '').trim().toLowerCase().replace(/\s+/g,'_');
  const dest  = String(d.destinatario|| '').trim().toLowerCase().replace(/\s+/g,'_');
  const data  = String(d.dataCompra  || '0').trim();
  const valor = String(parseFloat(d.valor) || 0);
  const mes   = String(d.mes         || '').trim().toUpperCase();
  const ano   = String(parseInt(d.ano) || new Date().getFullYear());
  return `${forn}__${dest}__${data}__${valor}__${mes}__${ano}`;
}

async function finImportarNoFirestore() {
  if (!finPreviewDados.length) return;

  const progTxt = document.getElementById('fin-upload-progress-text');
  document.getElementById('fin-upload-preview').style.display = 'none';
  document.getElementById('fin-upload-progress').style.display = '';
  progTxt.textContent = 'Verificando duplicatas no sistema...';

  try {
    // 1. Busca todas as chaves já existentes no Firestore
    // (o shim não suporta .select() pra limitar colunas — traz a linha
    // inteira mesmo, só o campo chaveUnica importa aqui)
    const snapExist = await db.collection('compras_financeiro').get();
    const chavesExistentes = new Set(
      snapExist.docs.map(d => d.data().chaveUnica).filter(Boolean)
    );

    // 2. Separa os novos dos duplicados
    const novos      = [];
    const duplicados = [];
    finPreviewDados.forEach(d => {
      const chave = finGerarChaveUnica(d);
      if (chavesExistentes.has(chave)) duplicados.push({ ...d, chaveUnica: chave });
      else                              novos.push({ ...d, chaveUnica: chave });
    });

    // 3. Avisa o usuário se houver duplicatas
    if (duplicados.length > 0 && novos.length === 0) {
      document.getElementById('fin-upload-progress').style.display = 'none';
      document.getElementById('fin-drop-area').style.display = '';
      document.getElementById('fin-file-input').value = '';
      finPreviewDados = [];
      showToast(`⚠️ Todos os ${duplicados.length} registros já existem no sistema. Nada foi importado.`);
      return;
    }
    if (duplicados.length > 0) {
      const ok = confirm(
        `⚠️ ATENÇÃO: ${duplicados.length} registro(s) desta planilha já existem no sistema e serão IGNORADOS.\n\n` +
        `✅ ${novos.length} registro(s) NOVOS serão importados.\n\n` +
        `Deseja continuar?`
      );
      if (!ok) {
        document.getElementById('fin-upload-progress').style.display = 'none';
        document.getElementById('fin-upload-preview').style.display = '';
        return;
      }
    }

    // 4. Importa apenas os novos em lotes
    const BATCH_SIZE = 400;
    let importados = 0;
    for (let i = 0; i < novos.length; i += BATCH_SIZE) {
      const lote = novos.slice(i, i + BATCH_SIZE);
      const batch = db.batch();
      lote.forEach(d => {
        // Usa a chaveUnica como ID do documento — impede duplicatas futuras
        const ref = db.collection('compras_financeiro').doc(d.chaveUnica);
        const dataSerial = parseFloat(d.dataCompra) || 0;
        const vencSerial  = parseFloat(d.vencimento) || 0;
        batch.set(ref, {
          fornecedor:       String(d.fornecedor  ||'').trim(),
          classificacao:    String(d.classificacao||'').trim(),
          destinatario:     String(d.destinatario ||'').trim(),
          valor:            parseFloat(d.valor) || 0,
          valorNF:          String(d.valorNF||'').trim(),
          dataCompraSerial: dataSerial,
          dataCompraStr:    excelDateToStr(dataSerial),
          diasPrazo:        parseInt(d.diasPrazo) || 0,
          vencimentoSerial: vencSerial,
          vencimentoStr:    excelDateToStr(vencSerial),
          pedidoRealizado:  String(d.pedidoRealizado||'').trim(),
          nfRecebidas:      String(d.nfRecebidas||'').trim(),
          lancadoHYB:       String(d.lancadoHYB||'').trim(),
          lancadoSP:        String(d.lancadoSP||'').trim(),
          pago:             String(d.pago||'').trim(),
          mes:              _finNormalizarMes(d.mes, dataSerial),
          ano:              parseInt(d.ano) || new Date().getFullYear(),
          chaveUnica:       d.chaveUnica,
          importadoEm:      firebase.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
      });
      await batch.commit();
      importados += lote.length;
      progTxt.textContent = `Importando... ${importados} de ${novos.length}`;
    }

    document.getElementById('fin-upload-progress').style.display = 'none';
    document.getElementById('fin-drop-area').style.display = '';
    document.getElementById('fin-file-input').value = '';
    finPreviewDados = [];

    if (duplicados.length > 0) {
      showToast(`✅ ${importados} importados. ⚠️ ${duplicados.length} já existiam e foram ignorados.`);
    } else {
      showToast(`✅ ${importados} registros importados com sucesso!`);
    }
    await finCarregarDados();
    finSetTab('painel', document.getElementById('fin-tab-painel'));

  } catch(e) {
    console.error(e);
    document.getElementById('fin-upload-progress').style.display = 'none';
    document.getElementById('fin-drop-area').style.display = '';
    if (e.code === 'permission-denied' || (e.message && e.message.includes('permission'))) {
      showToast('⚠️ Sem permissão no Firebase. Verifique as Regras do Firestore para a coleção compras_financeiro.');
    } else {
      showToast('❌ Erro na importação: ' + e.message);
    }
  }
}

// ── Normalização de datas para detecção de duplicatas ──────────────────────
// IMPORTANTE: 'compras_financeiro' recebe registros de DUAS origens com formatos
// de data incompatíveis:
//  1) Importação de planilha -> dataCompraSerial em serial Excel (~45000)
//  2) Lançamento automático (pedido liberado, lancarPedidoNoFinanceiro) ->
//     dataCompraSerial em timestamp JS de criação do registro (Date.now(),
//     ~1.7 trilhão), que por definição quase nunca repete entre dois
//     lançamentos — mesmo que sejam duplicatas reais do mesmo pedido
//     (ex: duplo clique em "liberar pedido"). Por isso NÃO usamos
//     dataCompraSerial na chave de duplicata: usamos o Vencimento, que é
//     estável (data, sem hora) nos dois casos.
function _vencNormalizado(d) {
  if (d.vencimentoSerial) {
    const dt = excelSerialToDate(d.vencimentoSerial);
    if (dt && !isNaN(dt)) return dt.toISOString().slice(0,10);
  }
  const s = String(d.vencimentoStr || '').trim();
  if (!s || s === '—') return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;             // já está em YYYY-MM-DD
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);          // formato DD/MM/YYYY
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return s;
}

function _chaveDuplicata(d) {
  const forn  = String(d.fornecedor    || '').trim().toLowerCase().replace(/\s+/g,'_');
  const dest  = String(d.destinatario  || '').trim().toLowerCase().replace(/\s+/g,'_');
  const cls   = String(d.classificacao || '').trim().toLowerCase().replace(/\s+/g,'_');
  const venc  = _vencNormalizado(d);
  const valor = String(parseFloat(d.valor) || 0);
  const mes   = String(d.mes || '').trim().toUpperCase();
  const ano   = String(d.ano || '');
  return `${forn}__${dest}__${cls}__${venc}__${valor}__${mes}__${ano}`;
}

// ── REVISÃO MANUAL DE DUPLICADOS (aba Pagamentos) ──────────────────────────
// Diferente de finLimparDuplicatasFirestore (que exclui tudo de uma vez sem
// mostrar o que será apagado), esta função lista os grupos de duplicados e
// deixa o usuário escolher, grupo a grupo, qual registro manter.
let _dupGroups = [];

async function pagAbrirRevisaoDuplicados() {
  openModal('modal-dup-pag');
  const body = document.getElementById('modal-dup-pag-body');
  body.innerHTML = '<div style="text-align:center;padding:32px;color:var(--text-muted);"><div class="spinner spinner-dark" style="margin:0 auto 12px;"></div>Analisando lançamentos...</div>';
  document.getElementById('dup-pag-resumo').textContent = '';
  document.getElementById('btn-dup-pag-excluir').disabled = true;
  document.getElementById('btn-dup-pag-excluir').textContent = '🗑️ Excluir selecionados (0)';

  try {
    const snap = await db.collection('compras_financeiro').get();
    const todos = snap.docs.map(d => ({ docId: d.id, ...d.data() }));

    const grupos = new Map();
    todos.forEach(d => {
      const chave = _chaveDuplicata(d);
      if (!grupos.has(chave)) grupos.set(chave, []);
      grupos.get(chave).push(d);
    });
    // 2ª regra: mesmo PEDIDO + mesmo fornecedor + mesmo valor, mesmo com vencimento/mês diferentes. Pega o par
    // "-F2" x "-NF2" e pedidos refeitos, que a chave acima não enxerga. Só entra quem ainda não caiu em grupo da 1ª regra.
    const jaAgrupado = new Set();
    [...grupos.values()].filter(g => g.length > 1).forEach(g => g.forEach(d => jaAgrupado.add(d.docId)));
    const gruposPedido = new Map();
    todos.forEach(d => {
      if (!d.pedidoId || jaAgrupado.has(d.docId)) return;
      const k = 'P|' + d.pedidoId + '|' + String(d.fornecedor || '').trim().toLowerCase() + '|' + (Math.round((parseFloat(d.valor) || 0) * 100) / 100).toFixed(2);
      if (!gruposPedido.has(k)) gruposPedido.set(k, []);
      gruposPedido.get(k).push(d);
    });
    gruposPedido.forEach((v, k) => grupos.set(k, v));

    _dupGroups = [...grupos.entries()]
      .filter(([,docs]) => docs.length > 1)
      .map(([chave, docs], idx) => {
        // sugestão de qual manter: prioriza o já Pago, depois o já Solicitado, depois Lançado SP, depois o mais antigo (importadoEm)
        const ordenados = [...docs].sort((a,b) => {
          const score = x => (FIN_PAGO(x.pago) ? 4 : 0) + (x.pagamentoSolicitadoEm ? 2 : 0) + (x.lancadoSP === 'Sim' ? 1 : 0);
          const sd = score(b) - score(a);
          if (sd !== 0) return sd;
          const ta = a.importadoEm?.toMillis ? a.importadoEm.toMillis() : 0;
          const tb = b.importadoEm?.toMillis ? b.importadoEm.toMillis() : 0;
          return ta - tb;
        });
        return { gid: 'g' + idx, chave, docs, manterSugerido: ordenados[0].docId, porPedido: String(chave).startsWith('P|') };
      });

    if (_dupGroups.length === 0) {
      body.innerHTML = '<div style="text-align:center;padding:32px;color:var(--ok);">✅ Nenhum lançamento duplicado encontrado.</div>';
      return;
    }

    body.innerHTML = _dupGroups.map(g => {
      const d0 = g.docs[0];
      const valorFmt = (parseFloat(d0.valor)||0).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
      const rows = g.docs.map(d => {
        const imp = d.importadoEm?.toDate ? d.importadoEm.toDate().toLocaleString('pt-BR') : '—';
        const comp = d.dataCompraStr || (d.dataCompraSerial > 1000000000
          ? new Date(d.dataCompraSerial).toLocaleDateString('pt-BR')
          : excelDateToStr(d.dataCompraSerial)) || '—';
        return `<tr>
          <td style="text-align:center;"><input type="radio" name="keep-${g.gid}" value="${d.docId}" ${d.docId === g.manterSugerido ? 'checked' : ''} onchange="pagAtualizarResumoDup()"></td>
          <td style="font-size:11px;font-weight:700;">${d.pedidoRef || '—'}</td>
          <td style="font-size:11px;">${FIN_PAGO(d.pago) ? '✅ Pago' : d.pagamentoSolicitadoEm ? '📤 Solicitado' : d.aguardaSolicitacao ? '⏳ Aguardando' : 'Em aberto'}</td>
          <td style="font-size:11px;">${comp}</td>
          <td style="font-size:11px;">${vencBR(d.vencimentoStr) || '—'}</td>
          <td style="font-size:11px;text-align:center;">${FIN_PAGO(d.pago) ? '✅' : '—'}</td>
          <td style="font-size:11px;text-align:center;">${d.lancadoSP === 'Sim' || d.lancadoSP === true ? '✅' : '—'}</td>
          <td style="font-size:11px;color:var(--text-muted);">${imp}</td>
          <td style="font-size:10px;font-family:monospace;color:var(--text-muted);max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${d.docId}</td>
        </tr>`;
      }).join('');
      return `<div class="dup-group" data-gid="${g.gid}" style="border:1px solid var(--border);border-radius:8px;padding:12px;margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <strong style="font-size:13px;">${d0.fornecedor || '—'} • ${d0.destinatario || '—'} • ${d0.mes || ''}/${d0.ano || ''} • ${valorFmt} <span style="font-weight:400;color:var(--text-muted);">(${g.docs.length} cópias)</span></strong>
          <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text-muted);cursor:pointer;">
            <input type="checkbox" class="dup-skip" data-gid="${g.gid}" ${g.porPedido ? 'checked' : ''} onchange="pagAtualizarResumoDup()"> Não excluir este grupo
          </label>
        </div>
        ${g.porPedido ? '<div style="font-size:11px;color:var(--warn);margin-bottom:6px;">⚠ Mesmo pedido, fornecedor e valor, mas vencimento/mês diferentes (ex.: -F2 e -NF2). Pode ser duplicado ou duas NFs de mesmo valor: confira os códigos e desmarque "Não excluir" só se for duplicado.</div>' : ''}
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr style="text-align:left;color:var(--text-muted);font-size:10px;text-transform:uppercase;">
            <th style="width:60px;text-align:center;">Manter</th><th>Código</th><th>Situação</th><th>Competência</th><th>Vencimento</th><th style="text-align:center;">Pago</th><th style="text-align:center;">Lanç. SP</th><th>Importado em</th><th>ID</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
    }).join('');

    pagAtualizarResumoDup();

  } catch(e) {
    console.error('pagAbrirRevisaoDuplicados:', e);
    body.innerHTML = `<div style="text-align:center;padding:32px;color:var(--danger);">Erro ao analisar: ${e.message}</div>`;
  }
}

function pagAtualizarResumoDup() {
  let totalExcluir = 0;
  let gruposAfetados = 0;
  _dupGroups.forEach(g => {
    const skip = document.querySelector(`.dup-skip[data-gid="${g.gid}"]`)?.checked;
    if (skip) return;
    totalExcluir += g.docs.length - 1; // todos exceto o "manter" selecionado
    gruposAfetados++;
  });
  const btn = document.getElementById('btn-dup-pag-excluir');
  btn.textContent = `🗑️ Excluir selecionados (${totalExcluir})`;
  btn.disabled = totalExcluir === 0;
  document.getElementById('dup-pag-resumo').textContent =
    `${_dupGroups.length} grupo(s) de duplicados encontrados • ${gruposAfetados} grupo(s) serão afetados`;
}

async function pagExcluirDuplicadosSelecionados() {
  const deletar = [], docsDeletar = [];
  _dupGroups.forEach(g => {
    const skip = document.querySelector(`.dup-skip[data-gid="${g.gid}"]`)?.checked;
    if (skip) return;
    const manterId = document.querySelector(`input[name="keep-${g.gid}"]:checked`)?.value;
    g.docs.forEach(d => { if (d.docId !== manterId) { deletar.push(d.docId); docsDeletar.push(d); } });
  });

  if (deletar.length === 0) { showToast('Nada selecionado para excluir.'); return; }

  const jaEnviados = docsDeletar.filter(d => FIN_PAGO(d.pago) || d.pagamentoSolicitadoEm).length;
  const ok = confirm(`Confirma a exclusão de ${deletar.length} lançamento(s) duplicado(s)?\n\n`
    + (jaEnviados ? `⚠️ ${jaEnviados} deles JÁ FORAM SOLICITADOS/PAGOS. Se a planilha já foi ao financeiro, apagar aqui não desfaz lá.\n\n` : '')
    + `Será baixado um backup (JSON) antes de apagar. Esta ação é irreversível no sistema.`);
  if (!ok) return;
  try {   // backup antes de apagar
    const bk = docsDeletar.map(d => ({ ...d, id: d.docId }));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(bk, null, 2)], { type: 'application/json' }));
    a.download = `backup_duplicados_excluidos_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { console.warn('backup duplicados', e); }

  const btn = document.getElementById('btn-dup-pag-excluir');
  btn.disabled = true;
  const original = btn.textContent;
  btn.textContent = 'Excluindo...';

  try {
    const BATCH_SIZE = 400;
    for (let i = 0; i < deletar.length; i += BATCH_SIZE) {
      const lote = deletar.slice(i, i + BATCH_SIZE);
      const batch = db.batch();
      lote.forEach(id => batch.delete(db.collection('compras_financeiro').doc(id)));
      await batch.commit();
    }
    showToast(`✅ ${deletar.length} lançamento(s) duplicado(s) excluído(s)!`);
    closeModal('modal-dup-pag');
    await finCarregarDados();
    if (typeof pagFiltrar === 'function') pagFiltrar();
  } catch(e) {
    console.error('pagExcluirDuplicadosSelecionados:', e);
    showToast('❌ Erro ao excluir: ' + e.message);
    btn.textContent = original;
    btn.disabled = false;
  }
}


// Para registros importados ANTES desta atualização (sem chaveUnica),
// esta função escaneia tudo e remove duplicatas mantendo apenas 1 de cada grupo.
async function finLimparDuplicatasFirestore() {
  const ok = confirm(
    '🔍 LIMPAR DUPLICATAS\n\n' +
    'Esta função vai analisar TODOS os registros do Firestore, identificar\n' +
    'entradas duplicadas (mesmo fornecedor + data + valor + destinatário)\n' +
    'e excluir as cópias extras, mantendo apenas 1 por grupo.\n\n' +
    'Isso é irreversível. Deseja continuar?'
  );
  if (!ok) return;

  const progTxt = document.getElementById('fin-upload-progress-text');
  document.getElementById('fin-drop-area').style.display = 'none';
  document.getElementById('fin-upload-progress').style.display = '';
  progTxt.textContent = 'Carregando todos os registros...';

  try {
    const snap = await db.collection('compras_financeiro').get();
    const todos = snap.docs.map(d => ({ docId: d.id, ...d.data() }));

    progTxt.textContent = `${todos.length} registros encontrados. Analisando...`;

    // Agrupa por chave: mantém o primeiro, marca o restante para deletar
    const visto   = new Map();
    const deletar = [];

    todos.forEach(d => {
      // Usa a mesma chave normalizada (por Vencimento) de _chaveDuplicata —
      // dataCompraSerial NÃO é confiável aqui (ver comentário acima de _chaveDuplicata)
      const chave = _chaveDuplicata(d);

      if (visto.has(chave)) {
        deletar.push(d.docId);
      } else {
        visto.set(chave, d.docId);
        // Aproveita e grava a chaveUnica se ainda não tiver
        if (!d.chaveUnica) {
          db.collection('compras_financeiro').doc(d.docId).update({ chaveUnica: chave })
            .catch(() => {});
        }
      }
    });

    if (deletar.length === 0) {
      document.getElementById('fin-upload-progress').style.display = 'none';
      document.getElementById('fin-drop-area').style.display = '';
      showToast('✅ Nenhuma duplicata encontrada! Os dados já estão limpos.');
      return;
    }

    // Exclui em lotes de 400
    progTxt.textContent = `Excluindo ${deletar.length} duplicatas...`;
    const BATCH_SIZE = 400;
    let excluidos = 0;
    for (let i = 0; i < deletar.length; i += BATCH_SIZE) {
      const lote = deletar.slice(i, i + BATCH_SIZE);
      const batch = db.batch();
      lote.forEach(id => batch.delete(db.collection('compras_financeiro').doc(id)));
      await batch.commit();
      excluidos += lote.length;
      progTxt.textContent = `Excluindo duplicatas... ${excluidos} de ${deletar.length}`;
    }

    document.getElementById('fin-upload-progress').style.display = 'none';
    document.getElementById('fin-drop-area').style.display = '';
    showToast(`✅ ${excluidos} duplicatas removidas! Restaram ${todos.length - excluidos} registros únicos.`);
    await finCarregarDados();

  } catch(e) {
    console.error(e);
    document.getElementById('fin-upload-progress').style.display = 'none';
    document.getElementById('fin-drop-area').style.display = '';
    showToast('❌ Erro ao limpar duplicatas: ' + e.message);
  }
}

// ── NFs e BOLETOS ──────────────────────────────────────────
let finNFsData = [];
let finFiltradosNFs = [];

async function finCarregarNFs() {
  try {
    // Busca todos os pedidos com status relevante (sem índice composto)
    const snap = await db.collection('orders')
      .orderBy('createdAt','desc')
      .limit(500)
      .get();
    const relevantes = ['aguardando_nf','pedido_liberado','andamento','concluido','pendente_pag','aprovado'];
    finNFsData = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(d => !d.status || relevantes.includes(d.status));
    finFiltradosNFs = finNFsData;
    finRenderizarNFs(finNFsData);
  } catch(e) {
    console.error('finCarregarNFs:', e);
    const tb = document.getElementById('fin-nf-tbody');
    if (tb) tb.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:32px;color:var(--text-muted);">Nenhum pedido com NF/Boleto encontrado ainda.</td></tr>';
  }
}

function finFiltrarNFs() {
  const search = (v('fin-nf-search')||'').toLowerCase();
  const casa   = v('fin-nf-casa');
  const status = v('fin-nf-status');
  const filtrados = finNFsData.filter(d => {
    if (search && !(d.code||'').toLowerCase().includes(search) && !(d.house||'').toLowerCase().includes(search)) return false;
    if (casa && d.house !== casa) return false;
    if (status === 'com_nf' && !d.nfNumero) return false;
    if (status === 'sem_nf' && d.nfNumero) return false;
    return true;
  });
  finFiltradosNFs = filtrados;
  finRenderizarNFs(filtrados);
}

let finNFsPage = 1;
function finRenderizarNFs(dados) {
  const tb = document.getElementById('fin-nf-tbody');
  if (!tb) return;
  if (!dados.length) {
    tb.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:32px;color:var(--text-muted);">Nenhum pedido encontrado.</td></tr>';
    return;
  }
  const pagObj = paginar(dados, finNFsPage);
  tb.innerHTML = pagObj.itens.map(d => {
    const dataP = d.createdAt?.toDate ? d.createdAt.toDate().toLocaleDateString('pt-BR') : '—';
    const temNF = d.nfNumero || d.nfFileName;
    const temBol = d.boletoVencimento || d.boletoFileName;
    const iconNF = d.nfFileURL
      ? `<a href="${d.nfFileURL}" target="_blank" style="color:var(--ok);font-weight:700;font-size:11px;text-decoration:none;">📄 ${d.nfFileName||'Ver NF'}</a>`
      : d.nfFileName
        ? `<span style="color:var(--lumen);font-size:11px;">📎 ${d.nfFileName}</span>`
        : '<span style="color:var(--text-muted);font-size:11px;">—</span>';
    const iconBol = d.boletoFileURL
      ? `<a href="${d.boletoFileURL}" target="_blank" style="color:var(--ok);font-weight:700;font-size:11px;text-decoration:none;">📄 Venc: ${d.boletoVencimento||'Ver'}</a>`
      : d.boletoFileName
        ? `<span style="color:var(--lumen);font-size:11px;">📎 ${d.boletoFileName}</span>`
        : d.boletoVencimento
          ? `<span style="color:var(--warn);font-size:11px;">⏳ Venc: ${d.boletoVencimento}</span>`
          : '<span style="color:var(--text-muted);font-size:11px;">—</span>';
    return `<tr>
      <td><span style="font-size:12px;font-weight:700;color:var(--lumen);">${d.code||d.id}</span></td>
      <td>${d.house||'—'}</td>
      <td style="font-size:11px;">${dataP}</td>
      <td style="font-size:12px;">${d.fornecedorNome||'—'}</td>
      <td class="td-r">${d.nfValor > 0 ? FMT_FIN(d.nfValor) : '—'}</td>
      <td style="font-size:11px;">${d.nfNumero||'—'}</td>
      <td style="font-size:11px;">${d.boletoVencimento||'—'}</td>
      <td style="text-align:center;">${iconNF}</td>
      <td style="text-align:center;">${iconBol}</td>
      <td style="text-align:center;"><button class="btn btn-outline btn-sm" onclick="goPage('all-orders');setTimeout(()=>showOrderDetail('${d.id}'),800);">Ver Pedido</button></td>
    </tr>`;
  }).join('') + `<tr><td colspan="10" style="padding:0;">${paginacaoHTML(pagObj, 'finNFsGoToPage')}</td></tr>`;
}
function finNFsGoToPage(p) { finNFsPage = p; finRenderizarNFs(finFiltradosNFs); }
window.finNFsGoToPage = finNFsGoToPage;

function finExportarNFsExcel() {
  if (!finNFsData.length) { showToast('Nenhum dado para exportar!'); return; }

  // Cabeçalho — "Link NF" e "Link Boleto" serão células com hyperlink clicável
  const header = ['Pedido','Casa','Data','Fornecedor','Valor NF (R$)','Nº NF','Venc. Boleto',
                  'Arquivo NF','Link NF (clique para baixar)','Arquivo Boleto','Link Boleto (clique para baixar)','Status'];
  const rows = [header];

  finNFsData.forEach(d => {
    const dataP = d.createdAt?.toDate ? d.createdAt.toDate().toLocaleDateString('pt-BR') : '';
    rows.push([
      d.code||d.id,
      d.house||'',
      dataP,
      d.fornecedorNome||'',
      d.nfValor||0,
      d.nfNumero||'',
      d.boletoVencimento||'',
      d.nfFileName||'',
      d.nfFileURL ? '⬇ Baixar NF' : '—',        // texto da célula linkada
      d.boletoFileName||'',
      d.boletoFileURL ? '⬇ Baixar Boleto' : '—', // texto da célula linkada
      d.status||''
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);

  // ── Adicionar hyperlinks clicáveis nas colunas de link (I=col 8, K=col 10) ──
  finNFsData.forEach((d, i) => {
    const rowIdx = i + 1; // +1 porque linha 0 é o cabeçalho
    // Link NF — coluna I (índice 8)
    if (d.nfFileURL) {
      const cellNF = XLSX.utils.encode_cell({ r: rowIdx, c: 8 });
      ws[cellNF] = {
        v: '⬇ Baixar NF',
        t: 's',
        l: { Target: d.nfFileURL, Tooltip: d.nfFileName || 'Baixar NF' }
      };
    }
    // Link Boleto — coluna K (índice 10)
    if (d.boletoFileURL) {
      const cellBol = XLSX.utils.encode_cell({ r: rowIdx, c: 10 });
      ws[cellBol] = {
        v: '⬇ Baixar Boleto',
        t: 's',
        l: { Target: d.boletoFileURL, Tooltip: d.boletoFileName || 'Baixar Boleto' }
      };
    }
  });

  ws['!cols'] = [
    { wch: 24 }, // Pedido
    { wch: 22 }, // Casa
    { wch: 12 }, // Data
    { wch: 26 }, // Fornecedor
    { wch: 14 }, // Valor NF
    { wch: 14 }, // Nº NF
    { wch: 14 }, // Venc. Boleto
    { wch: 26 }, // Arquivo NF
    { wch: 24 }, // Link NF
    { wch: 26 }, // Arquivo Boleto
    { wch: 24 }, // Link Boleto
    { wch: 18 }, // Status
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'NFs e Boletos');
  XLSX.writeFile(wb, 'NFs-Boletos-' + new Date().toISOString().slice(0,10) + '.xlsx');
  showToast('✅ Excel de NFs exportado com links clicáveis!');
}

// ── Exportação Conta Azul a partir dos PEDIDOS (aba NFs e Boletos) ──
// Mesmo layout/colunas do formato Conta Azul usado em Painel/Pagamentos,
// mas a partir dos dados de `orders` (Pedido, Casa, Fornecedor, Valor NF, Venc. Boleto).
async function finExportarNFsContaAzul() {
  const dados = (finFiltradosNFs && finFiltradosNFs.length) ? finFiltradosNFs : finNFsData;
  if (!dados.length) { showToast('Nenhum dado para exportar!'); return; }

  await _caGarantirFornecedores();
  const mapaDocs = _caMapaDocs();

  // Status de pagamento real vem de compras_financeiro (o pedido em si só tem
  // status de ENTREGA — 'concluido' é o pedido entregue, não a fatura paga).
  const finPorPedido = new Map();
  (finDados || []).forEach(f => {
    if (f.pedidoId) finPorPedido.set(f.pedidoId, f);
    else if (f.pedidoRef) finPorPedido.set(f.pedidoRef, f);
  });

  const header = ['Data de Competência','Data de Vencimento','Data de Pagamento','Valor','Categoria','Descrição','Cliente/Fornecedor','CNPJ/CPF Cliente/Fornecedor','Centro de Custo','Observações'];
  const linhas = [header];
  let semDoc = 0;
  let semNF  = 0;

  dados.forEach(d => {
    if (!(d.nfValor > 0)) { semNF++; return; } // sem NF lançada ainda: não entra no Conta Azul

    const finReg = finPorPedido.get(d.id) || finPorPedido.get(d.code);
    const dtComp = d.createdAt?.toDate ? d.createdAt.toDate() : null;
    const dtVenc = d.boletoVencimento ? new Date(d.boletoVencimento + 'T00:00:00') : dtComp;
    const pago   = FIN_PAGO(finReg?.pago);
    const dtPag  = pago && finReg?.pagoEm?.toDate ? finReg.pagoEm.toDate() : '';

    const valor  = -Math.abs(parseFloat(d.nfValor) || 0); // saída = negativo

    const catKeys = (Array.isArray(d.categories) && d.categories.length)
      ? d.categories                          // categorias com que o pedido foi REGISTRADO (fonte confiável)
      : Object.keys(d.items || {});           // fallback p/ pedidos antigos sem o campo 'categories'
    const catNomes = catKeys.map(k => window.CATEGORIAS?.[k]?.nome || k);
    const categoria = catNomes.length ? [...new Set(catNomes)].join(', ') : '';

    const forn   = String(d.fornecedorNome || '').trim();
    const docFis = _caDocPorNome(mapaDocs, forn);
    if (forn && !docFis) semDoc++;

    const desc = `Pedido ${d.code || d.id}${d.nfNumero ? ' - NF ' + d.nfNumero : ''}`;

    linhas.push([ dtComp || '', dtVenc || '', dtPag, valor, categoria, desc, forn, docFis, d.house || '', d.attachObs || '' ]);
  });

  if (linhas.length === 1) { showToast('Nenhum pedido com NF lançada para exportar.'); return; }

  if (!_caConferirDocs(linhas)) return;
  const ws = XLSX.utils.aoa_to_sheet(linhas, { cellDates: true });
  for (let r = 1; r < linhas.length; r++) {
    ['A','B','C'].forEach(col => { const c = ws[col + (r+1)]; if (c && c.v instanceof Date) { c.t='d'; c.z='dd/mm/yyyy'; } });
    const h = ws['H' + (r+1)];
    _caFmtCelulaDoc(h);
  }
  ws['!cols'] = [{wch:18},{wch:18},{wch:18},{wch:12},{wch:18},{wch:40},{wch:30},{wch:24},{wch:20},{wch:30}];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dados');
  XLSX.writeFile(wb, 'ContaAzul-NFs-' + new Date().toISOString().slice(0,10) + '.xlsx', { cellDates: true });

  let msg = '✅ Conta Azul exportado!';
  if (semNF)  msg += ` (${semNF} pedido${semNF>1?'s':''} sem NF lançada, ignorado${semNF>1?'s':''})`;
  if (semDoc) msg += ` (${semDoc} sem CNPJ/CPF no cadastro de fornecedor)`;
  showToast(msg);
}

// ── EXPORTAÇÃO FORMATO SP ─────────────────────────────────
function finExportarSP() {
  const dados = finFiltrados.length > 0 ? finFiltrados : finDados;
  if (!dados.length) { showToast('Nenhum dado para exportar!'); return; }

  const headers = ['','HYB','COMP. REC','COMP. PAG','Descrição','CNPJ','Vencimento','Competencia','Valor','DIAS DE ATRASO','Situação','Valor Programado','Valor Pago','PROGRAMAÇÃO','PAG OU TEC','Classificação','Obs','Nome Padrão de Lançamento','Ano','DATA/ANO','VERIFICAÇÃO'];
  const rows = [headers];

  const hoje = new Date();

  dados.forEach(d => {
    const fornNome = String(d.fornecedor||'').trim();
    const casa = String(d.destinatario||'').trim();
    const cls  = String(d.classificacao||'').trim();
    const mes  = String(d.mes||'').trim();
    const ano  = parseInt(d.ano) || new Date().getFullYear();
    const venc = d.vencimentoSerial || 0;
    const valor = parseFloat(d.valor) || 0;

    // Data de compra
    const dtCompra = excelSerialToDate(d.dataCompraSerial);
    const ddMM = dtCompra ? `${String(dtCompra.getDate()).padStart(2,'0')}/${String(dtCompra.getMonth()+1).padStart(2,'0')}` : 'DD/MM';

    // Descrição no padrão SP
    const descricao = `${fornNome} - ${casa} - ${cls} - Pedido dia ${ddMM}/yyyy${Array.isArray(d.pedidosJuntos) && d.pedidosJuntos.length > 1 ? ` - Pedidos ${d.pedidosJuntos.map(x => x.ref).join(', ')}` : ''}${d.parcelaTotal > 1 ? ` - Parcela ${d.parcelaNum}/${d.parcelaTotal}` : ''}`;

    // Classificação completa
    const clsFull = FIN_CLASS_MAP[cls] || cls;

    // Nome padrão de lançamento
    const nomePadrao = `${cls} - ${casa} - ${mes.charAt(0) + mes.slice(1).toLowerCase()} - ASL`;

    // Vencimento como data Excel serial
    const vencDate = excelSerialToDate(venc);
    const vencExcel = venc || '';

    // Dias de atraso (vencimento vs hoje)
    let diasAtraso = '';
    if (vencDate) {
      const diff = Math.floor((hoje - vencDate) / (1000*60*60*24));
      diasAtraso = diff > 0 ? diff : '';
    }

    // DATA/ANO (ex: ago/YY)
    const MESES_ABREV = {
      'JANEIRO':'jan','FEVEREIRO':'fev','MARÇO':'mar','ABRIL':'abr','MAIO':'mai','JUNHO':'jun',
      'JULHO':'jul','AGOSTO':'ago','SETEMBRO':'set','OUTUBRO':'out','NOVEMBRO':'nov','DEZEMBRO':'dez'
    };

    // Mês seguinte (como SP usa competência do mês seguinte)
    const mesIdx = ['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'].indexOf(mes.toUpperCase());
    const mesProx = mesIdx >= 0 && mesIdx < 11 ? ['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'][mesIdx+1] : mes;
    const dataAno = (MESES_ABREV[mesProx.toUpperCase()] || 'jan') + '/YY';

    rows.push([
      '',          // coluna A (em branco)
      '',          // HYB
      '',          // COMP. REC
      '',          // COMP. PAG
      descricao,   // Descrição
      'ASL',       // CNPJ
      vencExcel,   // Vencimento
      mes.charAt(0) + mes.slice(1).toLowerCase(), // Competencia
      valor,       // Valor
      diasAtraso,  // DIAS DE ATRASO
      '',          // Situação
      '',          // Valor Programado
      '',          // Valor Pago
      '',          // PROGRAMAÇÃO
      'PAG',       // PAG OU TEC
      clsFull,     // Classificação
      '',          // Obs
      nomePadrao,  // Nome Padrão de Lançamento
      ano,         // Ano
      dataAno,     // DATA/ANO
      1,           // VERIFICAÇÃO
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  // Formata coluna de vencimento como data
  ws['!cols'] = headers.map((h,i) => {
    if (h === 'Descrição' || h === 'Classificação' || h === 'Nome Padrão de Lançamento') return { wch: 50 };
    if (h === 'Valor') return { wch: 14 };
    return { wch: 16 };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Fórmula SP');
  XLSX.writeFile(wb, 'LM-FormatSP-' + new Date().toISOString().slice(0,10) + '.xlsx');
  showToast('✅ Excel no formato SP exportado!');
}

function finExportarExcel() {
  const dados = finFiltrados.length > 0 ? finFiltrados : finDados;
  if (!dados.length) { showToast('Nenhum dado para exportar!'); return; }
  const rows = [['Fornecedor','Classificação','Destinatário','Mês','Ano','Data Compra','Vencimento','Prazo','Valor','Pago','Lançado SP']];
  dados.forEach(d => {
    rows.push([d.fornecedor||'',d.classificacao||'',d.destinatario||'',_finMes(d),_finAno(d),_finDataExibicao(d),vencBR(d.vencimentoStr)||'',d.diasPrazo||0,parseFloat(d.valor)||0,d.pago||'',d.lancadoSP||'']);
  });
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = rows[0].map(() => ({ wch: 18 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Compras');
  XLSX.writeFile(wb, 'LM-Compras-' + new Date().toISOString().slice(0,10) + '.xlsx');
  showToast('✅ Excel exportado!');
}


// ─────────────────────────────────────────────
// 💳  MÓDULO DE PAGAMENTOS
// ─────────────────────────────────────────────

let pagDadosFiltrados = [];
let pagSelecionados   = new Set();

// Popula o filtro de Fornecedor só com quem tem lançamento na Categoria
// selecionada (ou todos, se "Todas") — "escolher a categoria já pega todos
// os fornecedores daquele setor" sem precisar filtrar fornecedor por
// fornecedor. Nome resolvido — ver _finNomeResolvido.
function pagPopularFiltroFornecedor() {
  const modulo = document.getElementById('pag-filtro-modulo')?.value || '';
  const base = modulo ? finDados.filter(d => (d.modulo || 'suprimentos') === modulo) : finDados;
  // Também entram os fornecedores cadastrados (do tipo da categoria escolhida),
  // mesmo sem lançamento ainda — senão um fornecedor novo não aparece no filtro.
  const tipoDoModulo = { suprimentos: 'produtos', passagens: 'passagens', frete: 'frete' }[modulo];
  const cadastrados = (typeof suppliersCache !== 'undefined' ? suppliersCache : [])
    .filter(s => !tipoDoModulo || !Array.isArray(s.tipos) || !s.tipos.length || s.tipos.includes(tipoDoModulo))
    .map(s => (s.nome || '').trim());
  const forns = [...new Set([...base.map(d => _finNomeResolvido(d.fornecedor)), ...cadastrados].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const selF = document.getElementById('pag-filtro-forn');
  if (!selF) return;
  // Reescrever as <option> reseta a seleção pra "Todos" sozinho — preserva
  // o que estava escolhido (ex.: ao salvar uma edição, que só chama isto
  // de novo pro nome do fornecedor poder ter mudado).
  const valorAtual = selF.value;
  selF.innerHTML = '<option value="">Todos</option>' + forns.map(f => `<option>${f}</option>`).join('');
  if (valorAtual && forns.includes(valorAtual)) selF.value = valorAtual;
}

// Trocar a categoria muda o universo de fornecedores válidos — se o
// fornecedor selecionado não pertence mais à categoria escolhida, volta pra
// "Todos" em vez de manter um filtro que não bate com nada.
function pagModuloMudou() {
  const selF = document.getElementById('pag-filtro-forn');
  const fornAtual = selF?.value || '';
  pagPopularFiltroFornecedor();
  if (fornAtual && selF && ![...selF.options].some(o => o.value === fornAtual)) selF.value = '';
  pagFiltrar();
}
window.pagModuloMudou = pagModuloMudou;

// Chamado ao abrir a página (depois de finCarregarDados)
function pagInicializar() {
  pagPopularFiltroFornecedor();

  // Atualiza badge da aba
  const pendentes = finDados.filter(d => !FIN_PAGO(d.pago));
  const badge = document.getElementById('fin-badge-pendentes');
  if (badge) {
    badge.textContent = pendentes.length;
    badge.style.display = pendentes.length > 0 ? '' : 'none';
  }

  pagFiltrar(); // já chama pagAtualizarResumo() internamente
}

// Fornecedor/mês/ano em comum entre os cards de resumo (topo) e a tabela —
// só a "Situação" (pendente/vencido/pago/todos) varia entre os dois, porque
// os cards mostram sempre as 3 categorias fixas independente do que estiver
// selecionado ali.
function _pagBaseFiltrada() {
  const modulo = document.getElementById('pag-filtro-modulo')?.value || '';
  const forn = document.getElementById('pag-filtro-forn')?.value || '';
  const mes  = document.getElementById('pag-filtro-mes')?.value  || '';
  const ano  = document.getElementById('pag-filtro-ano')?.value  || '';
  return finDados.filter(d => {
    if (modulo && (d.modulo || 'suprimentos') !== modulo) return false;
    if (forn && _finNomeResolvido(d.fornecedor) !== forn) return false;
    if (mes  && _finMes(d) !== mes)         return false;
    if (ano  && _finAno(d) !== String(ano)) return false;
    return true;
  });
}

function pagAtualizarResumo() {
  const hoje = Date.now() / 86400000 + 25569; // hoje em serial Excel
  const mesAtual = new Date().toLocaleString('pt-BR', { month: 'long' }).toUpperCase();
  const anoAtual = new Date().getFullYear();
  const base = _pagBaseFiltrada();

  const pendentes = base.filter(d => !FIN_PAGO(d.pago));
  const vencidos  = pendentes.filter(d => { const a = _finDiasAtraso(d); return a != null && a >= 0; });
  const pagosMes  = base.filter(d => FIN_PAGO(d.pago) &&
    _finMes(d) === mesAtual && parseInt(_finAno(d)) === anoAtual);

  const el = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };

  // Desconta pagamento parcial (valorPago) do que falta — senão um
  // lançamento pago pela metade continuava contando o valor cheio como dívida.
  const restante = d => Math.max(0, (parseFloat(d.valor)||0) - (parseFloat(d.valorPago)||0));
  el('pag-s-pendente',   FMT_FIN(pendentes.reduce((s,d) => s+restante(d), 0)));
  el('pag-s-n-pend',     pendentes.length + ' lançamentos');
  el('pag-s-vencido',    FMT_FIN(vencidos.reduce((s,d) => s+restante(d), 0)));
  el('pag-s-n-venc',     vencidos.length + ' vencidos');
  el('pag-s-pago-mes',   FMT_FIN(pagosMes.reduce((s,d) => s+(parseFloat(d.valor)||0), 0)));
  el('pag-s-n-pago-mes', pagosMes.length + ' lançamentos');

  // Próximo vencimento
  const proximos = pendentes
    .filter(d => { const a = _finDiasAtraso(d); return a != null && a < 0; })
    .sort((a,b) => a.vencimentoSerial - b.vencimentoSerial);
  if (proximos.length > 0) {
    const prox = proximos[0];
    el('pag-s-proximo', vencBR(prox.vencimentoStr) || '—');
    el('pag-s-prox-forn', prox.fornecedor + ' · ' + FMT_FIN(prox.valor));
  } else {
    el('pag-s-proximo', '—');
    el('pag-s-prox-forn', 'Sem vencimentos futuros');
  }
}

function pagFiltrar(resetPage = true) {
  // Só 2 situações: "Em aberto" (pendente + vencido juntos — o card
  // "Vencidos" no topo já sinaliza quem entre eles está atrasado, não
  // precisa de um terceiro filtro pra isso) e "Pagos".
  const status = (document.getElementById('pag-filtro-status')?.value) || 'em_aberto';

  pagDadosFiltrados = _pagBaseFiltrada().filter(d => {
    if (status === 'pago') return FIN_PAGO(d.pago);
    return !FIN_PAGO(d.pago); // em_aberto
  }).sort((a,b) => (a.vencimentoSerial||0) - (b.vencimentoSerial||0));

  pagSelecionados.clear();
  if (resetPage) pagTabPage = 1;
  // Os cards do topo (Total Pendente/Vencidos/Pago este mês) precisam
  // reagir ao fornecedor/mês/ano também — sem isso ficavam presos no total
  // geral mesmo com um fornecedor específico selecionado.
  pagAtualizarResumo();
  pagRenderizarTabela();
}

let pagTabPage = 1;

// ── Ordenação da tabela de Lançamentos (clique no cabeçalho da coluna) ──
let pagSortCol = null;
let pagSortDir = 'asc'; // 'asc' | 'desc'

function pagOrdenarPor(col) {
  if (pagSortCol === col) {
    pagSortDir = pagSortDir === 'asc' ? 'desc' : 'asc';
  } else {
    pagSortCol = col;
    pagSortDir = 'asc';
  }
  pagTabPage = 1;
  pagRenderizarTabela();
}
window.pagOrdenarPor = pagOrdenarPor;

function _pagValorOrdenacao(d, col) {
  switch (col) {
    case 'fornecedor':     return (d.fornecedor || '').toLowerCase();
    case 'classificacao':  return (d.classificacao || '').toLowerCase();
    case 'destinatario':   return (d.destinatario || '').toLowerCase();
    case 'mesAno': {
      const idxMes = _FIN_MESES_UP.indexOf(_finMes(d));
      return (Number(_finAno(d)) || 0) * 100 + (idxMes >= 0 ? idxMes + 1 : 0);
    }
    case 'vencimento':     return d.vencimentoSerial ?? null;
    case 'valor':          return Number(d.valor) || 0;
    default:                return null;
  }
}

// Dia do pedido em milissegundos (o mesmo mostrado na coluna Mês/Ano): data do código OB-…-AAAAMMDD-…,
// senão a data da compra do lançamento; 0 se não houver.
function _pagDiaPedidoMs(d) {
  const m = /-(20\d{2})(\d{2})(\d{2})-\d+/.exec(String(d.pedidoRef || ''));
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
  return _finDataMs(d) || 0;
}

function _pagOrdenarLista(lista) {
  if (!pagSortCol) return lista;
  const dir = pagSortDir === 'asc' ? 1 : -1;
  return [...lista].sort((a, b) => {
    const va = _pagValorOrdenacao(a, pagSortCol);
    const vb = _pagValorOrdenacao(b, pagSortCol);
    // Sem vencimento ("—") sempre vai pro final, não importa a direção
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    let r = typeof va === 'string' ? va.localeCompare(vb, 'pt-BR') : (va - vb);
    // Mês/Ano: dentro do mesmo mês, desempata pelo dia do pedido que aparece na célula (antes ficava na ordem
    // anterior da lista, então só o mês era ordenado e os dias ficavam embaralhados).
    if (r === 0 && pagSortCol === 'mesAno') r = _pagDiaPedidoMs(a) - _pagDiaPedidoMs(b);
    return r * dir;
  });
}

function _pagAtualizarSetas() {
  ['fornecedor','classificacao','destinatario','mesAno','vencimento','valor'].forEach(col => {
    const el = document.getElementById('pag-sort-' + col);
    if (!el) return;
    el.textContent = pagSortCol === col ? (pagSortDir === 'asc' ? ' ▲' : ' ▼') : '';
  });
}

function pagRenderizarTabela() {
  const tb  = document.getElementById('pag-tbody');
  const cnt = document.getElementById('pag-table-count');
  if (!tb) return;
  if (cnt) cnt.textContent = pagDadosFiltrados.length + ' registros';
  _pagAtualizarSetas();

  const hoje = Date.now() / 86400000 + 25569;

  if (!pagDadosFiltrados.length) {
    tb.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:32px;color:var(--text-muted);">Nenhum lançamento encontrado.</td></tr>';
    return;
  }

  const listaOrdenada = _pagOrdenarLista(pagDadosFiltrados);

  const pagObjTab = paginar(listaOrdenada, pagTabPage);
  tb.innerHTML = pagObjTab.itens.map(d => {
    const isPago    = FIN_PAGO(d.pago);
    const _atraso   = isPago ? null : _finDiasAtraso(d);
    const isVencido = _atraso != null && _atraso >= 0;
    const diasVenc  = isVencido ? _atraso : null;
    const checked   = pagSelecionados.has(d.id) ? 'checked' : '';

    const rowBg = isPago    ? '' :
                  isVencido ? 'background:rgba(198,40,40,0.08);' : '';

    const vencLabel = d.vencimentoStr
      ? `${vencBR(d.vencimentoStr)}${d._vencEstimado ? '<br><span style="color:var(--text-muted);font-size:10px;" title="Sem vencimento lançado: data da compra + prazo do cadastro do fornecedor">estimado (prazo do fornecedor)</span>' : ''}${isVencido ? `<br><span style="color:var(--danger);font-size:10px;font-weight:700;">⚠️ ${diasVenc === 0 ? 'vence hoje' : diasVenc + 'd atrasado'}</span>` : ''}`
      : '—';

    const valorPagoParcial = Number(d.valorPago) || 0;
    const statusBtn = isPago
      ? `<button onclick="finTogglePago('${d.id}',false)"
           style="background:var(--ok);color:#fff;border:none;border-radius:20px;padding:5px 14px;font-size:12px;font-weight:700;cursor:pointer;width:100%;">
           ✅ Pago — Desfazer
         </button>`
      : `<button onclick="finTogglePago('${d.id}',true)"
           style="background:${isVencido?'var(--danger)':'var(--warn)'};color:#fff;border:none;border-radius:20px;padding:5px 14px;font-size:12px;font-weight:700;cursor:pointer;width:100%;">
           ${isVencido ? '🔴 Vencido — Pagar' : '⏳ Pendente — Pagar'}
         </button>
         ${valorPagoParcial > 0 ? `<div style="font-size:10px;color:var(--lumen);margin-top:3px;">${FMT_FIN(valorPagoParcial)} de ${FMT_FIN(d.valor)} pago</div>` : ''}`;

    const badgeSP = d.lancadoSP === 'Sim'
      ? '<span style="color:var(--ok);font-weight:700;font-size:12px;">✅ Sim</span>'
      : `<button onclick="finToggleSP('${d.id}')"
           style="background:var(--surface);color:var(--text-muted);border:1px solid var(--border);border-radius:6px;padding:3px 10px;font-size:11px;cursor:pointer;">
           Marcar SP
         </button>`;

    return `<tr id="pag-row-${d.id}" style="${rowBg}">
      <td style="padding:8px 12px;"><input type="checkbox" ${checked} onchange="pagToggleCheck('${d.id}',this.checked)"></td>
      <td class="pag-td-forn" style="font-weight:700;">${d.fornecedor||'—'}${d.parcelaTotal > 1 ? `<div style="font-size:11px;font-weight:600;color:var(--lumen);">📆 Parcela ${d.parcelaNum}/${d.parcelaTotal}</div>` : ''}${Array.isArray(d.pedidosJuntos) && d.pedidosJuntos.length > 1 ? `<div style="font-size:11px;font-weight:600;color:var(--lumen);" title="${d.pedidosJuntos.map(x => x.ref).join(', ')}">🔗 ${d.pedidosJuntos.length} pedidos juntos</div>` : ''}<div class="pag-forn-acoes"><button onclick="finVerOrigem('${d.id}')" title="Ver detalhes do pedido" style="background:var(--surface);border:1px solid var(--border);border-radius:5px;cursor:pointer;font-size:13px;padding:2px 6px;color:#fff;">👁️ Ver</button> <button onclick="finAbrirEdicaoLancamento('${d.id}')" title="Editar lançamento" style="background:var(--surface);border:1px solid var(--border);border-radius:5px;cursor:pointer;font-size:13px;padding:2px 6px;color:#fff;">✏️ Editar</button></div></td>
      <td><span class="block-badge">${d.classificacao||'—'}</span></td>
      <td style="font-size:12px;">${d.destinatario||'—'}</td>
      <td style="font-size:11px;color:var(--text-muted);white-space:nowrap;">${_finMes(d)}/${_finAno(d)}${_finDiaPedido(d) ? `<div style="font-size:11px;color:var(--text);margin-top:2px;" title="Dia em que o pedido foi realizado">📅 ${_finDiaPedido(d)}</div>` : ''}</td>
      <td style="font-size:12px;white-space:nowrap;">${vencLabel}</td>
      <td style="text-align:right;font-weight:700;color:var(--lumen);white-space:nowrap;">${FMT_FIN(d.valor)}</td>
      <td style="font-size:11px;color:var(--text-muted);max-width:120px;">${d.pedidoRealizado||'—'}</td>
      <td style="text-align:center;">${badgeSP}</td>
      <td style="text-align:center;padding:6px 10px;">${statusBtn}</td>
    </tr>`;
  }).join('') + `<tr><td colspan="10" style="padding:0;">${paginacaoHTML(pagObjTab, 'pagTabGoToPage')}</td></tr>`;
}
function pagTabGoToPage(p) { pagTabPage = p; pagRenderizarTabela(); }
window.pagTabGoToPage = pagTabGoToPage;

// Corrige um lançamento que veio errado de planilha/link importado (nome,
// classificação, destinatário, valor, vencimento). Se o valor mudar e o
// lançamento estiver ligado a um pedido/passagem/frete (pedidoId), o valor
// também é corrigido lá — ver _syncValorParaOrigem em
// js/15-fornecedores-metas.js, pra não ficar divergente entre os módulos.
const _MODULO_LABEL = { frete: 'Fretes', passagens: 'Passagens', suprimentos: 'Suprimentos' };

// Mostra um resumo do pedido/passagem/frete/solicitação de origem sem sair
// da tela do Financeiro — busca o doc pelo pedidoId+modulo do lançamento.
async function finVerOrigem(id) {
  const reg = finDados.find(d => d.id === id);
  if (!reg) return;
  const body = document.getElementById('fin-ver-body');
  if (!body) return;

  const linha = (rot, val) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid var(--border);font-size:13px;">
    <span style="color:var(--text-muted);">${rot}</span><span style="font-weight:600;text-align:right;">${val}</span></div>`;
  const cabecalho = `<div style="margin-bottom:8px;">
    <div style="font-size:15px;font-weight:700;">${frtEsc(reg.fornecedor || '—')}</div>
    <div style="font-size:12px;color:var(--text-muted);">${frtEsc(reg.classificacao || '')} · ${FMT_FIN(reg.valor)}</div>
  </div>`;

  body.innerHTML = cabecalho + '<div style="text-align:center;padding:20px;color:var(--text-muted);">Carregando…</div>';
  openModal('modal-ver-lancamento');

  if (!reg.pedidoId || !reg.modulo) {
    body.innerHTML = cabecalho + linha('Pedido de origem', 'Não vinculado (lançamento manual)');
    return;
  }

  try {
    let html = cabecalho;
    if (reg.modulo === 'suprimentos') {
      const doc = await db.collection('orders').doc(reg.pedidoId).get();
      if (!doc.exists) throw new Error('Pedido não encontrado');
      const o = doc.data();
      const itensCount = o.items ? Object.keys(o.items).length : 0;
      html += linha('Código', frtEsc(o.code || '—'))
            + linha('Casa', frtEsc(o.house || '—'))
            + linha('Status', getStatusBadge(o.status))
            + linha('Solicitante', frtEsc(o.requesterName || '—'))
            + linha('Destinatário', frtEsc(o.recipient || '—'))
            + linha('Data', frtEsc(o.dateStr || frtDataBR(o.createdAt)))
            + linha('Itens', itensCount ? `${itensCount} categoria${itensCount>1?'s':''}` : '—')
            + (o.observations ? linha('Observações', frtEsc(o.observations)) : '');
    } else if (reg.modulo === 'passagens') {
      const doc = await db.collection('passagens_solicitacoes').doc(reg.pedidoId).get();
      if (!doc.exists) throw new Error('Passagem não encontrada');
      const p = doc.data();
      const valorFinal = (p.valorFinal && typeof p.valorFinal === 'object') ? p.valorFinal.valor : p.valorFinal;
      html += linha('Código', frtEsc(p.codigo || '—'))
            + linha('Passageiro', frtEsc(p.passageiro || '—'))
            + linha('Status', pasBadge(p.status))
            + linha('Trecho', `${frtEsc(p.origem || '—')} → ${frtEsc(p.destino || '—')}`)
            + linha('Ida', frtDataBR(p.saida))
            + linha('Volta', frtDataBR(p.retorno))
            + linha('Valor final', frtBRL(valorFinal))
            + (p.obs ? linha('Observações', frtEsc(p.obs)) : '');
    } else if (reg.modulo === 'frete') {
      const doc = await db.collection('fretes').doc(reg.pedidoId).get();
      if (!doc.exists) throw new Error('Frete não encontrado');
      const f = doc.data();
      html += linha('Código', frtEsc(f.code || '—'))
            + linha('Status', frtStatusBadge(f.status))
            + linha('Trajeto', `${frtEsc(f.origem || '—')} → ${frtEsc(f.destino || '—')}`)
            + linha('Freteiro', frtEsc(f.freteiroNome || '—'))
            + linha('Data', frtDataBR(f.data || f.createdAt))
            + linha('Previsão de entrega', frtDataBR(f.previsaoEntrega))
            + linha('Valor', frtBRL(f.valor))
            + (f.motivo ? linha('Motivo', frtEsc(f.motivo)) : '');
    } else if (reg.modulo === 'seguranca') {
      const doc = await db.collection('seguranca_solicitacoes').doc(reg.pedidoId).get();
      if (!doc.exists) throw new Error('Solicitação não encontrada');
      const s = doc.data();
      const horario = s.horarioInicio ? `${s.horarioInicio}${s.horarioFim ? '–' + s.horarioFim : ''}` : '—';
      html += linha('Código', frtEsc(s.codigo || '—'))
            + linha('Solicitante', frtEsc(s.solicitanteNome || '—'))
            + linha('Tipo', frtEsc(s.evento || '—'))
            + linha('Data/Horário', `${frtDataBR(s.dataEvento)} · ${horario}`)
            + linha('Quantidade de pessoas', frtEsc(s.qtdPessoas || '—'))
            + linha('Local', frtEsc(s.local || '—'))
            + linha('Endereço', frtEsc(s.endereco || '—'))
            + (s.obs ? linha('Observações', frtEsc(s.obs)) : '')
            + ((s.turnos && s.turnos.length && typeof segResumoTurnos === 'function') ? linha('Escala', segResumoTurnos(s.turnos).map(frtEsc).join('<br>')) : '')
            + ((s.partesFornecedor && s.partesFornecedor.length > 1) ? linha('Fornecedores', s.partesFornecedor.map(p => frtEsc(p.fornecedorNome) + ' — ' + frtBRL(p.valor)).join('<br>')) : '');
    } else {
      html += linha('Módulo', frtEsc(reg.modulo));
    }
    body.innerHTML = html;
  } catch (e) {
    console.error('finVerOrigem', e);
    body.innerHTML = cabecalho + `<div style="color:var(--danger,#dc2626);font-size:13px;padding:8px 0;">Erro ao carregar origem: ${frtEsc(e.message)}</div>`;
  }
}
window.finVerOrigem = finVerOrigem;
function finAbrirEdicaoLancamento(id) {
  const reg = finDados.find(d => d.id === id);
  if (!reg) return;
  document.getElementById('fin-edit-id').value = id;
  document.getElementById('fin-edit-fornecedor').value = reg.fornecedor || '';
  document.getElementById('fin-edit-classificacao').value = reg.classificacao || '';
  document.getElementById('fin-edit-destinatario').value = reg.destinatario || '';
  document.getElementById('fin-edit-valor').value = reg.valor || '';
  document.getElementById('fin-edit-vencimento').value = vencBR(reg.vencimentoStr);
  document.getElementById('fin-edit-obs').value = reg.pedidoRealizado || '';
  const aviso = document.getElementById('fin-edit-aviso');
  const modulo = reg.modulo || 'suprimentos';
  if (aviso) {
    aviso.style.display = reg.pedidoId ? '' : 'none';
    aviso.textContent = reg.pedidoId
      ? `ℹ️ Se o valor mudar, também será corrigido no registro original (${_MODULO_LABEL[modulo] || modulo}).`
      : '';
  }
  openModal('modal-editar-lancamento');
}
window.finAbrirEdicaoLancamento = finAbrirEdicaoLancamento;

async function finSalvarEdicaoLancamento() {
  const id = document.getElementById('fin-edit-id').value;
  const reg = finDados.find(d => d.id === id);
  if (!reg) return;

  const fornecedor    = document.getElementById('fin-edit-fornecedor').value.trim();
  const classificacao = document.getElementById('fin-edit-classificacao').value.trim();
  const destinatario  = document.getElementById('fin-edit-destinatario').value.trim();
  const valor         = Number(document.getElementById('fin-edit-valor').value);
  const pedidoRealizado = document.getElementById('fin-edit-obs').value.trim();
  let vencimentoStr = document.getElementById('fin-edit-vencimento').value.trim();
  // Mantém o formato de gravação do registro (ISO nos lançamentos novos, que outras telas leem assim)
  const _mBR = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(vencimentoStr);
  if (_mBR && /^\d{4}-\d{2}-\d{2}/.test(reg.vencimentoStr || '')) vencimentoStr = `${_mBR[3]}-${_mBR[2]}-${_mBR[1]}`;
  if (!(valor > 0)) { showToast('⚠️ Informe um valor válido.'); return; }

  const valorAntigo = Number(reg.valor) || 0;
  const valorMudou  = Math.abs(valor - valorAntigo) > 0.005;

  try {
    await db.collection('compras_financeiro').doc(id).update({ fornecedor, classificacao, destinatario, valor, vencimentoStr, pedidoRealizado });
    if (valorMudou) await _syncValorParaOrigem(reg, valor);
    // Lançamento ainda em aberto: a correção de valor muda o quanto o
    // fornecedor tem pendente (o pago não entra em "utilizado" — ver
    // _ajustarLimiteFornecedor).
    if (valorMudou && !FIN_PAGO(reg.pago)) await _ajustarLimiteFornecedor(reg.fornecedorId, valor - valorAntigo);
    Object.assign(reg, { fornecedor, classificacao, destinatario, valor, vencimentoStr, pedidoRealizado });

    closeModal('modal-editar-lancamento');
    pagPopularFiltroFornecedor();
    pagAtualizarResumo();
    pagFiltrar(false);
    finAplicarFiltros();
    showToast('✅ Lançamento atualizado!' + (valorMudou && reg.pedidoId ? ' Valor também corrigido no módulo original.' : ''));
  } catch (e) {
    console.error(e);
    showToast('❌ Erro ao salvar: ' + e.message);
  }
}
window.finSalvarEdicaoLancamento = finSalvarEdicaoLancamento;

function pagToggleCheck(id, checked) {
  if (checked) pagSelecionados.add(id);
  else pagSelecionados.delete(id);
}

function pagSelecionarTodos(checked) {
  pagDadosFiltrados.forEach(d => {
    if (checked) pagSelecionados.add(d.id);
    else pagSelecionados.delete(d.id);
  });
  document.querySelectorAll('#pag-tbody input[type=checkbox]').forEach(cb => cb.checked = checked);
}

// "Utilizado" (limite de crédito) do fornecedor só crescia — incrementado
// toda vez que um pedido era lançado (lancarPedidoNoFinanceiro), mas nunca
// diminuía quando o lançamento era pago. Só corrigia de verdade quando
// alguém clicava em "Recalcular Limites"/"Sincronizar Pedidos → Financeiro"
// manualmente — na prática ficava desatualizado na maior parte do tempo.
// Ajusta o "utilizado" na hora, pelo delta do quanto ficou pendente.
async function _ajustarLimiteFornecedor(fornecedorId, delta) {
  if (!fornecedorId || !delta) return;
  try {
    await db.collection('suppliers').doc(fornecedorId).update({
      utilizado: firebase.firestore.FieldValue.increment(delta)
    });
  } catch (e) {
    console.warn('_ajustarLimiteFornecedor falhou (não bloqueia o fluxo principal):', fornecedorId, e);
  }
}

async function pagMarcarSelecionados(pagar) {
  if (!pagSelecionados.size) { showToast('Nenhum lançamento selecionado.'); return; }
  const novoStatus = pagar ? 'Sim' : '';
  const label = pagar ? 'pagos' : 'desmarcados';
  let count = 0;

  try {
    // Frete tem financeiro próprio (tabela 'fretes') — não pode ir no mesmo
    // batch de compras_financeiro (um id inexistente lá derrubaria o batch
    // inteiro). Separa e atualiza cada tabela do seu jeito.
    const batch = db.batch();
    const regsSelecionados = [];
    pagSelecionados.forEach(id => {
      const reg = finDados.find(d => d.id === id);
      if (!reg) return;
      regsSelecionados.push(reg);
      batch.update(db.collection('compras_financeiro').doc(id), {
        pago:    novoStatus,
        pagoEm:  pagar ? firebase.firestore.FieldValue.serverTimestamp() : null,
      });
    });
    await batch.commit();
    // Frete também mostra o próprio status de pagamento nas telas do módulo
    // Fretes — propaga pra lá além de gravar aqui (ver _syncFinanceiroParaOrigem).
    for (const reg of regsSelecionados) {
      await _syncFinanceiroParaOrigem(reg, novoStatus, pagar ? Number(reg.valor) || 0 : 0);
      const valorTotal = Number(reg.valor) || 0;
      const valorPagoAntes = Number(reg.valorPago) || 0;
      const pendenteAntes  = FIN_PAGO(reg.pago) ? 0 : Math.max(0, valorTotal - valorPagoAntes);
      const pendenteDepois = pagar ? 0 : Math.max(0, valorTotal - valorPagoAntes);
      await _ajustarLimiteFornecedor(reg.fornecedorId, pendenteDepois - pendenteAntes);
    }
    pagSelecionados.forEach(id => {
      const reg = finDados.find(d => d.id === id);
      if (reg) { reg.pago = novoStatus; count++; }
    });
    pagSelecionados.clear();
    pagAtualizarResumo();
    pagFiltrar(false);
    finAplicarFiltros(); // atualiza painel também
    showToast(`✅ ${count} lançamento(s) ${label}!`);
    // Atualiza badge da aba
    const badge = document.getElementById('fin-badge-pendentes');
    if (badge) {
      const n = finDados.filter(d => !FIN_PAGO(d.pago)).length;
      badge.textContent = n;
      badge.style.display = n > 0 ? '' : 'none';
    }
  } catch(e) {
    console.error(e);
    showToast('❌ Erro ao salvar: ' + e.message);
  }
}

// Toggle individual — usado no Painel E na aba Pagamentos.
// Pagar (pagar=true) pergunta o valor pago agora — pode ser menor que o
// total (pagamento parcial): o lançamento continua "em aberto", só que com
// o valor acumulado marcado, até bater o total e virar "pago" sozinho.
// Desfazer (pagar=false) sempre volta pra 100% em aberto, zerando o que
// tiver sido pago (é o botão de "errei, desfaz tudo").
async function finTogglePago(id, pagar) {
  const reg = finDados.find(d => d.id === id);
  if (!reg) return;

  const pagoAntes = reg.pago;
  const valorPagoAntes = Number(reg.valorPago) || 0;
  let novoStatus, novoValorPago;

  if (!pagar) {
    novoStatus = '';
    novoValorPago = 0;
  } else {
    const valorTotal = Number(reg.valor) || 0;
    const faltante = Math.max(0, valorTotal - valorPagoAntes);
    const digitado = prompt(
      `Valor pago agora${reg.fornecedor ? ` (${reg.fornecedor})` : ''}:` +
      (valorPagoAntes > 0
        ? `\nJá pago: ${FMT_FIN(valorPagoAntes)} de ${FMT_FIN(valorTotal)} — falta ${FMT_FIN(faltante)}`
        : `\nValor total: ${FMT_FIN(valorTotal)}`),
      faltante.toFixed(2)
    );
    if (digitado == null) return; // cancelou o prompt
    const valorAgora = Number(String(digitado).replace(',', '.'));
    if (!(valorAgora > 0)) { showToast('⚠️ Informe um valor válido.'); return; }
    novoValorPago = Math.min(valorTotal, valorPagoAntes + valorAgora);
    novoStatus = novoValorPago >= valorTotal - 0.005 ? 'Sim' : '';
  }
  const quitado = novoStatus === 'Sim';

  // Feedback imediato
  reg.pago = novoStatus; reg.valorPago = novoValorPago;
  pagAtualizarResumo();
  pagFiltrar(false);
  finAplicarFiltros();

  try {
    await db.collection('compras_financeiro').doc(id).update({
      pago:      novoStatus,
      valorPago: novoValorPago,
      pagoEm:    quitado ? firebase.firestore.FieldValue.serverTimestamp() : null,
    });
    // Frete também mostra o próprio status de pagamento no módulo Fretes —
    // propaga pra lá também (sem efeito pra Suprimentos/Passagens).
    await _syncFinanceiroParaOrigem(reg, novoStatus, novoValorPago);
    const valorTotal = Number(reg.valor) || 0;
    const pendenteAntes  = pagoAntes === 'Sim' ? 0 : Math.max(0, valorTotal - valorPagoAntes);
    const pendenteDepois = novoStatus === 'Sim' ? 0 : Math.max(0, valorTotal - novoValorPago);
    await _ajustarLimiteFornecedor(reg.fornecedorId, pendenteDepois - pendenteAntes);
    showToast(!pagar ? '↩️ Marcado como pendente!'
      : quitado ? '✅ Marcado como pago!'
      : `✅ Pagamento parcial registrado: ${FMT_FIN(novoValorPago)} de ${FMT_FIN(reg.valor)}.`);
    // Atualiza badge
    const badge = document.getElementById('fin-badge-pendentes');
    if (badge) {
      const n = finDados.filter(d => !FIN_PAGO(d.pago)).length;
      badge.textContent = n;
      badge.style.display = n > 0 ? '' : 'none';
    }
  } catch(e) {
    // Reverte em caso de erro
    reg.pago = pagoAntes; reg.valorPago = valorPagoAntes;
    pagFiltrar(false);
    finAplicarFiltros();
    console.error(e);
    showToast('❌ Erro ao salvar: ' + e.message);
  }
}

async function finToggleSP(id) {
  const reg = finDados.find(d => d.id === id);
  if (!reg) return;
  reg.lancadoSP = reg.lancadoSP === 'Sim' ? '' : 'Sim';
  pagFiltrar(false);
  try {
    await db.collection('compras_financeiro').doc(id).update({ lancadoSP: reg.lancadoSP });
    showToast(reg.lancadoSP === 'Sim' ? '✅ Marcado como lançado SP!' : '↩️ SP desmarcado!');
  } catch(e) {
    reg.lancadoSP = reg.lancadoSP === 'Sim' ? '' : 'Sim'; // reverte
    pagFiltrar(false);
    showToast('❌ Erro ao salvar: ' + e.message);
  }
}

function pagExportarExcel() {
  if (!pagDadosFiltrados.length) { showToast('Nenhum dado para exportar!'); return; }
  const rows = [['Fornecedor','Classificação','Casa/Destinatário','Mês','Ano','Vencimento','Valor','Status','Lançado SP','Obs']];
  pagDadosFiltrados.forEach(d => {
    rows.push([d.fornecedor||'',d.classificacao||'',d.destinatario||'',_finMes(d),_finAno(d),vencBR(d.vencimentoStr)||'',parseFloat(d.valor)||0,FIN_PAGO(d.pago)?'Pago':'Pendente',d.lancadoSP||'',d.pedidoRealizado||'']);
  });
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = rows[0].map((_,i) => ({ wch: i===0?22:i===6?14:16 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pagamentos');
  XLSX.writeFile(wb, 'LM-Pagamentos-' + new Date().toISOString().slice(0,10) + '.xlsx');
  showToast('✅ Excel de pagamentos exportado!');
}

// ─────────────────────────────────────────────
// 📘  EXPORTAÇÃO CONTA AZUL  +  PDF DETALHADO
// ─────────────────────────────────────────────

// Normaliza nome p/ casar o fornecedor do lançamento com o cadastro
function _caNorm(s){
  return String(s||'')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toUpperCase().replace(/\s+/g,' ').trim();
}

// Garante que o cache de fornecedores esteja carregado (p/ buscar CNPJ/CPF)
async function _caGarantirFornecedores(){
  if (suppliersCache && suppliersCache.length) return;
  try {
    const snap = await db.collection('suppliers').orderBy('nome').get();
    suppliersCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch(e){ console.warn('Falha ao carregar fornecedores p/ CNPJ:', e); }
}

// Mapa nome normalizado -> CNPJ/CPF
function _caMapaDocs(){
  // Só números (a planilha do Conta Azul não aceita pontos, barra nem traço).
  // Guarda também uma chave tolerante (sem espaço/pontuação, ex.: "C&M" e "C & M" casam).
  const m = new Map();
  (suppliersCache||[]).forEach(s => {
    const doc = _caSoDigitos(s.cnpj);
    if (!doc) return;
    const n = _caNorm(s.nome);
    m.set(n, doc);
    const k = '~' + n.replace(/[^A-Z0-9]/g, '');
    if (k.length > 1 && !m.has(k)) m.set(k, doc);
  });
  return m;
}

function _caSoDigitos(s){ return String(s == null ? '' : s).replace(/\D/g, ''); }
function _caCnpjOk(d){
  if (!/^\d{14}$/.test(d) || /^(\d)+$/.test(d)) return false;
  const dv = n => { const p = n === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]; const r = p.reduce((a, x, i) => a + x * +d[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === +d[12] && dv(13) === +d[13];
}
function _caCpfOk(d){
  if (!/^\d{11}$/.test(d) || /^(\d)+$/.test(d)) return false;
  const dv = n => { const r = (d.slice(0, n).split('').reduce((a, x, i) => a + +x * (n + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +d[9] && dv(10) === +d[10];
}
function _caDocOk(d){ return d.length === 14 ? _caCnpjOk(d) : d.length === 11 ? _caCpfOk(d) : false; }
// Busca o CNPJ/CPF pelo nome do fornecedor (exato; depois tolerante a espaço/pontuação)
function _caDocPorNome(mapa, nome){
  const n = _caNorm(nome); if (!n) return '';
  return mapa.get(n) || mapa.get('~' + n.replace(/[^A-Z0-9]/g, '')) || '';
}
// Célula do CNPJ no padrão da planilha original: número puro; se começa com 0, texto (o apóstrofo do Excel)
function _caFmtCelulaDoc(h){
  if (!h || h.v === undefined || h.v === '') return;
  const d = _caSoDigitos(h.v);
  delete h.w;
  if (!d) { h.t = 's'; h.v = String(h.v); return; }
  if (d[0] === '0') { h.t = 's'; h.v = d; delete h.z; }
  else { h.t = 'n'; h.v = Number(d); h.z = '0'; }
}
// Antes de baixar: avisa quais fornecedores estão sem CNPJ/CPF ou com número inválido. true = pode seguir.
function _caConferirDocs(linhas){
  const sem = new Set(), inv = new Map();
  linhas.slice(1).forEach(l => {
    const nome = String(l[6] || '').trim(); if (!nome) return;
    const d = _caSoDigitos(l[7]);
    if (!d) sem.add(nome); else if (!_caDocOk(d)) inv.set(nome, d);
  });
  if (!sem.size && !inv.size) return true;
  let msg = '⚠️ Confira os CNPJ/CPF antes de enviar ao financeiro:\n';
  if (sem.size) msg += '\nSEM CNPJ/CPF no cadastro:\n• ' + [...sem].join('\n• ') + '\n';
  if (inv.size) msg += '\nCNPJ/CPF INVÁLIDO (dígitos não conferem):\n• ' + [...inv].map(([n, d]) => n + ' (' + d + ')').join('\n• ') + '\n';
  msg += '\nCorrija em Fornecedores → editar o fornecedor e exporte de novo.\n\nBaixar a planilha mesmo assim?';
  return confirm(msg);
}

// Constrói as linhas no layout Conta Azul a partir dos lançamentos financeiros
function _caMontarLinhas(dados, mapaDocs){
  const header = ['Data de Competência','Data de Vencimento','Data de Pagamento','Valor','Categoria','Descrição','Cliente/Fornecedor','CNPJ/CPF Cliente/Fornecedor','Centro de Custo','Observações'];
  const linhas = [header];
  // Mesmo layout/regras da planilha de "Solicitar Pagamento" (js/28-solicitar-pagamento.js, spgExportar):
  // competência = data da compra, vencimento = vencimento do lançamento (ou +7 dias),
  // descrição "Pedido X — Fornecedor" / "Passagem X — Passageiro (trajeto)", Obs = observação.
  const dia = ms => { if (!(ms > 0)) return null; const t = new Date(ms); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
  const vencDe = d => {
    const s = String(d.vencimentoStr || '').trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return new Date(+m[1], +m[2]-1, +m[3]);
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); if (m) return new Date(+m[3], +m[2]-1, +m[1]);
    const n = Number(d.vencimentoSerial);
    return n > 0 ? dia(n > 1e7 ? n : (n - 25569) * 86400000) : null;
  };
  const FIX_PAS = { cat: '2.5.5 Transporte - Missionários', cc: 'Set. Comunidade de Vida' };
  const FIX_FRT = { cat: '2.4.3 Frete', cc: 'Centro Administrativo' };
  dados.forEach(d => {
    const dtComp = dia(_finDataMs(d)) || dia(new Date(d.createdAt || '').getTime()) || dia(Date.now());
    const dtVenc = vencDe(d) || new Date(dtComp.getTime() + 7 * 86400000);
    const valor  = -Math.abs(Math.round((parseFloat(d.valor) || 0) * 100) / 100);   // saída = negativo (2 casas)
    const forn   = String(d.fornecedor||'').trim();
    const dest   = String(d.destinatario||'').trim();
    const ref    = String(d.pedidoRef || '').trim();
    const docFis = _caDocPorNome(mapaDocs, forn);                   // CNPJ/CPF do cadastro (branco se não houver)
    const fix    = d.modulo === 'passagens' ? FIX_PAS : d.modulo === 'frete' ? FIX_FRT : null;
    let desc;
    if (d.modulo === 'passagens') {
      const s = (typeof _pasCache !== 'undefined' ? _pasCache : []).find(x => x.id === d.pedidoId || x.codigo === ref) || {};
      desc = `Passagem ${ref || s.codigo || ''} — ${s.passageiro || dest || ''}` + (s.origem ? ` (${s.origem} → ${s.destino || ''})` : '');
    } else if (d.modulo === 'frete') {
      desc = `Frete ${ref} — ${dest || forn}`;
    } else {
      desc = ref ? `Pedido ${ref} — ${forn}` : ([String(d.classificacao||'').trim(), dest].filter(Boolean).join(' - ') || 'Lançamento');
    }
    const cat = String(d.categoriaConta || (fix && fix.cat) || d.classificacao || '').trim();
    const cc  = String(d.centroCustoNome || d.centroCusto || (fix && fix.cc) || dest || '').trim();
    linhas.push([ dtComp, dtVenc, '', valor, cat, desc, forn, docFis, cc, String(d.obs || d.pedidoRealizado || '').trim() ]);
  });
  return linhas;
}

// Gera e baixa o XLSX no formato Conta Azul (datas reais, CNPJ como texto)
async function exportarContaAzulExcel(dados, nomeArquivo){
  if (!dados || !dados.length){ showToast('Nenhum dado para exportar!'); return; }
  await _caGarantirFornecedores();
  const linhas = _caMontarLinhas(dados, _caMapaDocs());
  if (!_caConferirDocs(linhas)) return;
  const ws = XLSX.utils.aoa_to_sheet(linhas, { cellDates:true });
  for (let r = 1; r < linhas.length; r++){
    ['A','B'].forEach(col => { const c = ws[col + (r+1)]; if (c && c.v instanceof Date){ c.t='d'; c.z='dd/mm/yyyy'; } });
    const h = ws['H' + (r+1)];
    _caFmtCelulaDoc(h);
  }
  ws['!cols'] = [{wch:18},{wch:18},{wch:18},{wch:12},{wch:26},{wch:44},{wch:30},{wch:24},{wch:24},{wch:30}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dados');
  XLSX.writeFile(wb, nomeArquivo, { cellDates:true });
  const semDoc = linhas.slice(1).filter(l => !l[7]).length;
  showToast('✅ Conta Azul exportado!' + (semDoc ? ` (${semDoc} sem CNPJ/CPF no cadastro)` : ''));
}

// PDF detalhado: agrupado por fornecedor → categoria, com subtotais e total geral
function gerarPdfDetalhadoFin(dados, titulo, nomeArquivo){
  if (!dados || !dados.length){ showToast('Nenhum dado para exportar!'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const blue = [0,56,117], lightBlue = [230,238,248], gray = [107,114,128];
  const fmt = v => 'R$ ' + Math.abs(v||0).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 });

  doc.setFillColor(...blue); doc.rect(0,0,210,26,'F');
  doc.setTextColor(255,255,255); doc.setFont('helvetica','bold'); doc.setFontSize(14);
  doc.text(titulo, 14, 12);
  doc.setFont('helvetica','normal'); doc.setFontSize(9);
  doc.text('Gerado em: ' + new Date().toLocaleDateString('pt-BR') + '  ·  ' + dados.length + ' lançamento(s)', 14, 20);

  const porForn = {};
  dados.forEach(d => { const f = String(d.fornecedor||'').trim() || '(Sem fornecedor)'; (porForn[f] = porForn[f] || []).push(d); });
  const fornecedores = Object.keys(porForn).sort((a,b)=>a.localeCompare(b,'pt-BR'));

  let totalGeral = 0, y = 32;

  fornecedores.forEach(forn => {
    const itens = porForn[forn];
    const totalForn = itens.reduce((s,d)=> s + (parseFloat(d.valor)||0), 0);
    totalGeral += totalForn;

    const porCat = {};
    itens.forEach(d => { const c = String(d.classificacao||'').trim() || '(Sem categoria)'; (porCat[c]=porCat[c]||[]).push(d); });
    const cats = Object.keys(porCat).sort((a,b)=>a.localeCompare(b,'pt-BR'));

    const body = [];
    cats.forEach(cat => {
      const its = porCat[cat];
      const totalCat = its.reduce((s,d)=> s + (parseFloat(d.valor)||0), 0);
      body.push([
        { content: 'Categoria: ' + cat, colSpan:4, styles:{ fontStyle:'bold', fillColor:lightBlue, textColor:blue } },
        { content: fmt(totalCat), styles:{ fontStyle:'bold', fillColor:lightBlue, textColor:blue, halign:'right' } }
      ]);
      its.forEach(d => {
        body.push([
          d.dataCompraStr || excelDateToStr(d.dataCompraSerial) || '—',
          vencBR(d.vencimentoStr) || excelDateToStr(d.vencimentoSerial) || '—',
          String(d.destinatario||'—'),
          (FIN_PAGO(d.pago) ? 'Pago' : 'Pendente'),
          { content: fmt(parseFloat(d.valor)||0), styles:{ halign:'right' } }
        ]);
      });
    });
    body.push([
      { content: 'Total do fornecedor', colSpan:4, styles:{ fontStyle:'bold', halign:'right' } },
      { content: fmt(totalForn), styles:{ fontStyle:'bold', halign:'right' } }
    ]);

    doc.autoTable({
      startY: y,
      head: [
        [{ content: forn + '   —   ' + itens.length + ' lançamento(s)', colSpan:5, styles:{ fillColor:blue, textColor:255, halign:'left', fontStyle:'bold', fontSize:10 } }],
        ['Competência','Vencimento','Centro de Custo','Status','Valor']
      ],
      body: body,
      theme: 'grid',
      styles: { fontSize:8, cellPadding:2 },
      headStyles: { fillColor:[224,231,240], textColor:[40,40,40], fontSize:8 },
      columnStyles: { 0:{cellWidth:24}, 1:{cellWidth:24}, 3:{cellWidth:22}, 4:{cellWidth:28, halign:'right'} },
      margin: { left:10, right:10 },
      didDrawPage: () => { doc.setTextColor(...gray); doc.setFontSize(7); doc.text('Suprimentos Obra Lumen — lumenserfeliz.org', 14, 290); }
    });
    y = doc.lastAutoTable.finalY + 8;
    if (y > 250){ doc.addPage(); y = 20; }
  });

  if (y > 270){ doc.addPage(); y = 20; }
  doc.setFillColor(...blue); doc.rect(10, y, 190, 12, 'F');
  doc.setTextColor(255,255,255); doc.setFont('helvetica','bold'); doc.setFontSize(11);
  doc.text('TOTAL GERAL (despesas)', 14, y+8);
  doc.text(fmt(totalGeral), 196, y+8, { align:'right' });

  doc.save(nomeArquivo);
  showToast('✅ PDF detalhado exportado!');
}

// ── Wrappers ligados às telas financeiras ──
function finExportarContaAzul(){
  const dados = (typeof finFiltrados !== 'undefined' && finFiltrados.length) ? finFiltrados : finDados;
  exportarContaAzulExcel(dados, 'ContaAzul-' + new Date().toISOString().slice(0,10) + '.xlsx');
}
function finExportarPdfDetalhado(){
  const dados = (typeof finFiltrados !== 'undefined' && finFiltrados.length) ? finFiltrados : finDados;
  gerarPdfDetalhadoFin(dados, 'Lumen — Lançamentos Financeiros', 'LM-Financeiro-Detalhado-' + new Date().toISOString().slice(0,10) + '.pdf');
}
function pagExportarContaAzul(){
  exportarContaAzulExcel(pagDadosFiltrados, 'ContaAzul-Pagamentos-' + new Date().toISOString().slice(0,10) + '.xlsx');
}
function pagExportarPdfDetalhado(){
  gerarPdfDetalhadoFin(pagDadosFiltrados, 'Lumen — Pagamentos', 'LM-Pagamentos-Detalhado-' + new Date().toISOString().slice(0,10) + '.pdf');
}

// ─────────────────────────────────────────────
// 💰 SALDO DEVEDOR (aba dentro do Financeiro) — mesma lógica de agregação
// do Painel do Coordenador (_cdAgregarFinanceiro/_cdRenderSaldoTabela,
// definidas em js/22-coord-dashboard.js), só que escrevendo nos ids
// fin-saldo-* desta página em vez de coord-saldo-*.
// ─────────────────────────────────────────────
async function finCarregarSaldoDevedor() {
  ['fin-saldo-suprimentos', 'fin-saldo-passagens', 'fin-saldo-fretes'].forEach(id => {
    const tb = document.getElementById(id);
    if (tb) tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text-muted);">Carregando…</td></tr>';
  });
  try {
    const [finSnap, supSnap] = await Promise.all([
      db.collection('compras_financeiro').get(),
      db.collection('suppliers').get(),
    ]);
    const fin = finSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const suppliers = supSnap.docs.map(d => d.data());
    const limitesPorFornecedor = _cdMapaLimites(suppliers);
    _cdRegistrarContextoSaldo('fin-saldo-suprimentos', fin, suppliers, 'suprimentos');
    _cdRegistrarContextoSaldo('fin-saldo-passagens', fin, suppliers, 'passagens');
    _cdRegistrarContextoSaldo('fin-saldo-fretes', fin, suppliers, 'frete');
    _cdRenderSaldoTabela('fin-saldo-suprimentos', _cdAgregarFinanceiro(fin, 'suprimentos', suppliers), limitesPorFornecedor);
    _cdRenderSaldoTabela('fin-saldo-passagens', _cdAgregarFinanceiro(fin, 'passagens', suppliers), limitesPorFornecedor);
    _cdRenderSaldoTabela('fin-saldo-fretes', _cdAgregarFinanceiro(fin, 'frete', suppliers), limitesPorFornecedor);
  } catch (e) {
    console.error('finCarregarSaldoDevedor', e);
    ['fin-saldo-suprimentos', 'fin-saldo-passagens', 'fin-saldo-fretes'].forEach(id => {
      const tb = document.getElementById(id);
      if (tb) tb.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--danger,#dc2626);">Erro ao carregar: ${frtEsc(e.message)}</td></tr>`;
    });
  }
}
window.finCarregarSaldoDevedor = finCarregarSaldoDevedor;

function finSaldoSetTab(modulo) {
  ['suprimentos', 'passagens', 'fretes'].forEach(m => {
    document.getElementById(`fin-saldo-tab-${m}`)?.classList.toggle('active', m === modulo);
    document.getElementById(`fin-saldo-card-${m}`)?.classList.toggle('hidden', m !== modulo);
  });
}
window.finSaldoSetTab = finSaldoSetTab;

// ─────────────────────────────────────────────
// 🌙  THEME TOGGLE (Light / Dark)
// ─────────────────────────────────────────────



// ── Atualização automática ao voltar para a aba do navegador ───────────────────────────
// Antes só atualizava ao trocar de página ou apertar F5: quem marcava algo em outro módulo/aba voltava e via a
// tela velha. Agora, ao voltar o foco para a janela (e no máximo a cada 20 s), recarrega a página ATIVA de
// Financeiro ou Solicitar Pagamento. Não usa varredura contínua (isso estourou o limite do banco antes).
(function () {
  let ultimo = Date.now(), rodando = false;
  async function atualizarAtiva() {
    if (document.hidden || rodando || Date.now() - ultimo < 20000) return;
    if (document.querySelector('.modal-overlay:not(.hidden)')) return;            // não mexe com um modal aberto
    if (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;   // nem enquanto digita
    const ativa = id => { const e = document.getElementById('page-' + id); return !!(e && e.classList.contains('active')); };
    rodando = true;
    try {
      if (ativa('financeiro-compras')) {
        await finCarregarDados();
        if (typeof finCarregarNFs === 'function') await finCarregarNFs();
      } else if (typeof spgCarregar === 'function' && typeof _spgEstado !== 'undefined') {
        for (const [pg, k] of [['sup-sol-pagamento', 'sup'], ['pas-sol-pagamento', 'pas'], ['var-sol-pagamento', 'var'], ['seg-sol-pagamento', 'seg']]) {
          if (ativa(pg) && !(_spgEstado[k] && _spgEstado[k].sel && _spgEstado[k].sel.size)) await spgCarregar(k);   // não limpa seleção em andamento
        }
      }
    } catch (e) { console.warn('atualização automática:', e); }
    ultimo = Date.now(); rodando = false;
  }
  document.addEventListener('visibilitychange', atualizarAtiva);
  window.addEventListener('focus', atualizarAtiva);
})();
