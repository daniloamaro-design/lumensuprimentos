// Financeiro → Pagamentos → "Recalcular vencimentos pelo prazo atual".
// O vencimento de cada lançamento é gravado na hora em que o pedido é liberado / a NF é lançada, com o prazo que o
// fornecedor tinha naquele momento. Se o prazo do cadastro mudou depois (ex.: de 30 para 7 dias), os lançamentos
// antigos continuam com a data velha. Esta tela mostra a diferença e, com confirmação, corrige: data do pedido
// (a do código OB-…-AAAAMMDD-…) + prazo atual do cadastro. Só lançamentos em aberto. Faz backup antes de gravar.
let _rvLista = [];
const _rvBRL = n => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const _rvEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const _rvSerial = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 86400000) + 25569;
const _rvIso = serial => new Date(Math.round((serial - 25569) * 86400000)).toISOString().slice(0, 10);
const _rvBR = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || '—'); };

function _rvGarantirModal() {
  if (document.getElementById('modal-rv')) return;
  const div = document.createElement('div');
  div.className = 'modal-overlay hidden';
  div.id = 'modal-rv';
  div.innerHTML = `<div class="modal modal-wide" style="max-width:1100px;width:96vw;">
    <div class="modal-header"><div class="modal-title">🔁 Recalcular vencimentos pelo prazo atual do fornecedor</div><button class="modal-close" onclick="closeModal('modal-rv')">×</button></div>
    <div class="modal-body">
      <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:10px;">Novo vencimento = <b>dia do pedido + prazo atual do cadastro do fornecedor</b>. Só lançamentos em aberto, de pedidos com data no código. Quem está sem prazo no cadastro não aparece aqui. Desmarque o que não quiser alterar.</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:10px;">
        <div><label class="form-label">Fornecedor</label><select class="form-select" id="rv-forn" onchange="rvRenderizar()"><option value="">Todos</option></select></div>
        <label style="font-size:12px;display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="rv-todos" checked onchange="rvMarcarTodos(this.checked)"> Marcar todos os exibidos</label>
        <span id="rv-resumo" style="font-size:12.5px;"></span>
      </div>
      <div class="table-wrap" style="max-height:52vh;overflow:auto;"><table class="fin-table">
        <thead><tr><th style="width:30px;"></th><th>Fornecedor</th><th>Pedido</th><th>Casa</th><th>Prazo</th><th>Vencimento gravado</th><th>Novo vencimento</th><th style="text-align:right;">Diferença</th><th style="text-align:right;">Valor</th></tr></thead>
        <tbody id="rv-tbody"></tbody>
      </table></div>
    </div>
    <div class="modal-footer" style="display:flex;gap:8px;justify-content:flex-end;">
      <button class="btn btn-outline" onclick="closeModal('modal-rv')">Fechar</button>
      <button class="btn btn-primary" id="rv-ok" onclick="rvAplicar()">Gravar novos vencimentos</button>
    </div>
  </div>`;
  document.body.appendChild(div);
}

function _rvPrazoDias(d) {
  const sups = (typeof suppliersCache !== 'undefined' && Array.isArray(suppliersCache)) ? suppliersCache : [];
  let f = d.fornecedorId ? sups.find(x => x.id === d.fornecedorId) : null;
  if (!f && typeof _finNomeResolvido === 'function') { const n = _finNomeResolvido(d.fornecedor); f = sups.find(x => _finNomeResolvido(x.nome) === n); }
  if (!f || f.prazo == null || f.prazo === '') return null;
  return f.prazo === 'a_vista' ? 0 : (parseInt(f.prazo) || 0);
}

async function rvAbrir() {
  const papel = (typeof currentUserData !== 'undefined' && currentUserData && currentUserData.role) || '';
  if (!['admin', 'coordenador', 'diretor', 'gerente'].includes(papel)) { showToast('Só gestão pode recalcular vencimentos.'); return; }
  _rvGarantirModal();
  if (typeof _caGarantirFornecedores === 'function') await _caGarantirFornecedores();
  _rvLista = [];
  (typeof finDados !== 'undefined' ? finDados : []).forEach(d => {
    if (FIN_PAGO(d.pago)) return;
    const mp = /-(20\d{2})(\d{2})(\d{2})-\d+/.exec(String(d.pedidoRef || ''));
    if (!mp || +mp[2] < 1 || +mp[2] > 12 || +mp[3] < 1 || +mp[3] > 31) return;
    const dias = _rvPrazoDias(d); if (dias == null) return;
    const novoSerial = _rvSerial(+mp[1], +mp[2], +mp[3]) + dias, novoIso = _rvIso(novoSerial);
    const atualIso = (/^\d{4}-\d{2}-\d{2}/.test(d._vencOrig || '') ? d._vencOrig.slice(0, 10) : '');
    if (atualIso === novoIso) return;
    const difDias = atualIso ? Math.round((new Date(novoIso) - new Date(atualIso)) / 86400000) : null;
    _rvLista.push({ id: d.id, forn: d.fornecedor || '', ref: d.pedidoRef || '', casa: d.destinatario || '', dias, atualIso, atualTxt: d._vencOrig || '', novoIso, novoSerial, difDias, valor: parseFloat(d.valor) || 0, sel: true, serOrig: d._vencSerOrig });
  });
  _rvLista.sort((a, b) => a.forn.localeCompare(b.forn, 'pt-BR') || a.ref.localeCompare(b.ref));
  const sel = document.getElementById('rv-forn');
  sel.innerHTML = '<option value="">Todos</option>' + [...new Set(_rvLista.map(l => l.forn))].map(f => `<option value="${_rvEsc(f)}">${_rvEsc(f)}</option>`).join('');
  document.getElementById('rv-todos').checked = true;
  rvRenderizar();
  openModal('modal-rv');
}

function _rvVisiveis() { const f = (document.getElementById('rv-forn') || {}).value || ''; return _rvLista.filter(l => !f || l.forn === f); }

function rvRenderizar() {
  const vis = _rvVisiveis(), tb = document.getElementById('rv-tbody');
  document.getElementById('rv-resumo').textContent = `${vis.length} lançamento(s) com vencimento diferente do prazo atual · ${vis.filter(l => l.sel).length} marcado(s)`;
  if (!vis.length) { tb.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--text-muted);">Nada a recalcular: os vencimentos já batem com o prazo do cadastro.</td></tr>'; return; }
  tb.innerHTML = vis.map(l => `<tr>
    <td><input type="checkbox" ${l.sel ? 'checked' : ''} onchange="rvToggle('${_rvEsc(l.id)}', this.checked)"></td>
    <td style="font-weight:700;">${_rvEsc(l.forn)}</td>
    <td style="font-size:12px;color:var(--lumen);font-weight:700;">${_rvEsc(l.ref)}</td>
    <td style="font-size:12px;">${_rvEsc(l.casa)}</td>
    <td style="font-size:12px;">${l.dias === 0 ? 'à vista' : l.dias + ' dias'}</td>
    <td style="font-size:12px;">${l.atualIso ? _rvBR(l.atualIso) : '<span style="color:var(--text-muted);">sem data lançada</span>'}</td>
    <td style="font-size:12px;font-weight:700;color:var(--ok);">${_rvBR(l.novoIso)}</td>
    <td style="text-align:right;font-size:12px;color:${l.difDias == null ? 'var(--text-muted)' : l.difDias < 0 ? 'var(--warn)' : 'var(--text-muted)'};">${l.difDias == null ? '—' : (l.difDias > 0 ? '+' : '') + l.difDias + ' dias'}</td>
    <td style="text-align:right;">${_rvBRL(l.valor)}</td></tr>`).join('');
}
function rvToggle(id, v) { const l = _rvLista.find(x => x.id === id); if (l) l.sel = v; rvRenderizar(); }
function rvMarcarTodos(v) { _rvVisiveis().forEach(l => { l.sel = v; }); rvRenderizar(); }

async function rvAplicar() {
  const alvo = _rvLista.filter(l => l.sel);
  if (!alvo.length) { showToast('Nenhum lançamento marcado.'); return; }
  const resp = prompt(`Você vai ALTERAR o vencimento de ${alvo.length} lançamento(s) em aberto.\nSerá baixado um backup com as datas atuais antes de gravar.\n\nPara confirmar, digite: RECALCULAR`);
  if (resp === null) return;
  if (resp.trim() !== 'RECALCULAR') { showToast('Confirmação incorreta — nada foi alterado.'); return; }
  const btn = document.getElementById('rv-ok'); if (btn) { btn.disabled = true; btn.textContent = 'Gravando…'; }
  try {   // backup antes
    const bk = alvo.map(l => ({ id: l.id, fornecedor: l.forn, pedidoRef: l.ref, vencimentoStr_antes: l.atualTxt, vencimentoSerial_antes: l.serOrig, vencimentoStr_novo: l.novoIso }));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(bk, null, 2)], { type: 'application/json' }));
    a.download = `backup_vencimentos_antes_do_recalculo_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { console.warn('backup', e); }
  let ok = 0, pulados = 0, erro = 0;
  for (const l of alvo) {
    try {
      const snap = await db.collection('compras_financeiro').doc(l.id).get();
      const fd = snap.exists ? snap.data() : null;
      if (!fd || FIN_PAGO(fd.pago)) { pulados++; continue; }      // sumiu ou já foi pago nesse meio tempo
      await db.collection('compras_financeiro').doc(l.id).update({ vencimentoStr: l.novoIso, vencimentoSerial: l.novoSerial });
      if (typeof registrarAuditoria === 'function') registrarAuditoria('compras_financeiro', l.id, 'recalculo_vencimento', `${l.ref} · ${l.forn} · ${l.atualTxt || 'sem data'} → ${l.novoIso} (prazo ${l.dias}d)`);
      ok++;
    } catch (e) { console.error('rvAplicar', l, e); erro++; }
  }
  if (btn) { btn.disabled = false; btn.textContent = 'Gravar novos vencimentos'; }
  closeModal('modal-rv');
  showToast(`✅ ${ok} vencimento(s) atualizado(s)${pulados ? `, ${pulados} preservado(s) (já pagos)` : ''}${erro ? `, ${erro} com erro` : ''}.`);
  if (typeof finCarregarDados === 'function') finCarregarDados();
}

window.rvAbrir = rvAbrir; window.rvRenderizar = rvRenderizar; window.rvToggle = rvToggle;
window.rvMarcarTodos = rvMarcarTodos; window.rvAplicar = rvAplicar;
