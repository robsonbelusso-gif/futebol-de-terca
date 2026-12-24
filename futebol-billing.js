'use strict';
const FutebolBilling = {
  identityVersion: 'tab-identity-v3',
  compatibleIdentity() {
    return typeof neonIdentityVersion !== 'undefined' &&
      neonIdentityVersion === this.identityVersion &&
      typeof requireAccountBinding === 'function';
  },
  subscription: null,
  admin: null,
  offset: 0,
  serverOffset: 0,
  message: '',
  working: false,
  async rpc(name, args = {}) {
    if (!this.compatibleIdentity()) throw Error('Atualização necessária');
    const actor = session;
    requireAccountBinding(actor);
    const client = await getNeonClient();
    requireAccountBinding(actor);
    const { data, error, status } = await client.rpc(name, args);
    requireAccountBinding(actor);
    if (error) throw Object.assign(Error(error.message), { httpStatus: status });
    return data;
  },
  adminAttemptAt: 0,
  adminPending: null,
  adminUnavailable: false,
  adminSequence: 0,
  async refresh({ includeAdmin = true } = {}) {
    const actor = session;
    const value = await this.rpc('futebol_subscription_status');
    if (actor !== session) return;
    this.subscription = value;
    this.serverOffset = Date.parse(value.server_now) - Date.now();
    if (!value.is_admin) {
      this.admin = null;
      this.adminUnavailable = false;
      return;
    }
    if (includeAdmin) await this.refreshAdmin();
  },
  async refreshAdmin() {
    if (!account || !this.subscription?.is_admin) return;
    const actor = session, offset = this.offset, seq = ++this.adminSequence;
    try {
      const overview = await this.rpc('futebol_admin_overview', { page_offset: offset });
      if (actor !== session || !this.subscription?.is_admin || offset !== this.offset || seq !== this.adminSequence) return;
      this.admin = overview;
      this.adminUnavailable = false;
      const badge = document.getElementById('billingAlertCount');
      if (badge) badge.textContent = String(overview.alerts);
      const mobileBadge = document.getElementById('mobileBillingAlert');
      if (mobileBadge) { mobileBadge.textContent = '🔔 ' + String(overview.alerts); mobileBadge.hidden = !overview.alerts; }
    } catch (error) {
      if (actor === session && this.subscription?.is_admin && seq === this.adminSequence) this.adminUnavailable = true;
      throw error;
    }
  },
  loadAdminInBackground() {
    if (!account || !this.subscription?.is_admin || this.adminPending || Date.now() - this.adminAttemptAt < 60000) return;
    this.adminAttemptAt = Date.now();
    const actor = session;
    const job = this.refreshAdmin();
    this.adminPending = job;
    const repaint = () => { if (actor === session && tab === 'Admin') render(); };
    void job.then(repaint, repaint).finally(() => {
      if (this.adminPending === job) this.adminPending = null;
    }).catch(() => {});
  },
  reset() {
    this.subscription = null; this.admin = null; this.offset = 0; this.message = '';
    this.adminUnavailable = false; this.adminPending = null; this.adminAttemptAt = 0; this.adminSequence++;
  },
  allowed() {
    const s = this.subscription;
    if (!s) return false;
    return s.exempt || Math.max(Date.parse(s.trial_ends_at) || 0, Date.parse(s.paid_until) || 0) > Date.now() + this.serverOffset;
  },
  date(value) { return value ? new Date(value).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—'; },
  status(s) {
    if (s.exempt) return 'Isento';
    if (!s.trial_ends_at) return 'Grupo ainda não criado';
    const now = Date.now() + this.serverOffset;
    if (Date.parse(s.paid_until) > now) return 'Mensalidade em dia';
    if (Date.parse(s.trial_ends_at) > now) return 'Teste grátis';
    return 'Acesso vencido';
  },
  panel() {
    const s = this.subscription;
    if (!account) return '';
    if (!s) return '<section class="card"><h2>Verificação de acesso</h2><p id="accessFeedback" role="status">' +
      esc(currentStatus || 'Conectando…') + '</p><button type="button" onclick="sync()">Tentar novamente</button></section>';
    if (!s.registered && !s.exempt) return '';
    let html = '<section class="card billing-panel"><h2>Assinatura do aplicativo</h2><p><strong>' + esc(this.status(s)) + '</strong></p>';
    if (s.exempt) return html + '<p>Seu acesso é isento de mensalidade.</p></section>';
    return html + '<p>Não estamos iniciando cobranças no momento. Se precisar de ajuda com seu acesso, fale com o suporte.</p><p><a href="mailto:suporte@sodotarp.com.br">Falar com o suporte</a></p></section>';
  },
  adminPanel() {
    if (!this.subscription?.is_admin) return '';
    const data = this.admin;
    if (!data) return this.adminUnavailable
      ? '<section class="card"><p>Painel de cobranças temporariamente indisponível.</p><button type="button" onclick="FutebolBilling.page(0)">Tentar novamente</button></section>'
      : '<section class="card"><p>Carregando administração…</p></section>';
    const rows = data.users.map(user => {
      const payment = user.payment;
      const pending = payment?.status === 'pending';
      const buttonAttrs = ' type="button" data-payment-id="' + esc(payment?.id ?? '') + '"' + (this.working ? ' disabled' : '');
      const buttons = pending ? '<div class="billing-review-actions"><button' + buttonAttrs + ' onclick="FutebolBilling.review(this.dataset.paymentId,true)">Liberar acesso</button> <button' + buttonAttrs + ' onclick="FutebolBilling.review(this.dataset.paymentId,false)">Não localizado</button></div>' : '';
      const paymentLabel = pending ? 'Pix informado · aguarda conferência' : payment?.status === 'confirmed' ? 'Pix confirmado' : payment?.status === 'rejected' ? 'Pix não localizado' : 'Nenhum Pix informado';
      const verification = user.verified ? 'E-mail confirmado' : 'E-mail pendente';
      const group = esc(user.group_name || 'Ainda sem grupo');
      const status = esc(this.status(user));
      const details = [['Cadastro', this.date(user.created_at)], ['Grupo', group], ['E-mail', verification],
        ['Fim do teste', this.date(user.trial_ends_at)], ['Pago até', this.date(user.paid_until)], ['Pix informado em', this.date(payment?.reported_at)]];
      const metadata = '<dl class="billing-mobile-meta">' + details.map(([label,value]) => '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('') + '</dl>';
      const detail = '<details><summary>Detalhes e conferência</summary>' + metadata + '<p>' + esc(paymentLabel) + '</p>' + (buttons || '<p>Nenhum pagamento pendente para liberar.</p>') + '</details>';
      return ['<strong class="billing-user-email">' + esc(user.email) + '</strong>' +
          (user.new_user ? '<br><strong>Novo cadastro</strong>' : '') + '<small class="billing-desktop-verification">' + verification + '</small>' +
          '<div class="billing-mobile-summary"><span>' + status + '</span><span>' + esc(paymentLabel) + '</span></div>',
        this.date(user.created_at), group, status, this.date(user.trial_ends_at), this.date(user.paid_until),
        esc(paymentLabel) + (payment ? '<br>' + this.date(payment.reported_at) : ''), detail];
    });
    return '<section class="card"><h2>Admin · Usuários</h2><p>' + data.alerts + ' alerta(s) de cadastros novos e Pix aguardando conferência.</p><p>Confira o recebimento de R$ 19,99 no seu extrato antes de confirmar. A confirmação libera mais um mês de acesso.</p><button onclick="FutebolBilling.markSeen()">Marcar cadastros como vistos</button> <button onclick="FutebolBilling.page(' + this.offset + ')">Atualizar</button><p role="status">' + esc(this.message) + '</p></section>' +
      (rows.length ? table(['Usuário','Cadastro','Grupo','Situação','Fim do teste','Pago até','Pagamento','Conferência'], rows, 'billing-admin').replace('<table><thead><tr>', '<table role="table" aria-label="Usuários cadastrados"><thead role="rowgroup"><tr role="row">').replaceAll('<th>', '<th scope="col" role="columnheader">').replace('<tbody>', '<tbody role="rowgroup">').replaceAll('<tr>', '<tr role="row">').replaceAll('<td>', '<td role="cell">') : '<section class="card"><p>Nenhum usuário nesta página.</p></section>') +
      '<section class="card"><p>' + data.total + ' usuário(s)</p><button ' + (this.offset === 0 ? 'disabled' : '') + ' onclick="FutebolBilling.page(' + Math.max(0, this.offset - 100) + ')">Anterior</button> <button ' + (this.offset + 100 >= data.total ? 'disabled' : '') + ' onclick="FutebolBilling.page(' + (this.offset + 100) + ')">Próxima</button></section>';
  },
  async page(offset) {
    this.offset = offset;
    try { await this.refresh(); } catch { this.message = 'Não foi possível atualizar a administração.'; }
    render();
  },
  async markSeen() {
    if (!this.admin) return;
    try { await this.rpc('futebol_admin_mark_seen', { seen_at: this.admin.server_now }); await this.refresh(); }
    catch { this.message = 'Não foi possível marcar os cadastros.'; }
    render();
  },
  async review(id, approve) {
    if (!this.subscription?.is_admin) return;
    if (this.working || !confirm(approve ? 'Confirma que recebeu este Pix de R$ 19,99 no extrato? Será liberado mais um mês.' : 'Marcar este Pix como não localizado no extrato?')) return;
    this.working = true;
    render();
    try {
      await this.rpc('futebol_admin_review_pix', { payment_id: id, approve });
      await this.refresh();
      this.message = approve ? 'Pagamento confirmado e acesso renovado.' : 'Pagamento marcado como não localizado.';
    } catch { this.message = 'Não foi possível registrar a conferência. Atualize antes de tentar novamente.'; }
    finally { this.working = false; render(); }
  },
  gate() {
    if (!this.compatibleIdentity()) {
      this.reset();
      $('nav').innerHTML = '';
      $('out').innerHTML = '<section class="card"><h2>Atualização necessária</h2><p>Feche e reabra o aplicativo, ou recarregue a página com internet. As cópias locais foram preservadas.</p><button type="button" onclick="location.reload()">Recarregar página</button></section>';
      $('headerSettings').hidden = true;
      $('headerSignOut').hidden = true;
      $('periodControl').hidden = true;
      return true;
    }
    if (!account) return false;
    if (!this.subscription) {
      $('nav').innerHTML = '<button onclick="leave()">Sair</button>';
      $('out').innerHTML = this.panel();
      return true;
    }
    if (!this.subscription.registered || this.allowed()) return false;
    $('nav').innerHTML = '<button onclick="leave()">Sair</button>';
    $('out').innerHTML = '<section class="card"><h2>Acesso ao aplicativo</h2><p>Não estamos iniciando cobranças no momento. Para ajuda com seu acesso, fale com o suporte.</p><p><a href="mailto:suporte@sodotarp.com.br">Falar com o suporte</a></p></section>' + this.panel();
    return true;
  }
};
