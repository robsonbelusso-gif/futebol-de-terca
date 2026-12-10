'use strict';
const params = new URLSearchParams(location.search);
let resetToken = params.get('token');
const invalidLink = params.has('error');
if (resetToken || invalidLink) history.replaceState(null, '', location.pathname);
const message = document.getElementById('auth-message');
function notify(text, state = 'info') {
  message.textContent = text;
  message.setAttribute('data-state', state);
}
let authPromise;
async function authClient() {
  authPromise ??= import('https://esm.sh/@neon/neon-js@0.10.2').then(({ createClient }) =>
    createClient({
      auth: { url: 'https://ep-damp-scene-bdb59b6q.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth' },
      dataApi: { url: 'https://ep-damp-scene-bdb59b6q.apirest.c-8.us-east-2.aws.neon.tech/neondb/rest/v1' }
    }).auth).catch(error => { authPromise = null; throw error; });
  return authPromise;
}
document.querySelectorAll('[data-password-toggle]').forEach(button => {
  button.addEventListener('click', () => {
    const input = document.getElementById(button.getAttribute('aria-controls'));
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.textContent = show ? 'Ocultar' : 'Mostrar';
    button.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
    button.setAttribute('aria-pressed', String(show));
  });
});
const requestForm = document.getElementById('request-form');
const resetForm = document.getElementById('reset-form');
if (resetToken && resetForm) {
  requestForm.hidden = true;
  resetForm.hidden = false;
  document.getElementById('new-account-link').hidden = true;
  document.getElementById('auth-title').textContent = 'Definir nova senha';
  document.getElementById('auth-intro').textContent = 'Escolha sua senha e confirme abaixo.';
} else if (invalidLink) {
  notify('Este link expirou ou não é válido. Solicite outro abaixo.');
}
let requestingLink = false;
let linkRequested = false;
let resendUntil = 0;
let resendTimer;
function updateRequestButton() {
  const button = requestForm?.querySelector('button[type=submit]');
  if (!button) return;
  const remaining = Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000));
  button.disabled = requestingLink || remaining > 0;
  button.textContent = requestingLink ? 'Enviando...' :
    linkRequested ? (remaining ? 'Reenviar link (' + remaining + 's)' : 'Reenviar link') : 'Enviar link por e-mail';
  if (!remaining && resendTimer) {
    clearInterval(resendTimer);
    resendTimer = null;
  }
}
requestForm?.addEventListener('submit', async event => {
  event.preventDefault();
  if (requestingLink || Date.now() < resendUntil) return;
  const email = String(new FormData(requestForm).get('email') || '').trim();
  requestingLink = true;
  updateRequestButton();
  notify('Enviando solicitação...', 'loading');
  try {
    const client = await authClient();
    const { error } = await client.requestPasswordReset({
      email, redirectTo: new URL('./senha.html', location.href).href
    });
    if (error) throw error;
    linkRequested = true;
    resendUntil = Date.now() + 30000;
    notify('Solicitação enviada! Se este e-mail está cadastrado, o link chegará em instantes. Confira sua caixa de entrada e o spam.', 'success');
    clearInterval(resendTimer);
    resendTimer = setInterval(updateRequestButton, 1000);
  } catch {
    notify('Não foi possível enviar o link. Confira a conexão e tente novamente.', 'error');
  } finally {
    requestingLink = false;
    updateRequestButton();
  }
});
function matchingPasswords(form) {
  const fields = new FormData(form);
  const password = String(fields.get('password') || '');
  const confirmation = String(fields.get('confirmation') || '');
  if (password.length < 8 || password.length > 128) {
    notify('A senha deve ter de 8 a 128 caracteres.'); return null;
  }
  if (password !== confirmation) {
    notify('As senhas não coincidem. Confira os dois campos.'); return null;
  }
  return password;
}
resetForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const password = matchingPasswords(resetForm);
  if (!password || !resetToken) return;
  const button = resetForm.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    const client = await authClient();
    const { data, error } = await client.resetPassword({ newPassword: password, token: resetToken });
    if (error || !data?.status) throw error || Error('Reset indisponível');
    resetToken = null;
    resetForm.reset();
    resetForm.hidden = true;
    try { localStorage.removeItem('app-futebol-prod-session-v1'); } catch {}
    notify('Senha salva. Volte para entrar com seu e-mail e a nova senha.');
  } catch {
    notify('Não foi possível salvar. O link pode ter expirado ou já ter sido usado. Solicite um novo link.');
    resetToken = null;
    resetForm.reset();
    resetForm.hidden = true;
    requestForm.hidden = false;
  } finally { button.disabled = false; }
});
const signupForm = document.getElementById('signup-form');
signupForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const password = matchingPasswords(signupForm);
  if (!password) return;
  const email = String(new FormData(signupForm).get('email') || '').trim();
  const button = signupForm.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    const client = await authClient();
    const { error } = await client.signUp.email({
      email, password, name: email.split('@')[0], callbackURL: new URL('./', location.href).href
    });
    if (error) {
      notify('Não foi possível criar a conta. Se já usava este e-mail, volte para entrar ou criar sua senha.');
      return;
    }
    signupForm.reset();
    signupForm.hidden = true;
    document.getElementById('signup-confirmation').hidden = false;
    notify('Cadastro recebido. Confira seu e-mail para confirmar a conta.');
  } catch {
    notify('Não foi possível criar a conta. Confira sua conexão e tente novamente.');
  } finally { button.disabled = false; }
});
