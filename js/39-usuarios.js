// Usuários: sub-abas, cadastro de novo usuário pela gestão e tela de criar/trocar senha.

function usrAba(aba) {
  ['ativos', 'pendentes', 'novo', 'revogados'].forEach(a => {
    const painel = document.getElementById('usr-painel-' + a);
    const botao = document.getElementById('usr-aba-' + a);
    if (painel) painel.style.display = a === aba ? '' : 'none';
    if (botao) botao.className = 'btn ' + (a === aba ? 'btn-primary' : 'btn-outline');
  });
  if (aba === 'novo') {
    const casa = document.getElementById('novo-user-house');
    if (casa && casa.options.length <= 1) casa.innerHTML = '<option value="">Selecione a casa...</option>' + CASAS.map(c => `<option value="${c}">${c}</option>`).join('');
    const perfil = document.getElementById('novo-user-role');
    if (perfil && !perfil.options.length) perfil.innerHTML = '<option value="">Selecione o perfil...</option>' + document.getElementById('edit-user-role').innerHTML;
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

Object.assign(window, { usrAba, usrPerfilNovo, usrCriar, usrSalvarSenha });
