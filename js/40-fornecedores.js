// Fornecedores: painel do módulo e lista em tabela.

const _fornEsc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const _fornBRL = v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const _fornTipos = { produtos: '📦 Suprimentos', passagens: '✈️ Passagens', frete: '🚚 Fretes', seguranca: '🛡️ Segurança' };
const _fornPrazo = p => !p ? '—' : p === 'a_vista' ? 'À vista' : p === 'periodo' ? 'Por período' : /^\d+$/.test(p) ? p + ' dias' : p;
const _fornCat = k => CATEGORIAS[k] ? `${CATEGORIAS[k].icon} ${CATEGORIAS[k].nome}` : k;

// ── Lista (Consulta) ───────────────────────────────────────────────────
let supListPage = 1;
function supListGoToPage(p) { supListPage = p; renderSuppliersList(); }
function _fornFiltrados() {
  const val = id => document.getElementById(id)?.value || '';
  const q = val('sup-busca').trim().toLowerCase(), tipo = val('sup-filter-tipo'), cat = val('sup-filter-cat'), ordem = val('sup-sort') || 'alpha';
  const nome = (a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
  return suppliersCache.filter(s => (!tipo || (s.tipos || []).includes(tipo)) && (!cat || (s.categorias || []).includes(cat))
      && (!q || [s.nome, s.cnpj, s.contato, s.contatoNome, s.email, s.pix, ...(s.apelidos || [])].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => ordem === 'alpha-desc' ? nome(b, a) : ordem === 'limite-desc' ? (Number(b.limite) || 0) - (Number(a.limite) || 0)
      : ordem === 'limite-asc' ? (Number(a.limite) || 0) - (Number(b.limite) || 0) : nome(a, b));
}
function renderSuppliersList() {
  const wrap = document.getElementById('supplier-list-wrap');
  if (!wrap) return;
  const catSel = document.getElementById('sup-filter-cat');
  if (catSel && catSel.options.length <= 1) catSel.innerHTML = '<option value="">Todas</option>' + Object.keys(CATEGORIAS).map(k => `<option value="${k}">${_fornEsc(_fornCat(k))}</option>`).join('');
  const lista = _fornFiltrados();
  if (!lista.length) { wrap.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🔍</div><div class="empty-state-title">Nenhum fornecedor encontrado</div></div>'; return; }
  const pag = paginar(lista, supListPage);
  const limite = s => {
    const l = Number(s.limite) || 0; if (!l) return '—';
    const pct = (Number(s.utilizado) || 0) / l * 100;
    return `<span style="white-space:nowrap;word-break:keep-all;">${_fornBRL(l)}</span><div style="font-size:11.5px;color:${pct >= 90 ? 'var(--danger)' : pct >= 50 ? 'var(--warn)' : 'var(--text-muted)'};">${pct.toFixed(0)}% usado</div>`;
  };
  const sub = t => t ? `<div style="font-size:11.5px;color:var(--text-muted);">${_fornEsc(t)}</div>` : '';
  wrap.innerHTML = `<div class="card"><div class="table-wrap"><table>
    <thead><tr><th>Fornecedor</th><th>CNPJ</th><th>Contato</th><th>Chave Pix</th><th>Prazo</th><th>Categorias</th><th>Limite</th><th></th></tr></thead>
    <tbody>${pag.itens.map(s => `<tr>
      <td><strong>${_fornEsc(s.nome)}</strong>${sub((s.tipos || []).map(t => _fornTipos[t] || t).join(' · '))}</td>
      <td style="white-space:nowrap;">${_fornEsc(s.cnpj || '—')}</td>
      <td>${_fornEsc(s.contato || s.telefone || '—')}${sub([s.contatoNome, s.email].filter(Boolean).join(' · '))}</td>
      <td style="word-break:break-all;">${_fornEsc(s.pix || '—')}</td>
      <td style="white-space:nowrap;">${_fornEsc(_fornPrazo(s.prazo))}</td>
      <td style="font-size:12px;">${(s.categorias || []).map(c => _fornEsc(_fornCat(c))).join('<br>') || '—'}</td>
      <td style="white-space:nowrap;">${limite(s)}</td>
      <td style="white-space:nowrap;"><button class="btn btn-outline btn-sm" onclick="abrirFornecedorModal('${s.id}')">👁 Ver</button></td>
    </tr>`).join('')}</tbody></table></div></div>
    <div style="font-size:12px;color:var(--text-muted);margin:6px 0;">${lista.length} ${lista.length === 1 ? 'fornecedor' : 'fornecedores'}</div>
    ${paginacaoHTML(pag, 'supListGoToPage')}`;
}

// ── Painel ─────────────────────────────────────────────────────────────
// Só as colunas necessárias, em blocos de 1000 (bem mais leve que baixar os lançamentos inteiros).
async function _fornCompras() {
  const linhas = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await window._sb.from('compras_financeiro')
      .select('id,fornecedor,fornecedor_id,valor,modulo,data_compra,data_compra_str,data_compra_serial').order('id').range(de, de + 999);
    if (error) throw error;
    linhas.push(...data);
    if (data.length < 1000) return linhas;
  }
}
async function loadFornPainel() {
  const el = document.getElementById('forn-painel-conteudo');
  if (!el) return;
  el.innerHTML = '<div class="loading-state"><div class="spinner spinner-dark"></div>Carregando...</div>';
  try {
    const snap = await db.collection('suppliers').orderBy('nome').get();
    suppliersCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    let compras = [], semValores = false;
    try { compras = await _fornCompras(); semValores = !compras.length; }
    catch (e) { console.warn('compras do painel', e); semValores = true; }
    _fornDesenhar(el, compras, semValores);
  } catch (e) { el.innerHTML = `<div class="alert alert-danger visible">Erro: ${_fornEsc(e.message)}</div>`; }
}
function _fornDesenhar(el, compras, semValores) {
  const desde = Date.now() - 365 * 86400000;
  const porId = Object.fromEntries(suppliersCache.map(s => [s.id, s])), cache = {};
  const uso = {}, fora = {}, porModulo = {};
  let total = 0;
  compras.forEach(c => {
    const quando = _finDataMs({ dataCompra: c.data_compra, dataCompraStr: c.data_compra_str, dataCompraSerial: c.data_compra_serial });
    const valor = Number(c.valor) || 0;
    if (!valor || quando < desde || quando > Date.now() + 86400000 * 31) return;
    total += valor;
    porModulo[c.modulo || 'suprimentos'] = (porModulo[c.modulo || 'suprimentos'] || 0) + valor;
    const texto = String(c.fornecedor || '').trim();
    let s = porId[c.fornecedor_id];
    if (!s && texto) s = texto in cache ? cache[texto] : (cache[texto] = _cdResolverFornecedor(texto, null, suppliersCache, null));
    const alvo = s ? (uso[s.id] || (uso[s.id] = { s, total: 0, n: 0 })) : (fora[texto.toUpperCase() || '(sem nome)'] || (fora[texto.toUpperCase() || '(sem nome)'] = { total: 0, n: 0 }));
    alvo.total += valor; alvo.n++;
  });
  const usados = Object.values(uso).sort((a, b) => b.total - a.total);
  const semCompra = suppliersCache.filter(s => !uso[s.id]);
  const maior = usados[0]?.total || 1;
  const kpi = (l, v, s) => `<div class="frtp-kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s || '&nbsp;'}</div></div>`;
  const bloco = (titulo, corpo) => `<div class="frtp-card"><div class="frtp-title">${titulo}</div>${corpo}</div>`;
  const tabela = (cab, linhas, vazio) => linhas ? `<div class="table-wrap"><table class="frtp-tab"><thead><tr>${cab}</tr></thead><tbody>${linhas}</tbody></table></div>` : `<div class="frtp-vazio">${vazio}</div>`;
  const nomeLink = s => `<a href="#" style="color:var(--lumen);font-weight:700;" onclick="event.preventDefault();abrirFornecedorModal('${s.id}')">${_fornEsc(s.nome)}</a>`;

  const categorias = Object.keys(CATEGORIAS).map(k => {
    const da = suppliersCache.filter(s => (s.categorias || []).includes(k));
    return `<tr><td>${_fornEsc(_fornCat(k))}</td><td class="n"><b>${da.length}</b></td><td>${!da.length ? '<span style="color:var(--danger);">Nenhum fornecedor</span>' : da.length === 1 ? `<span style="color:var(--warn);">Só 1: ${_fornEsc(da[0].nome)}</span>` : ''}</td></tr>`;
  }).join('');
  const tipos = Object.entries(_fornTipos).map(([k, rot]) => `<tr><td>${rot}</td><td class="n"><b>${suppliersCache.filter(s => (s.tipos || []).includes(k)).length}</b></td><td class="n">${semValores ? '—' : _fornBRL(porModulo[k === 'produtos' ? 'suprimentos' : k])}</td></tr>`).join('');
  const limites = suppliersCache.filter(s => Number(s.limite) > 0 && (Number(s.utilizado) || 0) / Number(s.limite) >= 0.5)
    .sort((a, b) => b.utilizado / b.limite - a.utilizado / a.limite)
    .map(s => `<tr><td>${nomeLink(s)}</td><td class="n">${_fornBRL(s.utilizado)}</td><td class="n">${_fornBRL(s.limite)}</td><td class="n"><b style="color:${s.utilizado / s.limite >= 0.9 ? 'var(--danger)' : 'var(--warn)'};">${(s.utilizado / s.limite * 100).toFixed(0)}%</b></td></tr>`).join('');
  const faltas = [['CNPJ', s => !s.cnpj], ['Telefone', s => !(s.contato || s.telefone)], ['Chave Pix', s => !s.pix], ['Tipo', s => !(s.tipos || []).length]]
    .map(([rot, sem]) => { const l = suppliersCache.filter(sem); return l.length ? `<details style="padding:4px 0;"><summary style="cursor:pointer;">Sem ${rot}: <b>${l.length}</b></summary><div style="font-size:13px;padding:6px 0 2px 16px;">${l.map(nomeLink).join(' · ')}</div></details>` : ''; }).join('');
  const foraLinhas = Object.entries(fora).sort((a, b) => b[1].total - a[1].total).slice(0, 8)
    .map(([n, o]) => `<tr><td>${_fornEsc(n)}</td><td class="n">${o.n}</td><td class="n">${_fornBRL(o.total)}</td></tr>`).join('');

  el.innerHTML = `
    ${semValores ? '<div class="alert alert-danger visible" style="margin-bottom:12px;">Os valores de compras não estão disponíveis para o seu perfil (ou ainda não há lançamentos).</div>' : ''}
    <div class="frtp-kpis">
      ${kpi('🏢 Fornecedores', suppliersCache.length, 'cadastrados')}
      ${kpi('✅ Usados', semValores ? '—' : usados.length, 'nos últimos 12 meses')}
      ${kpi('💰 Comprado', semValores ? '—' : _fornBRL(total), 'nos últimos 12 meses')}
      ${kpi('😴 Sem compra', semValores ? '—' : semCompra.length, 'há 12 meses ou mais')}
    </div>
    ${bloco('⭐ Mais utilizados (últimos 12 meses)', tabela('<th>Fornecedor</th><th class="n">Compras</th><th class="n">Total</th><th style="width:30%;"></th>',
      usados.slice(0, 10).map(u => `<tr><td>${nomeLink(u.s)}</td><td class="n">${u.n}</td><td class="n"><b>${_fornBRL(u.total)}</b></td><td><div style="height:8px;border-radius:4px;background:var(--lumen);width:${Math.max(2, u.total / maior * 100).toFixed(0)}%;"></div></td></tr>`).join(''), 'Nenhuma compra nos últimos 12 meses.'))}
    ${bloco('🗂️ Por tipo', tabela('<th>Tipo</th><th class="n">Fornecedores</th><th class="n">Comprado em 12 meses</th>', tipos, ''))}
    ${bloco('🏷️ Por categoria de Suprimentos', tabela('<th>Categoria</th><th class="n">Fornecedores</th><th>Atenção</th>', categorias, 'Sem categorias.'))}
    ${bloco('💳 Limite de crédito acima de 50%', tabela('<th>Fornecedor</th><th class="n">Utilizado</th><th class="n">Limite</th><th class="n">Uso</th>', limites, 'Nenhum fornecedor acima de 50%.'))}
    ${bloco('📝 Cadastros incompletos', faltas || '<div class="frtp-vazio">Todos os cadastros estão completos.</div>')}
    ${foraLinhas ? bloco('❓ Compras com nome que não está no cadastro', tabela('<th>Nome no lançamento</th><th class="n">Compras</th><th class="n">Total</th>', foraLinhas, '') + '<div style="font-size:12px;color:var(--text-muted);margin-top:6px;">Cadastre o fornecedor ou inclua o nome em "Apelidos" do cadastro certo.</div>') : ''}`;
}
Object.assign(window, { renderSuppliersList, supListGoToPage, loadFornPainel });
