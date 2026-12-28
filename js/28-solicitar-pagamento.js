/* ══════════════════════════════════════════════════════════════════════
   Solicitar Pagamento — abas de Suprimentos e Passagens
   Mesmo fluxo que Fretes já tinha (js/18-erp.js), agora uma aba por módulo.
   Lançamentos novos (a partir de 10/10/2026, regra no trigger
   compras_fin_marca_aguarda — migration 046) nascem com aguarda_solicitacao=true:
   ficam só aqui até alguém marcar "solicitado"; depois passam a aparecer no
   Financeiro (finCarregarDados esconde os que ainda aguardam).
   ══════════════════════════════════════════════════════════════════════ */

const _SPG = {
  sup: {
    modulo: 'suprimentos', pagina: 'sup-sol-pagamento', titulo: '📨 Solicitar Pagamento — Suprimentos',
    sub: 'Pedidos aprovados a partir de 10/10/2026 cujo pagamento ainda não foi solicitado. Depois de solicitado, o lançamento segue para o Financeiro.',
    // Categoria (Conta Azul) e centro de custo variam por pedido: escolhidos aqui, linha a linha.
    colunas: ['Pedido', 'Fornecedor', 'Casa / Destinatário', 'Categoria (Conta Azul) *', 'Centro de custo *', 'Vencimento', 'Valor'],
    editaveis: true,
    nf: true,  // mostra status da nota fiscal do pedido + filtro
    linha: l => [l.pedidoRef || '—', l.fornecedor || '—', l.destinatario || '—', vencBR(l.vencimentoStr) || '—'],
  },
  pas: {
    // Passagens: categoria e centro de custo são sempre os mesmos.
    fixos: { categoriaConta: '2.5.5 Transporte - Missionários', centroCustoNome: 'Set. Comunidade de Vida' },
    modulo: 'passagens', pagina: 'pas-sol-pagamento', titulo: '📨 Solicitar Pagamento — Passagens',
    sub: 'Passagens compradas a partir de 10/10/2026 cujo pagamento ainda não foi solicitado. Depois de solicitado, o lançamento segue para o Financeiro.',
    colunas: ['Código', 'Passageiro', 'Trajeto', 'Agência', 'Vencimento', 'Valor'],
    linha: l => {
      const s = (typeof _pasCache !== 'undefined' ? _pasCache : []).find(x => x.id === l.pedidoId || x.codigo === l.pedidoRef) || {};
      return [l.pedidoRef || s.codigo || '—', s.passageiro || l.destinatario || '—',
        s.origem ? `${s.origem} → ${s.destino || ''}` : '—', l.fornecedor || '—', vencBR(l.vencimentoStr) || '—'];
    },
  },
};
// Variedades: lançamentos criados ao liberar o pedido (js/32-var-pedidos.js). Categoria e centro de custo
// escolhidos aqui, linha a linha, como em Suprimentos. A NF fica no próprio lançamento (um pedido pode ter vários fornecedores).
_SPG.var = {
  modulo: 'variedades', pagina: 'var-sol-pagamento', titulo: '📨 Solicitar Pagamento — Variedades',
  sub: 'Compras de variedades liberadas cujo pagamento ainda não foi solicitado. Depois de solicitado, o lançamento segue para o Financeiro.',
  colunas: ['Pedido', 'Fornecedor', 'Setor', 'Categoria (Conta Azul) *', 'Centro de custo *', 'Vencimento', 'Valor'],
  editaveis: true,
  nf: true, nfNoLancamento: true,
  linha: l => [l.pedidoRef || '—', l.fornecedor || '—', l.destinatario || '—', vencBR(l.vencimentoStr) || '—'],
};
// Segurança: lançamentos criados ao contratar a escala (js/25-seguranca.js) nascem aguardando solicitação. Categoria e centro de custo escolhidos aqui, como em Suprimentos.
_SPG.seg = {
  modulo: 'seguranca', pagina: 'seg-sol-pagamento', titulo: '📨 Solicitar Pagamento — Segurança',
  sub: 'Contratações de segurança cujo pagamento ainda não foi solicitado. Depois de solicitado, o lançamento segue para o Financeiro.',
  colunas: ['Código', 'Fornecedor', 'Evento', 'Categoria (Conta Azul) *', 'Centro de custo *', 'Vencimento', 'Valor'],
  editaveis: true,
  linha: l => [l.pedidoRef || '—', l.fornecedor || '—', l.destinatario || '—', vencBR(l.vencimentoStr) || '—'],
};
const _spgListas = { categorias: [], centros: [] };
const _spgNovoEstado = extra => Object.assign({ lista: [], sel: new Set(), fForn: [], fCasa: [], busca: '', ordem: null }, extra || {});
const _spgEstado = { sup: _spgNovoEstado({ filtroNF: 'todos' }), pas: _spgNovoEstado(), var: _spgNovoEstado({ filtroNF: 'todos' }), seg: _spgNovoEstado() };
// Colunas que dá para ordenar clicando no título (rótulo da coluna → valor usado na ordenação).
const _spgOrdenaveis = {
  'Pedido': (k, l) => l.pedidoRef, 'Código': (k, l) => l.pedidoRef,
  'Fornecedor': (k, l) => l.fornecedor, 'Agência': (k, l) => l.fornecedor,
  'Casa / Destinatário': (k, l) => l.destinatario, 'Evento': (k, l) => l.destinatario, 'Setor': (k, l) => l.destinatario,
  'Passageiro': (k, l) => _SPG[k].linha(l)[1],
  'Vencimento': (k, l) => l.vencimentoStr || '9999',
  'Valor': (k, l) => Number(l.valor) || 0,
};
function _spgThead(k) {
  const c = _SPG[k], o = _spgEstado[k].ordem;
  const ths = c.colunas.map((h, i) => {
    const ult = i === c.colunas.length - 1;
    const rot = h.replace(/ \*$/, '');
    if (!_spgOrdenaveis[rot]) return `<th${ult ? ' style="text-align:right;"' : ''}>${h}</th>`;
    const seta = o && o.col === rot ? (o.dir === 1 ? ' ▲' : ' ▼') : ' <span style="opacity:.35;">↕</span>';
    return `<th style="cursor:pointer;user-select:none;${ult ? 'text-align:right;' : ''}" onclick="spgOrdenar('${k}','${rot.replace(/'/g, "\\'")}')" title="Clique para ordenar">${h}${seta}</th>`;
  }).join('');
  return `<tr><th style="width:30px;"></th>${c.nf ? '<th>NF</th>' : ''}${ths}</tr>`;
}
function spgOrdenar(k, col) {
  const st = _spgEstado[k];
  st.ordem = st.ordem && st.ordem.col === col ? (st.ordem.dir === 1 ? { col, dir: -1 } : null) : { col, dir: 1 };
  spgRenderizar(k);
}
window.spgOrdenar = spgOrdenar;
function spgFiltro(k, campo, valor) { _spgEstado[k][campo] = valor; spgRenderizar(k); }
window.spgFiltro = spgFiltro;
function spgLimparFiltros(k) {
  Object.assign(_spgEstado[k], { fForn: [], fCasa: [], busca: '', ordem: null });
  const b = document.getElementById(`spg-${k}-f-busca`); if (b) b.value = '';
  _spgPopularFiltros(k);
  spgRenderizar(k);
}
window.spgLimparFiltros = spgLimparFiltros;
// Preenche os selects de Fornecedor e Casa/Setor com o que existe na lista carregada.
// Filtros de seleção múltipla (fornecedor e casa/setor): lista com caixinhas dentro de um <details>.
const _spgRotulos = { fForn: ['Todos os fornecedores', 'fornecedor(es)'], fCasa: ['Todas as casas', 'casa(s)'] };
function _spgRotuloMs(k, campo) {
  const a = _spgEstado[k][campo] || [];
  let [todos, un] = _spgRotulos[campo];
  if (campo === 'fCasa' && k === 'var') { todos = 'Todos os setores'; un = 'setor(es)'; }
  if (campo === 'fCasa' && k === 'seg') { todos = 'Todos os eventos'; un = 'evento(s)'; }
  return a.length === 0 ? todos : (a.length === 1 ? a[0] : `${a.length} ${un}`);
}
function _spgPopularFiltros(k) {
  const st = _spgEstado[k], esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const montar = (campo, chave) => {
    const box = document.getElementById(`spg-${k}-f-${campo === 'fForn' ? 'forn' : 'casa'}`); if (!box) return;
    const vals = [...new Set(st.lista.map(l => String(l[chave] || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    st[campo] = (st[campo] || []).filter(v => vals.includes(v));
    box.querySelector('.spg-ms-lista').innerHTML =
      `<button type="button" class="btn btn-outline btn-sm" style="width:100%;margin-bottom:6px;font-size:11px;" onclick="spgMsLimpar('${k}','${campo}')">Limpar seleção</button>` +
      vals.map(v => `<label style="display:flex;align-items:center;gap:6px;padding:4px 2px;font-size:12px;cursor:pointer;white-space:nowrap;"><input type="checkbox" value="${esc(v)}"${st[campo].includes(v) ? ' checked' : ''} onchange="spgMsToggle('${k}','${campo}',this.value,this.checked)"> ${esc(v)}</label>`).join('');
    box.querySelector('summary').textContent = _spgRotuloMs(k, campo);
  };
  montar('fForn', 'fornecedor');
  montar('fCasa', 'destinatario');
}
function spgMsToggle(k, campo, valor, marcado) {
  const st = _spgEstado[k], a = st[campo] || (st[campo] = []);
  const i = a.indexOf(valor);
  if (marcado && i < 0) a.push(valor); else if (!marcado && i >= 0) a.splice(i, 1);
  const box = document.getElementById(`spg-${k}-f-${campo === 'fForn' ? 'forn' : 'casa'}`);
  if (box) box.querySelector('summary').textContent = _spgRotuloMs(k, campo);
  spgRenderizar(k);
}
function spgMsLimpar(k, campo) {
  _spgEstado[k][campo] = [];
  _spgPopularFiltros(k);
  spgRenderizar(k);
}
window.spgMsToggle = spgMsToggle; window.spgMsLimpar = spgMsLimpar;
// fecha a lista ao clicar fora
document.addEventListener('click', e => {
  document.querySelectorAll('details.spg-ms[open]').forEach(d => { if (!d.contains(e.target)) d.removeAttribute('open'); });
});
// nº de colunas da tabela (checkbox + colunas + coluna NF quando houver)
const _spgColspan = c => c.colunas.length + 1 + (c.nf ? 1 : 0);

function _spgMontarPaginas() {
  const ancora = document.getElementById('page-frt-pagamento');
  if (!ancora) return;
  Object.entries(_SPG).forEach(([k, c]) => {
    if (document.getElementById('page-' + c.pagina)) return;
    ancora.insertAdjacentHTML('afterend', `
  <div class="page" id="page-${c.pagina}">
    <div class="page-header"><h1 class="page-title">${c.titulo}</h1></div>
    <div class="page-sub" style="margin-bottom:16px;margin-top:-14px;">${c.sub}</div>
    <div class="stat-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:16px;">
      <div class="stat-card stat-card-warn"><div class="stat-label">📨 Pendentes</div><div class="stat-value" id="spg-${k}-qtd">—</div></div>
      <div class="stat-card stat-card-warn"><div class="stat-label">💰 Valor total</div><div class="stat-value" id="spg-${k}-total">—</div></div>
    </div>
    <div class="card"><div class="card-body">
      ${c.nf ? `<div id="spg-${k}-banner"></div>` : ''}
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;flex-wrap:wrap;">
        <label style="display:flex;align-items:center;gap:6px;font-size:13px;color:var(--text-muted);cursor:pointer;">
          <input type="checkbox" id="spg-${k}-todos" onchange="spgMarcarTodos('${k}', this.checked)"> Selecionar todos
        </label>
        <button class="btn btn-outline btn-sm" id="spg-${k}-exportar" onclick="spgExportar('${k}')" disabled>📊 Exportar planilha (0)</button>
        <button class="btn btn-outline btn-sm" id="spg-${k}-pix" onclick="spgPagoPix('${k}')" disabled title="Pagamento já feito via PIX: vai para o Financeiro como pago, não fica em aberto">💸 Pago via PIX (0)</button>
        ${k === 'var' ? `<button class="btn btn-outline btn-sm" id="spg-var-juntar" onclick="spgJuntar()" disabled title="Vários pedidos do mesmo fornecedor pagos num boleto só: junta num pagamento único">🔗 Juntar pagamentos (0)</button>` : ''}
        <button class="btn btn-primary btn-sm" id="spg-${k}-solicitar" onclick="spgMarcarSolicitados('${k}')" disabled>Marcar selecionados como solicitados (0)</button>
        ${c.nf ? `<button class="btn btn-outline btn-sm" onclick="spgCarregar('${k}')" title="Recarregar (ver NFs anexadas agora)">🔄 Atualizar</button>
        <div id="spg-${k}-filtronf" style="display:flex;gap:4px;margin-left:auto;">
          <button class="btn btn-primary btn-sm" data-f="todos" onclick="spgFiltrarNF('${k}','todos')">Todos</button>
          <button class="btn btn-outline btn-sm" data-f="com" onclick="spgFiltrarNF('${k}','com')">📄 Com NF</button>
          <button class="btn btn-outline btn-sm" data-f="sem" onclick="spgFiltrarNF('${k}','sem')">⚠️ Sem NF</button>
        </div>
        <span id="spg-${k}-nfcount" style="font-size:12px;color:var(--text-muted);width:100%;"></span>` : ''}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
        <details class="spg-ms" id="spg-${k}-f-forn" style="position:relative;"><summary class="form-select" style="cursor:pointer;list-style:none;min-width:190px;font-size:12px;padding:5px 10px;">Todos os fornecedores</summary><div class="spg-ms-lista" style="position:absolute;z-index:50;top:100%;left:0;margin-top:2px;min-width:100%;max-height:300px;overflow:auto;background:var(--bg-card,var(--bg,#fff));border:1px solid var(--border,#888);border-radius:8px;padding:8px;box-shadow:0 6px 20px rgba(0,0,0,.35);"></div></details>
        ${k === 'pas' ? '' : `<details class="spg-ms" id="spg-${k}-f-casa" style="position:relative;"><summary class="form-select" style="cursor:pointer;list-style:none;min-width:170px;font-size:12px;padding:5px 10px;">${k === 'var' ? 'Todos os setores' : k === 'seg' ? 'Todos os eventos' : 'Todas as casas'}</summary><div class="spg-ms-lista" style="position:absolute;z-index:50;top:100%;left:0;margin-top:2px;min-width:100%;max-height:300px;overflow:auto;background:var(--bg-card,var(--bg,#fff));border:1px solid var(--border,#888);border-radius:8px;padding:8px;box-shadow:0 6px 20px rgba(0,0,0,.35);"></div></details>`}
        <input class="form-input" id="spg-${k}-f-busca" placeholder="🔍 Buscar pedido ou fornecedor…" oninput="spgFiltro('${k}','busca',this.value)" style="width:auto;min-width:210px;font-size:12px;padding:5px 10px;">
        <button class="btn btn-outline btn-sm" onclick="spgLimparFiltros('${k}')">✖ Limpar filtros</button>
        <span style="font-size:11px;color:var(--text-muted);">Clique no título de uma coluna para ordenar (A→Z / Z→A).</span>
      </div>
      <div class="table-wrap"><table class="fin-table tbl-cards spg-table">
        <thead id="spg-${k}-thead"><tr><th style="width:30px;"></th></tr></thead>
        <tbody id="spg-${k}-tbody"><tr><td colspan="${_spgColspan(c)}" style="text-align:center;padding:24px;color:var(--text-muted);">Carregando…</td></tr></tbody>
      </table></div>
    </div></div>
  </div>`);
  });
}

async function spgCarregar(k) {
  const c = _SPG[k], st = _spgEstado[k];
  const tb = document.getElementById(`spg-${k}-tbody`);
  if (tb) tb.innerHTML = `<tr><td colspan="${_spgColspan(c)}" style="text-align:center;padding:24px;color:var(--text-muted);">Carregando…</td></tr>`;
  st.sel = new Set();
  _spgResumo(k);
  try {
    if (k === 'pas' && typeof _pasCache !== 'undefined' && !_pasCache.length && typeof loadPasSolic === 'function') { try { await loadPasSolic(); } catch (e) { /* só enriquece a lista */ } }
    const snap = await db.collection('compras_financeiro').where('modulo', '==', c.modulo).where('aguardaSolicitacao', '==', true).get();
    st.lista = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(l => !l.pagamentoSolicitadoEm)
      .sort((a, b) => String(a.vencimentoStr || '9999').localeCompare(String(b.vencimentoStr || '9999')));
    if (c.editaveis) await _spgPreparar(st.lista);
    if (c.nf) await _spgCarregarNF(st.lista, c);
    // Pedido cancelado não tem o que pagar: sai da fila de solicitação.
    const antes = st.lista.length;
    st.canceladosLista = st.lista.filter(l => l._pedidoCancelado);
    st.lista = st.lista.filter(l => !l._pedidoCancelado);
    st.canceladosOcultos = antes - st.lista.length;
    _spgPopularFiltros(k);
    spgRenderizar(k);
  } catch (e) {
    console.error('spgCarregar', e);
    if (tb) tb.innerHTML = `<tr><td colspan="${_spgColspan(c)}" style="text-align:center;padding:24px;color:var(--danger,#dc2626);">Erro ao carregar: ${frtEsc(e.message)}</td></tr>`;
  }
}

// Busca, em lote, o status de nota fiscal (nfFileURL) do pedido de cada lançamento.
async function _spgCarregarNF(lista, cfg) {
  lista.forEach(l => { l._temNF = false; l._nfUrl = ''; l._nfName = ''; l._nfValor = 0; l._nfNumero = ''; });
  if (cfg && cfg.nfNoLancamento) {   // Variedades: a NF está no próprio lançamento
    lista.forEach(l => { l._nfProprio = true; l._nfUrl = l.nfFileUrl || ''; l._nfName = l.nfFileName || ''; l._nfValor = Number(l.nfValor) || 0; l._nfNumero = l.nfNumero || ''; l._temNF = !!l._nfUrl; });
    return;
  }
  const ids = [...new Set(lista.map(l => l.pedidoId).filter(Boolean))];
  if (!ids.length) return;
  try {
    const mapa = {}, lote = 100;
    for (let i = 0; i < ids.length; i += lote) {
      const snap = await db.collection('orders').where(firebase.firestore.FieldPath.documentId(), 'in', ids.slice(i, i + lote)).get();
      snap.docs.forEach(d => { mapa[d.id] = d.data(); });
    }
    const cent = v => Math.round((Number(v) || 0) * 100) / 100;
    lista.forEach(l => {
      const o = mapa[l.pedidoId]; if (!o) return;
      l._pedidoCancelado = o.status === 'cancelado';
      // Pedido dividido entre fornecedores: a NF é da parte (pedidoRef) do lançamento, não do pedido todo.
      const dv = o.divisaoFornecedores, ref = String(l.pedidoRef || '');
      const partes = dv && dv.etapa === 'final' && Array.isArray(dv.partes) ? dv.partes : [];
      let src = o;
      if (partes.length > 1) {
        const i = partes.findIndex(p => p.pedidoRef && (ref === p.pedidoRef || ref.startsWith(p.pedidoRef + '-NF')));
        if (i >= 0) src = partes[i].anexos || (i === 0 ? o : {});
      }
      const extras = Array.isArray(src.nfExtras) ? src.nfExtras : [];
      const mNF = /-NF(\d+)$/.exec(ref);
      if (mNF) {                       // lançamento de NF complementar: usa os dados dessa NF
        const ex = extras[+mNF[1] - 2];
        if (ex) { l._nfUrl = ex.fileUrl || ''; l._nfName = ex.fileName || ''; l._nfValor = cent(ex.valor); l._nfNumero = ex.numero || ''; l._temNF = !!l._nfUrl; }
      } else {                         // NF principal: nfValor guarda principal + complementares somados
        const somaEx = extras.reduce((s, ex) => s + (parseFloat(ex.valor) || 0), 0);
        l._nfUrl = src.nfFileURL || ''; l._nfName = src.nfFileName || ''; l._nfValor = cent((Number(src.nfValor) || 0) - somaEx); l._nfNumero = src.nfNumero || ''; l._temNF = !!l._nfUrl;
      }
    });
  } catch (e) { console.error('_spgCarregarNF', e); }
}
window.loadSupSolPagamento = () => spgCarregar('sup');
window.loadPasSolPagamento = () => spgCarregar('pas');
window.loadSegSolPagamento = () => spgCarregar('seg');

// Carrega as listas de Gerenciar Categorias / Gerenciar Centro de Custo e sugere o valor
// de cada linha (categoria pela categoria do pedido; centro de custo pelo do pedido).
async function _spgPreparar(lista) {
  {
    // Categoria contábil = lista de "Gerenciar Centro de Custo → Categorias" (a mesma escolhida no detalhe do pedido).
    const sc = await db.collection('centro_custo_categorias').get();
    _spgListas.categorias = sc.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.nome);
    _spgListas.nomesCategoria = [...new Set(_spgListas.categorias.map(x => x.nome))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
    // Plano B quando o pedido não tem categoria: nome da categoria de produto (já vem no formato "2.1.1 …").
    const pc = await db.collection('categorias').get();
    _spgListas.catProduto = Object.fromEntries(pc.docs.map(d => [d.id, d.data().nome]));
  }
  {
    const cc = await db.collection('centros_custo').orderBy('nome', 'asc').get();
    _spgListas.centros = cc.docs.map(d => ({ id: d.id, ...d.data() }));
  }
  for (const l of lista) {
    const precisaPedido = !l.categoriaConta || (!l.centroCustoId && !l.centroCustoNome);
    let od = null;
    if (precisaPedido && l.pedidoId) {
      try { const o = await db.collection('orders').doc(l.pedidoId).get(); od = o.exists ? o.data() : null; } catch (e) { /* sem sugestão */ }
    }
    if (!l.categoriaConta) {
      const sug = od?.categoriaNome || _spgListas.catProduto[l.catKey];
      if (sug && _spgListas.nomesCategoria.includes(sug)) l.categoriaConta = sug;
    }
    if (!l.centroCustoId && !l.centroCustoNome && (od?.centroCustoId || od?.centroCustoNome)) {
      l.centroCustoId = od.centroCustoId || ''; l.centroCustoNome = od.centroCustoNome || '';
    }
  }
}

function _spgSelects(k, l) {
  const optsCat = '<option value="">Selecione…</option>' + (_spgListas.nomesCategoria || []).map(n => `<option ${n === l.categoriaConta ? 'selected' : ''}>${frtEsc(n)}</option>`).join('');
  const optsCc = '<option value="">Selecione…</option>' + _spgListas.centros.map(x => `<option value="${x.id}" ${(x.id === l.centroCustoId || (!l.centroCustoId && x.nome === l.centroCustoNome)) ? 'selected' : ''}>${frtEsc(x.nome)}</option>`).join('');
  const bad = 'border:1px solid var(--danger,#dc2626);';
  return `<td><select class="form-select" style="min-width:230px;${l.categoriaConta ? '' : bad}" onchange="spgEscolher('${k}','${l.id}','cat',this.value)">${optsCat}</select></td>
        <td><select class="form-select" style="min-width:200px;${(l.centroCustoId || l.centroCustoNome) ? '' : bad}" onchange="spgEscolher('${k}','${l.id}','cc',this.value)">${optsCc}</select></td>`;
}

async function spgEscolher(k, id, campo, valor) {
  const l = _spgEstado[k].lista.find(x => x.id === id);
  if (!l) return;
  let upd;
  if (campo === 'cat') { l.categoriaConta = valor; upd = { categoriaConta: valor }; }
  else {
    const cc = _spgListas.centros.find(x => x.id === valor);
    l.centroCustoId = cc?.id || ''; l.centroCustoNome = cc?.nome || '';
    upd = { centroCustoId: l.centroCustoId, centroCustoNome: l.centroCustoNome };
  }
  try { await db.collection('compras_financeiro').doc(id).update(upd); }
  catch (e) { console.error('spgEscolher', e); showToast('❌ Não consegui salvar a escolha: ' + e.message); }
  spgRenderizar(k);
}
window.spgEscolher = spgEscolher;

// Linhas selecionadas sem categoria/centro de custo (só Suprimentos)
function _spgIncompletas(k) {
  const st = _spgEstado[k];
  if (!_SPG[k].editaveis) return [];
  return st.lista.filter(l => st.sel.has(l.id) && (!l.categoriaConta || !(l.centroCustoId || l.centroCustoNome)));
}
function _spgBloquear(k) {
  const f = _spgIncompletas(k);
  if (!f.length) return false;
  showToast(`⚠️ Preencha Categoria e Centro de custo em ${f.length} pedido(s): ${f.slice(0, 3).map(l => l.pedidoRef || l.fornecedor).join(', ')}${f.length > 3 ? '…' : ''}`);
  return true;
}

// Dias que o lançamento está aguardando (desde a criação do lançamento).
function _spgDiasEspera(l) {
  let d = l.createdAt;
  if (d && d.toDate) d = d.toDate(); else if (typeof d === 'string') d = new Date(d);
  if (!(d instanceof Date) || isNaN(d)) return null;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
}

// Abre o detalhe do pedido (onde fica o botão "Anexar NF" com leitura por IA).
function spgAnexarNF(pedidoId) {
  if (!pedidoId) return showToast('⚠️ Este lançamento não tem pedido vinculado para anexar NF.');
  if (typeof showOrderDetail === 'function') showOrderDetail(pedidoId);
  else showToast('Abra o pedido para anexar a nota fiscal.');
}
window.spgAnexarNF = spgAnexarNF;
function spgRecarregarSup() { spgCarregar('sup'); }
window.spgRecarregarSup = spgRecarregarSup;

// Badge da nota fiscal:
//  - com NF: link "Ver NF" + valor da NF (destaca em vermelho se diferir do lançamento)
//  - sem NF: aviso + dias aguardando + botão "Anexar"
function _spgNfBadge(l) {
  if (l._temNF) {
    let html = `<a href="${l._nfProprio ? '#' : frtEsc(l._nfUrl)}" ${l._nfProprio ? `onclick="event.preventDefault();verArquivoPedido('${frtEsc(l._nfUrl)}')"` : 'target="_blank" rel="noopener"'} title="${frtEsc(l._nfName || 'Ver NF')}" style="color:var(--ok,#16a34a);font-weight:700;white-space:nowrap;text-decoration:none;">📄 Ver NF</a>`;
    if (l._nfValor > 0) {
      const baseNF = l.parcelaTotal > 1 ? (Number(l.valorTotalPedido) || Number(l.valor) || 0) : (Number(l.valor) || 0);
      const dif = Math.abs(l._nfValor - baseNF) >= 0.01;
      html += `<div style="font-size:11px;margin-top:2px;${dif ? 'color:var(--danger,#dc2626);font-weight:700;' : 'color:var(--text-muted);'}" ${dif ? `title="Valor da NF (${frtBRL(l._nfValor)}) diferente do valor do lançamento (${frtBRL(baseNF)})"` : ''}>${dif ? '⚠️ ' : ''}NF ${frtBRL(l._nfValor)}${dif ? ' ≠ ' + frtBRL(baseNF) : ''}</div>`;
    }
    return html;
  }
  const dias = _spgDiasEspera(l);
  const btn = l._nfProprio ? ` <button class="btn btn-outline btn-sm" style="padding:1px 6px;font-size:11px;" onclick="spgAnexarNFVar('${l.id}')">➕ Anexar</button>` : l.pedidoId ? ` <button class="btn btn-outline btn-sm" style="padding:1px 6px;font-size:11px;" onclick="spgAnexarNF('${l.pedidoId}')">➕ Anexar</button>` : '';
  return `<span style="color:var(--warn,#d97706);font-weight:600;white-space:nowrap;">⚠️ Sem NF${dias != null ? ` · ${dias}d` : ''}</span>${btn}`;
}

// Lista visível conforme o filtro de NF (só Suprimentos tem filtro).
function _spgVisiveis(k) {
  const st = _spgEstado[k], c = _SPG[k];
  let r = st.lista;
  if (c.nf && st.filtroNF === 'com') r = r.filter(l => l._temNF);
  else if (c.nf && st.filtroNF === 'sem') {
    // "Sem NF": mostra os que aguardam há mais tempo primeiro (para cobrar a nota).
    r = r.filter(l => !l._temNF).sort((a, b) => (_spgDiasEspera(b) || 0) - (_spgDiasEspera(a) || 0));
  }
  if (st.fForn.length) r = r.filter(l => st.fForn.includes(String(l.fornecedor || '').trim()));
  if (st.fCasa.length) r = r.filter(l => st.fCasa.includes(String(l.destinatario || '').trim()));
  const q = (st.busca || '').trim().toLowerCase();
  if (q) r = r.filter(l => [l.pedidoRef, l.fornecedor, l.destinatario, c.linha(l)[1]].some(v => String(v || '').toLowerCase().includes(q)));
  if (st.ordem) {
    const get = _spgOrdenaveis[st.ordem.col], d = st.ordem.dir;
    r = r.slice().sort((a, b) => {
      const x = get(k, a), y = get(k, b);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'pt-BR', { numeric: true })) * d;
    });
  }
  return r;
}

function spgFiltrarNF(k, f) {
  _spgEstado[k].filtroNF = f;
  const grp = document.getElementById(`spg-${k}-filtronf`);
  if (grp) grp.querySelectorAll('button').forEach(b => {
    const on = b.dataset.f === f;
    b.classList.toggle('btn-primary', on);
    b.classList.toggle('btn-outline', !on);
  });
  spgRenderizar(k);
}
window.spgFiltrarNF = spgFiltrarNF;

function spgRenderizar(k) {
  const c = _SPG[k], st = _spgEstado[k];
  const tb = document.getElementById(`spg-${k}-tbody`);
  if (!tb) return;
  const thead = document.getElementById(`spg-${k}-thead`);
  if (thead) thead.innerHTML = _spgThead(k);
  // Os totais do topo acompanham o filtro (ex.: tudo de um fornecedor).
  const visTot = _spgVisiveis(k);
  const total = visTot.reduce((s, l) => s + (Number(l.valor) || 0), 0);
  document.getElementById(`spg-${k}-qtd`).textContent = visTot.length === st.lista.length ? st.lista.length : `${visTot.length} de ${st.lista.length}`;
  document.getElementById(`spg-${k}-total`).textContent = frtBRL(total);
  if (c.nf) {
    const semList = st.lista.filter(l => !l._temNF);
    const com = st.lista.length - semList.length;
    const cnt = document.getElementById(`spg-${k}-nfcount`);
    if (cnt) cnt.textContent = st.lista.length ? `📄 ${com} com NF · ⚠️ ${semList.length} sem NF` : '';
    const banner = document.getElementById(`spg-${k}-banner`);
    if (banner) {
      const podeExcluir = ['admin', 'coordenador'].includes(currentUserData?.role);
      const infoCanc = st.canceladosOcultos ? `<div style="border:1px solid var(--danger,#dc2626);border-radius:8px;padding:10px 14px;margin-bottom:12px;font-size:13px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <span>🗑️ <b>${st.canceladosOcultos}</b> lançamento(s) de pedido(s) <b>cancelado(s)</b> ocultado(s) desta lista${podeExcluir ? ' — aguardando a sua autorização para excluir.' : ' — a exclusão definitiva só pode ser autorizada por admin/coordenador.'}</span>
        ${podeExcluir ? `<button class="btn btn-danger btn-sm" onclick="spgRevisarCancelados('${k}')">Revisar e excluir…</button>` : ''}
      </div>` : '';
      banner.innerHTML = infoCanc;
      if (semList.length) {
        const dias = semList.map(_spgDiasEspera).filter(x => x != null);
        const maxD = dias.length ? Math.max(...dias) : null;
        banner.innerHTML = infoCanc + `<div style="border:1px solid var(--warn,#d97706);border-radius:8px;padding:10px 14px;margin-bottom:12px;font-size:13px;color:var(--text);">⚠️ <b>${semList.length}</b> pagamento(s) aguardando nota fiscal${maxD != null ? ` — o mais antigo há <b>${maxD} dia(s)</b>` : ''}. Cobre a NF do fornecedor para conferir o valor e liberar o pagamento. <a onclick="spgFiltrarNF('${k}','sem')" style="color:var(--lumen);cursor:pointer;font-weight:600;">Ver sem NF →</a></div>`;
      }
    }
  }
  const vis = _spgVisiveis(k);
  if (!vis.length) {
    const msg = st.lista.length ? 'Nenhum pedido neste filtro.' : 'Nenhum pagamento aguardando solicitação. 🎉';
    tb.innerHTML = `<tr><td colspan="${_spgColspan(c)}" style="text-align:center;padding:24px;color:var(--text-muted);">${msg}</td></tr>`;
  } else {
    const podeExcluirLinha = ['admin', 'coordenador'].includes(currentUserData?.role);
    // Possível duplicado: mais de um lançamento do mesmo pedido, mesmo fornecedor e mesmo valor
    const chaveDup = l => `${l.pedidoId || l.pedidoRef}|${String(l.fornecedor || '').trim().toLowerCase()}|${(Math.round((Number(l.valor) || 0) * 100) / 100).toFixed(2)}|${l.parcelaNum || ''}`;
    const contDup = {}; st.lista.forEach(l => { if (l.pedidoId) contDup[chaveDup(l)] = (contDup[chaveDup(l)] || 0) + 1; });
    tb.innerHTML = vis.map(l => {
      const cel = c.linha(l);
      return `<tr>
        <td class="tc-check"><input type="checkbox" ${st.sel.has(l.id) ? 'checked' : ''} onchange="spgToggle('${k}','${l.id}',this.checked)"></td>
        ${c.nf ? `<td>${_spgNfBadge(l)}</td>` : ''}
        ${cel.slice(0, 3).map((v, i) => `<td>${frtEsc(v)}${i === 0 && l.pedidoId && contDup[chaveDup(l)] > 1 ? '<div style="font-size:10.5px;color:var(--danger,#dc2626);font-weight:700;" title="Há outro lançamento do mesmo pedido, mesmo fornecedor e mesmo valor">⚠ possível duplicado</div>' : ''}${i === 0 ? '<div class="spg-acoes">' : ''}${i === 0 && (k === 'sup' || k === 'var') && l.pedidoId ? ` <button class="btn btn-secondary btn-sm" style="padding:1px 8px;font-size:11px;margin-left:4px;" onclick="spgVerPedido('${k}','${l.pedidoId}')" title="Abrir o pedido numa janela, sem sair desta aba">👁 Ver</button>` : ''}${i === 0 && k === 'var' ? _spgParcelaHtml(l) : ''}${i === 0 && podeExcluirLinha ? ` <button class="btn btn-outline btn-sm" style="padding:1px 8px;font-size:11px;margin-left:4px;color:var(--danger,#dc2626);" onclick="spgExcluirUm('${k}','${l.id}')" title="Excluir este lançamento (lançamento duplicado) — só admin/coordenador, com confirmação">🗑 Excluir</button>` : ''}${i === 0 ? '</div>' : ''}</td>`).join('')}
        ${c.editaveis ? _spgSelects(k, l) : ''}
        ${cel.slice(3).map(v => `<td>${frtEsc(v)}</td>`).join('')}
        <td style="text-align:right;font-weight:600;">${frtBRL(l.valor)}${l.parcelaTotal > 1 ? `<div style="font-size:10.5px;font-weight:400;color:var(--text-muted);">de ${frtBRL(l.valorTotalPedido)}</div>` : ''}</td>
      </tr>`;
    }).join('');
    // Em telas menores a lista vira cartões (css .tbl-cards): cada célula leva o nome da coluna.
    const rot = [...(c.nf ? ['NF'] : []), ...c.colunas.map(h => h.replace(/ \*$/, ''))];
    tb.querySelectorAll('tr').forEach(tr => { const tds = [...tr.children]; if (tds.length <= 1) return; tds.slice(1).forEach((td, i) => { if (rot[i]) td.setAttribute('data-label', rot[i]); }); });
  }
  spgAtualizarBotoes(k);
}

function spgAtualizarBotoes(k) {
  const st = _spgEstado[k], n = st.sel.size;
  const ex = document.getElementById(`spg-${k}-exportar`), so = document.getElementById(`spg-${k}-solicitar`);
  if (ex) { ex.disabled = !n; ex.innerHTML = `📊 Exportar planilha (${n})`; }
  if (so) { so.disabled = !n; so.innerHTML = `Marcar selecionados como solicitados (${n})`; }
  const px = document.getElementById(`spg-${k}-pix`);
  if (px) { px.disabled = !n; px.innerHTML = `💸 Pago via PIX (${n})`; }
  const ju = document.getElementById('spg-var-juntar');
  if (k === 'var' && ju) { ju.disabled = n < 2; ju.innerHTML = `🔗 Juntar pagamentos (${n})`; }
  const todos = document.getElementById(`spg-${k}-todos`);
  if (todos) { const vis = _spgVisiveis(k); todos.checked = vis.length > 0 && vis.every(l => st.sel.has(l.id)); }
  _spgResumo(k);
}

// ── Resumo dos selecionados: barra presa no rodapé com quantidade, valor e pendências ──
function _spgVencData(v) {
  const s = String(v || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s); if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  return null;
}
function _spgResumo(k) {
  const pagina = document.getElementById('page-' + _SPG[k].pagina);
  if (!pagina) return;
  let box = document.getElementById(`spg-${k}-resumo`);
  if (!box) { box = document.createElement('div'); box.id = `spg-${k}-resumo`; box.className = 'spg-resumo'; pagina.appendChild(box); }
  const c = _SPG[k], st = _spgEstado[k];
  const sel = st.lista.filter(l => st.sel.has(l.id));
  box.style.display = sel.length ? '' : 'none';
  if (!sel.length) { box.innerHTML = ''; st.verResumo = false; return; }
  const soma = a => a.reduce((s, l) => s + (Number(l.valor) || 0), 0);
  const grupos = {};
  sel.forEach(l => { const f = String(l.fornecedor || '').trim() || '—'; (grupos[f] = grupos[f] || []).push(l); });
  const forns = Object.entries(grupos).sort((a, b) => soma(b[1]) - soma(a[1]));
  const destinos = new Set(sel.map(l => String(l.destinatario || '').trim()).filter(Boolean));
  const unDest = k === 'var' ? 'setor(es)' : k === 'seg' ? 'evento(s)' : 'casa(s)';
  const chip = (txt, tipo) => `<span class="spg-chip${tipo ? ' ' + tipo : ''}">${txt}</span>`;
  const chips = [chip(forns.length === 1 ? `🏢 ${frtEsc(forns[0][0])}` : `🏢 ${forns.length} fornecedores`)];
  if (k !== 'pas' && destinos.size) chips.push(chip(`🏠 ${destinos.size} ${unDest}`));
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const datas = sel.map(l => _spgVencData(l.vencimentoStr)).filter(Boolean).sort((a, b) => a - b);
  const vencidos = datas.filter(d => d < hoje).length;
  if (datas.length) chips.push(chip(`📅 1º vencimento ${datas[0].toLocaleDateString('pt-BR')}`));
  if (vencidos) chips.push(chip(`⏰ ${vencidos} vencido(s)`, 'danger'));
  if (datas.length < sel.length) chips.push(chip(`${sel.length - datas.length} sem vencimento`, 'warn'));
  if (c.nf) {
    const sem = sel.filter(l => !l._temNF).length;
    const dif = sel.filter(l => l._temNF && l._nfValor > 0 && Math.abs(l._nfValor - (l.parcelaTotal > 1 ? (Number(l.valorTotalPedido) || Number(l.valor) || 0) : (Number(l.valor) || 0))) >= 0.01).length;
    chips.push(chip(`📄 ${sel.length - sem} com NF`, sem ? '' : 'ok'));
    if (sem) chips.push(chip(`⚠️ ${sem} sem NF`, 'warn'));
    if (dif) chips.push(chip(`⚠️ ${dif} com NF diferente do valor`, 'danger'));
  }
  const incompletos = _spgIncompletas(k).length;
  if (incompletos) chips.push(chip(`✏️ ${incompletos} sem categoria ou centro de custo`, 'danger'));
  const visiveis = new Set(_spgVisiveis(k).map(l => l.id));
  const ocultos = sel.filter(l => !visiveis.has(l.id)).length;
  if (ocultos) chips.push(chip(`👁 ${ocultos} fora do filtro atual`, 'warn'));
  const detalhe = !st.verResumo ? '' : `<div class="spg-resumo-det">${forns.map(([f, a]) => `
    <div class="spg-resumo-forn"><span>${frtEsc(f)} <small>${a.length} lançamento(s)</small></span><b>${frtBRL(soma(a))}</b></div>
    ${a.map(l => `<div class="spg-resumo-item">
      <span>${frtEsc(l.pedidoRef || '—')}${l.parcelaTotal > 1 ? ` (${l.parcelaNum}/${l.parcelaTotal})` : ''} · ${frtEsc(l.destinatario || '—')} · vence ${frtEsc(vencBR(l.vencimentoStr) || '—')}${c.nf && !l._temNF ? ' · ⚠️ sem NF' : ''}</span>
      <span>${frtBRL(l.valor)} <button type="button" onclick="spgTirarDaSelecao('${k}','${l.id}')" title="Tirar da seleção">✕</button></span>
    </div>`).join('')}`).join('')}</div>`;
  const rolagem = box.querySelector('.spg-resumo-det')?.scrollTop || 0;
  box.innerHTML = `${detalhe}
    <div class="spg-resumo-linha">
      <div class="spg-resumo-total"><small>${sel.length} selecionado(s)</small><b>${frtBRL(soma(sel))}</b></div>
      <div class="spg-resumo-chips">${chips.join('')}</div>
      <div class="spg-resumo-botoes">
        <button class="btn btn-outline btn-sm" onclick="spgVerResumo('${k}')">${st.verResumo ? '▾ Ocultar detalhes' : '▴ Ver detalhes'}</button>
        <button class="btn btn-outline btn-sm" onclick="spgLimparSelecao('${k}')">Limpar seleção</button>
        <button class="btn btn-primary btn-sm" onclick="spgMarcarSolicitados('${k}')">Marcar como solicitados</button>
      </div>
    </div>`;
  const det = box.querySelector('.spg-resumo-det'); if (det) det.scrollTop = rolagem;
}
function spgVerResumo(k) { _spgEstado[k].verResumo = !_spgEstado[k].verResumo; _spgResumo(k); }
function spgLimparSelecao(k) { _spgEstado[k].sel = new Set(); spgRenderizar(k); }
function spgTirarDaSelecao(k, id) { _spgEstado[k].sel.delete(id); spgRenderizar(k); }
window.spgVerResumo = spgVerResumo; window.spgLimparSelecao = spgLimparSelecao; window.spgTirarDaSelecao = spgTirarDaSelecao;
// ── Exclusão definitiva de lançamentos de pedidos cancelados (dupla confirmação) ──
// Só admin/coordenador. Passos: (1) revisar e marcar na janela, (2) digitar EXCLUIR,
// (3) o sistema baixa um backup JSON antes de apagar e reconfere cada lançamento no banco.
function spgRevisarCancelados(k) {
  if (!['admin', 'coordenador'].includes(currentUserData?.role)) { showToast('⛔ Só admin/coordenador podem autorizar a exclusão.'); return; }
  const lista = _spgEstado[k].canceladosLista || [];
  if (!lista.length) { showToast('Nada para excluir.'); return; }
  let m = document.getElementById('modal-spg-canc');
  if (!m) { m = document.createElement('div'); m.className = 'modal-overlay hidden'; m.id = 'modal-spg-canc'; document.body.appendChild(m); }
  m.innerHTML = `<div class="modal" style="max-width:760px;width:96vw;">
    <div class="modal-header"><div class="modal-title">🗑️ Excluir lançamentos de pedidos cancelados</div><button class="modal-close" onclick="closeModal('modal-spg-canc')">×</button></div>
    <div class="modal-body">
      <div style="font-size:13px;margin-bottom:10px;color:var(--danger,#dc2626);font-weight:600;">⚠️ A exclusão é definitiva e não tem como desfazer. Marque só o que realmente deve sumir. Um arquivo de backup será baixado antes.</div>
      <div class="table-wrap"><table class="fin-table"><thead><tr><th style="width:30px;"><input type="checkbox" checked onchange="document.querySelectorAll('.spg-canc-chk').forEach(c=>c.checked=this.checked)"></th><th>Pedido</th><th>Fornecedor</th><th>Casa / Setor</th><th style="text-align:right;">Valor</th></tr></thead><tbody>
      ${lista.map(l => `<tr><td><input type="checkbox" class="spg-canc-chk" value="${l.id}" checked></td><td>${frtEsc(l.pedidoRef || '—')}</td><td>${frtEsc(l.fornecedor || '—')}</td><td>${frtEsc(l.destinatario || '—')}</td><td style="text-align:right;">${frtBRL(l.valor)}</td></tr>`).join('')}
      </tbody></table></div>
    </div>
    <div class="modal-footer"><button class="btn btn-outline" onclick="closeModal('modal-spg-canc')">Voltar</button><button class="btn btn-danger" id="spg-canc-ok" onclick="spgExcluirCancelados('${k}')">Continuar…</button></div></div>`;
  openModal('modal-spg-canc');
}
async function spgExcluirCancelados(k) {
  if (!['admin', 'coordenador'].includes(currentUserData?.role)) return;
  const ids = [...document.querySelectorAll('.spg-canc-chk:checked')].map(c => c.value);
  if (!ids.length) { showToast('Marque ao menos um lançamento.'); return; }
  const resp = prompt(`Você vai EXCLUIR DEFINITIVAMENTE ${ids.length} lançamento(s) financeiro(s). Não há como voltar.

Para confirmar, digite: EXCLUIR`);
  if (resp === null) return;
  if (resp.trim() !== 'EXCLUIR') { showToast('Confirmação incorreta — nada foi excluído.'); return; }
  const btn = document.getElementById('spg-canc-ok'); if (btn) { btn.disabled = true; btn.textContent = 'Excluindo…'; }
  const alvo = (_spgEstado[k].canceladosLista || []).filter(l => ids.includes(l.id));
  // Backup antes de apagar
  try {
    const bk = alvo.map(l => { const o = { ...l }; Object.keys(o).filter(x => x.startsWith('_')).forEach(x => delete o[x]); return o; });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(bk, null, 2)], { type: 'application/json' }));
    a.download = `backup_lancamentos_pedidos_cancelados_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { console.warn('backup', e); }
  let ok = 0, pulados = 0, erro = 0;
  for (const l of alvo) {
    try {
      // Reconfere no banco: ainda pendente, sem pagamento solicitado e pedido ainda cancelado
      const fin = await db.collection('compras_financeiro').doc(l.id).get();
      const fd = fin.exists ? fin.data() : null;
      if (!fd) { pulados++; continue; }
      if (!fd.aguardaSolicitacao || fd.pagamentoSolicitadoEm || fd.pago === 'Sim') { pulados++; continue; }
      if (l.pedidoId) {
        const ped = await db.collection('orders').doc(l.pedidoId).get();
        if (ped.exists && ped.data().status !== 'cancelado') { pulados++; continue; }
      }
      await db.collection('compras_financeiro').doc(l.id).delete();
      if (typeof registrarAuditoria === 'function') registrarAuditoria('compras_financeiro', l.id, 'exclusao_pedido_cancelado', `${l.pedidoRef || ''} · ${l.fornecedor || ''} · ${l.valor}`);
      ok++;
    } catch (e) { console.error('spgExcluirCancelados', l, e); erro++; }
  }
  closeModal('modal-spg-canc');
  showToast(`🗑️ ${ok} excluído(s)${pulados ? `, ${pulados} preservado(s) (já tinham andamento)` : ''}${erro ? `, ${erro} com erro` : ''}.`);
  spgCarregar(k);
}
window.spgRevisarCancelados = spgRevisarCancelados;
window.spgExcluirCancelados = spgExcluirCancelados;
// Exclui UM lançamento ainda não solicitado (ex.: duplicado). Só admin/coordenador, com confirmação digitada,
// backup em arquivo, reconferência no banco e registro de auditoria.
async function spgExcluirUm(k, id) {
  if (!['admin', 'coordenador'].includes(currentUserData?.role)) { showToast('Só admin/coordenador pode excluir.'); return; }
  const st = _spgEstado[k], l = st.lista.find(x => x.id === id);
  if (!l) return;
  const ehNFExtra = /-NF\d+$/.test(String(l.pedidoRef || ''));
  const resp = prompt(`EXCLUIR DEFINITIVAMENTE este lançamento? Não há como voltar.

` +
    `Pedido: ${l.pedidoRef || '—'}
Fornecedor: ${l.fornecedor || '—'}
Casa: ${l.destinatario || '—'}
Valor: ${frtBRL(l.valor)}

` +
    (ehNFExtra ? `Atenção: este é o lançamento de uma NF complementar. Se a NF complementar continuar anexada no pedido, o lançamento volta ao salvar a NF de novo — remova a NF complementar no pedido (Anexar NF).

` : '') +
    `Para confirmar, digite: EXCLUIR`);
  if (resp === null) return;
  if (resp.trim() !== 'EXCLUIR') { showToast('Confirmação incorreta — nada foi excluído.'); return; }
  try {
    const fin = await db.collection('compras_financeiro').doc(id).get();
    const fd = fin.exists ? fin.data() : null;
    if (!fd) { showToast('Esse lançamento já não existe. Atualize a lista.'); return; }
    if (!fd.aguardaSolicitacao || fd.pagamentoSolicitadoEm || fd.pago === 'Sim') { showToast('⚠️ Esse lançamento já foi solicitado/pago — não foi excluído. Atualize a lista.'); return; }
    const bk = { id, ...fd };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify([bk], null, 2)], { type: 'application/json' }));
    a.download = `backup_lancamento_excluido_${(l.pedidoRef || id).replace(/[^A-Za-z0-9_-]/g, '_')}_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    await db.collection('compras_financeiro').doc(id).delete();
    if (typeof registrarAuditoria === 'function') registrarAuditoria('compras_financeiro', id, 'exclusao_lancamento_duplicado', `${l.pedidoRef || ''} · ${l.fornecedor || ''} · ${l.valor}`);
    st.lista = st.lista.filter(x => x.id !== id); st.sel.delete(id);
    showToast('🗑️ Lançamento excluído (backup baixado).');
    spgRenderizar(k);
  } catch (e) { console.error('spgExcluirUm', e); showToast('❌ Erro ao excluir: ' + e.message); }
}
window.spgExcluirUm = spgExcluirUm;

// Abre o pedido numa janela (modal) por cima desta aba — não troca de página.
function spgVerPedido(k, pedidoId) {
  if (k === 'sup') { showOrderDetail(pedidoId); return; }
  if (k === 'var') {
    if (typeof _varGrupos !== 'undefined' && _varGrupos[pedidoId] && typeof verVarPedido === 'function') verVarPedido(pedidoId);
    else showToast('Abra a aba Variedades uma vez para carregar os pedidos e tente de novo.');
  }
}
window.spgVerPedido = spgVerPedido;
function spgToggle(k, id, marcado) { const st = _spgEstado[k]; if (marcado) st.sel.add(id); else st.sel.delete(id); spgAtualizarBotoes(k); }
function spgMarcarTodos(k, marcar) {
  const st = _spgEstado[k];
  _spgVisiveis(k).forEach(l => { if (marcar) st.sel.add(l.id); else st.sel.delete(l.id); });
  spgRenderizar(k);
}
window.spgToggle = spgToggle; window.spgMarcarTodos = spgMarcarTodos;

// Data embutida no código do pedido (ex.: OB-C-M-HIG-20261005-033 → 05/10/2026). null se o código não tiver data.
function _spgDataDoCodigo(ref) {
  const m = /-(\d{4})(\d{2})(\d{2})-\d+/.exec(String(ref || ''));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
}

// Prazo (em dias) do cadastro do fornecedor do lançamento; null se o fornecedor não tem prazo.
function _spgPrazoDias(l) {
  const sups = (typeof suppliersCache !== 'undefined' && Array.isArray(suppliersCache)) ? suppliersCache : [];
  let f = l.fornecedorId ? sups.find(x => x.id === l.fornecedorId) : null;
  if (!f && typeof _finNomeResolvido === 'function') { const n = _finNomeResolvido(l.fornecedor); f = sups.find(x => _finNomeResolvido(x.nome) === n); }
  if (!f) f = sups.find(x => String(x.nome || '').trim().toLowerCase() === String(l.fornecedor || '').trim().toLowerCase());
  if (!f || f.prazo == null || f.prazo === '') return null;
  return f.prazo === 'a_vista' ? 0 : (parseInt(f.prazo) || 0);
}

// Linhas no layout Conta Azul (usadas aqui e em Orçamentos → Aprovados por fornecedor).
function _spgLinhasContaAzul(k, sel) {
  const c = _SPG[k], mapaDocs = _caMapaDocs();
  const iso = v => { // aceita ISO ou dd/mm/aaaa
    const s = String(v || '').trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00`);
    m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s); if (m) return new Date(`${m[3]}-${m[2]}-${m[1]}T00:00:00`);
    return null;
  };
  const header = ['Data de Competência', 'Data de Vencimento', 'Data de Pagamento', 'Valor', 'Categoria', 'Descrição', 'Cliente/Fornecedor', 'CNPJ/CPF Cliente/Fornecedor', 'Centro de Custo', 'Observações'];
  const linhas = [header];
  const semVenc = [], semPrazo = [];
  sel.forEach(l => {
    const cel = c.linha(l);
    // Data do pedido: 1º a data que está no próprio código (OB-...-AAAAMMDD-NNN); depois a data de compra do lançamento;
    // só então a data de criação do lançamento. Nunca o dia em que a planilha foi extraída, salvo se não houver nenhuma.
    const dtComp = _spgDataDoCodigo(l.pedidoRef)
      || (typeof _finDataMs === 'function' && _finDataMs(l) > 0 ? (t => new Date(t.getFullYear(), t.getMonth(), t.getDate()))(new Date(_finDataMs(l))) : null)
      || iso(l.createdAt && l.createdAt.toDate ? l.createdAt.toDate().toISOString() : l.createdAt) || new Date();
    // Vencimento: o do lançamento; sem ele, data do pedido + prazo do cadastro do fornecedor; só sem prazo nenhum
    // cai nos 7 dias (e o pedido entra no aviso antes de baixar). Antes inventava sempre +7 dias.
    let dtVenc = iso(l.vencimentoStr);
    if (!dtVenc) {
      const dias = _spgPrazoDias(l);
      if (dias != null) { dtVenc = new Date(dtComp.getTime() + dias * 86400000); semVenc.push(`${l.pedidoRef || ''} (${l.fornecedor || ''}) → vence em ${dias} dia(s), pelo prazo do cadastro`); }
      else { dtVenc = new Date(dtComp.getTime() + 7 * 86400000); semPrazo.push(`${l.pedidoRef || ''} (${l.fornecedor || ''})`); }
    }
    // Suprimentos: mesmo padrão da planilha antiga → "FORNECEDOR - Casa - Classificação - Pedido dia dd/mm/aaaa"
    const dd = String(dtComp.getDate()).padStart(2, '0'), mm = String(dtComp.getMonth() + 1).padStart(2, '0');
    const desc = k === 'pas' ? `Passagem ${cel[0]} — ${cel[1]} (${cel[2]})`
      : [l.fornecedor, l.destinatario, l.classificacao].map(v => String(v || '').trim()).filter(Boolean)
          .concat(`Pedido dia ${dd}/${mm}/${dtComp.getFullYear()}`).concat(Array.isArray(l.pedidosJuntos) && l.pedidosJuntos.length > 1 ? [`Pedidos ${l.pedidosJuntos.map(x => x.ref).join(', ')}`] : []).concat(l.parcelaTotal > 1 ? [`Parcela ${l.parcelaNum}/${l.parcelaTotal}`] : []).join(' - ');
    linhas.push([dtComp, dtVenc, '', -Math.abs(Math.round((Number(l.valor) || 0) * 100) / 100), c.fixos ? c.fixos.categoriaConta : (l.categoriaConta || ''), desc,
      l.fornecedor || '', _caDocPorNome(mapaDocs, l.fornecedor), c.fixos ? c.fixos.centroCustoNome : (l.centroCustoNome || ''), l.obs || '']);
  });
  return { linhas, semVenc, semPrazo };
}
function _spgBaixarContaAzul(linhas, nomeArquivo) {
  const ws = XLSX.utils.aoa_to_sheet(linhas, { cellDates: true });
  for (let r = 1; r < linhas.length; r++) {
    ['A', 'B'].forEach(col => { const cc = ws[col + (r + 1)]; if (cc && cc.v instanceof Date) { cc.t = 'd'; cc.z = 'dd/mm/yyyy'; } });
    const h = ws['H' + (r + 1)]; _caFmtCelulaDoc(h);
  }
  ws['!cols'] = [{ wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 12 }, { wch: 26 }, { wch: 44 }, { wch: 30 }, { wch: 24 }, { wch: 24 }, { wch: 30 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dados');
  XLSX.writeFile(wb, nomeArquivo, { cellDates: true });
}

async function spgExportar(k) {
  const c = _SPG[k], st = _spgEstado[k];
  const sel = st.lista.filter(l => st.sel.has(l.id));
  if (!sel.length || _spgBloquear(k)) return;
  await _caGarantirFornecedores();
  const { linhas, semVenc, semPrazo } = _spgLinhasContaAzul(k, sel);
  if (!_caConferirDocs(linhas)) return;
  // Avisos antes de baixar: NF com valor diferente do lançamento e vencimentos que não vieram do lançamento
  const divergentes = sel.filter(l => l._temNF && l._nfValor > 0 && Math.abs(l._nfValor - (l.parcelaTotal > 1 ? (Number(l.valorTotalPedido) || 0) : (Number(l.valor) || 0))) >= 0.01)
    .map(l => `${l.pedidoRef || ''} (${l.fornecedor || ''}): NF ${frtBRL(l._nfValor)} ≠ lançamento ${frtBRL(l.valor)}`);
  if (divergentes.length || semPrazo.length || semVenc.length) {
    const lim = a => a.slice(0, 12).map(x => '• ' + x).join('\n') + (a.length > 12 ? `\n… e mais ${a.length - 12}` : '');
    let msg = 'Confira antes de enviar ao financeiro:\n';
    if (divergentes.length) msg += `\n⚠️ ${divergentes.length} com valor da NF diferente do exportado:\n${lim(divergentes)}\n`;
    if (semPrazo.length) msg += `\n⚠️ ${semPrazo.length} sem vencimento e sem prazo no cadastro do fornecedor (saiu data do pedido + 7 dias — corrija o prazo em Fornecedores):\n${lim(semPrazo)}\n`;
    if (semVenc.length) msg += `\nℹ️ ${semVenc.length} sem vencimento lançado (calculado pelo prazo do fornecedor):\n${lim(semVenc)}\n`;
    msg += '\n\nBaixar a planilha mesmo assim?';
    if (!confirm(msg)) return;
  }
  _spgBaixarContaAzul(linhas, `${c.modulo}-Pagamento-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
window.spgExportar = spgExportar;

async function spgMarcarSolicitados(k) {
  const c = _SPG[k], st = _spgEstado[k];
  const ids = [...st.sel];
  if (!ids.length || _spgBloquear(k)) return;
  if (c.nf) {
    const semNf = st.lista.filter(l => st.sel.has(l.id) && !l._temNF);
    if (semNf.length && !confirm(`⚠️ ${semNf.length} pedido(s) selecionado(s) estão SEM nota fiscal anexada.\n\nSem a NF você não confere o valor real. Deseja solicitar o pagamento mesmo assim?`)) return;
  }
  if (!confirm(`Marcar ${ids.length} lançamento(s) como "pagamento solicitado"? Eles passam a aparecer no Financeiro.`)) return;
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  const agora = new Date().toISOString();
  const btn = document.getElementById(`spg-${k}-solicitar`);
  if (btn) { btn.disabled = true; btn.innerHTML = '<div class="spinner"></div> Aguarde...'; }
  let feitos = 0;
  try {
    for (const id of ids) {
      await db.collection('compras_financeiro').doc(id).update({ pagamentoSolicitadoEm: agora, pagamentoSolicitadoPor: nome, ...(c.fixos || {}) });
      feitos++;
    }
    st.lista = st.lista.filter(l => !st.sel.has(l.id));
    st.sel = new Set();
    showToast(`✅ ${ids.length} pagamento(s) solicitado(s) — já estão no Financeiro.`);
    spgRenderizar(k);
  } catch (e) {
    console.error('spgMarcarSolicitados', e);
    // Os que já foram gravados saem da lista (já estão no Financeiro); os demais continuam selecionados para tentar de novo.
    const ok = new Set(ids.slice(0, feitos));
    st.lista = st.lista.filter(l => !ok.has(l.id));
    st.sel = new Set(ids.slice(feitos));
    showToast(`❌ Erro depois de ${feitos} de ${ids.length}: ` + e.message + (feitos ? ' — os ' + feitos + ' primeiros já foram para o Financeiro.' : ''));
    spgRenderizar(k);
  }
}
window.spgMarcarSolicitados = spgMarcarSolicitados;

// Pagamento feito via PIX: o lançamento vai para o Financeiro JÁ PAGO (pago='Sim'), sem ficar em aberto.
// Mesmo efeito de "marcar como pago" no Financeiro (pagoEm, sincroniza frete/segurança de origem e
// libera o limite do fornecedor). Se marcar errado, o Financeiro tem "desfazer pago".
async function spgPagoPix(k) {
  const c = _SPG[k], st = _spgEstado[k];
  const ids = [...st.sel];
  if (!ids.length || _spgBloquear(k)) return;
  if (c.nf) {
    const semNf = st.lista.filter(l => st.sel.has(l.id) && !l._temNF);
    if (semNf.length && !confirm(`⚠️ ${semNf.length} lançamento(s) selecionado(s) estão SEM nota fiscal anexada.\n\nDeseja registrar como pago via PIX mesmo assim?`)) return;
  }
  const soma = st.lista.filter(l => st.sel.has(l.id)).reduce((s, l) => s + (Number(l.valor) || 0), 0);
  if (!confirm(`Registrar ${ids.length} lançamento(s) como PAGO VIA PIX (${frtBRL(soma)})?\n\nEles vão para o Financeiro já como pagos, sem ficar em aberto.`)) return;
  const nome = (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
  const agora = new Date().toISOString();
  const btn = document.getElementById(`spg-${k}-pix`);
  if (btn) { btn.disabled = true; btn.innerHTML = '<div class="spinner"></div> Aguarde...'; }
  let ok = 0;
  try {
    for (const id of ids) {
      const reg = st.lista.find(l => l.id === id);
      await db.collection('compras_financeiro').doc(id).update({
        pagamentoSolicitadoEm: agora, pagamentoSolicitadoPor: nome, ...(c.fixos || {}),
        pago: 'Sim', pagoEm: firebase.firestore.FieldValue.serverTimestamp(),
      });
      ok++;
      if (reg) {
        if (typeof _syncFinanceiroParaOrigem === 'function') await _syncFinanceiroParaOrigem(reg, 'Sim', Number(reg.valor) || 0);
        if (typeof _ajustarLimiteFornecedor === 'function') await _ajustarLimiteFornecedor(reg.fornecedorId, -(Number(reg.valor) || 0));
      }
    }
    st.lista = st.lista.filter(l => !st.sel.has(l.id));
    st.sel = new Set();
    showToast(`✅ ${ok} lançamento(s) registrado(s) como pago via PIX — já estão no Financeiro como pagos.`);
  } catch (e) {
    console.error('spgPagoPix', e);
    showToast(`❌ Erro (${ok} de ${ids.length} registrados): ` + e.message);
    st.lista = st.lista.filter(l => !ids.slice(0, ok).includes(l.id));
    st.sel = new Set(ids.slice(ok));
  }
  spgRenderizar(k);
}
window.spgPagoPix = spgPagoPix;

window.loadVarSolPagamento = () => spgCarregar('var');

// ── Variedades: anexar a NF de um lançamento (arquivo + número + valor; leitura manual, sem IA) ──
function spgAnexarNFVar(id) {
  const l = _spgEstado.var.lista.find(x => x.id === id);
  if (!l) return;
  let m = document.getElementById('modal-spg-nf');
  if (!m) { m = document.createElement('div'); m.className = 'modal-overlay hidden'; m.id = 'modal-spg-nf'; document.body.appendChild(m); }
  m.innerHTML = `<div class="modal" style="max-width:480px;width:94vw;">
    <div class="modal-header"><div class="modal-title">📄 Anexar nota fiscal</div><button class="modal-close" onclick="closeModal('modal-spg-nf')">×</button></div>
    <div class="modal-body">
      <div style="font-size:13px;margin-bottom:12px;"><b>${frtEsc(l.pedidoRef || '')}</b> — ${frtEsc(l.fornecedor || '')} · lançamento ${frtBRL(l.valor)}</div>
      <div class="form-group"><label class="form-label">Arquivo da NF (PDF ou foto) *</label><input type="file" class="form-input" id="spg-nf-arq" accept=".pdf,image/*"></div>
      <div class="form-group"><label class="form-label">Número da NF</label><input class="form-input" id="spg-nf-num" value="${frtEsc(l._nfNumero || '')}"></div>
      <div class="form-group"><label class="form-label">Valor da NF (R$)</label><input type="number" step="0.01" min="0" class="form-input" id="spg-nf-valor" value="${l._nfValor || Number(l.valor) || ''}"></div>
    </div>
    <div class="modal-footer"><button class="btn btn-outline" onclick="closeModal('modal-spg-nf')">Cancelar</button><button class="btn btn-primary" id="spg-nf-salvar" onclick="spgSalvarNFVar('${l.id}')">Salvar NF</button></div></div>`;
  openModal('modal-spg-nf');
}
async function spgSalvarNFVar(id) {
  const arq = document.getElementById('spg-nf-arq')?.files?.[0];
  if (!arq) { showToast('Escolha o arquivo da nota fiscal.'); return; }
  const btn = document.getElementById('spg-nf-salvar');
  if (btn) { btn.disabled = true; btn.textContent = 'Enviando...'; }
  try {
    const seguro = arq.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_');
    const up = await firebase.storage().ref(`pedidos/${id}/nf_${Date.now()}_${seguro}`).put(arq);
    const chave = await up.ref.getDownloadURL();
    await db.collection('compras_financeiro').doc(id).update({
      nfFileUrl: chave, nfFileName: arq.name,
      nfNumero: (document.getElementById('spg-nf-num')?.value || '').trim(),
      nfValor: parseFloat(document.getElementById('spg-nf-valor')?.value) || null,
    });
    // Pedido parcelado: a mesma NF vale para todas as parcelas.
    const me = _spgEstado.var.lista.find(x => x.id === id);
    if (me && me.parcelaTotal > 1) {
      const dadosNF = { nfFileUrl: chave, nfFileName: arq.name, nfNumero: (document.getElementById('spg-nf-num')?.value || '').trim(), nfValor: parseFloat(document.getElementById('spg-nf-valor')?.value) || null };
      for (const x of _spgEstado.var.lista.filter(y => y.id !== id && y.pedidoId === me.pedidoId && y.pedidoRefBase === me.pedidoRefBase && y.parcelaTotal > 1)) await db.collection('compras_financeiro').doc(x.id).update(dadosNF);
    }
    closeModal('modal-spg-nf');
    showToast('✅ NF anexada.');
    await spgCarregar('var');
  } catch (e) {
    console.error('spgSalvarNFVar', e);
    showToast('❌ Erro ao anexar a NF: ' + e.message);
    if (btn) { btn.disabled = false; btn.textContent = 'Salvar NF'; }
  }
}
window.spgAnexarNFVar = spgAnexarNFVar; window.spgSalvarNFVar = spgSalvarNFVar;


// ── Variedades: parcelamento do pagamento ─────────────────────────────────────
// Um lançamento vira N parcelas (pedido_ref "…-P1", "…-P2"…), cada uma com valor e vencimento próprios; a soma é o valor do pedido.
// Gerar automático (parcelas iguais, de X em X dias) e/ou editar valor e data de cada parcela. Migration 061.
const _spgIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const _spgSomaDias = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const t = new Date(y, m - 1, d); t.setDate(t.getDate() + n); return _spgIso(t); };
const _spgR2 = n => Math.round((Number(n) || 0) * 100) / 100;
let _spgParc = null;

function _spgParcelaHtml(l) {
  if (Array.isArray(l.pedidosJuntos) && l.pedidosJuntos.length > 1 && !(l.parcelaTotal > 1)) return `<div style="font-size:11px;font-weight:700;color:var(--lumen);margin-top:2px;" title="${frtEsc(l.pedidosJuntos.map(x => x.ref + ' — ' + frtBRL(x.valor)).join('\n'))}">🔗 ${l.pedidosJuntos.length} pedidos juntos: ${frtEsc(l.pedidosJuntos.map(x => x.ref).join(', '))} <a onclick="spgDesfazerJuncao('${l.id}')" style="cursor:pointer;font-weight:400;color:var(--text-muted);text-decoration:underline;" title="Separar de novo em um pagamento por pedido">desfazer</a></div>` + ` <button class="btn btn-outline btn-sm" style="padding:1px 8px;font-size:11px;margin-left:4px;" onclick="spgParcelar('${l.id}')" title="Dividir este pagamento em parcelas">📆 Parcelar</button>`;
  const juntoTxt = Array.isArray(l.pedidosJuntos) && l.pedidosJuntos.length > 1 ? `<div style="font-size:10.5px;color:var(--text-muted);">🔗 ${l.pedidosJuntos.map(x => x.ref).join(', ')}</div>` : '';
  if (l.parcelaTotal > 1) return juntoTxt + `<div style="font-size:11px;font-weight:700;color:var(--lumen);margin-top:2px;">📆 Parcela ${l.parcelaNum}/${l.parcelaTotal} <a onclick="spgDesfazerParcelas('${l.id}')" style="cursor:pointer;font-weight:400;color:var(--text-muted);text-decoration:underline;" title="Voltar a um pagamento só">desfazer</a></div>`;
  return ` <button class="btn btn-outline btn-sm" style="padding:1px 8px;font-size:11px;margin-left:4px;" onclick="spgParcelar('${l.id}')" title="Dividir este pagamento em parcelas">📆 Parcelar</button>`;
}

function spgParcelar(id) {
  const l = _spgEstado.var.lista.find(x => x.id === id); if (!l) return;
  const total = _spgR2(l.valor), prazo = _spgPrazoDias(l);
  const primeira = _spgSomaDias(_spgIso(new Date()), prazo != null && prazo > 0 ? prazo : 30);
  _spgParc = { id, total, n: 2, primeira, intervalo: 30, rows: [] };
  _spgParcGerar();
  let m = document.getElementById('modal-spg-parcelar');
  if (!m) { m = document.createElement('div'); m.className = 'modal-overlay hidden'; m.id = 'modal-spg-parcelar'; document.body.appendChild(m); }
  m.innerHTML = `<div class="modal" style="max-width:620px;width:96vw;">
    <div class="modal-header"><div class="modal-title">📆 Parcelar pagamento</div><button class="modal-close" onclick="closeModal('modal-spg-parcelar')">×</button></div>
    <div class="modal-body" id="spg-parc-corpo"></div>
    <div class="modal-footer"><button class="btn btn-outline" onclick="closeModal('modal-spg-parcelar')">Cancelar</button><button class="btn btn-primary" id="spg-parc-ok" onclick="spgParcelarConfirmar()">Criar parcelas</button></div></div>`;
  _spgParcDesenhar();
  openModal('modal-spg-parcelar');
}

// Parcelas iguais (a última absorve os centavos) com vencimentos de X em X dias a partir da 1ª data.
function _spgParcGerar() {
  const p = _spgParc, base = Math.floor(p.total / p.n * 100) / 100;
  p.rows = Array.from({ length: p.n }, (_, i) => ({ valor: i < p.n - 1 ? base : _spgR2(p.total - base * (p.n - 1)), venc: _spgSomaDias(p.primeira, i * p.intervalo) }));
}

function _spgParcDesenhar() {
  const p = _spgParc, l = _spgEstado.var.lista.find(x => x.id === p.id); if (!l) return;
  const soma = _spgR2(p.rows.reduce((s, r) => s + (Number(r.valor) || 0), 0)), dif = _spgR2(p.total - soma);
  const opts = Array.from({ length: 11 }, (_, i) => i + 2).map(n => `<option ${n === p.n ? 'selected' : ''}>${n}</option>`).join('');
  document.getElementById('spg-parc-corpo').innerHTML = `
    <div style="font-size:13px;margin-bottom:12px;"><b>${frtEsc(l.pedidoRef || '')}</b> — ${frtEsc(l.fornecedor || '')} · total <b>${frtBRL(p.total)}</b></div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px;">
      <div><label class="form-label">Nº de parcelas</label><select class="form-select" style="width:90px;" onchange="spgParcCampo('n',this.value)">${opts}</select></div>
      <div><label class="form-label">1ª parcela vence em</label><input type="date" class="form-input" style="width:160px;" value="${p.primeira}" onchange="spgParcCampo('primeira',this.value)"></div>
      <div><label class="form-label">Intervalo (dias)</label><input type="number" min="1" class="form-input" style="width:90px;" value="${p.intervalo}" onchange="spgParcCampo('intervalo',this.value)"></div>
      <button class="btn btn-outline btn-sm" onclick="spgParcRegerar()" title="Refaz as parcelas iguais com a data e o intervalo acima">↻ Gerar parcelas iguais</button>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:13px;"><thead><tr><th style="text-align:left;padding:4px 6px;">Parcela</th><th style="text-align:left;padding:4px 6px;">Vencimento</th><th style="text-align:right;padding:4px 6px;">Valor (R$)</th></tr></thead><tbody>
      ${p.rows.map((r, i) => `<tr style="border-top:1px solid var(--border);"><td style="padding:4px 6px;">${i + 1}/${p.n}</td>
        <td style="padding:4px 6px;"><input type="date" class="form-input" value="${r.venc}" onchange="spgParcLinha(${i},'venc',this.value)"></td>
        <td style="padding:4px 6px;text-align:right;"><input type="text" inputmode="decimal" class="form-input" style="width:120px;text-align:right;" value="${String(r.valor.toFixed(2)).replace('.', ',')}" onchange="spgParcLinha(${i},'valor',this.value)"></td></tr>`).join('')}
    </tbody></table>
    <div style="margin-top:10px;font-size:13px;font-weight:700;color:${Math.abs(dif) < 0.005 ? 'var(--ok,#16a34a)' : 'var(--danger,#dc2626)'};">${Math.abs(dif) < 0.005 ? '✓ A soma das parcelas fecha com o total.' : `⚠️ Soma ${frtBRL(soma)} — ${dif > 0 ? 'faltam' : 'passou'} ${frtBRL(Math.abs(dif))} para o total de ${frtBRL(p.total)}.`}</div>
    <div style="font-size:12px;color:var(--text-muted);margin-top:6px;">Você pode editar a data e o valor de cada parcela. Cada parcela segue para o Financeiro como um pagamento separado.</div>`;
  const ok = document.getElementById('spg-parc-ok'); if (ok) ok.disabled = Math.abs(dif) >= 0.005;
}
function spgParcCampo(campo, v) {
  const p = _spgParc; if (!p) return;
  if (campo === 'n') { p.n = Math.min(12, Math.max(2, parseInt(v) || 2)); _spgParcGerar(); }
  else if (campo === 'intervalo') { p.intervalo = Math.max(1, parseInt(v) || 30); _spgParcGerar(); }
  else if (campo === 'primeira' && v) { p.primeira = v; _spgParcGerar(); }
  _spgParcDesenhar();
}
function spgParcRegerar() { _spgParcGerar(); _spgParcDesenhar(); }
function spgParcLinha(i, campo, v) {
  const r = _spgParc.rows[i]; if (!r) return;
  if (campo === 'valor') r.valor = _spgR2(typeof parseValorBR === 'function' ? parseValorBR(v) : parseFloat(String(v).replace(',', '.')));
  else if (v) r.venc = v;
  _spgParcDesenhar();
}

async function spgParcelarConfirmar() {
  const p = _spgParc; if (!p) return;
  const l = _spgEstado.var.lista.find(x => x.id === p.id); if (!l) return;
  const soma = _spgR2(p.rows.reduce((s, r) => s + (Number(r.valor) || 0), 0));
  if (Math.abs(soma - p.total) >= 0.005) { showToast('A soma das parcelas precisa fechar com o total.'); return; }
  if (p.rows.some(r => !(r.valor > 0) || !r.venc)) { showToast('Preencha valor e vencimento de todas as parcelas.'); return; }
  const btn = document.getElementById('spg-parc-ok'); if (btn) { btn.disabled = true; btn.textContent = 'Criando…'; }
  const base = l.pedidoRef || '';
  const copia = {};
  ['fornecedor', 'fornecedorId', 'classificacao', 'catKey', 'destinatario', 'mes', 'ano', 'dataCompraSerial', 'categoriaConta', 'centroCustoId', 'centroCustoNome', 'pedidoId', 'modulo', 'obs', 'nfFileUrl', 'nfFileName', 'nfNumero', 'nfValor', 'pedidosJuntos']
    .forEach(c => { if (l[c] !== undefined && l[c] !== null && l[c] !== '') copia[c] = l[c]; });
  const comum = { parcelaTotal: p.n, valorTotalPedido: p.total, pedidoRefBase: base };
  let feitas = 0;
  try {
    // 1ª parcela = o próprio lançamento
    await db.collection('compras_financeiro').doc(l.id).update({ ...comum, pedidoRef: `${base}-P1`, parcelaNum: 1, valor: p.rows[0].valor, vencimentoStr: p.rows[0].venc, parcelaVencOriginal: l.vencimentoStr || '' });
    feitas++;
    for (let i = 1; i < p.n; i++) {
      await db.collection('compras_financeiro').add({ ...copia, ...comum, pedidoRef: `${base}-P${i + 1}`, parcelaNum: i + 1, valor: p.rows[i].valor, vencimentoStr: p.rows[i].venc,
        pago: '', aguardaSolicitacao: true, lancadoSP: false, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      feitas++;
    }
    closeModal('modal-spg-parcelar');
    showToast(`✅ Pagamento dividido em ${p.n} parcelas.`);
  } catch (e) {
    console.error('spgParcelarConfirmar', e);
    showToast(`❌ Erro ao parcelar (${feitas} de ${p.n} criadas): ${e.message}. A migration 061 foi rodada? Confira a lista antes de tentar de novo.`);
    if (btn) { btn.disabled = false; btn.textContent = 'Criar parcelas'; }
  }
  await spgCarregar('var');
}

async function spgDesfazerParcelas(id) {
  const st = _spgEstado.var, l = st.lista.find(x => x.id === id); if (!l || !(l.parcelaTotal > 1)) return;
  const irmas = st.lista.filter(x => x.pedidoId === l.pedidoId && x.pedidoRefBase === l.pedidoRefBase && x.parcelaTotal > 1);
  if (irmas.length !== l.parcelaTotal) { showToast('⚠️ Alguma parcela já foi solicitada ou paga — não dá para desfazer por aqui.'); return; }
  if (!confirm(`Desfazer o parcelamento de ${l.pedidoRefBase}?\n\nAs ${irmas.length} parcelas voltam a ser um pagamento só de ${frtBRL(l.valorTotalPedido)}.`)) return;
  const primeira = irmas.find(x => x.parcelaNum === 1) || irmas[0];
  try {
    for (const x of irmas.filter(y => y.id !== primeira.id)) await db.collection('compras_financeiro').doc(x.id).delete();
    await db.collection('compras_financeiro').doc(primeira.id).update({ pedidoRef: l.pedidoRefBase, valor: l.valorTotalPedido, vencimentoStr: primeira.parcelaVencOriginal || primeira.vencimentoStr || '',
      parcelaNum: null, parcelaTotal: null, valorTotalPedido: null, pedidoRefBase: null, parcelaVencOriginal: null });
    showToast('↩ Parcelamento desfeito.');
  } catch (e) { console.error('spgDesfazerParcelas', e); showToast('❌ Erro ao desfazer: ' + e.message); }
  await spgCarregar('var');
}
Object.assign(window, { spgParcelar, spgParcCampo, spgParcRegerar, spgParcLinha, spgParcelarConfirmar, spgDesfazerParcelas });


// ── Variedades: juntar pagamentos (vários pedidos do mesmo fornecedor, um boleto só) ─────────────
// Os lançamentos selecionados viram UM (o do 1º código), com o valor total do boleto; o resumo de cada pedido
// original fica em pedidos_juntos (migration 062) para exibir e para desfazer. Depois dá para parcelar normalmente.
const _SPG_CAMPOS_JUNTA = ['pedidoRef', 'pedidoId', 'valor', 'destinatario', 'vencimentoStr', 'categoriaConta', 'centroCustoId', 'centroCustoNome', 'obs', 'nfFileUrl', 'nfFileName', 'nfNumero', 'nfValor'];
let _spgJunta = null;
const _spgNormForn = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

function spgJuntar() {
  const st = _spgEstado.var, sel = st.lista.filter(l => st.sel.has(l.id)).sort((a, b) => String(a.pedidoRef).localeCompare(String(b.pedidoRef)));
  if (sel.length < 2) { showToast('Selecione pelo menos 2 pagamentos para juntar.'); return; }
  if (new Set(sel.map(l => _spgNormForn(l.fornecedor))).size > 1) { showToast('⚠️ Só dá para juntar pagamentos do mesmo fornecedor. Filtre pelo fornecedor e selecione de novo.'); return; }
  if (sel.some(l => l.parcelaTotal > 1)) { showToast('⚠️ Há pagamento já parcelado na seleção. Desfaça o parcelamento antes de juntar.'); return; }
  if (sel.some(l => Array.isArray(l.pedidosJuntos) && l.pedidosJuntos.length > 1)) { showToast('⚠️ Um dos pagamentos já é uma junção. Desfaça-a antes de juntar de novo.'); return; }
  const soma = _spgR2(sel.reduce((s, l) => s + (Number(l.valor) || 0), 0));
  const vencs = sel.map(l => l.vencimentoStr).filter(Boolean).sort();
  _spgJunta = { ids: sel.map(l => l.id), soma, total: soma, venc: vencs[0] || '' };
  let m = document.getElementById('modal-spg-juntar');
  if (!m) { m = document.createElement('div'); m.className = 'modal-overlay hidden'; m.id = 'modal-spg-juntar'; document.body.appendChild(m); }
  m.innerHTML = `<div class="modal" style="max-width:580px;width:96vw;">
    <div class="modal-header"><div class="modal-title">🔗 Juntar pagamentos</div><button class="modal-close" onclick="closeModal('modal-spg-juntar')">×</button></div>
    <div class="modal-body">
      <div style="font-size:13px;margin-bottom:10px;"><b>${frtEsc(sel[0].fornecedor || '')}</b> — ${sel.length} pedidos num pagamento só</div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:12px;"><tbody>
        ${sel.map(l => `<tr style="border-top:1px solid var(--border);"><td style="padding:4px 6px;">${frtEsc(l.pedidoRef || '')}</td><td style="padding:4px 6px;color:var(--text-muted);">${frtEsc(l.destinatario || '')}</td><td style="padding:4px 6px;text-align:right;">${frtBRL(l.valor)}</td></tr>`).join('')}
        <tr style="border-top:2px solid var(--border);font-weight:700;"><td style="padding:4px 6px;" colspan="2">Soma dos pedidos</td><td style="padding:4px 6px;text-align:right;">${frtBRL(soma)}</td></tr>
      </tbody></table>
      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        <div class="form-group" style="flex:1;min-width:200px;"><label class="form-label">Valor total do boleto / NF (R$)</label><input class="form-input" id="spg-jn-total" inputmode="decimal" value="${String(soma.toFixed(2)).replace('.', ',')}" oninput="spgJuntaTotal(this.value)"></div>
        <div class="form-group" style="flex:1;min-width:170px;"><label class="form-label">Vencimento</label><input type="date" class="form-input" id="spg-jn-venc" value="${_spgJunta.venc}"></div>
      </div>
      <div id="spg-jn-dif" style="font-size:12.5px;margin-top:4px;"></div>
      <div style="font-size:12px;color:var(--text-muted);margin-top:8px;">O valor do boleto pode ser maior que a soma (frete, impostos). Depois de juntar, use "📆 Parcelar" se o boleto for parcelado e anexe a NF.</div>
    </div>
    <div class="modal-footer"><button class="btn btn-outline" onclick="closeModal('modal-spg-juntar')">Cancelar</button><button class="btn btn-primary" id="spg-jn-ok" onclick="spgJuntarConfirmar()">Juntar</button></div></div>`;
  openModal('modal-spg-juntar');
  spgJuntaTotal(String(soma));
}
function spgJuntaTotal(v) {
  const j = _spgJunta; if (!j) return;
  j.total = _spgR2(typeof parseValorBR === 'function' ? parseValorBR(v) : parseFloat(String(v).replace(',', '.')));
  const dif = _spgR2(j.total - j.soma), el = document.getElementById('spg-jn-dif'), ok = document.getElementById('spg-jn-ok');
  if (el) el.innerHTML = Math.abs(dif) < 0.005 ? '<span style="color:var(--ok,#16a34a);">✓ Igual à soma dos pedidos.</span>'
    : `<span style="color:var(--warn,#d97706);">${dif > 0 ? '+' : '−'} ${frtBRL(Math.abs(dif))} em relação à soma dos pedidos (frete/ajuste).</span>`;
  if (ok) ok.disabled = !(j.total > 0);
}

async function spgJuntarConfirmar() {
  const j = _spgJunta; if (!j) return;
  const st = _spgEstado.var, sel = j.ids.map(id => st.lista.find(l => l.id === id)).filter(Boolean);
  if (sel.length < 2 || !(j.total > 0)) return;
  const venc = document.getElementById('spg-jn-venc')?.value || '';
  const btn = document.getElementById('spg-jn-ok'); if (btn) { btn.disabled = true; btn.textContent = 'Juntando…'; }
  const principal = sel[0], outros = sel.slice(1);
  const resumo = sel.map(l => { const o = {}; _SPG_CAMPOS_JUNTA.forEach(c => { if (l[c] !== undefined && l[c] !== null) o[c] = l[c]; }); o.ref = l.pedidoRef; return o; });
  const setores = [...new Set(sel.map(l => String(l.destinatario || '').trim()).filter(Boolean))].join(' + ');
  const obsJunta = `Compra conjunta de ${sel.length} pedidos: ` + sel.map(l => `${l.pedidoRef} (${frtBRL(l.valor)})`).join(' + ');
  try {
    await db.collection('compras_financeiro').doc(principal.id).update({
      valor: j.total, vencimentoStr: venc || principal.vencimentoStr || '', destinatario: setores || principal.destinatario || '',
      obs: [principal.obs, obsJunta].filter(Boolean).join(' | '), pedidosJuntos: resumo,
      categoriaConta: principal.categoriaConta || sel.map(l => l.categoriaConta).find(Boolean) || '',
      ...(principal.centroCustoId || principal.centroCustoNome ? {} : (c => c ? { centroCustoId: c.centroCustoId || '', centroCustoNome: c.centroCustoNome || '' } : {})(sel.find(l => l.centroCustoId || l.centroCustoNome))),
    });
    for (const o of outros) await db.collection('compras_financeiro').doc(o.id).delete();
    closeModal('modal-spg-juntar');
    showToast(`✅ ${sel.length} pedidos juntos num pagamento de ${frtBRL(j.total)}.`);
  } catch (e) {
    console.error('spgJuntarConfirmar', e);
    showToast('❌ Erro ao juntar: ' + e.message + ' (a migration 062 foi rodada?). Atualize a lista e confira antes de tentar de novo.');
  }
  _spgJunta = null;
  await spgCarregar('var');
}

async function spgDesfazerJuncao(id) {
  const st = _spgEstado.var, l = st.lista.find(x => x.id === id);
  if (!l || !Array.isArray(l.pedidosJuntos) || l.pedidosJuntos.length < 2) return;
  if (l.parcelaTotal > 1) { showToast('⚠️ Desfaça o parcelamento primeiro.'); return; }
  if (!confirm(`Separar de novo em ${l.pedidosJuntos.length} pagamentos (um por pedido)?\n\n${l.pedidosJuntos.map(x => `• ${x.ref} — ${frtBRL(x.valor)}`).join('\n')}`)) return;
  const [primeiro, ...resto] = l.pedidosJuntos;
  try {
    const volta = {}; _SPG_CAMPOS_JUNTA.forEach(c => { if (primeiro[c] !== undefined) volta[c] = primeiro[c]; });
    await db.collection('compras_financeiro').doc(l.id).update({ ...volta, pedidosJuntos: null });
    for (const x of resto) {
      const novo = {}; _SPG_CAMPOS_JUNTA.forEach(c => { if (x[c] !== undefined && x[c] !== null && x[c] !== '') novo[c] = x[c]; });
      ['fornecedor', 'fornecedorId', 'classificacao', 'catKey', 'mes', 'ano', 'dataCompraSerial'].forEach(c => { if (l[c] !== undefined && l[c] !== null && l[c] !== '') novo[c] = l[c]; });
      await db.collection('compras_financeiro').add({ ...novo, modulo: 'variedades', pago: '', aguardaSolicitacao: true, lancadoSP: false, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    }
    showToast('↩ Pagamentos separados de novo.');
  } catch (e) { console.error('spgDesfazerJuncao', e); showToast('❌ Erro ao desfazer: ' + e.message); }
  await spgCarregar('var');
}
Object.assign(window, { spgJuntar, spgJuntaTotal, spgJuntarConfirmar, spgDesfazerJuncao });

_spgMontarPaginas();
