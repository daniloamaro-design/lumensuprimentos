// ─────────────────────────────────────────────────────────────────────────
// 38-patrimonio.js — Módulo Patrimônio e Doações (fase 1: controle das doações recebidas).
// Telas: Painel, Inventário (registrar doação, destinar, devolver, estado, baixa, histórico)
// e Tipos de item. Tabelas: patrimonio_tipos / patrimonio_itens / patrimonio_movimentos (migration 063).
// Acesso: admin, direção, gerência e coordenação (também garantido por RLS no banco).
// ─────────────────────────────────────────────────────────────────────────
const _PAT_PAGINAS = ['pat-painel', 'pat-inventario', 'pat-locais', 'pat-tipos'];
const _PAT_ESTOQUE = 'Estoque de doações';
const _PAT_ESTADO = { bom: ['Bom estado', 'var(--ok)'], reparo: ['Precisa de reparo', 'var(--warn)'], sem_conserto: ['Sem conserto', 'var(--danger)'] };
const _PAT_SIT = { estoque: 'Em estoque', destinado: 'Em um local', baixado: 'Baixado' };
// Abas do Estoque: o que há disponível, o que precisa de conserto e o que já saiu.
const _PAT_ABAS = { bom: '✅ Prontos para enviar', reparo: '🔧 Precisam de manutenção', sem_conserto: '⛔ Sem conserto', baixado: '🗑️ Baixados' };
const _pat = { itens: [], tipos: [], setores: [], sel: new Set(), local: '', buscaLocal: '', f: { aba: 'bom', tipo: '', busca: '' } };

const _patEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const _patHoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const _patData = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'; };
const _patNome = () => (typeof currentUserData !== 'undefined' && currentUserData?.name) || null;
const _patOnde = i => i.situacao === 'destinado' ? (i.local || '—') : i.situacao === 'baixado' ? 'Baixado' : _PAT_ESTOQUE;
const _patEstadoHtml = e => { const [t, c] = _PAT_ESTADO[e] || [e || '—', 'var(--text-muted)']; return `<span style="font-weight:700;color:${c};">${t}</span>`; };
const _patCasas = () => (typeof CASAS !== 'undefined' ? [...CASAS].sort((a, b) => a.localeCompare(b, 'pt-BR')) : []);
const _patOpts = (lista, atual, vazio) => (vazio != null ? `<option value="">${vazio}</option>` : '') + lista.map(([v, t]) => `<option value="${_patEsc(v)}"${v === atual ? ' selected' : ''}>${_patEsc(t)}</option>`).join('');

function _patMontarPaginas() {
  const ancora = document.getElementById('page-frt-pagamento') || document.querySelector('.main-content > .page');
  if (!ancora || document.getElementById('page-pat-painel')) return;
  const pag = (id, titulo, sub) => `<div class="page" id="page-${id}"><div class="page-header"><h1 class="page-title">${titulo}</h1></div>
    <div class="page-sub" style="margin-bottom:16px;margin-top:-14px;">${sub}</div><div id="${id}-conteudo"></div></div>`;
  ancora.insertAdjacentHTML('afterend',
    pag('pat-painel', '🏛️ Painel de Patrimônio', 'O que recebemos, onde está e o que precisa de manutenção')
    + pag('pat-inventario', '📥 Estoque', 'O que está guardado conosco: pronto para enviar ou precisando de manutenção. Registre aqui as doações que chegam')
    + pag('pat-locais', '🏠 Locais', 'Escolha um lugar para ver tudo o que está nele, separado por setor')
    + pag('pat-tipos', '🏷️ Tipos de Item', 'Cadastre os tipos de equipamento, móvel e outros itens que vocês recebem'));
}

async function _patCarregar() {
  _pat.setores = []; _pat.semSetores = '';
  try { _pat.setores = (await db.collection('patrimonio_setores').get()).docs.map(d => ({ id: d.id, ...d.data() })); }
  catch (e) { console.warn('setores (rodou a migration 065?)', e); _pat.semSetores = e.message; }
  _pat.pendentes = [];
  try { _pat.pendentes = (await db.collection('patrimonio_orcamentos').where('status', '==', 'pendente').get()).docs.map(d => ({ id: d.id, ...d.data() })); }
  catch (e) { console.warn('orçamentos pendentes (rodou a migration 064?)', e); }
  const [ti, it] = await Promise.all([db.collection('patrimonio_tipos').get(), db.collection('patrimonio_itens').get()]);
  _pat.tipos = ti.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  _pat.itens = it.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true }));
  const ids = new Set(_pat.itens.map(i => i.id));
  [..._pat.sel].forEach(id => { if (!ids.has(id)) _pat.sel.delete(id); });
}

async function patCarregarPagina(page) {
  const cont = document.getElementById(page + '-conteudo');
  if (!cont) return;
  cont.innerHTML = '<div class="loading-state"><div class="spinner spinner-dark"></div>Carregando...</div>';
  try {
    await _patCarregar();
    if (page === 'pat-painel') _patPainel();
    else if (page === 'pat-inventario') _patInventario();
    else if (page === 'pat-locais') _patLocais();
    else _patTipos();
  } catch (e) {
    console.error('patrimonio', e);
    cont.innerHTML = `<div class="card"><div class="card-body" style="color:var(--danger);">Não foi possível carregar: ${_patEsc(e.message)}<br><small>Confira se a migration 063 foi rodada no Supabase.</small></div></div>`;
  }
}
const _patRecarregar = () => patCarregarPagina(window._currentActivePage);

// ── Painel ─────────────────────────────────────────────────────────────
function _patPainel() {
  const it = _pat.itens, ativos = it.filter(i => i.situacao !== 'baixado');
  const n = fn => it.filter(fn).length;
  const kpi = (l, v, s) => `<div class="frtp-kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s || '&nbsp;'}</div></div>`;
  const porTipo = {};
  it.forEach(i => { const o = porTipo[i.tipoNome] || (porTipo[i.tipoNome] = { total: 0, estoque: 0, destinado: 0, reparo: 0, baixado: 0 }); o.total++; o[i.situacao]++; if (i.estado === 'reparo' && i.situacao !== 'baixado') o.reparo++; });
  const linhas = Object.entries(porTipo).sort((a, b) => b[1].total - a[1].total)
    .map(([t, o]) => `<tr><td>${_patEsc(t)}</td><td class="n"><b>${o.total}</b></td><td class="n">${o.estoque}</td><td class="n">${o.destinado}</td><td class="n" style="${o.reparo ? 'color:var(--warn);font-weight:700;' : ''}">${o.reparo}</td><td class="n">${o.baixado}</td></tr>`).join('');
  const porCasa = {};
  ativos.filter(i => i.situacao === 'destinado').forEach(i => { const c = porCasa[i.local || '—'] || (porCasa[i.local || '—'] = {}); c[i.tipoNome] = (c[i.tipoNome] || 0) + 1; });
  const casas = Object.entries(porCasa).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
    .map(([casa, t]) => `<tr><td><a href="#" style="color:var(--lumen);font-weight:700;" data-local="${_patEsc(casa)}" onclick="event.preventDefault();patIrLocal(this.dataset.local)">${_patEsc(casa)}</a></td><td>${Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, q]) => `${q}× ${_patEsc(k)}`).join(' · ')}</td><td class="n"><b>${Object.values(t).reduce((s, q) => s + q, 0)}</b></td></tr>`).join('');
  const reparo = ativos.filter(i => i.estado === 'reparo');
  document.getElementById('pat-painel-conteudo').innerHTML = `
    <div class="frtp-kpis">
      ${kpi('📋 Itens cadastrados', it.length)}
      ${kpi('📦 Em estoque', n(i => i.situacao === 'estoque'), `${n(i => i.situacao === 'estoque' && i.estado === 'bom')} em bom estado`)}
      ${kpi('🏠 Nos locais', n(i => i.situacao === 'destinado'), `${Object.keys(porCasa).length} ${Object.keys(porCasa).length === 1 ? 'local' : 'locais'}`)}
      ${kpi('🔧 Precisam de reparo', `<span style="color:var(--warn);">${reparo.length}</span>`)}
      ${kpi('🗑️ Baixados', n(i => i.situacao === 'baixado'))}
    </div>
    ${_patPainelOrcamentos()}
    <div class="frtp-card"><div class="frtp-title">Por tipo de item</div>${linhas ? `<div class="table-wrap"><table class="frtp-tab"><thead><tr><th>Tipo</th><th class="n">Total</th><th class="n">Estoque</th><th class="n">Nos locais</th><th class="n">Reparo</th><th class="n">Baixados</th></tr></thead><tbody>${linhas}</tbody></table></div>` : '<div class="frtp-vazio">Nenhum item registrado. Comece em Estoque → Registrar doação.</div>'}</div>
    <div class="frtp-card"><div class="frtp-title">O que está em cada local</div>${casas ? `<div class="table-wrap"><table class="frtp-tab"><thead><tr><th>Local</th><th>Itens</th><th class="n">Total</th></tr></thead><tbody>${casas}</tbody></table></div>` : '<div class="frtp-vazio">Nenhum item em um local ainda.</div>'}</div>
    <div class="frtp-card"><div class="frtp-title">🔧 Precisam de manutenção</div>${reparo.length ? `<div class="table-wrap"><table class="frtp-tab"><thead><tr><th>Código</th><th>Item</th><th>Onde está</th><th></th></tr></thead><tbody>${reparo.map(i => `<tr><td><b>${_patEsc(i.codigo)}</b></td><td>${_patEsc(i.tipoNome)}${i.descricao ? ' — ' + _patEsc(i.descricao) : ''}</td><td>${_patEsc(_patOnde(i))}</td><td class="n"><button class="btn btn-outline btn-sm" onclick="patFicha('${i.id}')">👁 Ver</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="frtp-vazio">Nenhum item precisando de reparo.</div>'}</div>`;
}

// ── Estoque ────────────────────────────────────────────────────────────
function _patNaAba(i, aba) { return aba === 'baixado' ? i.situacao === 'baixado' : i.situacao === 'estoque' && i.estado === aba; }
function _patFiltrados() {
  const f = _pat.f, q = f.busca.trim().toLowerCase();
  return _pat.itens.filter(i => _patNaAba(i, f.aba) && (!f.tipo || i.tipoNome === f.tipo)
    && (!q || `${i.codigo} ${i.tipoNome} ${i.descricao || ''} ${i.doador || ''} ${i.obs || ''}`.toLowerCase().includes(q)));
}
function _patInventario() {
  const f = _pat.f;
  document.getElementById('pat-inventario-conteudo').innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      <button class="btn btn-primary btn-sm" onclick="patNovaDoacao()">➕ Registrar doação</button>
      <button class="btn btn-outline btn-sm" id="pat-destinar-sel" onclick="patDestinarSelecionados()" disabled>🚚 Enviar selecionados (0)</button>
      <button class="btn btn-outline btn-sm" onclick="patExportar()">📊 Exportar planilha</button>
    </div>
    <div class="pat-abas">${Object.entries(_PAT_ABAS).map(([k, t]) => `<button class="pat-aba ${k}${f.aba === k ? ' on' : ''}" onclick="patAba('${k}')">${t} <b>${_pat.itens.filter(i => _patNaAba(i, k)).length}</b></button>`).join('')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      <select class="form-select" style="width:auto;min-width:150px;font-size:12px;padding:5px 10px;" onchange="patFiltro('tipo',this.value)">${_patOpts(_pat.tipos.map(t => [t.nome, t.nome]), f.tipo, 'Todos os tipos')}</select>
      <input class="form-input" placeholder="🔍 Código, marca, doador…" value="${_patEsc(f.busca)}" oninput="patFiltro('busca',this.value)" style="width:auto;min-width:200px;font-size:12px;padding:5px 10px;">
    </div>
    <div class="card"><div class="card-body"><div class="table-wrap"><table class="fin-table tbl-cards">
      <thead><tr><th style="width:30px;"></th><th>Código</th><th>Item</th><th>Estado</th><th>Doador</th><th>Entrada</th><th>Ações</th></tr></thead>
      <tbody id="pat-inv-tbody"></tbody></table></div><div id="pat-inv-total" style="font-size:12px;color:var(--text-muted);margin-top:8px;"></div></div></div>`;
  _patLinhas();
}
function _patLinhas() {
  const tb = document.getElementById('pat-inv-tbody'); if (!tb) return;
  const lista = _patFiltrados();
  tb.innerHTML = lista.length ? lista.map(i => `<tr>
    <td class="tc-check">${i.situacao === 'baixado' ? '' : `<input type="checkbox" ${_pat.sel.has(i.id) ? 'checked' : ''} onchange="patSelecionar('${i.id}',this.checked)">`}</td>
    <td data-label="Código"><b>${_patEsc(i.codigo)}</b></td>
    <td data-label="Item">${_patEsc(i.tipoNome)}${i.descricao ? `<div style="font-size:11.5px;color:var(--text-muted);">${_patEsc(i.descricao)}</div>` : ''}</td>
    <td data-label="Estado">${_patEstadoHtml(i.estado)}</td>
    <td data-label="Doador">${_patEsc(i.doador || '—')}</td>
    <td data-label="Entrada">${_patData(i.dataEntrada)}</td>
    <td data-label="Ações"><div style="display:flex;gap:4px;flex-wrap:wrap;">
      <button class="btn btn-outline btn-sm" onclick="patFicha('${i.id}')">👁 Ver</button>
      ${i.situacao === 'estoque' ? `<button class="btn btn-primary btn-sm" onclick="patDestinar(['${i.id}'])">🚚 Enviar para um local</button>` : ''}
    </div></td></tr>`).join('') : '<tr class="no-hover"><td colspan="7" style="text-align:center;padding:28px;color:var(--text-muted);">Nada nesta aba.</td></tr>';
  const t = document.getElementById('pat-inv-total'); if (t) t.textContent = `${lista.length} ${lista.length === 1 ? 'item' : 'itens'} na lista`;
  _patBotaoSel();
}
function patAba(k) { _pat.f.aba = k; _pat.sel.clear(); _patInventario(); }
function _patBotaoSel() {
  const b = document.getElementById('pat-destinar-sel'); if (!b) return;
  b.disabled = !_pat.sel.size; b.textContent = `🚚 Enviar selecionados (${_pat.sel.size})`;
}
function patFiltro(k, v) { _pat.f[k] = v; _pat.sel.clear(); _patLinhas(); }
function patSelecionar(id, on) { on ? _pat.sel.add(id) : _pat.sel.delete(id); _patBotaoSel(); }

// ── Modal genérico ─────────────────────────────────────────────────────
function _patModal(titulo, corpo, rodape, largura) {
  let m = document.getElementById('modal-pat');
  if (!m) { m = document.createElement('div'); m.className = 'modal-overlay hidden'; m.id = 'modal-pat'; document.body.appendChild(m); }
  m.innerHTML = `<div class="modal modal-wide" style="max-width:${largura || 620}px;width:96vw;">
    <div class="modal-header"><div class="modal-title">${titulo}</div><button class="modal-close" onclick="closeModal('modal-pat')">×</button></div>
    <div class="modal-body">${corpo}</div>
    <div class="modal-footer" style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;"><button class="btn btn-outline" onclick="closeModal('modal-pat')">Fechar</button>${rodape || ''}</div></div>`;
  openModal('modal-pat');
}
const _patCampo = (rotulo, html) => `<div class="form-group"><label class="form-label">${rotulo}</label>${html}</div>`;
const _patVal = id => (document.getElementById(id)?.value || '').trim();
function _patOcupado(on, texto) { const b = document.getElementById('pat-ok'); if (b) { b.disabled = on; if (texto) b.textContent = texto; } }

// ── Entrada de doação ──────────────────────────────────────────────────
function patNovaDoacao(local) {
  if (!_pat.tipos.length) { showToast('⚠️ Cadastre um tipo de item primeiro.'); return; }
  _pat.novoLocal = typeof local === 'string' ? local : '';
  const noLocal = _pat.novoLocal;
  _patModal(noLocal ? `➕ Item que já está em ${_patEsc(noLocal)}` : '➕ Registrar doação', `
    ${_patCampo('Tipo de item *', `<select class="form-select" id="pat-n-tipo">${_patOpts(_pat.tipos.map(t => [t.id, t.nome]), '', 'Escolha…')}</select>`)}
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      <div style="flex:1;min-width:110px;">${_patCampo('Quantidade *', '<input type="number" min="1" max="200" value="1" class="form-input" id="pat-n-qtd">')}</div>
      <div style="flex:2;min-width:180px;">${_patCampo('Estado *', `<select class="form-select" id="pat-n-estado">${_patOpts(Object.entries(_PAT_ESTADO).map(([k, v]) => [k, v[0]]), 'bom')}</select>`)}</div>
    </div>
    ${_patCampo('Marca / modelo / detalhes', '<input class="form-input" id="pat-n-desc" placeholder="Ex.: Consul 340 L, branca">')}
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      <div style="flex:2;min-width:200px;">${noLocal ? _patCampo('Setor', _patCampoSetor('pat-n-setor', noLocal, '')) : _patCampo('Doador', '<input class="form-input" id="pat-n-doador" placeholder="Quem doou">')}</div>
      <div style="flex:1;min-width:150px;">${_patCampo(noLocal ? 'Data do registro *' : 'Data da entrada *', `<input type="date" class="form-input" id="pat-n-data" value="${_patHoje()}">`)}</div>
    </div>
    ${_patCampo('Observação', '<textarea class="form-input" id="pat-n-obs" rows="2"></textarea>')}
    ${_patCampo('Foto (opcional)', '<input type="file" accept="image/*,.pdf" class="form-input" id="pat-n-foto">')}
    <div style="font-size:12px;color:var(--text-muted);">Com quantidade maior que 1, cada unidade ganha um código próprio.</div>`,
    '<button class="btn btn-primary" id="pat-ok" onclick="patSalvarDoacao()">Salvar</button>');
}
// Fotos de celular são grandes: reduz para no máximo 1600px antes de enviar (se não der, envia o original).
async function _patReduzirImagem(arq) {
  if (!/^image\/(jpe?g|png|webp)$/i.test(arq.type || '') || arq.size < 600 * 1024 || typeof createImageBitmap !== 'function') return arq;
  try {
    const img = await createImageBitmap(arq);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.82));
    return blob && blob.size < arq.size ? new File([blob], arq.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : arq;
  } catch (e) { console.warn('reduzir imagem', e); return arq; }
}
async function _patEnviarArquivo(arquivo, prefixo) {
  const final = await _patReduzirImagem(arquivo);
  const nome = final.name.normalize('NFD').replace(/[^\w.\-]+/g, '_');
  const up = await firebase.storage().ref(`pedidos/patrimonio/${prefixo || ''}${Date.now()}_${nome}`).put(final);
  return up.ref.getDownloadURL();
}
const _patFalhaArquivo = (oque, e) => alert(`${oque}\n\nMotivo informado pelo servidor: ${e.message || e}\n\nTire um print desta mensagem.`);

async function _patProximoNumero(prefixo) {
  const snap = await db.collection('patrimonio_itens').get();
  const re = new RegExp('^' + prefixo + '-(\\d+)$');
  return snap.docs.reduce((max, d) => { const m = String(d.data().codigo || '').match(re); return m ? Math.max(max, Number(m[1])) : max; }, 0) + 1;
}
async function patSalvarDoacao() {
  const tipo = _pat.tipos.find(t => t.id === _patVal('pat-n-tipo'));
  const qtd = Number(_patVal('pat-n-qtd')), data = _patVal('pat-n-data');
  if (!tipo) return showToast('⚠️ Escolha o tipo de item.');
  if (!Number.isInteger(qtd) || qtd < 1 || qtd > 200) return showToast('⚠️ Quantidade de 1 a 200.');
  if (!data) return showToast('⚠️ Informe a data da entrada.');
  const base = { tipoId: tipo.id, tipoNome: tipo.nome, descricao: _patVal('pat-n-desc'), estado: _patVal('pat-n-estado') || 'bom', situacao: 'estoque', origem: 'doacao', doador: _patVal('pat-n-doador'), dataEntrada: data, obs: _patVal('pat-n-obs'), criadoPor: _patNome() };
  if (_pat.novoLocal) Object.assign(base, { situacao: 'destinado', origem: 'levantamento', local: _pat.novoLocal, setor: _patVal('pat-n-setor'), conferidoEm: _pat.semSetores ? undefined : _patHoje(), conferidoPor: _pat.semSetores ? undefined : _patNome() });
  if (base.conferidoEm === undefined) { delete base.conferidoEm; delete base.conferidoPor; }
  const arquivo = document.getElementById('pat-n-foto')?.files?.[0];
  _patOcupado(true, 'Salvando…');
  const criados = [];
  try {
    if (arquivo) {
      try { base.fotoPath = await _patEnviarArquivo(arquivo); }
      catch (e) { console.warn('patrimonio foto', e); _patFalhaArquivo('A foto não subiu. O item será salvo sem ela e você pode enviar depois em "Ver".', e); }
    }
    let num = await _patProximoNumero(tipo.prefixo);
    for (let k = 0; k < qtd; k++) {
      let ref = null;
      for (let tentativa = 0; !ref; tentativa++) {
        const codigo = `${tipo.prefixo}-${String(num).padStart(4, '0')}`;
        try { ref = await db.collection('patrimonio_itens').add({ ...base, codigo }); criados.push(codigo); }
        catch (e) { if (tentativa >= 3 || !/duplic|unique/i.test(e.message || '')) throw e; }
        num++;
      }
      await _patMovimento(ref.id, { tipo: 'entrada', paraLocal: base.local ? (base.setor ? `${base.local} (${base.setor})` : base.local) : _PAT_ESTOQUE, data, obs: base.local ? 'Já estava no local' : base.doador ? 'Doado por ' + base.doador : '' });
    }
    closeModal('modal-pat');
    showToast(`✅ ${criados.length} ${criados.length === 1 ? 'item registrado' : 'itens registrados'}: ${criados[0]}${criados.length > 1 ? ' a ' + criados[criados.length - 1] : ''}`);
  } catch (e) {
    console.error('patSalvarDoacao', e);
    showToast(`❌ Erro ao salvar${criados.length ? ` (já registrados: ${criados.join(', ')})` : ''}: ${e.message}`);
    _patOcupado(false, 'Salvar');
  }
  await _patRecarregar();
}
async function _patMovimento(itemId, dados) {
  try { await db.collection('patrimonio_movimentos').add({ itemId, data: _patHoje(), criadoPor: _patNome(), ...dados }); }
  catch (e) { console.error('patrimonio movimento', e); showToast('⚠️ Salvo, mas o histórico não foi registrado: ' + e.message); }
}
const _patAtualizar = (id, dados) => db.collection('patrimonio_itens').doc(id).update({ ...dados, atualizadoEm: new Date().toISOString() });

// ── Destinação / retorno / estado / baixa ──────────────────────────────
function patDestinar(ids) {
  const itens = ids.map(id => _pat.itens.find(i => i.id === id)).filter(i => i && i.situacao !== 'baixado');
  if (!itens.length) return;
  const ruins = itens.filter(i => i.estado !== 'bom');
  _pat.destino = itens.map(i => i.id);
  const mudando = itens.every(i => i.situacao === 'destinado');
  _patModal(`🚚 ${mudando ? 'Mudar de lugar' : 'Enviar para um local'} (${itens.length} ${itens.length === 1 ? 'item' : 'itens'})`, `
    <div style="font-size:13px;margin-bottom:10px;">${itens.map(i => `<b>${_patEsc(i.codigo)}</b> ${_patEsc(i.tipoNome)}`).join(' · ')}</div>
    ${ruins.length ? `<div style="font-size:12.5px;padding:8px 12px;border-radius:8px;background:var(--warn-bg);margin-bottom:10px;">⚠️ ${ruins.map(i => `${_patEsc(i.codigo)}: ${_PAT_ESTADO[i.estado][0].toLowerCase()}`).join(', ')}</div>` : ''}
    ${_patCampo('Para onde vai *', `<select class="form-select" id="pat-d-local" onchange="patSetoresDe(this.value)">${_patOpts(_patTodosLocais().map(c => [c, c]), '', 'Escolha a casa / local…')}</select>`)}
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      <div style="flex:1;min-width:180px;">${_patCampo('Setor (opcional)', _patCampoSetor('pat-d-setor', '', ''))}</div>
      <div style="flex:1;min-width:150px;">${_patCampo('Data *', `<input type="date" class="form-input" id="pat-d-data" value="${_patHoje()}">`)}</div>
    </div>
    ${_patCampo('Quem recebeu', '<input class="form-input" id="pat-d-resp">')}
    ${_patCampo('Observação', '<input class="form-input" id="pat-d-obs">')}`,
    '<button class="btn btn-primary" id="pat-ok" onclick="patConfirmarDestino()">Confirmar</button>');
}
const patDestinarSelecionados = () => patDestinar([..._pat.sel]);
async function patConfirmarDestino() {
  const local = _patVal('pat-d-local'), data = _patVal('pat-d-data');
  if (!local) return showToast('⚠️ Escolha para onde vai.');
  if (!data) return showToast('⚠️ Informe a data.');
  const setor = _patVal('pat-d-setor'), responsavel = _patVal('pat-d-resp'), obs = _patVal('pat-d-obs');
  _patOcupado(true, 'Salvando…');
  let ok = 0;
  try {
    for (const id of _pat.destino || []) {
      const i = _pat.itens.find(x => x.id === id); if (!i) continue;
      await _patAtualizar(id, { situacao: 'destinado', local, setor });
      await _patMovimento(id, { tipo: i.situacao === 'destinado' ? 'transferencia' : 'destinacao', deLocal: _patOnde(i), paraLocal: setor ? `${local} (${setor})` : local, data, responsavel, obs });
      ok++;
    }
    _pat.sel.clear(); closeModal('modal-pat'); showToast(`✅ ${ok} ${ok === 1 ? 'item enviado' : 'itens enviados'} para ${local}.`);
  } catch (e) { console.error('patConfirmarDestino', e); showToast(`❌ Erro (${ok} enviados): ${e.message}`); _patOcupado(false, 'Confirmar'); }
  await _patRecarregar();
}
async function patDevolver(id) {
  const i = _pat.itens.find(x => x.id === id); if (!i) return;
  if (!confirm(`Trazer ${i.codigo} (${i.tipoNome}) de "${i.local || '—'}" para o estoque?`)) return;
  try {
    await _patAtualizar(id, { situacao: 'estoque', local: null, setor: null });
    await _patMovimento(id, { tipo: 'retorno', deLocal: i.local || '', paraLocal: _PAT_ESTOQUE });
    if (!document.getElementById('modal-pat')?.classList.contains('hidden')) closeModal('modal-pat');
    showToast('↩ Item de volta ao estoque.');
  } catch (e) { showToast('❌ Erro: ' + e.message); }
  await _patRecarregar();
}

// ── Ficha do item ──────────────────────────────────────────────────────
async function patFicha(id) {
  const i = _pat.itens.find(x => x.id === id); if (!i) return;
  let movs = [];
  try { const s = await db.collection('patrimonio_movimentos').where('itemId', '==', id).get(); movs = s.docs.map(d => d.data()); } catch (e) { console.warn('histórico', e); }
  const quando = m => String(m.criadoEm?.toDate ? m.criadoEm.toDate().toISOString() : m.criadoEm || '');
  movs.sort((a, b) => quando(b).localeCompare(quando(a)));
  let orcs = [], orcErro = '';
  try { const s = await db.collection('patrimonio_orcamentos').where('itemId', '==', id).get(); orcs = s.docs.map(d => ({ id: d.id, ...d.data() })); }
  catch (e) { console.warn('orçamentos', e); orcErro = e.message; }
  orcs.sort((a, b) => quando(b).localeCompare(quando(a)));
  _pat.orcs = orcs;
  let fotoUrl = '';
  if (i.fotoPath) { try { fotoUrl = await urlArquivoPedido(i.fotoPath) || ''; } catch (e) { console.warn('foto', e); } }
  const ehPdf = /\.pdf$/i.test(i.fotoPath || '');
  const foto = `<div class="pat-foto">${!i.fotoPath ? '<div class="pat-foto-vazia">📷 Este item ainda não tem foto</div>'
      : ehPdf ? `<button class="btn btn-outline btn-sm" onclick="verArquivoPedido('${_patEsc(i.fotoPath)}')">📄 Abrir o arquivo anexado</button>`
      : fotoUrl ? `<img src="${_patEsc(fotoUrl)}" alt="Foto de ${_patEsc(i.codigo)}" title="Clique para ampliar" onclick="verArquivoPedido('${_patEsc(i.fotoPath)}')">`
      : '<div class="pat-foto-vazia">⚠️ Não consegui abrir a foto salva</div>'}
    <label class="btn btn-outline btn-sm">${i.fotoPath ? '🔄 Trocar foto' : '➕ Adicionar foto'}<input type="file" accept="image/*,.pdf" style="display:none;" onchange="patEnviarFoto('${i.id}',this)"></label></div>`;
  const rot = { orcamento: '💰 Orçamento', manutencao: '🛠️ Manutenção concluída', entrada: '📥 Entrada', destinacao: '🚚 Enviado', transferencia: '🔁 Mudou de lugar', retorno: '↩ Voltou ao estoque', estado: '🔧 Estado alterado', baixa: '🗑️ Baixa' };
  const linha = (r, v) => `<div style="display:flex;gap:10px;font-size:13px;padding:4px 0;border-bottom:1px solid var(--border);"><span style="min-width:110px;color:var(--text-muted);">${r}</span><span>${v}</span></div>`;
  const baixado = i.situacao === 'baixado';
  _patModal(`${_patEsc(i.codigo)} — ${_patEsc(i.tipoNome)}`, `
    ${foto}
    ${linha('Detalhes', _patEsc(i.descricao || '—'))}
    ${linha('Onde está', _patEsc(_patOnde(i)) + (i.setor && i.situacao === 'destinado' ? ` · ${_patEsc(i.setor)}` : ''))}
    ${linha('Doador', _patEsc(i.doador || '—'))}
    ${linha('Entrada', _patData(i.dataEntrada))}
    ${linha('Observação', _patEsc(i.obs || '—'))}
    ${baixado ? '' : `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-top:14px;">
      <div style="min-width:180px;">${_patCampo('Estado', `<select class="form-select" id="pat-f-estado">${_patOpts(Object.entries(_PAT_ESTADO).map(([k, v]) => [k, v[0]]), i.estado)}</select>`)}</div>
      <div style="flex:1;min-width:180px;">${_patCampo('O que aconteceu', '<input class="form-input" id="pat-f-obs" placeholder="Ex.: não está gelando">')}</div>
      <button class="btn btn-primary btn-sm" style="margin-bottom:14px;" onclick="patSalvarEstado('${i.id}')">Salvar estado</button></div>`}
    ${_patBlocoOrcamentos(i, orcs, orcErro)}
    <div style="font-weight:700;margin:12px 0 4px;">Histórico</div>
    ${movs.length ? movs.map(m => `<div style="font-size:12.5px;padding:5px 0;border-bottom:1px solid var(--border);"><b>${rot[m.tipo] || _patEsc(m.tipo)}</b> · ${_patData(m.data)}${m.paraLocal && m.tipo !== 'estado' ? ` → ${_patEsc(m.paraLocal)}` : ''}${m.responsavel ? ` · recebeu: ${_patEsc(m.responsavel)}` : ''}${m.obs ? ` · ${_patEsc(m.obs)}` : ''}<span style="color:var(--text-muted);">${m.criadoPor ? ' — ' + _patEsc(m.criadoPor) : ''}</span></div>`).join('') : '<div class="frtp-vazio">Sem histórico.</div>'}`,
    baixado ? '' : `<button class="btn btn-outline" style="color:var(--danger);" onclick="patBaixar('${i.id}')">🗑️ Dar baixa</button>${i.situacao === 'destinado'
      ? `<button class="btn btn-outline" onclick="patDevolver('${i.id}')">↩ Trazer ao estoque</button><button class="btn btn-primary" onclick="patDestinar(['${i.id}'])">🔁 Mudar de lugar</button>`
      : `<button class="btn btn-primary" onclick="patDestinar(['${i.id}'])">🚚 Enviar para um local</button>`}`, 660);
}
async function patSalvarEstado(id) {
  const i = _pat.itens.find(x => x.id === id); if (!i) return;
  const estado = _patVal('pat-f-estado'), obs = _patVal('pat-f-obs');
  if (estado === i.estado && !obs) return showToast('Nada mudou.');
  try {
    await _patAtualizar(id, { estado });
    await _patMovimento(id, { tipo: 'estado', obs: `${_PAT_ESTADO[i.estado][0]} → ${_PAT_ESTADO[estado][0]}${obs ? ': ' + obs : ''}` });
    closeModal('modal-pat'); showToast('✅ Estado atualizado.');
  } catch (e) { showToast('❌ Erro: ' + e.message); }
  await _patRecarregar();
}
async function patBaixar(id) {
  const i = _pat.itens.find(x => x.id === id); if (!i) return;
  const motivo = prompt(`Dar baixa em ${i.codigo} (${i.tipoNome}). O item sai do estoque, mas o histórico fica guardado.\n\nMotivo:`);
  if (motivo == null) return;
  if (!motivo.trim()) return showToast('⚠️ Informe o motivo da baixa.');
  try {
    await _patAtualizar(id, { situacao: 'baixado', local: null });
    await _patMovimento(id, { tipo: 'baixa', deLocal: _patOnde(i), obs: motivo.trim() });
    _pat.sel.delete(id); closeModal('modal-pat'); showToast('Baixa registrada.');
  } catch (e) { showToast('❌ Erro: ' + e.message); }
  await _patRecarregar();
}

function patExportar() {
  const cel = v => { let t = String(v == null ? '' : v); if (/^[=+\-@]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
  const linhas = [['Código', 'Tipo', 'Detalhes', 'Estado', 'Situação', 'Onde está', 'Setor', 'Doador', 'Entrada', 'Observação'],
    ..._patFiltrados().map(i => [i.codigo, i.tipoNome, i.descricao, _PAT_ESTADO[i.estado]?.[0], _PAT_SIT[i.situacao], _patOnde(i), i.setor, i.doador, _patData(i.dataEntrada), i.obs])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + linhas.map(l => l.map(cel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8;' }));
  a.download = `patrimonio_${_patHoje()}.csv`; a.click();
}

// ── Orçamentos de manutenção (migration 064) ───────────────────────────
const _patBRL = v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function _patLerValor(t) {
  let v = String(t || '').replace(/[R$\s]/g, '');
  if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, '');
  return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN;
}
const _patPapel = () => (typeof currentUserData !== 'undefined' && currentUserData?.role) || '';
const _patPodeAprovar = etapa => (etapa === 'coord' ? ['coordenador', 'admin'] : ['gerente', 'diretor', 'admin']).includes(_patPapel());

function _patBlocoOrcamentos(i, orcs, erro) {
  const cab = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:16px 0 6px;"><b>💰 Orçamentos de manutenção</b>${!erro && i.situacao !== 'baixado' ? `<button class="btn btn-primary btn-sm" onclick="patNovoOrcamento('${i.id}')">➕ Novo orçamento</button>` : ''}</div>`;
  if (erro) return cab + `<div style="font-size:12.5px;padding:8px 12px;border-radius:8px;background:var(--warn-bg);">Os orçamentos ainda não estão disponíveis. Falta rodar o SQL 064 no Supabase.<br><small>${_patEsc(erro)}</small></div>`;
  if (!orcs.length) return cab + '<div class="frtp-vazio">Nenhum orçamento lançado para este item.</div>';
  const etapa = (o, k, rotulo, por, em) => em ? `<span class="pat-etapa ok">✅ ${rotulo}: ${_patEsc(por || '')}</span>`
    : o.status === 'recusado' ? ''
    : _patPodeAprovar(k) ? `<button class="btn btn-primary btn-sm" onclick="patAprovarOrcamento('${i.id}','${o.id}','${k}')">Aprovar (${rotulo})</button>`
    : `<span class="pat-etapa">⏳ Aguardando ${rotulo.toLowerCase()}</span>`;
  const selo = { pendente: ['Aguardando aprovação', 'var(--warn)'], aprovado: ['Aprovado', 'var(--ok)'], recusado: ['Recusado', 'var(--danger)'] };
  return cab + orcs.map(o => {
    const [txt, cor] = selo[o.status] || selo.pendente;
    return `<div class="pat-orc">
      <div class="pat-orc-topo"><b>${_patEsc(o.fornecedor)}</b><b>${_patBRL(o.valor)}</b></div>
      <div class="pat-orc-info"><span style="color:${cor};font-weight:700;">${o.concluidoEm ? 'Serviço concluído em ' + _patData(o.concluidoEm) : txt}</span> · ${_patData(o.data)}${o.prazo ? ' · prazo: ' + _patEsc(o.prazo) : ''}${o.criadoPor ? ' · lançado por ' + _patEsc(o.criadoPor) : ''}</div>
      ${o.descricao ? `<div class="pat-orc-info">${_patEsc(o.descricao)}</div>` : ''}
      ${o.status === 'recusado' ? `<div class="pat-orc-info">Recusado por ${_patEsc(o.recusadoPor || '')}: ${_patEsc(o.motivoRecusa || '')}</div>` : ''}
      <div class="pat-orc-acoes">
        ${o.arquivoPath ? `<button class="btn btn-outline btn-sm" onclick="verArquivoPedido('${_patEsc(o.arquivoPath)}')">📎 Ver arquivo</button>` : ''}
        ${etapa(o, 'coord', 'Coordenação', o.aprovCoordPor, o.aprovCoordEm)}
        ${etapa(o, 'gerente', 'Gerência', o.aprovGerentePor, o.aprovGerenteEm)}
        ${o.status === 'pendente' && (_patPodeAprovar('coord') || _patPodeAprovar('gerente')) ? `<button class="btn btn-outline btn-sm" style="color:var(--danger);" onclick="patRecusarOrcamento('${i.id}','${o.id}')">Recusar</button>` : ''}
        ${o.status === 'aprovado' && !o.concluidoEm && i.situacao !== 'baixado' ? `<button class="btn btn-outline btn-sm" onclick="patConcluirManutencao('${i.id}','${o.id}')">🛠️ Serviço concluído</button>` : ''}
      </div></div>`;
  }).join('');
}
function _patPainelOrcamentos() {
  const linhas = (_pat.pendentes || []).map(o => {
    const i = _pat.itens.find(x => x.id === o.itemId); if (!i) return '';
    const falta = [!o.aprovCoordEm && 'coordenação', !o.aprovGerenteEm && 'gerência'].filter(Boolean).join(' e ');
    return `<tr><td><b>${_patEsc(i.codigo)}</b> ${_patEsc(i.tipoNome)}</td><td>${_patEsc(o.fornecedor)}</td><td class="n">${_patBRL(o.valor)}</td><td>Falta ${falta}</td><td class="n"><button class="btn btn-outline btn-sm" onclick="patFicha('${i.id}')">👁 Ver</button></td></tr>`;
  }).join('');
  return linhas ? `<div class="frtp-card"><div class="frtp-title">💰 Orçamentos aguardando aprovação</div><div class="table-wrap"><table class="frtp-tab"><thead><tr><th>Item</th><th>Fornecedor</th><th class="n">Valor</th><th>Situação</th><th></th></tr></thead><tbody>${linhas}</tbody></table></div></div>` : '';
}
function patNovoOrcamento(id) {
  const i = _pat.itens.find(x => x.id === id); if (!i) return;
  const sups = typeof suppliersCache !== 'undefined' && Array.isArray(suppliersCache) ? suppliersCache : [];
  _patModal(`➕ Orçamento — ${_patEsc(i.codigo)} ${_patEsc(i.tipoNome)}`, `
    ${_patCampo('Fornecedor / técnico *', `<input class="form-input" id="pat-o-forn" list="pat-o-forns"><datalist id="pat-o-forns">${sups.map(f => `<option value="${_patEsc(f.nome)}">`).join('')}</datalist>`)}
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      <div style="flex:1;min-width:130px;">${_patCampo('Valor (R$) *', '<input class="form-input" id="pat-o-valor" inputmode="decimal" placeholder="0,00">')}</div>
      <div style="flex:1;min-width:150px;">${_patCampo('Data do orçamento', `<input type="date" class="form-input" id="pat-o-data" value="${_patHoje()}">`)}</div>
      <div style="flex:1;min-width:130px;">${_patCampo('Prazo do serviço', '<input class="form-input" id="pat-o-prazo" placeholder="Ex.: 5 dias">')}</div>
    </div>
    ${_patCampo('O que será feito', '<textarea class="form-input" id="pat-o-desc" rows="3" placeholder="Ex.: troca do motor e limpeza"></textarea>')}
    ${_patCampo('Arquivo do orçamento (foto ou PDF)', '<input type="file" accept="image/*,.pdf" class="form-input" id="pat-o-arq">')}`,
    `<button class="btn btn-outline" onclick="patFicha('${id}')">‹ Voltar ao item</button><button class="btn btn-primary" id="pat-ok" onclick="patSalvarOrcamento('${id}')">Salvar orçamento</button>`);
}
async function patSalvarOrcamento(id) {
  const fornecedor = _patVal('pat-o-forn'), valor = _patLerValor(_patVal('pat-o-valor'));
  if (!fornecedor) return showToast('⚠️ Informe o fornecedor.');
  if (!(valor >= 0)) return showToast('⚠️ Informe o valor, por exemplo 350,00.');
  const dados = { itemId: id, fornecedor, valor, data: _patVal('pat-o-data') || _patHoje(), prazo: _patVal('pat-o-prazo'), descricao: _patVal('pat-o-desc'), criadoPor: _patNome() };
  const arq = document.getElementById('pat-o-arq')?.files?.[0];
  _patOcupado(true, 'Salvando…');
  if (arq) {
    try { dados.arquivoPath = await _patEnviarArquivo(arq, 'orc_'); dados.arquivoNome = arq.name; }
    catch (e) { _patFalhaArquivo('O arquivo não subiu e o orçamento NÃO foi salvo.', e); return _patOcupado(false, 'Salvar orçamento'); }
  }
  try {
    await db.collection('patrimonio_orcamentos').add(dados);
    await _patMovimento(id, { tipo: 'orcamento', obs: `${fornecedor} · ${_patBRL(valor)}` });
    showToast('✅ Orçamento lançado. Aguardando aprovação.');
  } catch (e) { showToast('❌ Erro: ' + e.message); return _patOcupado(false, 'Salvar orçamento'); }
  await _patReabrir(id);
}
async function _patReabrir(id) { await _patRecarregar(); await patFicha(id); }
async function _patGravarOrcamento(orcId, dados) {
  await db.collection('patrimonio_orcamentos').doc(orcId).update(dados);
}
async function patAprovarOrcamento(itemId, orcId, etapa) {
  const o = (_pat.orcs || []).find(x => x.id === orcId); if (!o || !_patPodeAprovar(etapa)) return;
  const rotulo = etapa === 'coord' ? 'coordenação' : 'gerência';
  if (!confirm(`Aprovar pela ${rotulo} o orçamento de ${o.fornecedor}, ${_patBRL(o.valor)}?`)) return;
  const agora = new Date().toISOString();
  try {
    await _patGravarOrcamento(orcId, etapa === 'coord' ? { aprovCoordPor: _patNome(), aprovCoordEm: agora } : { aprovGerentePor: _patNome(), aprovGerenteEm: agora });
    await _patMovimento(itemId, { tipo: 'orcamento', obs: `Aprovado pela ${rotulo}: ${o.fornecedor} · ${_patBRL(o.valor)}` });
    showToast('✅ Aprovação registrada.');
  } catch (e) { showToast('❌ Não foi possível aprovar: ' + e.message); }
  await _patReabrir(itemId);
}
async function patRecusarOrcamento(itemId, orcId) {
  const o = (_pat.orcs || []).find(x => x.id === orcId); if (!o) return;
  const motivo = prompt(`Recusar o orçamento de ${o.fornecedor}, ${_patBRL(o.valor)}.\n\nMotivo:`);
  if (motivo == null) return;
  if (!motivo.trim()) return showToast('⚠️ Informe o motivo da recusa.');
  try {
    await _patGravarOrcamento(orcId, { recusadoPor: _patNome(), recusadoEm: new Date().toISOString(), motivoRecusa: motivo.trim() });
    await _patMovimento(itemId, { tipo: 'orcamento', obs: `Recusado: ${o.fornecedor} · ${_patBRL(o.valor)} · ${motivo.trim()}` });
    showToast('Orçamento recusado.');
  } catch (e) { showToast('❌ Erro: ' + e.message); }
  await _patReabrir(itemId);
}
async function patConcluirManutencao(itemId, orcId) {
  const o = (_pat.orcs || []).find(x => x.id === orcId); if (!o) return;
  if (!confirm(`O serviço de ${o.fornecedor} foi concluído?\n\nO item volta para "Bom estado".`)) return;
  try {
    await _patGravarOrcamento(orcId, { concluidoEm: _patHoje() });
    await _patAtualizar(itemId, { estado: 'bom' });
    await _patMovimento(itemId, { tipo: 'manutencao', obs: `${o.fornecedor} · ${_patBRL(o.valor)}` });
    showToast('✅ Manutenção concluída.');
  } catch (e) { showToast('❌ Erro: ' + e.message); }
  await _patReabrir(itemId);
}
async function patEnviarFoto(id, input) {
  const arq = input.files?.[0]; if (!arq) return;
  showToast('Enviando a foto…');
  try {
    await _patAtualizar(id, { fotoPath: await _patEnviarArquivo(arq) });
    showToast('✅ Foto salva.');
  } catch (e) { console.warn('patrimonio foto', e); return _patFalhaArquivo('A foto não foi salva.', e); }
  await _patReabrir(id);
}

// ── Locais (casas, escritório…) e seus setores ─────────────────────────
function _patTodosLocais() {
  return [...new Set([..._patCasas(), ..._pat.setores.map(x => x.local), ..._pat.itens.filter(i => i.situacao === 'destinado').map(i => i.local)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
function _patSetoresDoLocal(local) {
  return [...new Set([..._pat.setores.filter(x => x.local === local).map(x => x.nome), ..._pat.itens.filter(i => i.local === local).map(i => i.setor)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
const _patCampoSetor = (id, local, atual) => `<input class="form-input" id="${id}" list="${id}-lista" value="${_patEsc(atual)}" placeholder="Ex.: Cozinha"><datalist id="${id}-lista">${_patSetoresDoLocal(local).map(n => `<option value="${_patEsc(n)}">`).join('')}</datalist>`;
function patSetoresDe(local) {
  const l = document.getElementById('pat-d-setor-lista');
  if (l) l.innerHTML = _patSetoresDoLocal(local).map(n => `<option value="${_patEsc(n)}">`).join('');
}
const _patNoLocal = local => _pat.itens.filter(i => i.situacao === 'destinado' && i.local === local);
function _patConferencia(itens) {
  if (!itens.length) return '';
  const nunca = itens.filter(i => !i.conferidoEm).length;
  if (nunca) return `⚠️ ${nunca} ${nunca === 1 ? 'item nunca conferido' : 'itens nunca conferidos'}`;
  return `✅ Tudo conferido desde ${_patData(itens.map(i => String(i.conferidoEm)).sort()[0])}`;
}
function patIrLocal(local) { _pat.local = local; _pat.buscaLocal = ''; goPage('pat-locais'); }
function patAbrirLocal(local) { _pat.local = local; _pat.buscaLocal = ''; _patLocais(); window.scrollTo(0, 0); }
function _patLocais() {
  const cont = document.getElementById('pat-locais-conteudo'); if (!cont) return;
  const aviso = _pat.semSetores ? `<div class="pat-aviso">Setores e conferência ainda não estão disponíveis. Falta rodar o SQL 065 no Supabase.</div>` : '';
  if (_pat.local) return _patDetalheLocal(cont, aviso);
  cont.innerHTML = `${aviso}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
      <input class="form-input" id="pat-busca-local" placeholder="🔍 Procurar um local…" value="${_patEsc(_pat.buscaLocal)}" oninput="patBuscaLocal(this.value)" style="width:auto;min-width:240px;font-size:13px;">
      ${_pat.semSetores ? '' : '<button class="btn btn-outline btn-sm" onclick="patNovoLocal()">➕ Novo local</button>'}
    </div>
    <div class="pat-locais" id="pat-cartoes"></div>`;
  _patCartoes();
}
function patBuscaLocal(v) { _pat.buscaLocal = v; _patCartoes(); }
function _patCartoes() {
  const box = document.getElementById('pat-cartoes'); if (!box) return;
  const q = _pat.buscaLocal.trim().toLowerCase();
  const lista = _patTodosLocais().filter(l => !q || l.toLowerCase().includes(q))
    .map(l => ({ l, itens: _patNoLocal(l) })).sort((a, b) => (b.itens.length > 0) - (a.itens.length > 0));
  box.innerHTML = lista.length ? lista.map(({ l, itens }) => {
    const rep = itens.filter(i => i.estado === 'reparo').length, sem = itens.filter(i => i.estado === 'sem_conserto').length;
    return `<button class="pat-local${itens.length ? '' : ' vazio'}" data-local="${_patEsc(l)}" onclick="patAbrirLocal(this.dataset.local)">
      <span class="nome">${_patEsc(l)}</span>
      <span class="qtd">${itens.length} ${itens.length === 1 ? 'item' : 'itens'}</span>
      ${rep ? `<span class="marca warn">🔧 ${rep} para reparo</span>` : ''}${sem ? `<span class="marca danger">⛔ ${sem} sem conserto</span>` : ''}
      <span class="conf">${_patConferencia(itens)}</span></button>`;
  }).join('') : '<div class="frtp-vazio">Nenhum local encontrado.</div>';
}
function _patDetalheLocal(cont, aviso) {
  const local = _pat.local, itens = _patNoLocal(local), grupos = {};
  _patSetoresDoLocal(local).forEach(n => { grupos[n] = []; });
  itens.forEach(i => { const k = i.setor || ''; (grupos[k] = grupos[k] || []).push(i); });
  const nomes = Object.keys(grupos).sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'pt-BR'));
  const hoje = _patHoje();
  const item = i => `<div class="pat-item ${i.estado}">
    <div class="info"><b>${_patEsc(i.codigo)}</b> ${_patEsc(i.tipoNome)}${i.descricao ? ' — ' + _patEsc(i.descricao) : ''}
      <div class="sub">${_patEstadoHtml(i.estado)} · ${i.conferidoEm ? 'visto em ' + _patData(i.conferidoEm) : 'nunca conferido'}</div></div>
    <div class="acoes">
      ${_pat.semSetores ? '' : String(i.conferidoEm || '').slice(0, 10) === hoje ? '<span class="pat-etapa ok">✅ Conferido hoje</span>' : `<button class="btn btn-primary btn-sm" onclick="patConferir('${i.id}')">✔ Está aqui</button>`}
      <button class="btn btn-outline btn-sm" onclick="patFicha('${i.id}')">👁 Ver</button>
      <button class="btn btn-outline btn-sm" onclick="patDestinar(['${i.id}'])">🔁 Mudar de lugar</button>
      <button class="btn btn-outline btn-sm" onclick="patDevolver('${i.id}')">↩ Trazer ao estoque</button>
    </div></div>`;
  cont.innerHTML = `${aviso}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      <button class="btn btn-outline btn-sm" onclick="patAbrirLocal('')">‹ Todos os locais</button>
      <button class="btn btn-primary btn-sm" onclick="patNovaNoLocal()">➕ Cadastrar item que já está aqui</button>
      ${_pat.semSetores ? '' : '<button class="btn btn-outline btn-sm" onclick="patNovoSetor()">➕ Novo setor</button>'}
      ${itens.length ? '<button class="btn btn-outline btn-sm" onclick="patImprimirLocal()">🖨️ Imprimir lista</button>' : ''}
    </div>
    <div class="pat-local-titulo"><h2>${_patEsc(local)}</h2><span>${itens.length} ${itens.length === 1 ? 'item' : 'itens'} · ${_patConferencia(itens) || 'nada cadastrado aqui'}</span></div>
    ${nomes.length ? nomes.map(n => `<div class="frtp-card"><div class="frtp-title">${_patEsc(n || 'Sem setor definido')} <small>${grupos[n].length} ${grupos[n].length === 1 ? 'item' : 'itens'}</small></div>${grupos[n].length ? grupos[n].map(item).join('') : '<div class="frtp-vazio">Nenhum item neste setor.</div>'}</div>`).join('')
      : '<div class="frtp-card"><div class="frtp-vazio">Ainda não há nada cadastrado neste local. Use “Cadastrar item que já está aqui” ou envie um item pelo Estoque.</div></div>'}`;
}
const patNovaNoLocal = () => patNovaDoacao(_pat.local);
async function patConferir(id) {
  try {
    await _patAtualizar(id, { conferidoEm: _patHoje(), conferidoPor: _patNome() });
    const i = _pat.itens.find(x => x.id === id); if (i) i.conferidoEm = _patHoje();
    _patLocais();
  } catch (e) { showToast('❌ Não foi possível conferir: ' + e.message); }
}
async function _patSalvarSetor(local, nome, ok) {
  try { await db.collection('patrimonio_setores').add({ local, nome }); showToast(ok); }
  catch (e) { showToast(/duplic|unique/i.test(e.message || '') ? '⚠️ Já existe.' : '❌ Erro: ' + e.message); }
  await _patRecarregar();
}
async function patNovoSetor() {
  const nome = (prompt(`Nome do setor em ${_pat.local} (ex.: Cozinha, Recepção):`) || '').trim();
  if (!nome) return;
  if (_patSetoresDoLocal(_pat.local).some(n => n.toLowerCase() === nome.toLowerCase())) return showToast('⚠️ Esse setor já existe.');
  await _patSalvarSetor(_pat.local, nome, '✅ Setor criado.');
}
async function patNovoLocal() {
  const nome = (prompt('Nome do novo local (ex.: Escritório - Céu):') || '').trim();
  if (!nome) return;
  if (_patTodosLocais().some(n => n.toLowerCase() === nome.toLowerCase())) return showToast('⚠️ Esse local já está na lista.');
  _pat.local = nome;
  await _patSalvarSetor(nome, '', '✅ Local criado.');
}
function patImprimirLocal() {
  const local = _pat.local, itens = _patNoLocal(local).sort((a, b) => String(a.setor || '').localeCompare(String(b.setor || ''), 'pt-BR') || String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true }));
  const w = window.open('', '_blank');
  if (!w) return showToast('⚠️ O navegador bloqueou a janela de impressão.');
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${_patEsc(local)}</title><style>body{font-family:sans-serif;font-size:13px;margin:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:6px 8px;text-align:left}</style>
    <h2>${_patEsc(local)}</h2><p>${itens.length} ${itens.length === 1 ? 'item' : 'itens'} · lista gerada em ${_patData(_patHoje())}</p>
    <table><tr><th>Visto</th><th>Código</th><th>Item</th><th>Setor</th><th>Estado</th><th>Observação</th></tr>
    ${itens.map(i => `<tr><td>&#9744;</td><td>${_patEsc(i.codigo)}</td><td>${_patEsc(i.tipoNome)}${i.descricao ? ' — ' + _patEsc(i.descricao) : ''}</td><td>${_patEsc(i.setor || '—')}</td><td>${_patEsc(_PAT_ESTADO[i.estado]?.[0] || '')}</td><td></td></tr>`).join('')}</table>
    <p style="margin-top:28px">Conferido por: ______________________________ &nbsp; Data: ____/____/______</p>`);
  w.document.close(); w.focus(); w.print();
}

// ── Tipos de item ──────────────────────────────────────────────────────
function _patTipos() {
  const qtd = {}; _pat.itens.forEach(i => { qtd[i.tipoId] = (qtd[i.tipoId] || 0) + 1; });
  const cats = [...new Set(_pat.tipos.map(t => t.categoria).filter(Boolean))].sort();
  document.getElementById('pat-tipos-conteudo').innerHTML = `
    <div class="frtp-card"><div class="frtp-title">Cadastrar novo tipo</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
        <div style="flex:2;min-width:180px;">${_patCampo('Nome *', '<input class="form-input" id="pat-t-nome" placeholder="Ex.: Máquina de costura">')}</div>
        <div style="flex:1;min-width:120px;">${_patCampo('Sigla do código', '<input class="form-input" id="pat-t-pref" maxlength="4" placeholder="automática">')}</div>
        <div style="flex:2;min-width:180px;">${_patCampo('Categoria', `<input class="form-input" id="pat-t-cat" list="pat-t-cats" placeholder="Ex.: Eletrodomésticos"><datalist id="pat-t-cats">${cats.map(c => `<option value="${_patEsc(c)}">`).join('')}</datalist>`)}</div>
        <button class="btn btn-primary btn-sm" id="pat-ok" style="margin-bottom:14px;" onclick="patSalvarTipo()">Cadastrar</button>
      </div></div>
    <div class="frtp-card"><div class="table-wrap"><table class="frtp-tab"><thead><tr><th>Tipo</th><th>Sigla</th><th>Categoria</th><th class="n">Itens</th><th></th></tr></thead>
      <tbody>${_pat.tipos.map(t => `<tr><td>${_patEsc(t.nome)}</td><td>${_patEsc(t.prefixo)}</td><td>${_patEsc(t.categoria || '—')}</td><td class="n">${qtd[t.id] || 0}</td><td class="n"><button class="btn btn-outline btn-sm" onclick="patEditarTipo('${t.id}')">✏️ Editar</button></td></tr>`).join('')}</tbody></table></div></div>`;
}
const _patLimpaSigla = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4);
function patEditarTipo(id) {
  const t = _pat.tipos.find(x => x.id === id); if (!t) return;
  const emUso = _pat.itens.filter(i => i.tipoId === id).length;
  const cats = [...new Set(_pat.tipos.map(x => x.categoria).filter(Boolean))].sort();
  _patModal(`✏️ Editar tipo — ${_patEsc(t.nome)}`, `
    ${_patCampo('Nome *', `<input class="form-input" id="pat-e-nome" value="${_patEsc(t.nome)}">`)}
    ${_patCampo('Categoria', `<input class="form-input" id="pat-e-cat" list="pat-e-cats" value="${_patEsc(t.categoria || '')}" placeholder="Ex.: Eletrodomésticos"><datalist id="pat-e-cats">${cats.map(c => `<option value="${_patEsc(c)}">`).join('')}</datalist>`)}
    ${_patCampo('Sigla do código', `<input class="form-input" id="pat-e-pref" maxlength="4" value="${_patEsc(t.prefixo)}"${emUso ? ' disabled' : ''}>`)}
    ${emUso ? `<div style="font-size:12px;color:var(--text-muted);">A sigla não pode mudar porque já há ${emUso} ${emUso === 1 ? 'item cadastrado' : 'itens cadastrados'} com esse código.</div>` : ''}`,
    `<button class="btn btn-primary" id="pat-ok" onclick="patSalvarEdicaoTipo('${id}')">Salvar</button>`, 480);
}
async function patSalvarEdicaoTipo(id) {
  const t = _pat.tipos.find(x => x.id === id); if (!t) return;
  const nome = _patVal('pat-e-nome'), categoria = _patVal('pat-e-cat');
  const emUso = _pat.itens.filter(i => i.tipoId === id);
  const prefixo = emUso.length ? t.prefixo : _patLimpaSigla(_patVal('pat-e-pref'));
  if (!nome) return showToast('⚠️ Informe o nome do tipo.');
  if (!prefixo) return showToast('⚠️ Informe a sigla (somente letras).');
  if (_pat.tipos.some(x => x.id !== id && x.nome.toLowerCase() === nome.toLowerCase())) return showToast('⚠️ Já existe outro tipo com esse nome.');
  if (_pat.tipos.some(x => x.id !== id && x.prefixo === prefixo)) return showToast('⚠️ Essa sigla já é usada por outro tipo.');
  _patOcupado(true, 'Salvando…');
  try {
    await db.collection('patrimonio_tipos').doc(id).update({ nome, categoria, prefixo });
    // Os itens guardam o nome do tipo: acompanha a mudança. Também acerta itens que ficaram com o nome antigo.
    for (const i of emUso.filter(x => x.tipoNome !== nome)) await _patAtualizar(i.id, { tipoNome: nome });
    if (_pat.f.tipo === t.nome) _pat.f.tipo = nome;
    closeModal('modal-pat'); showToast('✅ Tipo atualizado.');
  } catch (e) { console.error('patSalvarEdicaoTipo', e); showToast('❌ Erro: ' + e.message); _patOcupado(false, 'Salvar'); }
  await _patRecarregar();
}

async function patSalvarTipo() {
  const nome = _patVal('pat-t-nome');
  if (!nome) return showToast('⚠️ Informe o nome do tipo.');
  if (_pat.tipos.some(t => t.nome.toLowerCase() === nome.toLowerCase())) return showToast('⚠️ Esse tipo já existe.');
  const limpa = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z]/g, '').toUpperCase();
  const digitada = limpa(_patVal('pat-t-pref')).slice(0, 4);
  const usados = new Set(_pat.tipos.map(t => t.prefixo));
  if (digitada && usados.has(digitada)) return showToast('⚠️ Essa sigla já é usada por outro tipo.');
  let prefixo = digitada || (limpa(nome).slice(0, 3) || 'ITM');
  for (let n = 0; !digitada && usados.has(prefixo); n++) prefixo = (limpa(nome).slice(0, 3) || 'ITM') + String.fromCharCode(65 + (n % 26)).repeat(1 + Math.floor(n / 26));
  try {
    await db.collection('patrimonio_tipos').add({ nome, prefixo, categoria: _patVal('pat-t-cat') });
    showToast(`✅ Tipo cadastrado (códigos ${prefixo}-0001…).`);
  } catch (e) { showToast('❌ Erro: ' + e.message); }
  await _patRecarregar();
}

Object.assign(window, { patCarregarPagina, patFiltro, patSelecionar, patNovaDoacao, patSalvarDoacao, patDestinar, patDestinarSelecionados, patConfirmarDestino, patDevolver, patFicha, patSalvarEstado, patBaixar, patExportar, patSalvarTipo, patNovoOrcamento, patSalvarOrcamento, patAprovarOrcamento, patRecusarOrcamento, patConcluirManutencao, patEnviarFoto, patAba, patSetoresDe, patIrLocal, patAbrirLocal, patBuscaLocal, patNovaNoLocal, patConferir, patNovoSetor, patNovoLocal, patImprimirLocal, patEditarTipo, patSalvarEdicaoTipo });
_patMontarPaginas();
