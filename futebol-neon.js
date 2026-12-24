'use strict';

const authUrl = 'https://ep-damp-scene-bdb59b6q.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth';
const dataUrl = 'https://ep-damp-scene-bdb59b6q.apirest.c-8.us-east-2.aws.neon.tech/neondb';
let neonModule, neonClient;
const neonIdentityVersion = 'tab-identity-v3';
function identityPairReady() {
  return typeof FutebolBilling !== 'undefined' &&
    FutebolBilling.identityVersion === neonIdentityVersion;
}
function showIdentityVersionMismatch() {
  $('nav').innerHTML = '';
  $('out').innerHTML = '<section class="card"><h2>Atualização necessária</h2><p>Feche e reabra o aplicativo, ou recarregue a página com internet. As cópias locais foram preservadas.</p><button type="button" onclick="location.reload()">Recarregar página</button></section>';
  $('headerSettings').hidden = true;
  $('headerSignOut').hidden = true;
  $('periodControl').hidden = true;
  updateHeaderActions();
  return true;
}
function loadNeonModule() {
  neonModule ??= import('https://esm.sh/@neon/neon-js@0.10.2').catch(error => {
    neonModule = null;
    throw error;
  });
  return neonModule;
}
function getNeonClient() {
  if (!identityPairReady()) return Promise.reject(Error('Atualização necessária'));
  neonClient ??= loadNeonModule()
    .then(({ createClient }) => createClient({ auth: { url: authUrl }, dataApi: { url: dataUrl + '/rest/v1' } }))
    .catch(error => {
      neonClient = null;
      throw error;
    });
  return neonClient;
}
const privateConfigKey = 'app-futebol-prod-config-v1';
let privateConfig;
const legacyKey = 'app-futebol-prod-local-v1';
const sessionKey = 'app-futebol-prod-session-v1';
const cachePrefix = 'app-futebol-prod-cache-v1:';
// Separate from cache/recovery keys: an access denial is not a backup.
const accessDenialPrefix = 'app-futebol-prod-access-denied-v1:';
const cashCorrection = 29;
const creditAmount = 500;
const installment = 50;
const clone = value => JSON.parse(JSON.stringify(value));
const scopedConfigKey = () => account ? privateConfigKey + ':' + account : privateConfigKey;
const read = key => {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
};
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const plain = x => !!x && typeof x === 'object' && !Array.isArray(x);
const validDate = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
const finite = x => typeof x === 'number' && Number.isFinite(x);
const monthly = x => Array.isArray(x) && x.length === 12;
const sameData = (a, b) => {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameData(a[key], b[key]));
};

function validate(data) {
  for (const year of ['2026', '2027']) {
    const d = data?.[year];
    if (!plain(d) || !plain(d.f) || !plain(d.s) ||
        !Array.isArray(d.p) || !d.p.every(p => plain(p) && typeof p.n === 'string' &&
          ['🔴', '🔵'].includes(p.t) && monthly(p.m) && p.m.every(x => x === null || finite(x) || typeof x === 'string')) ||
        !Array.isArray(d.g) || !d.g.every(g => Array.isArray(g) && validDate(g[0]) &&
          g[0].startsWith(year + '-') && [g[1], g[2], g[3]].every(x => x == null || finite(x)) &&
          (g[4] == null || validDate(g[4]))) ||
        !['Horário (Campo)', 'Extra', 'Churrasco'].every(k => monthly(d.f[k])) ||
        !Object.values(d.f).every(x => monthly(x) && x.every(v => v === null || finite(v))) ||
        !Array.isArray(d.fine) || !d.fine.every(x => plain(x) && finite(x.v)) ||
        (d.cashAdjustment != null && !finite(d.cashAdjustment)) ||
        (d.rate != null && !finite(d.rate)) ||
        (d.seasonEnded !== undefined && typeof d.seasonEnded !== 'boolean') ||
        (d.extras != null && (!plain(d.extras) || !Object.values(d.extras).every(list =>
          Array.isArray(list) && list.every(x => plain(x) && finite(x.value)))))) {
      throw Error('O backup não tem o formato esperado para 2026 e 2027.');
    }
  }
  validateTeams(data);
  return data;
}

function normalize(data) {
  validate(data);
  const config = data._appConfig || privateConfig;
  if (!config?.calculationBaseline) throw Error('Configuração privada indisponível. Conecte-se à internet e tente novamente.');
  data._appConfig = config;
  privateConfig = config;
  initial = config.calculationBaseline;
  try { write(scopedConfigKey(), config); } catch {}
  db = data;
  for (const year of ['2026', '2027']) {
    const d = data[year];
    if (!d.cashV2) {
      for (const g of d.g) {
        if (year === '2026' && playedGame(g) && g[0] < '2026-11-01' && !g[4]) {
          g[3] ??= 100;
          g[4] = g[0];
        }
      }
      d.cashV2 = true;
      if (year === '2026') d.cashAdjustment = 110 - totals(d)[4] + (d.cashAdjustment || 0);
    }
    d.f['Lenha/Assador'] ??= Array(12).fill(null);
    const aliases = config.creditAliases?.[year] || [];
    if (!creditSettled(config) && !d.p.some(p => p.creditId === 'chope-2026')) {
      const player = aliases.map(name => d.p.find(p => p.t === '🔴' && p.n.trim().toLowerCase() === name)).find(Boolean);
      if (player) player.creditId = 'chope-2026';
    }
  }
  const current = data['2026'];
  if (!current.cash139Correction) {
    current.cashAdjustment = Math.round(((current.cashAdjustment || 0) + cashCorrection) * 100) / 100;
    current.cash139Correction = true;
  }
  if (!finite(current.closingDraft2026?.amount)) current.closingDraft2026 = { description: 'Chope do encerramento', amount: creditAmount, method: 'Compensação de mensalidades' };
  const next = data['2027'];
  if (!next.calendarSeeded) {
    for (const game of initial['2027'].g) {
      if (!next.g.some(g => g[0] === game[0])) next.g.push([...game]);
    }
    next.g.sort((a, b) => a[0].localeCompare(b[0]));
    next.calendarSeeded = true;
  }
  return data;
}

function creditSettled(config = db?._appConfig) {
  return config?.creditSettlement?.creditId === 'chope-2026' && config.creditSettlement.status === 'sponsorship';
}

function creditMonth(player, year, index) {
  if (!Number.isInteger(index) || index < 0 || index > 11) return false;
  if (creditSettled()) return false;
  return player.creditId === 'chope-2026' &&
    ((year === '2026' && index === 11) || (year === '2027' && index < 9));
}

function currentMonth() {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit'
  }).formatToParts();
  return parts.find(p => p.type === 'year').value + '-' + parts.find(p => p.type === 'month').value;
}

function creditDue(year, index) {
  return year + '-' + String(index + 1).padStart(2, '0') <= currentMonth();
}

function cashRecorded(player, index) {
  return finite(player.m[index]) && player.m[index] > 0;
}

function creditLabel(player, year, index) {
  if (!creditMonth(player, year, index)) return '';
  if (cashRecorded(player, index)) return money(player.m[index]) + ' recebido · conferir compensação';
  return creditDue(year, index) ? 'Quitada por crédito · ' + money(installment) : 'Compensação programada · ' + money(installment);
}

function remainingCredit() {
  if (creditSettled()) return 0;
  let used = 0;
  for (const year of ['2026', '2027']) {
    const player = db[year].p.find(p => p.creditId === 'chope-2026');
    if (!player) continue;
    for (let i = 0; i < 12; i++) {
      if (creditMonth(player, year, i) && creditDue(year, i) && !cashRecorded(player, i)) used += installment;
    }
  }
  return creditAmount - used;
}

function creditSummary() {
  if (creditSettled()) {
    const settlement = db._appConfig.creditSettlement;
    return '<p>' + esc(settlement.displayName || '') + ' · Crédito do chope encerrado por patrocínio de ' + money(settlement.amount) +
      ', sem entrada de dinheiro no caixa. Mensalidades cobradas normalmente desde dezembro de 2026.</p>';
  }
  if (!db._appConfig?.creditDisplayName) return '';
  return '<p>' + esc(db._appConfig?.creditDisplayName || '') + ' · Crédito de ' + money(creditAmount) +
    ' · Saldo restante ' + money(remainingCredit()) +
    ' · Compensação até setembro de 2027. Cobrança normal a partir de outubro de 2027.</p>';
}

function closingSummary(d) {
  if (!db._appConfig?.creditDisplayName && !creditSettled()) return '';
  const bbq = d.f.Churrasco[11] || 0;
  const chope = d.closingDraft2026.amount;
  return '<p>Encerramento: ' + money(bbq + chope) + ' · Churrasco ' + money(bbq) +
    ' · Chope ' + money(chope) + (creditSettled()
      ? ' coberto por patrocínio, sem movimentação de caixa nem compensação de mensalidades.'
      : ' a compensar nas mensalidades de ' + esc(db._appConfig?.creditDisplayName || '') + '.') + '</p>';
}

let session = read(sessionKey);
let account = session?.user?.id || null;
let cache = account ? read(cachePrefix + account) : null;
let mode = account ? 'loading' : 'local';
let currentStatus = '';
let lastVerifiedSync = null;
const lastSyncKey = () => cachePrefix + account + ':ultima-sincronizacao';
function verifiedSyncLabel() {
  const time = lastVerifiedSync ?? (account ? read(lastSyncKey()) : null);
  if (!account || !Number.isFinite(time) || time < 0 || time > Date.now()) return 'Ainda não confirmada neste aparelho.';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(time);
}
function markVerifiedSync() {
  if (!account || !cache?.payload || cache.dirty || mode !== 'ready') return;
  lastVerifiedSync = Date.now();
  try { write(lastSyncKey(), lastVerifiedSync); } catch {}
  const detail = $('lastVerifiedSync');
  if (detail) detail.textContent = verifiedSyncLabel();
}
let timer;
let busy = false;
let conflicting = false;
let groupRegistrationPending = false;
let lastCacheWrite = cache;
const accessDenialKey = () => accessDenialPrefix + account;
function rememberedDenial() {
  // If local storage cannot be read, do not assume we have no denial marker.
  if (!account) return null;
  try {
    const local = localStorage.getItem(accessDenialKey());
    if (local !== null) return local;
  } catch { return 'storage-unavailable'; }
  // If writing the durable marker failed previously, keep a tab-local fallback.
  try { return sessionStorage.getItem(accessDenialKey()); }
  catch { return null; }
}
function hideDeniedGroup(resetBilling = true) {
  mode = 'unauthorized';
  groupRegistrationPending = false;
  db = null;
  conflicting = false;
  if (resetBilling && typeof FutebolBilling !== 'undefined') FutebolBilling.reset();
}
function rememberDenial(resetBilling = true) {
  if (account) {
    // A new marker identifies a denial observed while another tab checks access.
    const marker = Date.now() + ':' + Math.random().toString(36).slice(2);
    try { localStorage.setItem(accessDenialKey(), marker); }
    catch { try { sessionStorage.setItem(accessDenialKey(), marker); } catch {} }
  }
  hideDeniedGroup(resetBilling);
}
function openCachedGroup() {
  if (rememberedDenial() !== null) {
    hideDeniedGroup();
    tab = 'Configurações';
    return false;
  }
  return restoreCachedGroup();
}
const recoveryKey = () => cachePrefix + account + ':recuperacao:' + Date.now() + ':' + Math.random().toString(36).slice(2);

function status(message) {
  currentStatus = message;
  $('saveStatus').textContent = message;
  const feedback = $('loginFeedback');
  if (feedback) feedback.textContent = message;
  const accessFeedback = $('accessFeedback');
  if (accessFeedback) accessFeedback.textContent = message;
}

function hasCurrentLocalCopy() {
  if (!account || !cache?.payload) return false;
  const local = read(cachePrefix + account);
  return !!local?.payload && sameData(local.payload, cache.payload);
}

function waitingToSync() {
  return navigator.onLine
    ? 'Salvo neste aparelho · aguardando sincronização'
    : 'Salvo neste aparelho · sem internet para sincronizar';
}

function showOfflineStatus() {
  if (!account || showProtectedCache() || conflicting || mode === 'migration' || mode === 'unauthorized') return;
  if (typeof FutebolBilling !== 'undefined' && !FutebolBilling.subscription) {
    status('Sem internet · conecte-se para verificar seu acesso');
  } else if (cache?.dirty) {
    status(hasCurrentLocalCopy() ? waitingToSync() : 'Sem internet · alterações não confirmadas neste aparelho');
  } else {
    status(db && hasCurrentLocalCopy() ? 'Sem internet · exibindo a cópia deste aparelho' : 'Sem internet');
  }
}

function restoreCachedGroup() {
  if (!cache || !privateConfig) return false;
  const previousConfig = privateConfig, previousInitial = initial;
  try {
    const original = clone(cache.payload);
    db = normalize(clone(cache.payload));
    cache.payload = db;
    cache.dirty = cache.dirty || !sameData(original, db);
    mode = 'ready';
    return true;
  } catch {
    db = null;
    privateConfig = previousConfig;
    initial = previousInitial;
    tab = 'Configurações';
    try {
      // Preserve exact bytes, separately from backups that the app can restore.
      const cacheKey = cachePrefix + account;
      const raw = localStorage.getItem(cacheKey);
      if (raw === null || !sameData(JSON.parse(raw), cache)) throw Error('Cópia local alterada');
      const quarantineKey = cacheKey + ':quarentena:' + Date.now() + ':' + Math.random().toString(36).slice(2);
      localStorage.setItem(quarantineKey, raw);
      if (localStorage.getItem(quarantineKey) !== raw) throw Error('Cópia local não preservada');
      lastCacheWrite = cache;
      cache = null;
      mode = 'loading';
    } catch {
      // If storage is full, leave the original key untouched. Never upload it.
      mode = 'cache-protected';
    }
    return false;
  }
}
function showProtectedCache() {
  if (mode !== 'cache-protected') return false;
  status('Não foi possível abrir a cópia local. Ela foi preservada neste aparelho. Fale com o suporte antes de limpar o armazenamento.');
  render();
  return true;
}

// The SDK may share authentication through browser cookies across tabs.
function accountBindingCurrent(actor = session) {
  if (!actor?.user?.id || actor !== session || account !== actor.user.id) return false;
  if (read(sessionKey)?.user?.id === actor.user.id) return true;
  // Do not sign out the SDK or erase another tab's session/cache.
  resetLocalSession('A conta mudou em outra aba. Entre novamente para acessar seu grupo.', true);
  return false;
}

function requireAccountBinding(actor) {
  if (!accountBindingCurrent(actor)) throw Object.assign(Error('Sessão desta aba mudou'), { identityChanged: true });
}

function persist() {
  try {
    if (account) {
      const key = cachePrefix + account;
      const existing = read(key);
      if (existing?.dirty && !sameData(existing, lastCacheWrite) && !sameData(existing.payload, cache.payload)) {
        write(recoveryKey(), existing.payload);
      }
      write(key, cache);
      lastCacheWrite = clone(cache);
    }
    else write(legacyKey, db);
    return true;
  } catch {
    status('Armazenamento indisponível · exporte um backup');
    return false;
  }
}

function canEdit() {
  if (account && typeof FutebolBilling !== 'undefined' && !FutebolBilling.allowed()) {
    alert('Verifique sua assinatura em Ajuda e assinatura, nas Configurações.');
    return false;
  }
  if (!account || (mode === 'ready' && !conflicting)) return true;
  alert('Abra Configurações para concluir a migração ou resolver a sincronização.');
  return false;
}

function save() {
  if (!account) {
    if (persist()) status('Salvo neste aparelho');
    return;
  }
  cache.payload = db;
  cache.dirty = true;
  if (persist()) status(waitingToSync());
  clearTimeout(timer);
  timer = setTimeout(sync, 450);
}

async function readCloud(columns, actor = session) {
  requireAccountBinding(actor);
  const client = await getNeonClient();
  requireAccountBinding(actor);
  const { data, error, status } = await client.from('futebol_state').select(columns);
  requireAccountBinding(actor);
  if (error) throw Object.assign(Error(error.message), { httpStatus: status });
  return data;
}

async function saveCloud(expectedRevision, snapshot, actor = session) {
  requireAccountBinding(actor);
  const client = await getNeonClient();
  requireAccountBinding(actor);
  const { data, error, status } = await client.rpc('futebol_save_state', {
    expected_revision: expectedRevision, snapshot
  });
  requireAccountBinding(actor);
  if (error) throw Object.assign(Error(error.message), { httpStatus: status });
  return data;
}

function openLegacy(seed = null) {
  // The original appliance-wide legacy key has no account identity.
  // Preserve it unchanged; never display or migrate it into an authenticated
  // group automatically. Only an account-scoped server seed is eligible here.
  if (!seed?._appConfig?.calculationBaseline) return null;
  try {
    return normalize(clone(seed));
  } catch {
    return null;
  }
}

function showRemote(remote) {
  const received = validate(remote.payload);
  const configured = normalize(clone(received));
  cache = { revision: remote.revision, payload: received, dirty: false };
  db = configured;
  mode = 'ready';
  const normalized = !sameData(db, received);
  cache.payload = db;
  cache.dirty = normalized;
  if (persist()) {
    if (!normalized) markVerifiedSync();
    status(normalized ? waitingToSync() : 'Sincronizado com o servidor');
  }
  render();
}

async function sync() {
  if (!account || busy || conflicting || !accountBindingCurrent()) return;
  const actor = session;
  if (!navigator.onLine) {
    showOfflineStatus();
    return;
  }
  busy = true;
  let refreshAdminAfterSync = false;
  let accessVerified = false;
  const denialAtStart = rememberedDenial();
  if (denialAtStart !== null && mode !== 'unauthorized') {
    hideDeniedGroup();
    render();
  }
  const accessWasDenied = mode === 'unauthorized';
  let billingRevealed = false;
  const accessChanged = () => rememberedDenial() !== denialAtStart || (!accessWasDenied && mode === 'unauthorized');
  const requireFreshAccess = () => {
    hideDeniedGroup();
    status('Acesso precisa ser verificado novamente · tente sincronizar');
    render();
  };
  try {
    if (typeof FutebolBilling !== 'undefined') {
      const billingWasUnknown = !FutebolBilling.subscription;
      await FutebolBilling.refresh({ includeAdmin: false });
      requireAccountBinding(actor);
      if (FutebolBilling.subscription?.registered && !FutebolBilling.allowed()) {
        status('Assinatura vencida · confira as instruções de pagamento');
        render();
        return;
      }
      // During a fresh connection do not reveal a cached group before the
      // state read answers. A generic failure still permits the ordinary cache fallback.
      billingRevealed = billingWasUnknown;
      if (!billingWasUnknown && (tab === 'Admin' || tab === 'Configurações')) render();
    }
    if (showProtectedCache()) return;
    const rows = await readCloud('revision,payload', actor);
    requireAccountBinding(actor);
    if (rows.length !== 1) {
      rememberDenial(false);
      groupRegistrationPending = rows.length === 0;
      $('nav').innerHTML = '';
      status(groupRegistrationPending ? 'Configure seu grupo para começar' : 'Conta sem acesso ao Sodotarp Futebol');
      render();
      return;
    }
    if (accessChanged()) {
      requireFreshAccess();
      return;
    }
    groupRegistrationPending = false;
    accessVerified = true;
    try { localStorage.removeItem(accessDenialKey()); } catch {}
    try { sessionStorage.removeItem(accessDenialKey()); } catch {}
    // Keep the observed marker after cleanup (storage can reject removal).
    // Do not let an in-flight write/recovery revive UI after a newer denial.
    const markerAfterRead = rememberedDenial();
    const newlyDenied = () => mode === 'unauthorized' || rememberedDenial() !== markerAfterRead;
    const remote = rows[0];
    refreshAdminAfterSync = typeof FutebolBilling !== 'undefined' && FutebolBilling.subscription?.is_admin;
    if (remote.payload?._appConfig) {
      privateConfig = remote.payload._appConfig;
      try { write(scopedConfigKey(), privateConfig); } catch {}
    }
    if (cache && !db && privateConfig) {
      restoreCachedGroup();
      if (showProtectedCache()) return;
    }
    if (cache?.dirty && (!db || !privateConfig?.calculationBaseline || !cache.payload?._appConfig?.calculationBaseline)) {
      // An old scoped draft without its own config is not safe to upload,
      // even if the server revision matches. Wait for an authoritative
      // configuration for this account and leave the original draft intact.
      status('Configuração deste grupo indisponível · alterações locais preservadas');
      render();
      return;
    }
    if (cache?.dirty && remote.revision !== cache.revision) {
      if (sameData(remote.payload, clone(cache.payload))) {
        showRemote(remote);
      } else {
        conflicting = true;
        status('Conflito · abra Configurações');
        if (tab === 'Configurações') render();
      }
      return;
    }
    if (cache?.dirty) {
      const snapshot = clone(cache.payload);
      if (!snapshot._appConfig && privateConfig) snapshot._appConfig = privateConfig;
      const revision = await saveCloud(cache.revision, snapshot, actor);
      requireAccountBinding(actor);
      if (newlyDenied()) { requireFreshAccess(); return; }
      if (revision === null) {
        conflicting = true;
        status('Conflito · abra Configurações');
        if (tab === 'Configurações') render();
        return;
      }
      cache.revision = revision;
      cache.dirty = !sameData(clone(cache.payload), snapshot);
      mode = 'ready';
      if (persist()) {
        if (!cache.dirty) markVerifiedSync();
        status(cache.dirty ? waitingToSync() : 'Sincronizado com o servidor');
      }
      if (tab === 'Configurações') render();
    } else if (remote.revision === 0) {
      if (mode !== 'migration' || !db) {
        const seeds = await readCloud('legacy_seed', actor);
        requireAccountBinding(actor);
        if (newlyDenied()) { requireFreshAccess(); return; }
        if (seeds.length !== 1) {
          rememberDenial(false);
          status('Não foi possível validar o acesso desta conta · tente novamente');
          render();
          return;
        }
        const seed = seeds[0].legacy_seed;
        mode = 'migration';
        db = openLegacy(seed);
        tab = 'Configurações';
        status(db ? 'Aguardando migração' : 'Configuração do grupo indisponível · os dados locais antigos foram preservados');
        render();
      }
    } else if (cache?.revision !== remote.revision || mode !== 'ready') {
      if (mode !== 'ready' || (!document.querySelector('#gameForm:not(:empty), #fineForm:not(:empty), #grillForm:not(:empty), #teamPositionPicker, #player-form:not(:empty)') &&
          !document.activeElement?.matches('input, select, textarea'))) showRemote(remote);
      else status('Atualização disponível no servidor · finalize a edição');
    } else {
      markVerifiedSync();
      status('Sincronizado com o servidor');
    }
  } catch (error) {
    refreshAdminAfterSync = false;
    if (error.identityChanged || !accountBindingCurrent(actor)) return;
    // The other tab may have observed a denial while this tab awaited a
    // generic network/server failure. Do not reveal the fallback in that case.
    if (!accessVerified && accessChanged() && Number(error.httpStatus) !== 401 && Number(error.httpStatus) !== 403) {
      requireFreshAccess();
      return;
    }
    if (Number(error.httpStatus) === 401) {
      if (!cache?.dirty || persist()) resetLocalSession('Sua sessão expirou. Entre novamente.');
      else render();
    } else {
      if (Number(error.httpStatus) === 403) {
        // Denial of the access-check itself is not an offline failure.
        // Hide group data until revalidation. Preserve the local dirty cache.
        // A later operation (for example a write RPC) can be forbidden even
        // after the group read succeeded; that alone is not access revocation.
        if (!accessVerified) {
          rememberDenial();
        }
        status('Não foi possível validar o acesso desta conta · tente novamente');
        if (!accessVerified) render();
      } else if (!navigator.onLine) {
        showOfflineStatus();
      } else {
        const localCopy = hasCurrentLocalCopy();
        status(cache?.dirty
          ? localCopy ? 'Salvo neste aparelho · falha na sincronização' : 'Falha na sincronização · alterações não confirmadas neste aparelho'
          : db && localCopy ? 'Falha na sincronização · exibindo a cópia deste aparelho' : 'Não foi possível conectar ao servidor');
      }
      if (typeof FutebolBilling !== 'undefined' && !FutebolBilling.subscription) render();
    }
  } finally {
    busy = false;
    // If the verified group reused an identical cached revision, no ordinary
    // render may have happened. Replace the verification screen only after
    // the group read succeeded and a valid group is available again.
    if (actor === session && (accessWasDenied && accessVerified || billingRevealed) && db && mode === 'ready') render();
    if (actor === session && refreshAdminAfterSync) FutebolBilling.loadAdminInBackground();
  }
}

const supportLink = '<a href="mailto:suporte@sodotarp.com.br">Suporte</a>';
const billingLink = '<a href="mailto:cobranca@sodotarp.com.br">Cobrança</a>';


function syncPanel() {
  const title = '<div class="card"><h2>Conta e sincronização</h2>';
  if (!account) {
    const feedback = ['Entre para acessar seu grupo', ''].includes(currentStatus) ? '' : currentStatus;
    return '<div class="auth-layout"><section class="auth-intro"><p class="auth-kicker">Seu grupo, organizado</p>' +
      '<h2>Seu futebol,<br>em dia.</h2><p>Menos tempo nas contas.<br>Mais tempo dentro de campo.</p>' +
      '<div class="auth-benefits"><span><i class="benefit-check" aria-hidden="true">✓</i>Mensalidades e caixa em um só lugar</span>' +
      '<span><i class="benefit-check" aria-hidden="true">✓</i>Jogos, resultados e escala de assadores</span>' +
      '<span><i class="benefit-check" aria-hidden="true">✓</i>Seus dados sincronizados entre aparelhos</span></div></section>' +
      '<section class="card auth-card"><h1>Entre no Sodotarp Futebol</h1><p class="auth-caption">Acesse sua conta para cuidar do seu grupo.</p>' +
      '<form class="auth-form" onsubmit="login(event)"><label>E-mail<input name="email" type="email" autocomplete="username" placeholder="seu@email.com" required></label>' +
      '<label for="loginPassword">Senha</label><div class="password-field"><input id="loginPassword" name="password" type="password" autocomplete="current-password" placeholder="Sua senha" required maxlength="128">' +
      '<button class="password-toggle" type="button" aria-controls="loginPassword" aria-label="Mostrar senha" aria-pressed="false" onclick="togglePassword(this)">Mostrar</button></div>' +
      '<a class="auth-forgot" href="./senha.html">Esqueci minha senha</a><button type="submit">Entrar</button></form>' +
      '<p id="loginFeedback" class="auth-feedback" role="status" aria-live="polite">' + esc(feedback) + '</p>' +
      '<p class="auth-legacy">Já tem acesso por código? <a href="./senha.html?modo=criar">Criar minha senha</a></p>' +
      '<details class="auth-alternative"><summary>Entrar com código por e-mail</summary><p>Você também pode entrar sem senha, usando um código de uso único.</p>' +
      '<form class="auth-form" onsubmit="loginWithCode(event)"><label>E-mail<input name="email" type="email" autocomplete="username" required></label>' +
      '<label>Código<input name="otp" inputmode="numeric" autocomplete="one-time-code"></label>' +
      '<button type="submit">Enviar código ou entrar</button></form></details>' +
      '<p class="auth-footer">Novos cadastros estão pausados. O acesso de novos grupos depende de aprovação.</p>' +
      '<section class="trial-request" aria-label="Demonstração"><a href="https://sodotarp.com.br/demonstracoes/futebol.html" aria-describedby="trial-request-note">Conhecer a demonstração</a><p id="trial-request-note">Novos pedidos de teste estão temporariamente pausados. A demonstração não exige cadastro.</p></section>' +
      '<div data-install-app="instalar-instrucoes-login" hidden></div>' +
      '</section></div>';
  }
  if (groupRegistrationPending) return title +
    '<h3>Novos grupos estão pausados</h3><p>Se você já usa o app e precisa de ajuda para acessar seu grupo, fale com o suporte.</p><p>' + supportLink + '</p>' +
    '<button onclick="leave()">Sair</button></div>';
  let actions = '<button onclick="sync()">Sincronizar agora</button>';
  if (mode === 'migration') actions = db ?
    '<p>Confira os registros desta conta antes de migrar. Uma cópia antiga sem identificação de conta fica preservada neste aparelho e não é aberta automaticamente. Se tiver um backup do próprio grupo, restaure o arquivo antes de confirmar o envio.</p>' +
    '<button onclick="migrate()">Migrar dados deste grupo</button>' :
    '<p>Não foi possível identificar a configuração inicial desta conta. A cópia antiga permanece preservada neste aparelho. Fale com o suporte para recuperar seus dados sem misturar grupos.</p>' +
    '<button onclick="sync()">Sincronizar agora</button>';
  if (conflicting) actions =
    '<p>Outro aparelho salvou uma versão diferente. Exporte o backup local abaixo antes de consultar a versão da nuvem.</p>' +
    '<button onclick="recoverCloud()">Guardar cópia local e abrir versão da nuvem</button>';
  return (typeof FutebolBilling !== 'undefined' ? FutebolBilling.panel() : '') + '<div class="card"><h2>Ajuda</h2><p>Para dúvidas sobre a conta, fale com o suporte.</p><div data-install-app="instalar-instrucoes-ajuda" hidden></div></div>' + title + '<p>' + esc(session?.user?.email || '') + '</p><p>Última sincronização confirmada: <span id="lastVerifiedSync">' + esc(verifiedSyncLabel()) + '</span></p>' + actions +
    recoveryLinks() + '<p><a href="./senha.html">Criar ou alterar senha</a></p><p>' + supportLink + ' · ' + billingLink + '</p><p data-sodotarp-return hidden><a href="https://sodotarp.com.br/" target="_blank" rel="noopener noreferrer" aria-label="Voltar ao site Sodotarp (abre em nova aba)" title="Abre em nova aba; o aplicativo fica aberto">Voltar ao site Sodotarp</a></p></div>';
}

function togglePassword(button) {
  const input = document.getElementById(button.getAttribute('aria-controls'));
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  button.textContent = show ? 'Ocultar' : 'Mostrar';
  button.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
  button.setAttribute('aria-pressed', String(show));
}

async function finishLogin(result, form) {
  if (!result?.user?.id) throw Error('Login indisponível');
    const data = { user: { id: result.user.id, email: result.user.email } };
    const previousAccount = read('futebol-auth-v1')?.user;
    // Email equality alone is not proof that two different account IDs own
    // the same old cloud copy. Preserve the old key without copying it.
    if (previousAccount?.id === data.user.id && previousAccount.email?.toLowerCase() === data.user.email?.toLowerCase()) {
      const previous = read('futebol-cloud-v1:' + previousAccount.id);
      const recovery = cachePrefix + data.user.id + ':supabase-pendente';
      if (previous?.dirty && previous.payload && !read(recovery)) {
        write(recovery, validate(previous.payload));
      }
    }
    write(sessionKey, data);
    form.reset();
    session = data;
    account = data.user.id;
    cache = read(cachePrefix + account);
    lastCacheWrite = cache;
    mode = 'loading';
    db = null;
    privateConfig = cache?.payload?._appConfig || read(scopedConfigKey());
    if (typeof FutebolBilling !== 'undefined') FutebolBilling.reset();
    openCachedGroup();
    if (!db) $('nav').innerHTML = '';
    status('Conectando');
    render();
    await sync();
}

let loginGeneration = 0, sharedIdentityEpoch = 0;
function beginLoginAttempt() {
  return { generation: ++loginGeneration, epoch: sharedIdentityEpoch, shared: localStorage.getItem(sessionKey) };
}
function currentLoginAttempt(attempt) {
  try {
    return attempt && attempt.generation === loginGeneration &&
      attempt.epoch === sharedIdentityEpoch && attempt.shared === localStorage.getItem(sessionKey);
  } catch { return false; }
}
function obsoleteLogin(attempt) {
  if (!account && attempt?.generation === loginGeneration) {
    status('A conta mudou durante a entrada. Tente entrar novamente.');
  }
}

async function login(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const fields = new FormData(form);
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Entrando…';
  status('Verificando seu acesso…');
  let attempt;
  try {
    attempt = beginLoginAttempt();
    const client = await getNeonClient();
    if (!currentLoginAttempt(attempt)) return obsoleteLogin(attempt);
    const email = String(fields.get('email') || '').trim();
    const password = String(fields.get('password') || '');
    const { data, error } = await client.auth.signIn.email({ email, password, rememberMe: true });
    if (!currentLoginAttempt(attempt)) return obsoleteLogin(attempt);
    if (error || !data?.user?.id) {
      status(error?.code === 'EMAIL_NOT_VERIFIED'
        ? 'Confirme seu e-mail pelo link recebido antes de entrar.'
        : 'E-mail ou senha incorretos. Se já usava o app com código, use Já uso o app: criar senha.');
      return;
    }
    await finishLogin(data, form);
  } catch {
    if (attempt && !currentLoginAttempt(attempt)) return obsoleteLogin(attempt);
    status('Não foi possível entrar. Confira sua conexão e tente novamente.');
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

async function loginWithCode(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const fields = new FormData(form);
  button.disabled = true;
  let attempt;
  try {
    attempt = beginLoginAttempt();
    const client = await getNeonClient();
    if (!currentLoginAttempt(attempt)) return obsoleteLogin(attempt);
    const email = String(fields.get('email') || '').trim();
    const otp = String(fields.get('otp') || '').trim();
    if (!otp) {
      const { error } = await client.auth.emailOtp.sendVerificationOtp({ email, type: 'sign-in' });
      if (!currentLoginAttempt(attempt)) return obsoleteLogin(attempt);
      if (error) throw error;
      status('Confira seu e-mail e informe o código recebido.');
      form.elements.otp.focus();
      return;
    }
    const { data, error } = await client.auth.signIn.emailOtp({ email, otp });
    if (!currentLoginAttempt(attempt)) return obsoleteLogin(attempt);
    if (error || !data?.user?.id) throw Error('Código inválido');
    await finishLogin(data, form);
  } catch {
    if (attempt && !currentLoginAttempt(attempt)) return obsoleteLogin(attempt);
    status('Não foi possível entrar com o código. Confira o código, o e-mail e a conexão.');
  } finally {
    button.disabled = false;
  }
}

async function leave() {
  if (!accountBindingCurrent()) return;
  const actor = session;
  if (busy) return alert('Aguarde a sincronização terminar.');
  if (cache?.dirty && !confirm('Há alterações pendentes. Elas ficarão neste aparelho até você entrar novamente. Sair?')) return;
  clearTimeout(timer);
  if (navigator.onLine) {
    busy = true;
    try { const client = await getNeonClient(); requireAccountBinding(actor); await client.auth.signOut(); }
    catch { /* The stored session can still be removed if the server is unavailable. */ }
    finally { busy = false; }
  }
  if (accountBindingCurrent(actor)) resetLocalSession('Entre para acessar seu grupo');
}

function resetLocalSession(message, preserveSharedSession = false) {
  loginGeneration++;
  clearTimeout(timer);
  if (!preserveSharedSession) try { localStorage.removeItem(sessionKey); } catch {}
  if (typeof FutebolBilling !== 'undefined') FutebolBilling.reset();
  session = account = cache = null;
  lastVerifiedSync = null;
  conflicting = false;
  groupRegistrationPending = false;
  lastCacheWrite = null;
  mode = 'local';
  db = null;
  privateConfig = null;
  initial = null;
  status(message);
  render();
}

function migrate() {
  if (mode !== 'migration' || !db || busy || !navigator.onLine) return;
  if (!confirm('Confirma o envio da versão exibida? No primeiro envio, escolha o iPhone com os registros mais recentes.')) return;
  try {
    write(cachePrefix + account + ':pre-migracao', clone(db));
    cache = { revision: 0, payload: db, dirty: true };
    if (!persist()) return;
    return sync();
  } catch {
    status('Falha ao guardar backup · migração interrompida');
  }
}

async function recoverCloud() {
  if (!accountBindingCurrent() || mode === 'unauthorized' || rememberedDenial() !== null || !conflicting || busy || !confirm('Guardar a versão local para recuperação e abrir a versão da nuvem?')) return;
  const actor = session;
  busy = true;
  try {
    write(cachePrefix + account + ':conflito:' + Date.now(), cache.payload);
    const rows = await readCloud('revision,payload', actor);
    requireAccountBinding(actor);
    if (rows.length !== 1) {
      rememberDenial(false);
      status('Não foi possível validar o acesso desta conta · tente novamente');
      render();
      return;
    }
    if (mode === 'unauthorized' || rememberedDenial() !== null) {
      hideDeniedGroup();
      status('Acesso precisa ser verificado novamente · tente sincronizar');
      render();
      return;
    }
    showRemote(rows[0]);
    conflicting = false;
    render();
  } catch (error) {
    if (error.identityChanged || !accountBindingCurrent(actor)) return;
    if (Number(error.httpStatus) === 403) {
      rememberDenial();
      status('Não foi possível validar o acesso desta conta · tente novamente');
      render();
    } else status('Falha ao recuperar · versão local preservada');
  } finally {
    busy = false;
  }
}

function recoveryLinks() {
  if (mode === 'unauthorized') return '';
  const prefix = cachePrefix + account + ':';
  const keys = Object.keys(localStorage).filter(key => key.startsWith(prefix)).sort();
  if (!keys.length) return '';
  return '<details><summary>Cópias de recuperação neste aparelho</summary>' + keys.map((key, index) =>
    '<p><button onclick="downloadRecovery(' + index + ')">Baixar cópia ' + (index + 1) + ' · ' + esc(key.slice(prefix.length).split(':')[0]) + '</button></p>').join('') + '</details>';
}

function downloadRecovery(index) {
  if (mode === 'unauthorized') return;
  const keys = Object.keys(localStorage).filter(key => key.startsWith(cachePrefix + account + ':')).sort();
  const payload = read(keys[index]);
  if (payload) download(payload, 'futebol-recuperacao-' + (index + 1) + '.json');
}

function backup() { download(db, 'futebol-backup.json'); }

function download(data, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// Strict validation belongs to explicit restore only: don't make historical
// cloud/cache loading reject records that older releases already accepted.
function previewBackupRestore(data) {
  validate(data);
  const years=['2026','2027'], warnings=new Set(), counts=[], today=fieldPaymentToday();
  const invalid=(year,field)=>{throw Error(year+': '+field+'.');};
  const nonNegative=value=>finite(value)&&value>=0;
  const nonBlank=value=>typeof value==='string'&&value.trim().length>0;
  for(const year of years){
    const d=data[year], games=new Set();
    d.p.forEach((player,i)=>{
      if(!nonBlank(player.n))invalid(year,'jogador '+(i+1)+' sem nome');
      if(player.v!=null&&finite(player.v)&&player.v<0)invalid(year,'mensalidade de referência negativa no jogador '+(i+1));
      if(player.v!=null&&!finite(player.v))warnings.add('Há valores de referência antigos fora do formato numérico.');
      player.m.forEach((amount,m)=>{
        if(typeof amount==='number'&&!nonNegative(amount))invalid(year,'mensalidade negativa no jogador '+(i+1)+', mês '+(m+1));
        if(typeof amount==='string'&&!['','Isento','Parou'].includes(amount))warnings.add('Há situações antigas de mensalidade a conferir.');
      });
    });
    d.g.forEach((game,i)=>{
      const label='jogo '+(i+1), score=game.slice(1,3);
      if(!civilDate(game[0],year))invalid(year,label+' com data de jogo inválida');
      if(score.some(value=>value!=null&&(!Number.isSafeInteger(value)||value<0))||
        (game[1]==null)!==(game[2]==null))invalid(year,label+' com placar inválido');
      if(game[3]!=null&&!nonNegative(game[3]))invalid(year,label+' com custo de campo negativo');
      if(game[4]!=null){
        if(!civilDate(game[4],game[4].slice(0,4)))invalid(year,label+' com data de pagamento inválida');
        if(!playedGame(game))invalid(year,label+' com baixa e sem placar completo');
        if(!game[4].startsWith(year+'-'))warnings.add('Há baixas antigas registradas em outro exercício; nenhum valor será corrigido automaticamente.');
        if(game[4]>today)warnings.add('Há baixas antigas datadas no futuro; confira antes de restaurar.');
      }
      const key=JSON.stringify([game[0],game[1]??null,game[2]??null]);
      if(games.has(key))warnings.add('Há jogos antigos com data e placares iguais; nenhuma duplicata será removida automaticamente.');
      games.add(key);
    });
    d.fine.forEach((row,i)=>{
      if(!nonBlank(row.n)||!nonBlank(row.reason))invalid(year,'multa '+(i+1)+' sem jogador ou motivo');
      if(!finite(row.v)||row.v<=0)invalid(year,'multa '+(i+1)+' sem valor positivo');
      if(row.paid!==undefined&&row.paid!==null&&typeof row.paid!=='boolean')invalid(year,'multa '+(i+1)+' com situação de recebimento inválida');
    });
    if(d.rate!=null&&!nonNegative(d.rate))invalid(year,'valor de referência do campo negativo');
    for(const [category,values] of Object.entries(d.f)){
      if(values.some(value=>typeof value==='number'&&value<0)){
        // Older aggregate balances can include signed carried values. Keep
        // those explicit legacy balances and cash/opening adjustments intact.
        if(category==='Outras Entradas/Saldos')warnings.add('Há saldo agregado antigo negativo; confira a origem antes de restaurar.');
        else invalid(year,'valor financeiro negativo em uma categoria de despesas ou receitas');
      }
    }
    for(const [key,description] of [['extras','despesa extra'],['otherIncome','entrada'],['otherIncomeNonCash','benefício']]){
      const detail=d[key];
      if(detail==null)continue;
      if(!plain(detail))invalid(year,'detalhes de '+description+' inválidos');
      for(const [month,rows] of Object.entries(detail)){
        if(!/^(?:[0-9]|1[01])$/.test(month)||!Array.isArray(rows))invalid(year,'mês ou lista de '+description+' inválidos');
        rows.forEach((row,i)=>{
          if(!plain(row)||!nonBlank(row.description)||!nonNegative(row.value)||
             (key==='otherIncomeNonCash'&&row.value===0)||
             (key==='otherIncome'&&row.cash===false))invalid(year,description+' '+(i+1)+', mês '+(Number(month)+1)+' sem descrição, valor válido ou tipo correto');
        });
      }
    }
    if(year==='2026'&&(!d.cashV2||!d.cash139Correction)||year==='2027'&&!d.calendarSeeded)
      warnings.add('Arquivo antigo: a rotina de atualização de versões legadas será aplicada. Confira a origem do arquivo antes de continuar.');
    for(let month=0;month<12;month++){
      if(d.extras?.[month]!=null&&extraState(d,month).conflict||
         (d.otherIncome?.[month]!=null||d.otherIncomeNonCash?.[month]!=null)&&incomeState(d,month).conflict)
        warnings.add('Há detalhes financeiros antigos que não conferem com o total agregado. Não serão conciliados automaticamente.');
    }
    // Ledger history and signed balances are not rewritten. The current UI
    // already flags legacy conflicts; warn rather than discard those backups.
    if(d.cashAdjustmentHistory!=null&&cashAdjustmentState(d).conflict)warnings.add('Há histórico de ajuste de caixa que precisa de conferência.');
    if(d.openingBalance!=null&&(!plain(d.openingBalance)||!Number.isSafeInteger(d.openingBalance.amountCents)||
      d.openingBalance.fromYear!==String(Number(year)-1)||typeof d.openingBalance.confirmedAt!=='string'))
      warnings.add('Há referência antiga de saldo transportado que precisa de conferência.');
    counts.push(year+': '+d.p.length+' jogador(es), '+d.g.length+' jogo(s), '+d.fine.length+' multa(s), '+d.g.filter(game=>game[4]!=null).length+' baixa(s) de campo');
  }
  // Only require the baseline fields which normalization and accounting
  // actually consume. Missing optional legacy fields remain supported.
  const config=data._appConfig||privateConfig,baseline=config?.calculationBaseline;
  if(!plain(config)||!plain(baseline))throw Error('Configuração do arquivo indisponível. Conecte-se à internet antes de restaurar.');
  for(const year of years){
    const d=baseline[year],values=d?.f?.['Horário (Campo)'];
    if(!plain(d)||!monthly(values)||values.some(value=>value!==null&&!finite(value))||
      !Array.isArray(d.g)||d.g.some(g=>!Array.isArray(g)||!civilDate(g[0],year)||
        [g[1],g[2]].some(score=>score!=null&&(!Number.isSafeInteger(score)||score<0))))
      invalid(year,'referência de cálculo de campo do arquivo inválida');
    if(year==='2027'&&!data[year].calendarSeeded){
      // A legacy restore can append calendar entries from its baseline. Guard
      // the rows that would actually be inserted, without changing that path.
      const seedGames=d.g.filter(g=>!data[year].g.some(existing=>existing[0]===g[0]));
      if(seedGames.some(g=>(g[1]==null)!==(g[2]==null)||
        g[3]!=null&&!nonNegative(g[3])||
        g[4]!=null&&(!validDate(g[4])||!civilDate(g[4],g[4].slice(0,4))||!playedGame(g))))
        invalid(year,'referência de calendário do arquivo contém jogo inválido');
    }
    const aliases=config.creditAliases?.[year];
    if(aliases!=null&&(!Array.isArray(aliases)||aliases.some(name=>typeof name!=='string')))
      invalid(year,'referência de compensação do arquivo inválida');
  }
  return 'Prévia do backup (antes da atualização)\n'+counts.join('\n')+
    (warnings.size?'\n\nAtenção:\n• '+[...warnings].join('\n• '):'')+
    '\n\nConfirme que o arquivo pertence ao seu grupo. A restauração substitui os dados exibidos; uma cópia local da versão atual será preservada antes. Continuar?';
}

let restorePending=false;
async function restore(el) {
  if (!el.files[0]||restorePending) return;
  restorePending=true;
  const originalAccount=account,originalMode=mode,originalDb=db;
  try {
    if (mode !== 'migration' && !canEdit()) return;
    if (busy) return alert('Aguarde a sincronização terminar antes de restaurar.');
    const originalSnapshot=JSON.stringify(db);
    let data,preview;
    try {
      data=JSON.parse(await el.files[0].text());
      preview=previewBackupRestore(data);
    } catch(error) {
      const reason=error instanceof SyntaxError?'O arquivo não contém um backup JSON válido.':
        error instanceof TypeError?'O arquivo não tem a estrutura esperada.':error.message;
      return alert('Arquivo não restaurado. '+reason+' Os dados anteriores foram preservados.');
    }
    if(account!==originalAccount||mode!==originalMode||db!==originalDb||
      JSON.stringify(db)!==originalSnapshot||busy)return alert('O grupo ou os dados mudaram durante a conferência. Abra o backup novamente.');
    if (mode !== 'migration' && !canEdit()) return;
    if (!confirm(preview)) return;
    // Save an untouched recovery copy before normalization can change globals.
    const previousConfig=privateConfig,previousInitial=initial;
    let previousStoredConfig;
    try {
      previousStoredConfig=localStorage.getItem(scopedConfigKey());
      if (account) {
        write(cachePrefix + account + ':pre-restauracao:' + Date.now(), clone(db));
      } else {
        write(legacyKey + ':pre-restauracao:' + Date.now(), read(legacyKey) || clone(db));
      }
    } catch {
      return alert('Não foi possível guardar a cópia de segurança. A restauração foi cancelada e os dados anteriores foram preservados.');
    }
    try {
      normalize(data);
    } catch {
      db=originalDb;privateConfig=previousConfig;initial=previousInitial;
      try {
        if(previousStoredConfig===null)localStorage.removeItem(scopedConfigKey());
        else localStorage.setItem(scopedConfigKey(),previousStoredConfig);
      } catch {
        return alert('A restauração foi interrompida. Uma cópia anterior foi guardada, mas não foi possível confirmar a configuração local. Não limpe o armazenamento; procure o suporte.');
      }
      return alert('Não foi possível preparar o backup. Os dados anteriores foram preservados.');
    }
    // Saving uses the existing sync path. Don't claim that a write failed or
    // succeeded remotely merely because subsequent rendering threw.
    try {
      if (mode !== 'migration') save();
      render();
    } catch {
      alert('Não foi possível concluir a exibição após restaurar. Confira a situação da sincronização. A cópia anterior está guardada neste aparelho.');
    }
  } finally {
    restorePending=false;
    el.value = '';
  }
}


async function startApp() {
  if (!identityPairReady()) {
    // The PWA can briefly combine cached versions. Never open a stale
    // billing implementation or call its RPCs with a newer identity guard.
    if (typeof FutebolBilling !== 'undefined') {
      FutebolBilling.rpc = async () => { throw Error('Atualização necessária'); };
      FutebolBilling.gate = showIdentityVersionMismatch;
    }
    resetLocalSession('Atualização necessária', true);
    showIdentityVersionMismatch();
    return;
  }
  restoreViewPreferences();
  privateConfig = null;
  if (account && !accountBindingCurrent()) return;
  if (account) {
    privateConfig = cache?.payload?._appConfig || read(scopedConfigKey());
    if (openCachedGroup()) persist();
    else tab = 'Configurações';
    status('Conectando');
  } else {
    db = null;
    privateConfig = null;
    if (!currentStatus) status('Entre para acessar seu grupo');
  }
  render();
  if (!account && navigator.onLine && !navigator.connection?.saveData) {
    const warm = () => {
      if (!account && navigator.onLine && !document.hidden) void loadNeonModule().catch(() => {});
    };
    if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 350 });
    else window.setTimeout(warm, 250);
  }
  await sync();
}
startApp();
window.addEventListener('online', sync);
window.addEventListener('storage', event => {
  if (event.storageArea === localStorage && (event.key === sessionKey || event.key === null)) sharedIdentityEpoch++;
  if (!account) return;
  if (event.storageArea === localStorage && (event.key === sessionKey || event.key === null)) {
    let changed = event.key === null;
    try { changed = changed || JSON.parse(event.newValue)?.user?.id !== account; } catch { changed = true; }
    if (changed) {
      resetLocalSession('A conta mudou em outra aba. Entre novamente para acessar seu grupo.', true);
      return;
    }
  }
  if ((event.key === accessDenialKey() && event.newValue !== null) ||
      (event.key === null && event.storageArea === localStorage)) {
    hideDeniedGroup();
    status('Verifique o acesso desta conta · sincronize');
    render();
    return;
  }
  if (event.key !== cachePrefix + account) return;
  if (!cache?.dirty) sync();
  else if (mode === 'ready' && !conflicting && !hasCurrentLocalCopy()) {
    status('Outra aba mudou a cópia deste aparelho · alterações ainda não sincronizadas');
  }
});
window.addEventListener('offline', showOfflineStatus);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (!document.hidden) sync(); }, 15000);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./futebol-worker.js').catch(() => {});
}

