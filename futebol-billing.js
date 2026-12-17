'use strict';
const FutebolBilling = {
  subscription: null,
  admin: null,
  offset: 0,
  serverOffset: 0,
  message: '',
  working: false,
  async rpc(name, args = {}) {
    const client = await getNeonClient();
    const { data, error, status } = await client.rpc(name, args);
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
    if (!s) return '<section class="card"><h2>Verificação de acesso</h2><p role="status">' +
      esc(currentStatus || 'Conectando…') + '</p><button type="button" onclick="sync()">Tentar novamente</button></section>';
    if (!s.registered && !s.exempt) return '';
    let html = '<section class="card billing-panel"><h2>Assinatura do aplicativo</h2><p><strong>' + esc(this.status(s)) + '</strong></p>';
    if (s.exempt) return html + '<p>Seu acesso é isento de mensalidade.</p></section>';
    html += '<p>R$ 19,99 por mês por grupo. Teste grátis de 30 dias.</p><p>Teste até ' + this.date(s.trial_ends_at) + '. Acesso pago até ' + this.date(s.paid_until) + '.</p>';
    html += '<p>Faça um Pix de <strong>R$ 19,99</strong> para a mesma chave do Sodotarp Finance.</p><label>Chave Pix (CNPJ)<input readonly value="66063219000148" aria-label="Chave Pix CNPJ"></label> <button onclick="FutebolBilling.copyPix()">Copiar chave Pix</button>';
    html += '<p>Depois do Pix, clique em “Já paguei”. A liberação acontece após a conferência do recebimento no extrato bancário.</p>';
    if (s.payment?.status === 'pending') html += '<p role="status"><strong>Aguardando conferência do Pix informado em ' + this.date(s.payment.reported_at) + '.</strong></p>';
    else html += (s.payment?.status === 'rejected' ? '<p>O último pagamento informado não foi localizado. Confira a transferência ou fale com o suporte.</p>' : '') + '<button ' + (this.working ? 'disabled' : '') + ' onclick="FutebolBilling.report()">Já paguei</button>';
    return html + '<p role="status">' + esc(this.message) + '</p></section>';
  },
  async copyPix() {
    try { await navigator.clipboard.writeText('66063219000148'); this.message = 'Chave Pix copiada.'; }
    catch { this.message = 'Selecione e copie a chave Pix no campo acima.'; }
    render();
  },
  async report() {
    if (this.working) return;
    this.working = true;
    render();
    const key = 'futebol-pix-request:' + account;
    try {
      const requestId = localStorage.getItem(key) || crypto.randomUUID();
      localStorage.setItem(key, requestId);
      await this.rpc('futebol_report_pix', { request_id: requestId });
      await this.refresh();
      localStorage.removeItem(key);
      this.message = 'Pagamento informado. Aguarde a conferência no extrato.';
    } catch { this.message = 'Não foi possível confirmar o envio. Tente novamente.'; }
    finally { this.working = false; render(); }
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
      const buttons = pending ? '<button ' + (this.working ? 'disabled' : '') + ' onclick="FutebolBilling.review(\'' + esc(payment.id) + '\',true)">Liberar acesso</button> <button ' + (this.working ? 'disabled' : '') + ' onclick="FutebolBilling.review(\'' + esc(payment.id) + '\',false)">Não localizado</button>' : '';
      const paymentLabel = pending ? 'Pix informado · aguarda conferência' : payment?.status === 'confirmed' ? 'Pix confirmado' : payment?.status === 'rejected' ? 'Pix não localizado' : 'Nenhum Pix informado';
      const detail = '<details><summary>Ver usuário</summary><p>' + esc(paymentLabel) + '</p>' + (buttons || '<p>Nenhum pagamento pendente para liberar.</p>') + '</details>';
      return [esc(user.email) + (user.new_user ? '<br><strong>Novo cadastro</strong>' : '') + '<br><small>' + (user.verified ? 'E-mail confirmado' : 'E-mail pendente') + '</small>',
        this.date(user.created_at), esc(user.group_name || 'Ainda sem grupo'), esc(this.status(user)), this.date(user.trial_ends_at), this.date(user.paid_until),
        esc(paymentLabel) + (payment ? '<br>' + this.date(payment.reported_at) : ''), detail];
    });
    return '<section class="card"><h2>Admin · Usuários</h2><p>' + data.alerts + ' alerta(s) de cadastros novos e Pix aguardando conferência.</p><p>Confira o recebimento de R$ 19,99 no seu extrato antes de confirmar. A confirmação libera mais um mês de acesso.</p><button onclick="FutebolBilling.markSeen()">Marcar cadastros como vistos</button> <button onclick="FutebolBilling.page(' + this.offset + ')">Atualizar</button><p role="status">' + esc(this.message) + '</p></section>' +
      table(['Usuário','Cadastro','Grupo','Situação','Fim do teste','Pago até','Pagamento','Conferência'], rows, 'billing-admin') +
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
    if (!account) return false;
    if (!this.subscription) {
      $('nav').innerHTML = '<button onclick="leave()">Sair</button>';
      $('out').innerHTML = this.panel();
      return true;
    }
    if (!this.subscription.registered || this.allowed()) return false;
    $('nav').innerHTML = '<button onclick="leave()">Sair</button>';
    $('out').innerHTML = '<section class="card"><h2>Renove sua assinatura</h2><p>O período de acesso terminou. Informe o Pix para conferência e liberação.</p><p><a href="mailto:cobranca@sodotarp.com.br">Falar sobre cobrança</a></p></section>' + this.panel();
    return true;
  }
};
