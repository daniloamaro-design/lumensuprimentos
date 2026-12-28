// Usuários: sub-abas, cadastro de novo usuário pela gestão e tela de criar/trocar senha.

function usrAba(aba) {
  ['ativos', 'pendentes', 'novo', 'revogados', 'perfis'].forEach(a => {
    const painel = document.getElementById('usr-painel-' + a);
    const botao = document.getElementById('usr-aba-' + a);
    if (painel) painel.style.display = a === aba ? '' : 'none';
    if (botao) botao.className = 'btn ' + (a === aba ? 'btn-primary' : 'btn-outline');
  });
  if (aba === 'perfis') usrPerfis();
  if (aba === 'novo') {
    const casa = document.getElementById('novo-user-house');
    if (casa && casa.options.length <= 1) casa.innerHTML = '<option value="">Selecione a casa...</option>' + CASAS.map(c => `<option value="${c}">${c}</option>`).join('');
    const perfil = document.getElementById('novo-user-role');
    if (perfil) { const atual = perfil.value; perfil.innerHTML = '<option value="">Selecione o perfil...</option>' + usrOpcoes(); perfil.value = atual; }
    if (perfil) usrPerfilNovo();
  }
}
function usrPerfilNovo() {
  const wrap = document.getElementById('novo-user-house-wrap');
  if (wrap) wrap.style.display = document.getElementById('novo-user-role').value === 'usuario' ? '' : 'none';
}

async function usrCriar() {
  const campo = id => document.getElementById(id).value.trim();
  const name = campo('novo-user-name'), email = campo('novo-user-email').toLowerCase(), role = campo('novo-user-role');
  const house = role === 'usuario' ? campo('novo-user-house') : '';
  if (!name) return showToast('⚠️ Informe o nome.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showToast('⚠️ Informe um e-mail válido.');
  if (!role) return showToast('⚠️ Selecione o perfil de acesso.');
  if (role === 'usuario' && !house) return showToast('⚠️ Selecione a casa.');
  const botao = document.getElementById('novo-user-ok');
  botao.disabled = true; botao.textContent = 'Criando…';
  try {
    const jaTem = await db.collection('users').where('email', '==', email).get();
    if (jaTem.size) return showToast('⚠️ Esse e-mail já está cadastrado. Procure nas outras abas.');
    // Cliente separado: criar a conta não pode trocar o login de quem está cadastrando.
    const outro = window.supabase.createClient(window._sb.supabaseUrl, window._sb.supabaseKey,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'lumen-novo-usuario' } });
    // Senha aleatória que ninguém vê: a pessoa cria a dela pelo link do e-mail.
    const provisoria = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('') + 'Aa1!';
    const volta = window.location.origin + window.location.pathname;
    const { data, error } = await outro.auth.signUp({ email, password: provisoria, options: { emailRedirectTo: volta, data: { definir_senha: true } } });
    if (error) throw error;
    if (!data.user || (data.user.identities && !data.user.identities.length)) {
      return showToast('⚠️ Esse e-mail já tem uma conta de acesso. Peça para a pessoa usar "Esqueci a senha".');
    }
    await db.collection('users').doc(data.user.id).set({
      name, email, role, house, status: 'approved',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    // Sem confirmação de e-mail ligada no Supabase nenhum e-mail sai no cadastro: envia o de senha.
    if (data.session) await window._sb.auth.resetPasswordForEmail(email, { redirectTo: volta });
    ['novo-user-name', 'novo-user-email', 'novo-user-role', 'novo-user-house'].forEach(id => { document.getElementById(id).value = ''; });
    showToast('✅ Usuário criado! Enviamos um e-mail para a pessoa criar a senha.');
    loadUsers(); usrAba('ativos');
  } catch (e) {
    console.error('usrCriar', e);
    showToast(/rate limit|security purposes/i.test(e.message) ? '⚠️ Limite de e-mails atingido. Espere alguns minutos e tente de novo.' : '❌ Erro: ' + e.message);
  } finally {
    botao.disabled = false; botao.textContent = 'Criar usuário';
  }
}

// ── Criar ou trocar a senha (quem chega pelo link do e-mail) ──
function usrTelaSenha() {
  if (document.getElementById('usr-senha')) return;
  const tela = document.createElement('div');
  tela.id = 'usr-senha';
  tela.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:16px;';
  tela.innerHTML = `<div style="background:var(--surface,#fff);color:var(--text,#111);border-radius:14px;padding:24px;width:100%;max-width:380px;display:flex;flex-direction:column;gap:12px;">
    <div style="font-size:18px;font-weight:800;">🔑 Crie sua senha</div>
    <div style="font-size:13px;color:var(--text-muted);">É com ela e o seu e-mail que você vai entrar no sistema.</div>
    <input type="password" class="form-input" id="usr-senha-1" placeholder="Nova senha (mínimo 6 caracteres)" autocomplete="new-password">
    <input type="password" class="form-input" id="usr-senha-2" placeholder="Repita a senha" autocomplete="new-password">
    <button class="btn btn-primary" id="usr-senha-ok" onclick="usrSalvarSenha()">Salvar senha</button>
  </div>`;
  document.body.appendChild(tela);
}
async function usrSalvarSenha() {
  const a = document.getElementById('usr-senha-1').value, b = document.getElementById('usr-senha-2').value;
  if (a.length < 6) return showToast('⚠️ A senha deve ter ao menos 6 caracteres.');
  if (a !== b) return showToast('⚠️ As duas senhas estão diferentes.');
  const botao = document.getElementById('usr-senha-ok'); botao.disabled = true;
  const { error } = await window._sb.auth.updateUser({ password: a, data: { definir_senha: false } });
  if (error) { botao.disabled = false; return showToast('❌ Erro: ' + error.message); }
  window._recuperandoSenha = false;
  document.getElementById('usr-senha').remove();
  showToast('✅ Senha salva!');
}
window._sb?.auth.onAuthStateChange((evento, sessao) => {
  if (sessao && (evento === 'PASSWORD_RECOVERY' || window._recuperandoSenha || sessao.user?.user_metadata?.definir_senha)) usrTelaSenha();
});

// ── Perfis de acesso: nomes editáveis e perfis novos (módulos e abas à escolha) ──
const _USR_BASE = [['coordenador', '🏠', 'Coordenador'], ['admin', '👑', 'Admin'], ['diretor', '🏅', 'Diretor'], ['gerente', '⭐', 'Gerente'], ['financeiro', '💰', 'Financeiro'], ['compras', '🛒', 'Compras'], ['estoque', '📦', 'Estoque'], ['escritorio', '🖥️', 'Escritório'], ['csl', '🏗️', 'CSL'], ['coord_csl', '👷', 'Coord. CSL'], ['usuario', '🏠', 'Usuário']];
// Telas que nunca são liberadas a perfis criados na tela (dão poder sobre usuários e acessos).
const _USR_NUNCA = ['users', 'permissoes', 'produtividade', 'minha-rotina'];
// Módulos e abas lidos do próprio menu: aba nova no sistema aparece aqui sozinha.
function usrModulosDoMenu() {
  return [...document.querySelectorAll('#modulo-switcher .modulo-btn')].map(botao => {
    const mod = botao.dataset.mod, abas = new Map();
    document.querySelectorAll(`#sidebar .sidebar-section[data-modulo="${mod}"]:not(#sidebar-usuario):not(#sidebar-csl):not(#sidebar-minha-rotina) .sidebar-item[data-page]:not(.so-operacional)`).forEach(it => {
      if (!_USR_NUNCA.includes(it.dataset.page)) abas.set(it.dataset.page, it.textContent.trim().replace(/\s+/g, ' ').replace(/\s*\d+$/, ''));
    });
    return { mod, nome: botao.textContent.trim(), abas: [...abas] };
  }).filter(m => m.abas.length);
}
// {modulo: 'ver'|'alterar'} — perfis antigos (só Patrimônio) não têm o campo.
function usrModulos(p) {
  if (p?.modulos && Object.keys(p.modulos).length) return p.modulos;
  return p?.paginas?.length ? { patrimonio: p.podeAlterar ? 'alterar' : 'ver' } : {};
}
const _usrEsc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const _usrPersonalizados = () => Object.values(window.PERFIS || {}).filter(p => p.personalizado).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
function usrRotulo(id) {
  const base = _USR_BASE.find(b => b[0] === id);
  return window.PERFIS?.[id]?.nome || (base ? base[2] : '');
}
function usrIcone(id) { const base = _USR_BASE.find(b => b[0] === id); return base ? base[1] : '🔑'; }
function usrOpcoes() {
  const ids = [..._USR_BASE.map(b => b[0]), ..._usrPersonalizados().map(p => p.id)];
  return ids.map(id => `<option value="${_usrEsc(id)}">${usrIcone(id)} ${_usrEsc(usrRotulo(id))}</option>`).join('');
}

async function usrPerfis() {
  const cont = document.getElementById('usr-perfis-conteudo');
  cont.innerHTML = 'Carregando...';
  try { await db.collection('perfis').get(); }
  catch (e) { cont.innerHTML = `<div style="color:var(--danger);">Para usar os perfis, rode a migration 066 no Supabase.<br><small>${_usrEsc(e.message)}</small></div>`; return; }
  await carregarPerfis();
  const menu = usrModulosDoMenu();
  const resumo = p => Object.entries(usrModulos(p)).map(([mod, nivel]) => {
    const m = menu.find(x => x.mod === mod); if (!m) return '';
    const abas = m.abas.filter(a => (p.paginas || []).includes(a[0])).map(a => a[1]).join(', ');
    return `${_usrEsc(m.nome)}: ${_usrEsc(abas)} (${nivel === 'alterar' ? 'consulta e altera' : 'só consulta'})`;
  }).filter(Boolean).join('<br>');
  const linha = (id, detalhe, acoes) => `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid var(--border);">
    <div style="flex:1;min-width:200px;"><b>${usrIcone(id)} ${_usrEsc(usrRotulo(id))}</b><div style="font-size:12px;color:var(--text-muted);">${detalhe}</div></div>${acoes}</div>`;
  cont.innerHTML = `
    <button class="btn btn-primary btn-sm" style="width:auto;" onclick="usrEditarPerfil('')">➕ Criar perfil</button>
    <div style="font-weight:700;margin:16px 0 2px;">Perfis criados por você</div>
    ${_usrPersonalizados().map(p => linha(p.id, resumo(p),
      `<button class="btn btn-outline btn-sm" onclick="usrEditarPerfil('${p.id}')">✏️ Editar</button><button class="btn btn-outline btn-sm" style="color:var(--danger);" onclick="usrExcluirPerfil('${p.id}')">Excluir</button>`)).join('') || '<div style="font-size:13px;color:var(--text-muted);padding:8px 0;">Nenhum ainda.</div>'}
    <div style="font-weight:700;margin:16px 0 2px;">Perfis do sistema</div>
    ${_USR_BASE.map(b => linha(b[0], 'Acesso já definido pelo sistema; aqui muda só o nome.', `<button class="btn btn-outline btn-sm" onclick="usrEditarPerfil('${b[0]}')">✏️ Renomear</button>`)).join('')}`;
}

function usrEditarPerfil(id) {
  const atual = window.PERFIS?.[id] || {};
  const novo = !id || !!atual.personalizado;
  const marcado = v => v ? ' checked' : '';
  usrFecharPerfil();
  const tela = document.createElement('div');
  tela.id = 'usr-perfil';
  tela.style.cssText = 'position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:16px;';
  tela.innerHTML = `<div style="background:var(--surface,#fff);color:var(--text,#111);border-radius:14px;padding:22px;width:100%;max-width:440px;max-height:90vh;overflow:auto;display:flex;flex-direction:column;gap:12px;">
    <div style="font-size:17px;font-weight:800;">${id ? '✏️ Editar perfil' : '➕ Criar perfil'}</div>
    <div><label class="form-label">Nome do perfil *</label><input class="form-input" id="usr-perfil-nome" maxlength="40" value="${_usrEsc(id ? usrRotulo(id) : '')}" placeholder="Ex.: Equipe de Manutenção"></div>
    ${!novo ? '' : `<div class="form-label">Módulos e abas que este perfil vê *</div>
      ${usrModulosDoMenu().map(m => { const nivel = usrModulos(atual)[m.mod];
        return `<details class="usr-mod" data-mod="${m.mod}"${nivel ? ' open' : ''} style="border:1px solid var(--border);border-radius:10px;padding:8px 12px;">
          <summary style="cursor:pointer;font-weight:700;">${_usrEsc(m.nome)}</summary>
          <label style="display:flex;gap:8px;align-items:center;padding:6px 0;font-weight:700;"><input type="checkbox" onchange="this.closest('.usr-mod').querySelectorAll('.usr-perfil-aba').forEach(c => c.checked = this.checked)"> Marcar todas</label>
          ${m.abas.map(a => `<label style="display:flex;gap:8px;align-items:center;padding:3px 0 3px 18px;"><input type="checkbox" class="usr-perfil-aba" value="${a[0]}"${marcado(nivel && (atual.paginas || []).includes(a[0]))}> ${_usrEsc(a[1])}</label>`).join('')}
          <label style="display:flex;gap:8px;align-items:center;padding:8px 0 2px;border-top:1px solid var(--border);margin-top:6px;"><input type="checkbox" class="usr-mod-alterar"${marcado(nivel === 'alterar')}> <b>Pode alterar neste módulo</b></label>
        </details>`; }).join('')}
      <div style="font-size:12px;color:var(--text-muted);">Sem marcar "Pode alterar", o perfil só consulta. Perfis criados não excluem registros, não aprovam orçamentos do patrimônio e não mexem em usuários.</div>`}
    <div style="display:flex;gap:8px;justify-content:flex-end;"><button class="btn btn-outline" onclick="usrFecharPerfil()">Cancelar</button><button class="btn btn-primary" style="width:auto;" id="usr-perfil-ok" onclick="usrSalvarPerfil('${_usrEsc(id)}')">Salvar</button></div>
  </div>`;
  document.body.appendChild(tela);
}
function usrFecharPerfil() { document.getElementById('usr-perfil')?.remove(); }

async function usrSalvarPerfil(id) {
  const atual = window.PERFIS?.[id] || {};
  const novo = !id || !!atual.personalizado;
  const nome = document.getElementById('usr-perfil-nome').value.trim();
  if (!nome) return showToast('⚠️ Informe o nome do perfil.');
  const todos = [..._USR_BASE.map(b => b[0]), ..._usrPersonalizados().map(p => p.id)];
  if (todos.some(o => o !== id && usrRotulo(o).toLowerCase() === nome.toLowerCase())) return showToast('⚠️ Já existe um perfil com esse nome.');
  const dados = { nome, personalizado: novo, paginas: [], podeAlterar: false, modulos: {} };
  if (novo) {
    const paginas = new Set();
    document.querySelectorAll('#usr-perfil .usr-mod').forEach(bloco => {
      const marcadas = [...bloco.querySelectorAll('.usr-perfil-aba:checked')].map(c => c.value);
      if (!marcadas.length) return;
      marcadas.forEach(p => paginas.add(p));
      dados.modulos[bloco.dataset.mod] = bloco.querySelector('.usr-mod-alterar').checked ? 'alterar' : 'ver';
    });
    dados.paginas = [...paginas];
    dados.podeAlterar = dados.modulos.patrimonio === 'alterar';
    if (!dados.paginas.length) return showToast('⚠️ Marque pelo menos uma aba.');
  }
  const botao = document.getElementById('usr-perfil-ok'); botao.disabled = true;
  try {
    const chave = id || 'p_' + Date.now().toString(36);
    await db.collection('perfis').doc(chave).set(dados);
    await carregarPerfis();
    usrFecharPerfil(); showToast('✅ Perfil salvo.'); usrPerfis(); loadUsers();
  } catch (e) { botao.disabled = false; showToast('❌ Erro: ' + e.message); }
}

async function usrExcluirPerfil(id) {
  const uso = await db.collection('users').where('role', '==', id).get();
  if (uso.size) return showToast(`⚠️ Há ${uso.size} usuário(s) com esse perfil (inclusive revogados). Troque o perfil deles antes.`);
  if (!confirm(`Excluir o perfil "${usrRotulo(id)}"?`)) return;
  try { await db.collection('perfis').doc(id).delete(); await carregarPerfis(); showToast('Perfil excluído.'); usrPerfis(); }
  catch (e) { showToast('❌ Erro: ' + e.message); }
}

async function carregarPerfis() {
  try {
    const snap = await db.collection('perfis').get();
    window.PERFIS = Object.fromEntries(snap.docs.map(d => [d.id, { id: d.id, ...d.data() }]));
  } catch (e) { console.warn('perfis (rodou a migration 066?)', e.message); window.PERFIS = window.PERFIS || {}; }
}

Object.assign(window, { usrModulos, usrModulosDoMenu, usrRotulo, usrOpcoes, usrPerfis, usrEditarPerfil, usrFecharPerfil, usrSalvarPerfil, usrExcluirPerfil, carregarPerfis });
Object.assign(window, { usrAba, usrPerfilNovo, usrCriar, usrSalvarSenha });
