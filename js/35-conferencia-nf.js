// Financeiro → Conferência NF × Orçado
// Compara, pedido a pedido (e fornecedor a fornecedor nos pedidos divididos), o valor orçado/aprovado com o
// valor da nota fiscal anexada, mesmo depois de o pagamento já ter sido solicitado. Dá para filtrar só as
// divergências e exportar a lista para mandar ao financeiro.
let _confLista = [], _confFiltrada = [], _confPage = 1;
const _confBRL = n => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const _confDif = n => (n > 0.005 ? '+' : n < -0.005 ? '−' : '') + _confBRL(Math.abs(n));
const _confEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const _confVal = id => (document.getElementById(id) || {}).value || '';

let _confQuots = {};   // { orderId: [cotações aprovadas] } só dos pedidos com mais de uma NF
const _confNorm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
async function _confCarregarCotacoes() {
  _confQuots = {};
  const ids = (typeof finNFsData !== 'undefined' ? finNFsData : []).filter(o => o.status !== 'cancelado' && Array.isArray(o.nfExtras) && o.nfExtras.length).map(o => o.id);
  for (let i = 0; i < ids.length; i += 10) {
    try {
      const sn = await db.collection('quotations').where('orderId', 'in', ids.slice(i, i + 10)).get();
      sn.docs.forEach(d => { const q = { id: d.id, ...d.data() }; if (q.status === 'aprovado') (_confQuots[q.orderId] = _confQuots[q.orderId] || []).push({ id: q.id, fornecedorId: q.fornecedorId || '', fornecedorNome: q.fornecedorNome || '', valor: parseFloat(q.valor) || 0, itens: Array.isArray(q.itens) ? q.itens : [] }); });
    } catch (e) { console.warn('confNF cotações', e); }
  }
}

function _confMontarLinhas() {
  const out = [];
  (typeof finNFsData !== 'undefined' ? finNFsData : []).forEach(o => {
    if (o.status === 'cancelado') return;
    const dv = o.divisaoFornecedores;
    const dividido = !!(dv && dv.etapa === 'final' && Array.isArray(dv.partes) && dv.partes.length > 1);
    const data = o.createdAt && o.createdAt.toDate ? o.createdAt.toDate() : null;
    const add = (ref, forn, orcado, an) => {
      const nf = parseFloat(an.nfValor) || 0;
      if (nf <= 0) return;                      // sem valor de NF lançado: nada a comparar
      orcado = parseFloat(orcado) || 0;
      const dif = Math.round((nf - orcado) * 100) / 100;
      const sit = orcado <= 0 ? 'sem_orcado' : Math.abs(dif) < 0.01 ? 'ok' : dif > 0 ? 'maior' : 'menor';
      out.push({ id: o.id, ref, house: o.house || '', forn: forn || '', data, orcado, nf, dif: sit === 'sem_orcado' ? 0 : dif, sit,
        nfNumero: an.nfNumero || '', nfUrl: an.nfFileURL || '', extra: !!an.multi });
    };
    const code = o.code || o.id, soma = ex => (Array.isArray(ex) ? ex : []).reduce((t, e) => t + (parseFloat(e.valor) || 0), 0);
    const r2 = n => Math.round(n * 100) / 100;
    // Cada NF (principal e complementares, de qualquer parte) é comparada com o orçado DO PRÓPRIO FORNECEDOR dela.
    // Várias NFs do mesmo fornecedor somam. Nunca se compara a nota de um fornecedor com o orçado de outro.
    const nfs = [], orcPorForn = [];
    const addOrc = (fId, fNome, valor) => { const k = fId || _confNorm(fNome); const g = orcPorForn.find(x => x.k === k); if (g) g.valor += valor; else orcPorForn.push({ k, fId, fNome, valor }); };
    if (dividido) {
      dv.partes.forEach((p, i) => {
        const an = p.anexos || (i === 0 ? o : {});
        const ref = p.pedidoRef || (i === 0 ? code : code + '-F' + (i + 1));
        addOrc(p.fornecedorId || '', p.fornecedorNome || '', parseFloat(p.valor) || 0);
        const ex = Array.isArray(an.nfExtras) ? an.nfExtras : [];
        nfs.push({ ref, fId: p.fornecedorId || '', fNome: p.fornecedorNome || '', valor: r2((parseFloat(an.nfValor) || 0) - soma(ex)), numero: an.nfNumero || '', url: an.nfFileURL || '' });
        ex.forEach((e, j) => nfs.push({ ref: ref + '-NF' + (j + 2), fId: e.fornecedorId || p.fornecedorId || '', fNome: e.fornecedorNome || p.fornecedorNome || '',
          valor: parseFloat(e.valor) || 0, numero: e.numero || '', url: e.fileUrl || '' }));
      });
    } else {
      const ex = Array.isArray(o.nfExtras) ? o.nfExtras : [];
      const fId0 = o.fornecedorId || '', fNome0 = o.fornecedorNome || o.cotacaoFornecedor || '';
      if (!ex.length) { add(code, fNome0, o.cotacaoValor, o); return; }
      // Orçado = só o que foi aprovado de cada fornecedor, não o total cotado dele. Se o pedido guarda a escolha
      // por produto (divisaoFornecedores.porItem), soma só os produtos escolhidos para aquela cotação.
      const porItem = dv && dv.porItem && typeof dv.porItem === 'object' ? dv.porItem : null;
      (_confQuots[o.id] || []).forEach(c => {
        let v = c.valor;
        if (porItem) {
          v = r2(Object.entries(porItem).reduce((t, [key, qid]) => {
            if (qid !== c.id) return t;
            const it = c.itens.find(i => i.catKey + '|' + i.prodId === key);
            return t + (it ? (parseFloat(it.valorUnit) || 0) * (Number(it.qty) || 0) : 0);
          }, 0));
        }
        addOrc(c.fornecedorId, c.fornecedorNome, v);
      });
      nfs.push({ ref: code, fId: fId0, fNome: fNome0, valor: r2((parseFloat(o.nfValor) || 0) - soma(ex)), numero: o.nfNumero || '', url: o.nfFileURL || '' });
      ex.forEach((e, i) => nfs.push({ ref: code + '-NF' + (i + 2), fId: e.fornecedorId || fId0, fNome: e.fornecedorNome || fNome0, valor: parseFloat(e.valor) || 0, numero: e.numero || '', url: e.fileUrl || '' }));
    }
    const grupos = [];
    nfs.forEach(n => {
      const k = n.fId || _confNorm(n.fNome);
      const g = grupos.find(x => x.k === k);
      if (g) { g.valor += n.valor; g.numero += (n.numero ? ' + ' + n.numero : ''); if (!g.url) g.url = n.url; } else grupos.push(Object.assign({ k }, n));
    });
    grupos.forEach(g => {
      const q = orcPorForn.find(c => (g.fId && c.fId === g.fId) || (_confNorm(c.fNome) && _confNorm(c.fNome) === _confNorm(g.fNome)));
      add(g.ref, g.fNome, q ? q.valor : 0, { nfValor: r2(g.valor), nfNumero: g.numero, nfFileURL: g.url, multi: true });
    });
  });
  return out;
}

async function confNFAbrir() {
  const tb = document.getElementById('conf-tbody');
  if (tb) tb.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--text-muted);">Carregando…</td></tr>';
  try { if (typeof finCarregarNFs === 'function') await finCarregarNFs(); } catch (e) { console.warn('confNF', e); }
  await _confCarregarCotacoes();
  _confLista = _confMontarLinhas();
  const casas = [...new Set(_confLista.map(l => l.house).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const sel = document.getElementById('conf-casa');
  if (sel) { const atual = sel.value; sel.innerHTML = '<option value="">Todas</option>' + casas.map(c => `<option value="${_confEsc(c)}"${c === atual ? ' selected' : ''}>${_confEsc(c)}</option>`).join(''); }
  confNFFiltrar();
}

function confNFFiltrar() {
  const busca = _confVal('conf-busca').toLowerCase().trim(), casa = _confVal('conf-casa'), sit = _confVal('conf-sit') || 'diverg';
  const de = _confVal('conf-de') ? new Date(_confVal('conf-de') + 'T00:00:00') : null;
  const ate = _confVal('conf-ate') ? new Date(_confVal('conf-ate') + 'T23:59:59') : null;
  _confFiltrada = _confLista.filter(l => {
    if (busca && !(String(l.ref).toLowerCase().includes(busca) || l.forn.toLowerCase().includes(busca) || l.house.toLowerCase().includes(busca) || String(l.nfNumero).toLowerCase().includes(busca))) return false;
    if (casa && l.house !== casa) return false;
    if (de && (!l.data || l.data < de)) return false;
    if (ate && (!l.data || l.data > ate)) return false;
    if (sit === 'diverg' && !(l.sit === 'maior' || l.sit === 'menor' || (l.sit === 'sem_orcado' && l.extra))) return false;
    if (sit === 'maior' && l.sit !== 'maior') return false;
    if (sit === 'menor' && l.sit !== 'menor') return false;
    if (sit === 'ok' && l.sit !== 'ok') return false;
    return true;
  }).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif) || String(a.ref).localeCompare(String(b.ref)));
  _confPage = 1;
  confNFRenderizar();
}

function confNFRenderizar() {
  const tb = document.getElementById('conf-tbody'); if (!tb) return;
  const dados = _confFiltrada;
  const nDiv = _confLista.filter(l => l.sit === 'maior' || l.sit === 'menor' || (l.sit === 'sem_orcado' && l.extra)).length;
  const somaDif = dados.reduce((s, l) => s + l.dif, 0), somaOrc = dados.reduce((s, l) => s + l.orcado, 0), somaNF = dados.reduce((s, l) => s + l.nf, 0);
  const res = document.getElementById('conf-resumo');
  if (res) res.innerHTML = `<b>${dados.length}</b> linha(s) exibida(s) · ${nDiv} divergência(s) no total de ${_confLista.length} NF(s) conferida(s)<br>` +
    `Orçado ${_confBRL(somaOrc)} · NF ${_confBRL(somaNF)} · <b style="color:${somaDif > 0.005 ? 'var(--danger,#dc2626)' : somaDif < -0.005 ? 'var(--warn,#d97706)' : 'var(--ok)'};">Diferença ${_confDif(somaDif)}</b>`;
  if (!dados.length) { tb.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:28px;color:var(--text-muted);">Nenhum pedido encontrado com esses filtros.</td></tr>'; return; }
  const pag = typeof paginar === 'function' ? paginar(dados, _confPage) : { itens: dados };
  const badge = l => l.sit === 'maior' ? '<span class="badge badge-danger">NF maior</span>'
    : l.sit === 'menor' ? '<span class="badge badge-warn">NF menor</span>'
    : l.sit === 'ok' ? '<span class="badge badge-ok">✓ Confere</span>'
    : '<span class="badge badge-gray">Sem valor orçado</span>';
  tb.innerHTML = pag.itens.map(l => {
    const cor = l.sit === 'maior' ? 'var(--danger,#dc2626)' : l.sit === 'menor' ? 'var(--warn,#d97706)' : 'var(--text-muted)';
    return `<tr>
      <td><span style="font-size:12px;font-weight:700;color:var(--lumen);">${_confEsc(l.ref)}</span><br><span style="font-size:11px;color:var(--text-muted);">${l.data ? l.data.toLocaleDateString('pt-BR') : '—'}</span></td>
      <td style="font-size:12px;">${_confEsc(l.house) || '—'}</td>
      <td style="font-size:12px;">${_confEsc(l.forn) || '—'}</td>
      <td class="td-r">${l.orcado > 0 ? _confBRL(l.orcado) : '—'}</td>
      <td class="td-r">${_confBRL(l.nf)}</td>
      <td class="td-r" style="font-weight:700;color:${cor};">${l.sit === 'sem_orcado' ? '—' : _confDif(l.dif)}</td>
      <td style="text-align:center;">${badge(l)}</td>
      <td style="font-size:11px;">${l.nfUrl ? `<a href="${_confEsc(l.nfUrl)}" target="_blank" style="color:var(--ok);font-weight:700;text-decoration:none;">📄 ${_confEsc(l.nfNumero) || 'Ver NF'}</a>` : (_confEsc(l.nfNumero) || '—')}</td>
      <td style="text-align:center;"><button class="btn btn-outline btn-sm" onclick="confVerPedido('${_confEsc(l.id)}')">Ver Pedido</button></td>
    </tr>`;
  }).join('') + (typeof paginacaoHTML === 'function' && pag.itens ? `<tr><td colspan="9" style="padding:0;">${paginacaoHTML(pag, 'confNFGoToPage')}</td></tr>` : '');
}
function confNFGoToPage(p) { _confPage = p; confNFRenderizar(); }

function _confTextoDif(l) {
  if (l.sit === 'maior') return `NF ${_confBRL(l.dif)} acima do orçado`;
  if (l.sit === 'menor') return `NF ${_confBRL(-l.dif)} abaixo do orçado`;
  return l.sit === 'ok' ? 'Confere' : 'Sem valor orçado';
}

function confNFExportar() {
  if (!_confFiltrada.length) { showToast('Nada para exportar com esses filtros.'); return; }
  const rows = [['Pedido', 'Casa', 'Fornecedor', 'Data do pedido', 'Valor orçado (R$)', 'Valor da NF (R$)', 'Diferença (R$)', 'Situação', 'Nº NF', 'Link da NF']];
  _confFiltrada.forEach(l => rows.push([l.ref, l.house, l.forn, l.data ? l.data.toLocaleDateString('pt-BR') : '', l.orcado, l.nf, l.sit === 'sem_orcado' ? '' : l.dif, _confTextoDif(l), l.nfNumero, l.nfUrl]));
  rows.push([]);
  rows.push(['TOTAL', '', '', '', _confFiltrada.reduce((s, l) => s + l.orcado, 0), _confFiltrada.reduce((s, l) => s + l.nf, 0), _confFiltrada.reduce((s, l) => s + l.dif, 0)]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 26 }, { wch: 24 }, { wch: 28 }, { wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 26 }, { wch: 14 }, { wch: 40 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Conferência NF');
  XLSX.writeFile(wb, 'conferencia_nf_x_orcado_' + new Date().toISOString().slice(0, 10) + '.xlsx');
}

async function confNFCopiar() {
  const dif = _confFiltrada.filter(l => l.sit === 'maior' || l.sit === 'menor');
  if (!dif.length) { showToast('Não há divergências nos filtros atuais.'); return; }
  const txt = 'Divergências NF × orçado:\n' + dif.map(l => `• ${l.ref} — ${l.forn || 'fornecedor?'} (${l.house}): orçado ${_confBRL(l.orcado)}, NF ${_confBRL(l.nf)} → ${_confTextoDif(l)}`).join('\n') +
    `\n\nDiferença total: ${_confBRL(dif.reduce((s, l) => s + l.dif, 0))}`;
  try { await navigator.clipboard.writeText(txt); showToast('📋 Resumo copiado — é só colar na mensagem.'); }
  catch (e) { window.prompt('Copie o resumo (Ctrl+C):', txt); }
}

window.confNFAbrir = confNFAbrir; window.confNFFiltrar = confNFFiltrar; window.confNFGoToPage = confNFGoToPage;
window.confNFExportar = confNFExportar; window.confNFCopiar = confNFCopiar;

// "Ver Pedido" abre o detalhe POR CIMA da Conferência (sem trocar de página) e mostra um botão "← Voltar à Conferência".
const _confShowOrig = typeof showOrderDetail === 'function' ? showOrderDetail : null;
function _confBtnVoltar(mostrar) {
  let b = document.getElementById('conf-voltar-btn');
  if (!b) {
    const head = document.querySelector('#modal-order-detail .modal-header'); if (!head) return;
    b = document.createElement('button'); b.id = 'conf-voltar-btn'; b.className = 'btn btn-outline btn-sm'; b.textContent = '← Voltar à Conferência';
    b.style.marginRight = '10px'; b.onclick = confVoltar; head.insertBefore(b, head.firstChild);
  }
  b.style.display = mostrar ? '' : 'none';
}
async function confVerPedido(id) {
  if (!_confShowOrig) return;
  _confBtnVoltar(true);
  await _confShowOrig(id);
}
function confVoltar() {
  closeModal('modal-order-detail'); _confBtnVoltar(false);
  if (typeof confNFAbrir === 'function') confNFAbrir();   // recarrega, caso a NF tenha sido alterada lá dentro
}
if (_confShowOrig) window.showOrderDetail = function (id) { _confBtnVoltar(false); return _confShowOrig(id); };
window.confVerPedido = confVerPedido; window.confVoltar = confVoltar;
