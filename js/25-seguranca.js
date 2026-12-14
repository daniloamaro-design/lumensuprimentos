// ─────────────────────────────────────────────────────────────────────────
// 23-seguranca.js — módulo Segurança: solicitação pública (sem login, modo
// convidado — mesmo padrão de "Nova Solicitação de Variedades") → aprovação
// pela gestão → contratação de fornecedor → pagamento unificado no
// Financeiro (compras_financeiro, modulo:'seguranca').
// ─────────────────────────────────────────────────────────────────────────

function segGerarCodigo() { return 'SEG-' + Math.floor(1000 + Math.random() * 9000); }

// ── Toggles compartilhados pelos 2 formulários (convidado "seg-" e admin "seg-c-") ──
function segToggleTipoOutro(tipoSelId, wrapId) {
  document.getElementById(wrapId).style.display = document.getElementById(tipoSelId).value === 'Outro' ? 'block' : 'none';
}
window.segToggleTipoOutro = segToggleTipoOutro;

function segToggleCasa(perguntaSelId, wrapId) {
  document.getElementById(wrapId).style.display = document.getElementById(perguntaSelId).value === 'sim' ? 'block' : 'none';
}
window.segToggleCasa = segToggleCasa;

// Evento é em casa/centro social do Lumen → Local e Endereço já estão
// cadastrados na casa (CASAS_ENDERECOS, populado em loadDynamicData), não
// faz sentido pedir pra digitar nome/endereço de novo.
function segPreencherLocalCasa(prefixo) {
  const casa = document.getElementById(prefixo + 'casa').value;
  if (!casa) return;
  document.getElementById(prefixo + 'local').value = casa;
  document.getElementById(prefixo + 'endereco').value = (typeof CASAS_ENDERECOS !== 'undefined' && CASAS_ENDERECOS[casa]) || '';
}
window.segPreencherLocalCasa = segPreencherLocalCasa;

// Lê os campos de um dos 2 formulários (prefixo 'seg-' convidado, 'seg-c-' admin)
// e valida. Retorna { erro } se faltar algo, ou os dados prontos pra gravar.
function segLerFormulario(prefixo) {
  const g = suf => document.getElementById(prefixo + suf);
  const tipo = g('tipo').value;
  const tipoOutro = g('tipo-outro').value.trim();
  const ehCasa = g('eh-casa').value;
  const casa = ehCasa === 'sim' ? (g('casa').value || '') : '';
  const local = g('local').value.trim();
  const endereco = g('endereco').value.trim();
  const data = g('data').value;
  const qtdPessoas = parseInt(g('qtd-pessoas').value) || 0;
  const menores = g('menores').value;
  const nomeSolicitante = g('nome-solicitante').value.trim();
  const contato = g('contato').value.trim();

  if (!nomeSolicitante || !contato || !tipo || (tipo === 'Outro' && !tipoOutro) || !data || qtdPessoas < 1
      || !ehCasa || (ehCasa === 'sim' && !casa) || !local || !endereco || !menores) {
    return { erro: 'Preencha todos os campos obrigatórios (*).' };
  }

  return {
    evento: tipo === 'Outro' ? ('Outro: ' + tipoOutro) : tipo,
    dataEvento: data,
    horarioInicio: g('horario-inicio').value || '',
    horarioFim: g('horario-fim').value || '',
    local, endereco, casa,
    qtdPessoas,
    temMenores: menores === 'sim',
    solicitanteNome: nomeSolicitante,
    solicitanteContato: contato,
    grupo: g('grupo').value.trim(),
    servico: g('servico').value.trim(),
    obs: g('obs').value.trim(),
  };
}

// ── Convidado: envio da solicitação ────────────────────────────────────────
let _segUltimaSolicitacao = null; // guarda os dados enviados, pra montar a mensagem do WhatsApp

async function segEnviarSolicitacao() {
  const alertEl = document.getElementById('guest-seg-alert');
  alertEl.style.display = 'none';

  const dados = segLerFormulario('seg-');
  if (dados.erro) {
    alertEl.textContent = dados.erro;
    alertEl.style.display = 'block';
    return;
  }

  const btn = document.getElementById('btn-seg-enviar');
  btn.disabled = true; btn.textContent = 'Enviando...';
  const codigo = segGerarCodigo();
  try {
    await db.collection('seguranca_solicitacoes').add({
      codigo,
      ...dados,
      solicitanteUid: currentUser?.uid || '',
      status: 'pendente',
      criadoEm: firebase.firestore.FieldValue.serverTimestamp(),
    });
    _segUltimaSolicitacao = { ...dados, codigo };
    document.getElementById('guest-seg-form-wrap').style.display = 'none';
    document.getElementById('guest-seg-confirmacao').style.display = 'block';
    document.getElementById('guest-seg-codigo').textContent = codigo;
  } catch (e) {
    alertEl.textContent = 'Erro ao enviar: ' + e.message;
    alertEl.style.display = 'block';
  }
  btn.disabled = false; btn.textContent = 'Enviar Solicitação';
}
window.segEnviarSolicitacao = segEnviarSolicitacao;

// Número fixo pra quem recebe o aviso de nova solicitação de segurança.
const SEG_WHATSAPP_NUMERO = '5585992074073';

function segAvisarWhatsApp() {
  const d = _segUltimaSolicitacao;
  if (!d) return;
  const horario = d.horarioInicio ? `${d.horarioInicio}${d.horarioFim ? '–' + d.horarioFim : ''}` : '—';
  const dataFmt = d.dataEvento ? new Date(d.dataEvento + 'T00:00:00').toLocaleDateString('pt-BR') : '—';
  const linhas = [
    '🛡️ *Nova solicitação de segurança*',
    `Nome: ${d.solicitanteNome || '—'}`,
    `Contato (WhatsApp): ${d.solicitanteContato || '—'}`,
    `Tipo de solicitação: ${d.evento || '—'}`,
    `Data/Horário: ${dataFmt} · ${horario}`,
    `Quantidade de pessoas: ${d.qtdPessoas || '—'}`,
    `Local: ${d.local || '—'}`,
    `Endereço: ${d.endereco || '—'}`,
  ];
  const texto = encodeURIComponent(linhas.join('\n'));
  window.open(`https://wa.me/${SEG_WHATSAPP_NUMERO}?text=${texto}`, '_blank');
}
window.segAvisarWhatsApp = segAvisarWhatsApp;

function segLimparFormulario(prefixo) {
  ['tipo-outro','local','endereco','contato','grupo','servico','obs','nome-solicitante'].forEach(id => { document.getElementById(prefixo + id).value = ''; });
  document.getElementById(prefixo + 'tipo').value = '';
  document.getElementById(prefixo + 'eh-casa').value = '';
  document.getElementById(prefixo + 'menores').value = '';
  document.getElementById(prefixo + 'data').value = '';
  document.getElementById(prefixo + 'horario-inicio').value = '';
  document.getElementById(prefixo + 'horario-fim').value = '';
  document.getElementById(prefixo + 'casa').value = '';
  document.getElementById(prefixo + 'qtd-pessoas').value = '';
  document.getElementById(prefixo + 'tipo-outro-wrap').style.display = 'none';
  document.getElementById(prefixo + 'casa-wrap').style.display = 'none';
}

function segNovaSolicitacao() {
  segLimparFormulario('seg-');
  document.getElementById('guest-seg-confirmacao').style.display = 'none';
  document.getElementById('guest-seg-form-wrap').style.display = 'block';
}
window.segNovaSolicitacao = segNovaSolicitacao;

// ── Postos e turnos (escala por dia/posto, cada um com horário, observação e, na contratação, fornecedor e valor) ──
let _segTurnos = [];          // {id, data, tipo, qtd, inicio, fim, obs}
let _segTurnoSeq = 0;
const _segEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const _segTiposPosto = ['Armado', 'Moto', 'Apoio', 'Outro'];

function segRenderTurnos() {
  const el = document.getElementById('seg-c-turnos');
  if (!el) return;
  el.innerHTML = _segTurnos.map((t, i) => `
    <div style="border:1px solid var(--border);border-radius:10px;padding:10px;margin-bottom:8px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <b style="font-size:12.5px;">Turno ${i + 1}</b>
        <button type="button" class="btn btn-outline btn-sm" onclick="segRemTurno(${t.id})">✕ Remover</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 90px;gap:8px;margin-bottom:8px;">
        <div><label class="form-label">Data *</label><input type="date" class="form-input" value="${_segEsc(t.data)}" oninput="segUpdTurno(${t.id},'data',this.value)"></div>
        <div><label class="form-label">Posto *</label><select class="form-select" onchange="segUpdTurno(${t.id},'tipo',this.value)">${_segTiposPosto.map(p => `<option ${p === t.tipo ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
        <div><label class="form-label">Qtd. *</label><input type="number" min="1" class="form-input" value="${_segEsc(t.qtd)}" oninput="segUpdTurno(${t.id},'qtd',this.value)"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
        <div><label class="form-label">Horário início</label><input type="time" class="form-input" value="${_segEsc(t.inicio)}" oninput="segUpdTurno(${t.id},'inicio',this.value)"></div>
        <div><label class="form-label">Horário fim</label><input type="time" class="form-input" value="${_segEsc(t.fim)}" oninput="segUpdTurno(${t.id},'fim',this.value)"></div>
      </div>
      <div><label class="form-label">Observação do turno</label><input class="form-input" placeholder="Ex.: apoio na entrada, moto na ronda…" value="${_segEsc(t.obs)}" oninput="segUpdTurno(${t.id},'obs',this.value)"></div>
    </div>`).join('');
}
function segAddTurno() {
  const ult = _segTurnos[_segTurnos.length - 1];
  _segTurnos.push({ id: ++_segTurnoSeq, data: ult ? ult.data : (document.getElementById('seg-c-data')?.value || ''), tipo: 'Armado', qtd: 1, inicio: ult ? ult.inicio : '', fim: ult ? ult.fim : '', obs: '' });
  segRenderTurnos();
}
function segRemTurno(id) { _segTurnos = _segTurnos.filter(t => t.id !== id); segRenderTurnos(); }
function segUpdTurno(id, campo, v) { const t = _segTurnos.find(x => x.id === id); if (t) t[campo] = v; }
window.segRenderTurnos = segRenderTurnos; window.segAddTurno = segAddTurno; window.segRemTurno = segRemTurno; window.segUpdTurno = segUpdTurno;

// Resumo legível: agrupa por data + horário → "Qui 03/12 · 18:30–22:30: 1 Armado + 1 Moto"
function segResumoTurnos(turnos) {
  const grupos = {};
  (turnos || []).forEach(t => {
    const k = `${t.data || ''}|${t.inicio || ''}|${t.fim || ''}`;
    (grupos[k] = grupos[k] || { data: t.data, inicio: t.inicio, fim: t.fim, itens: [] }).itens.push(t);
  });
  return Object.values(grupos).sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.inicio).localeCompare(String(b.inicio))).map(g => {
    const d = g.data ? new Date(g.data + 'T00:00:00') : null;
    const dia = d ? d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '') : '—';
    const hor = g.inicio ? ` · ${g.inicio}${g.fim ? '–' + g.fim : ''}` : '';
    return `${dia}${hor}: ` + g.itens.map(t => `${t.qtd} ${t.tipo}${t.obs ? ' (' + t.obs + ')' : ''}`).join(' + ');
  });
}
window.segResumoTurnos = segResumoTurnos;

// ── Admin: lista de solicitações ───────────────────────────────────────────
let _segCache = [];
let segPage = 1;

const SEG_COLUNAS = ['Código','Tipo','Data','Horário','Local','Endereço','Casa/Unidade','Qtd. Pessoas','Menores?','Solicitante','Contato','Grupo','Serviço','Observações','Status','Fornecedor','Valor','Ações'];

function segTabelaVazia(mensagem) {
  return `<div class="table-wrap" style="overflow-x:auto;"><table>
    <thead><tr>${SEG_COLUNAS.map(c => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody><tr><td colspan="${SEG_COLUNAS.length}" class="text-muted" style="text-align:center;padding:24px;">${mensagem}</td></tr></tbody>
  </table></div>`;
}

async function segCarregarLista() {
  const wrap = document.getElementById('seg-lista-wrap');
  if (!wrap) return;
  wrap.innerHTML = '<div class="loading-state"><div class="spinner spinner-dark"></div>Carregando...</div>';
  try {
    const snap = await db.collection('seguranca_solicitacoes').orderBy('criadoEm', 'desc').get();
    _segCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    const filtro = document.getElementById('seg-filtro-status')?.value || '';
    const lista = filtro ? _segCache.filter(s => s.status === filtro) : _segCache;

    if (!lista.length) {
      wrap.innerHTML = segTabelaVazia('Nenhuma solicitação encontrada.');
      return;
    }

    const statusMap = {
      pendente:   { label: '🟡 Pendente',    cor: 'var(--warn)' },
      aprovado:   { label: '✅ Aprovado',     cor: 'var(--ok)' },
      recusado:   { label: '❌ Recusado',     cor: 'var(--danger)' },
      contratado: { label: '🛡️ Contratado',  cor: 'var(--lumen)' },
      concluido:  { label: '✔️ Concluído',    cor: 'var(--ok)' },
      cancelado:  { label: '🚫 Cancelado',    cor: 'var(--text-muted)' },
    };
    const fmtData = s => s ? new Date(s + 'T00:00:00').toLocaleDateString('pt-BR') : '—';
    const fmt = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const pag = paginar(lista, segPage);
    const linhas = pag.itens.map(s => {
      const st = statusMap[s.status] || { label: s.status, cor: 'var(--text-muted)' };
      const acoes = [];
      if (s.status === 'pendente') {
        acoes.push(`<button class="btn btn-primary btn-sm" onclick="segAprovar('${s.id}')">Aprovar</button>`);
        acoes.push(`<button class="btn btn-danger btn-sm" onclick="segRecusar('${s.id}')">Recusar</button>`);
      }
      if (s.status === 'aprovado') {
        acoes.push(`<button class="btn btn-primary btn-sm" onclick="segAbrirContratar('${s.id}')">🛡️ Contratar</button>`);
      }
      if (s.status === 'contratado' || s.status === 'concluido') {
        acoes.push(`<button class="btn btn-outline btn-sm" onclick="segAbrirContratar('${s.id}')">✏️ Editar</button>`);
      }
      if (!['cancelado','concluido'].includes(s.status)) {
        acoes.push(`<button class="btn btn-outline btn-sm" onclick="segCancelar('${s.id}')">Cancelar</button>`);
      }
      const horario = s.horarioInicio ? s.horarioInicio + (s.horarioFim ? '–' + s.horarioFim : '') : '—';
      return `<tr>
        <td style="white-space:nowrap;">${s.codigo || '—'}</td>
        <td>${s.evento || '—'}</td>
        <td style="white-space:nowrap;">${fmtData(s.dataEvento)}</td>
        <td style="white-space:nowrap;">${horario}</td>
        <td>${s.local || '—'}</td>
        <td>${s.endereco || '—'}</td>
        <td>${s.casa || '—'}</td>
        <td style="text-align:center;">${s.qtdPessoas || '—'}</td>
        <td style="text-align:center;">${s.temMenores ? '🧒 Sim' : 'Não'}</td>
        <td>${s.solicitanteNome || '—'}</td>
        <td style="white-space:nowrap;">${s.solicitanteContato || '—'}</td>
        <td>${s.grupo || '—'}</td>
        <td>${s.servico || '—'}</td>
        <td>${s.obs || '—'}${(s.turnos && s.turnos.length) ? `<div style="margin-top:6px;font-size:11.5px;line-height:1.5;"><b>Escala:</b><br>${segResumoTurnos(s.turnos).map(_segEsc).join('<br>')}</div>` : ''}</td>
        <td style="white-space:nowrap;color:${st.cor};font-weight:600;">${st.label}</td>
        <td>${s.fornecedorNome || '—'}</td>
        <td style="white-space:nowrap;">${s.fornecedorNome ? fmt(s.valor) : '—'}</td>
        <td style="white-space:nowrap;"><div style="display:flex;gap:6px;flex-wrap:wrap;">${acoes.join('')}</div></td>
      </tr>`;
    }).join('');

    wrap.innerHTML = `<div class="table-wrap"><table class="tbl-cards">
      <thead><tr>${SEG_COLUNAS.map(c => `<th>${c}</th>`).join('')}</tr></thead>
      <tbody>${linhas}</tbody>
    </table></div>` + paginacaoHTML(pag, 'segGoToPage');
    // Em telas menores a lista vira cartões (css .tbl-cards): cada célula leva o nome da coluna.
    wrap.querySelectorAll('tbody tr').forEach(tr => tr.querySelectorAll('td').forEach((td, i) => { if (SEG_COLUNAS[i]) td.setAttribute('data-label', SEG_COLUNAS[i]); }));
  } catch (e) {
    wrap.innerHTML = `<div style="color:var(--danger);padding:20px;text-align:center;">Erro: ${e.message}</div>`;
  }
}
window.segCarregarLista = segCarregarLista;
function segGoToPage(p) { segPage = p; segCarregarLista(); }
window.segGoToPage = segGoToPage;
function segFiltrar() { segPage = 1; segCarregarLista(); }
window.segFiltrar = segFiltrar;

async function segAprovar(id) {
  if (!confirm('Aprovar esta solicitação de segurança?')) return;
  await db.collection('seguranca_solicitacoes').doc(id).update({
    status: 'aprovado', aprovadoEm: firebase.firestore.FieldValue.serverTimestamp(), aprovadoPor: currentUserData?.name || '',
  });
  showToast('✅ Solicitação aprovada.');
  segCarregarLista();
}
window.segAprovar = segAprovar;

async function segRecusar(id) {
  if (!confirm('Recusar esta solicitação de segurança?')) return;
  await db.collection('seguranca_solicitacoes').doc(id).update({
    status: 'recusado', aprovadoEm: firebase.firestore.FieldValue.serverTimestamp(), aprovadoPor: currentUserData?.name || '',
  });
  showToast('Solicitação recusada.');
  segCarregarLista();
}
window.segRecusar = segRecusar;

async function segCancelar(id) {
  if (!confirm('Cancelar esta solicitação de segurança?')) return;
  await db.collection('seguranca_solicitacoes').doc(id).update({ status: 'cancelado' });
  showToast('Solicitação cancelada.');
  segCarregarLista();
}
window.segCancelar = segCancelar;

// ── Admin: criar solicitação direto no sistema (sem passar pelo link de convidado) ──
async function segAbrirCriar() {
  segLimparFormulario('seg-c-');
  _segTurnos = []; segRenderTurnos();
  document.getElementById('modal-seg-criar').classList.remove('hidden');
  // CASAS só está garantidamente completa depois de loadDynamicData() —
  // sem esperar por ela aqui, o select podia abrir com a lista pela metade
  // (ou com só 1 casa) se o modal fosse aberto antes do carregamento inicial
  // da sessão terminar.
  if (typeof loadDynamicData === 'function') await loadDynamicData();
  const sel = document.getElementById('seg-c-casa');
  sel.innerHTML = '<option value="">Selecione...</option>' + (typeof CASAS !== 'undefined' ? CASAS : []).map(c => `<option value="${c}">${c}</option>`).join('');
}
window.segAbrirCriar = segAbrirCriar;

function segFecharCriar() {
  document.getElementById('modal-seg-criar').classList.add('hidden');
}
window.segFecharCriar = segFecharCriar;

async function segSalvarCriacao() {
  const dados = segLerFormulario('seg-c-');
  if (dados.erro) { showToast(dados.erro); return; }
  if (_segTurnos.some(t => !t.data || !t.tipo || !(parseInt(t.qtd) >= 1))) { showToast('Em cada turno, preencha data, posto e quantidade (ou remova o turno).'); return; }
  const turnos = _segTurnos.map(t => ({ data: t.data, tipo: t.tipo, qtd: parseInt(t.qtd), inicio: t.inicio || '', fim: t.fim || '', obs: (t.obs || '').trim() }));

  setBtnLoading('btn-seg-salvar-criar', true);
  const codigo = segGerarCodigo();
  try {
    await db.collection('seguranca_solicitacoes').add({
      codigo,
      ...dados,
      ...(turnos.length ? { turnos } : {}),
      solicitanteUid: currentUser?.uid || '',
      status: 'pendente',
      criadoEm: firebase.firestore.FieldValue.serverTimestamp(),
    });
    showToast(`✅ Solicitação ${codigo} criada!`);
    segFecharCriar();
    segCarregarLista();
  } catch (e) {
    showToast('Erro ao criar: ' + e.message);
  }
  setBtnLoading('btn-seg-salvar-criar', false);
}
window.segSalvarCriacao = segSalvarCriacao;

// ── Admin: contratação (fornecedor + valor) ────────────────────────────────
let _segContratarId = null;

async function segAbrirContratar(id) {
  const s = _segCache.find(x => x.id === id);
  if (!s) return;
  _segContratarId = id;
  document.getElementById('seg-contratar-label').textContent = `${s.evento} — ${s.codigo || ''}`;
  document.getElementById('seg-contratar-valor').value = s.valor || '';

  const sel = document.getElementById('seg-contratar-fornecedor');
  sel.innerHTML = '<option value="">Carregando...</option>';
  try {
    const snap = await db.collection('suppliers').orderBy('nome').get();
    const forn = snap.docs.map(x => ({ id: x.id, ...x.data() })).filter(f => Array.isArray(f.tipos) && f.tipos.includes('seguranca'));
    sel.innerHTML = '<option value="">Selecione...</option>' +
      forn.map(f => `<option value="${f.id}" data-nome="${f.nome.replace(/"/g,'&quot;')}" ${f.id === s.fornecedorId ? 'selected' : ''}>${f.nome}</option>`).join('');
    if (!forn.length) sel.innerHTML = '<option value="">Nenhum fornecedor tipo Segurança cadastrado</option>';
    _segFornLista = forn;
  } catch (e) {
    sel.innerHTML = '<option value="">Erro ao carregar fornecedores</option>';
  }
  // Com escala (turnos): fornecedor e valor por turno. Sem escala: o formulário simples de sempre.
  const temTurnos = Array.isArray(s.turnos) && s.turnos.length > 0;
  document.getElementById('seg-contratar-simples').style.display = temTurnos ? 'none' : 'flex';
  const boxT = document.getElementById('seg-contratar-turnos');
  boxT.style.display = temTurnos ? 'block' : 'none';
  _segContratarTurnos = temTurnos ? s.turnos.map((t, i) => ({ ...t, _i: i, valor: t.valor != null ? t.valor : '' })) : [];
  if (temTurnos) segRenderContratarTurnos();
  document.getElementById('modal-seg-contratar').classList.remove('hidden');
}

let _segFornLista = [];
let _segContratarTurnos = [];
function segRenderContratarTurnos() {
  const box = document.getElementById('seg-contratar-turnos');
  const opts = sel => '<option value="">Selecione...</option>' + _segFornLista.map(f => `<option value="${_segEsc(f.id)}" ${f.id === sel ? 'selected' : ''}>${_segEsc(f.nome)}</option>`).join('');
  const total = _segContratarTurnos.reduce((a, t) => a + (parseFloat(t.valor) || 0), 0);
  box.innerHTML = `
    <div style="display:flex;gap:8px;align-items:flex-end;margin-bottom:10px;">
      <div style="flex:1;"><label class="form-label">Mesmo fornecedor para todos os turnos</label><select class="form-select" id="seg-contratar-todos">${opts('')}</select></div>
      <button type="button" class="btn btn-outline btn-sm" onclick="segAplicarFornTodos()">Aplicar a todos</button>
    </div>
    ${_segContratarTurnos.map(t => {
      const resumo = segResumoTurnos([t])[0];
      return `<div style="border:1px solid var(--border);border-radius:10px;padding:10px;margin-bottom:8px;">
        <div style="font-size:12.5px;font-weight:700;margin-bottom:6px;">${_segEsc(resumo)}</div>
        <div style="display:grid;grid-template-columns:1fr 130px;gap:8px;">
          <div><label class="form-label">Fornecedor *</label><select class="form-select" onchange="segUpdContratarTurno(${t._i},'fornecedorId',this.value)">${opts(t.fornecedorId)}</select></div>
          <div><label class="form-label">Valor (R$) *</label><input type="number" step="0.01" min="0" class="form-input" value="${_segEsc(t.valor)}" oninput="segUpdContratarTurno(${t._i},'valor',this.value)"></div>
        </div></div>`;
    }).join('')}
    <div style="text-align:right;font-size:13px;font-weight:700;" id="seg-contratar-total">Total: R$ ${total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</div>`;
}
function segUpdContratarTurno(i, campo, v) {
  const t = _segContratarTurnos.find(x => x._i === i); if (!t) return;
  t[campo] = v;
  const total = _segContratarTurnos.reduce((a, x) => a + (parseFloat(x.valor) || 0), 0);
  const el = document.getElementById('seg-contratar-total'); if (el) el.textContent = 'Total: R$ ' + total.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
}
function segAplicarFornTodos() {
  const v = document.getElementById('seg-contratar-todos').value; if (!v) return;
  _segContratarTurnos.forEach(t => { t.fornecedorId = v; });
  segRenderContratarTurnos();
}
window.segRenderContratarTurnos = segRenderContratarTurnos; window.segUpdContratarTurno = segUpdContratarTurno; window.segAplicarFornTodos = segAplicarFornTodos;
window.segAbrirContratar = segAbrirContratar;

function segFecharContratar() {
  document.getElementById('modal-seg-contratar').classList.add('hidden');
  _segContratarId = null;
}
window.segFecharContratar = segFecharContratar;

async function segSalvarContratacao() {
  const s = _segCache.find(x => x.id === _segContratarId);
  if (!s) return;
  if (_segContratarTurnos.length) return segSalvarContratacaoTurnos(s);
  const sel = document.getElementById('seg-contratar-fornecedor');
  const fornecedorId = sel.value;
  const fornecedorNome = sel.selectedOptions[0]?.dataset.nome || '';
  const valor = parseFloat(document.getElementById('seg-contratar-valor').value) || 0;

  if (!fornecedorId || valor <= 0) { showToast('Selecione o fornecedor e informe o valor.'); return; }

  setBtnLoading('btn-seg-salvar-contratacao', true);
  try {
    await db.collection('seguranca_solicitacoes').doc(s.id).update({
      fornecedorId, fornecedorNome, valor, status: 'contratado',
    });
    await _syncFinanceiroLancar({
      pedidoRef: s.id, pedidoId: s.id,
      fornecedor: fornecedorNome, fornecedorId,
      classificacao: 'Segurança', destinatario: s.evento,
      valor, pago: '', valorPago: 0,
      modulo: 'seguranca', dataRef: s.dataEvento, aguardaSolicitacao: true,
    });
    showToast('✅ Contratação registrada! Agora solicite o pagamento em Segurança → Solicitar Pagamento.');
    segFecharContratar();
    segCarregarLista();
  } catch (e) {
    showToast('Erro: ' + e.message);
  }
  setBtnLoading('btn-seg-salvar-contratacao', false);
}
window.segSalvarContratacao = segSalvarContratacao;

// Contratação com escala: cada turno tem fornecedor e valor. Um lançamento no Financeiro por FORNECEDOR
// (código = id da solicitação; os demais fornecedores ganham "-F2", "-F3"…, igual aos pedidos divididos).
async function segSalvarContratacaoTurnos(s) {
  const ts = _segContratarTurnos;
  if (ts.some(t => !t.fornecedorId || !(parseFloat(t.valor) > 0))) { showToast('Informe fornecedor e valor em todos os turnos.'); return; }
  const nomeDe = id => (_segFornLista.find(f => f.id === id) || {}).nome || '';
  // soma por fornecedor, mantendo o código já usado quando o fornecedor já tinha parte nesta solicitação
  const antigas = Array.isArray(s.partesFornecedor) ? s.partesFornecedor : [];
  const porForn = {};
  ts.forEach(t => { const g = (porForn[t.fornecedorId] = porForn[t.fornecedorId] || { fornecedorId: t.fornecedorId, fornecedorNome: nomeDe(t.fornecedorId), valor: 0 }); g.valor = Math.round((g.valor + parseFloat(t.valor)) * 100) / 100; });
  const usados = new Set();
  const partes = Object.values(porForn).map(g => { const a = antigas.find(x => x.fornecedorId === g.fornecedorId); if (a && a.pedidoRef) { usados.add(a.pedidoRef); return { ...g, pedidoRef: a.pedidoRef }; } return g; });
  let n = 1;
  partes.forEach(p => { if (p.pedidoRef) return; let ref; do { ref = n === 1 ? s.id : `${s.id}-F${n}`; n++; } while (usados.has(ref)); usados.add(ref); p.pedidoRef = ref; });
  const orfas = antigas.filter(a => a.pedidoRef && !partes.some(p => p.pedidoRef === a.pedidoRef));
  if (orfas.length && !confirm(`Você tirou ${orfas.map(o => o.fornecedorNome).join(', ')} desta contratação.\nO lançamento dele(s) no Financeiro será removido, se ainda não estiver pago.\n\nContinuar?`)) return;

  setBtnLoading('btn-seg-salvar-contratacao', true);
  try {
    const total = Math.round(partes.reduce((a, p) => a + p.valor, 0) * 100) / 100;
    const turnosGravar = ts.map(t => ({ data: t.data, tipo: t.tipo, qtd: t.qtd, inicio: t.inicio || '', fim: t.fim || '', obs: t.obs || '', fornecedorId: t.fornecedorId, fornecedorNome: nomeDe(t.fornecedorId), valor: parseFloat(t.valor) }));
    await db.collection('seguranca_solicitacoes').doc(s.id).update({
      turnos: turnosGravar, partesFornecedor: partes,
      fornecedorId: partes[0].fornecedorId, fornecedorNome: partes.map(p => p.fornecedorNome).join(' + '), valor: total, status: 'contratado',
    });
    for (const p of partes) {
      await _syncFinanceiroLancar({
        pedidoRef: p.pedidoRef, pedidoId: s.id,
        fornecedor: p.fornecedorNome, fornecedorId: p.fornecedorId,
        classificacao: 'Segurança', destinatario: s.evento,
        valor: p.valor, pago: '', valorPago: 0,
        modulo: 'seguranca', dataRef: s.dataEvento, aguardaSolicitacao: true,
      });
    }
    let naoRemovidas = 0;
    for (const o of orfas) {
      const q = await db.collection('compras_financeiro').where('pedidoRef', '==', o.pedidoRef).get();
      for (const d of q.docs) { const x = d.data(); if (x.pedidoId === s.id && x.pago !== 'Sim' && !(Number(x.valorPago) > 0)) await db.collection('compras_financeiro').doc(d.id).delete(); else naoRemovidas++; }
    }
    showToast('✅ Contratação registrada!' + (partes.length > 1 ? ` ${partes.length} fornecedores, ${partes.length} lançamentos no Financeiro.` : '') + (naoRemovidas ? ` ⚠ ${naoRemovidas} lançamento(s) já pago(s) não foram removidos — ajuste no Financeiro.` : ''));
    segFecharContratar();
    segCarregarLista();
  } catch (e) {
    showToast('Erro: ' + e.message);
  }
  setBtnLoading('btn-seg-salvar-contratacao', false);
}
window.segSalvarContratacaoTurnos = segSalvarContratacaoTurnos;
