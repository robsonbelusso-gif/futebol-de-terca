'use strict';

const authUrl = 'https://ep-twilight-glitter-bdsmbndl.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth';
const dataUrl = 'https://ep-twilight-glitter-bdsmbndl.apirest.c-8.us-east-2.aws.neon.tech/neondb';
let neonClient;
function getNeonClient() {
  neonClient ??= import('https://esm.sh/@neon/neon-js@0.10.2/supabase')
    .then(({ createClient }) => createClient({ auth: { url: authUrl }, dataApi: { url: dataUrl + '/rest/v1' } }))
    .catch(error => {
      neonClient = null;
      throw error;
    });
  return neonClient;
}
const privateConfigKey = 'app-futebol-neon-config-v1';
let privateConfig;
const legacyKey = 'app-futebol-neon-local-v1';
const sessionKey = 'app-futebol-neon-session-v1';
const cachePrefix = 'app-futebol-neon-cache-v1:';
const cashCorrection = 29;
const creditAmount = 500;
const installment = 50;
const clone = value => JSON.parse(JSON.stringify(value));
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
        (d.extras != null && (!plain(d.extras) || !Object.values(d.extras).every(list =>
          Array.isArray(list) && list.every(x => plain(x) && finite(x.value)))))) {
      throw Error('O backup não tem o formato esperado para 2026 e 2027.');
    }
  }
  return data;
}

function normalize(data) {
  validate(data);
  const config = data._appConfig || privateConfig;
  if (!config?.calculationBaseline) throw Error('Configuração privada indisponível. Conecte-se à internet e tente novamente.');
  data._appConfig = config;
  privateConfig = config;
  initial = config.calculationBaseline;
  try { write(privateConfigKey, config); } catch {}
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
    if (!d.p.some(p => p.creditId === 'chope-2026')) {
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

function creditMonth(player, year, index) {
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
  return '<p>' + esc(db._appConfig?.creditDisplayName || '') + ' · Crédito de ' + money(creditAmount) +
    ' · Saldo restante ' + money(remainingCredit()) +
    ' · Compensação até setembro de 2027. Cobrança normal a partir de outubro de 2027.</p>';
}

function closingSummary(d) {
  const bbq = d.f.Churrasco[11] || 0;
  const chope = d.closingDraft2026.amount;
  return '<p>Encerramento: ' + money(bbq + chope) + ' · Churrasco ' + money(bbq) +
    ' · Chope ' + money(chope) + ' a compensar nas mensalidades de ' + esc(db._appConfig?.creditDisplayName || '') + '.</p>';
}

let session = read(sessionKey);
let account = session?.user?.id || null;
let cache = account ? read(cachePrefix + account) : null;
let mode = account ? 'loading' : 'local';
let currentStatus = '';
let timer;
let busy = false;
let conflicting = false;
let lastCacheWrite = cache;
const recoveryKey = () => cachePrefix + account + ':recuperacao:' + Date.now() + ':' + Math.random().toString(36).slice(2);

function status(message) {
  currentStatus = message;
  $('saveStatus').textContent = message;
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
  if (persist()) status(navigator.onLine ? 'Alterações pendentes' : 'Offline · alterações salvas neste aparelho');
  clearTimeout(timer);
  timer = setTimeout(sync, 450);
}

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = 'Bearer ' + options.token;
  const response = await fetch(dataUrl + path, {
    method: options.body ? 'POST' : 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(12000) : undefined
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) throw Object.assign(Error('Falha na solicitação'), { httpStatus: response.status });
  return result;
}

async function token() {
  const client = await getNeonClient();
  const { data, error } = await client.auth.getSession();
  const active = data?.session;
  if (error || !active?.access_token || active.user?.id !== account) {
    throw Object.assign(Error('Sessão indisponível'), { httpStatus: 401 });
  }
  return active.access_token;
}

function openLegacy(fallback = null) {
  const previous = read(legacyKey);
  try {
    return previous || fallback ? normalize(clone(previous || fallback)) : null;
  } catch {
    status('Dados locais inválidos · preserve o arquivo de backup original');
    return fallback ? normalize(clone(fallback)) : null;
  }
}

function showRemote(remote) {
  const received = validate(remote.payload);
  cache = { revision: remote.revision, payload: received, dirty: false };
  db = normalize(clone(received));
  mode = 'ready';
  const normalized = !sameData(db, received);
  cache.payload = db;
  cache.dirty = normalized;
  if (persist()) status(normalized ? 'Atualização local pendente' : 'Sincronizado');
  render();
}

async function sync() {
  if (!account || busy || conflicting) return;
  if (!navigator.onLine) {
    status(cache?.dirty ? 'Offline · alterações pendentes' : 'Offline');
    return;
  }
  busy = true;
  try {
    const access = await token();
    const rows = await request('/rest/v1/futebol_state?select=revision,payload', { token: access });
    if (rows.length !== 1) {
      mode = 'unauthorized';
      db = null;
      $('nav').innerHTML = '';
      status('Conta sem acesso ao Futebol de Terça');
      render();
      return;
    }
    const remote = rows[0];
    if (remote.payload?._appConfig) {
      privateConfig = remote.payload._appConfig;
      try { write(privateConfigKey, privateConfig); } catch {}
    }
    if (cache && !db && privateConfig) {
      db = normalize(clone(cache.payload));
      cache.payload = db;
      mode = 'ready';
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
      const revision = await request('/rest/v1/rpc/futebol_save_state', {
        token: access, body: { expected_revision: cache.revision, snapshot }
      });
      if (revision === null) {
        conflicting = true;
        status('Conflito · abra Configurações');
        if (tab === 'Configurações') render();
        return;
      }
      cache.revision = revision;
      cache.dirty = !sameData(clone(cache.payload), snapshot);
      mode = 'ready';
      if (persist()) status(cache.dirty ? 'Alterações pendentes' : 'Sincronizado');
      if (tab === 'Configurações') render();
    } else if (remote.revision === 0) {
      if (mode !== 'migration') {
        mode = 'migration';
        const seed = (await request('/rest/v1/futebol_state?select=legacy_seed', { token: access }))[0]?.legacy_seed;
        db = openLegacy(seed);
        tab = 'Configurações';
        status('Aguardando migração');
        render();
      }
    } else if (cache?.revision !== remote.revision || mode !== 'ready') {
      if (mode !== 'ready' || (!document.querySelector('#gameForm:not(:empty), #fineForm:not(:empty), #grillForm:not(:empty)') &&
          !document.activeElement?.matches('input, select, textarea'))) showRemote(remote);
    } else {
      status('Sincronizado');
    }
  } catch (error) {
    status([400, 401, 403].includes(error.httpStatus)
      ? 'Sessão ou acesso indisponível · entre novamente'
      : 'Sincronização indisponível · tentando novamente');
  } finally {
    busy = false;
  }
}

function syncPanel() {
  const title = '<div class="card"><h2>Conta e sincronização</h2>';
  if (!account) return title +
    '<form onsubmit="login(event)"><label>E-mail <input name="email" type="email" autocomplete="username" required></label> ' +
    '<label>Senha <input name="password" type="password" autocomplete="current-password" required></label> ' +
    '<button type="submit">Entrar</button></form><p>Entre para sincronizar seus dados entre aparelhos.</p></div>';
  let actions = '<button onclick="sync()">Sincronizar agora</button>';
  if (mode === 'migration') actions =
    '<p>A primeira migração deve ser feita pelo ícone já instalado no iPhone. Confira os registros e exporte um backup antes de enviar. Se precisar, restaure aqui o arquivo exportado no iPhone.</p>' +
    '<button onclick="migrate()">Migrar dados deste aparelho</button>';
  if (conflicting) actions =
    '<p>Outro aparelho salvou uma versão diferente. Exporte o backup local abaixo antes de consultar a versão da nuvem.</p>' +
    '<button onclick="recoverCloud()">Guardar cópia local e abrir versão da nuvem</button>';
  return title + '<p>' + esc(session?.user?.email || '') + '</p>' + actions +
    ' <button onclick="leave()">Sair</button>' + recoveryLinks() + '</div>';
}

async function login(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  const fields = new FormData(form);
  button.disabled = true;
  try {
    const client = await getNeonClient();
    const { data: result, error } = await client.auth.signInWithPassword({
      email: String(fields.get('email')).trim(),
      password: String(fields.get('password'))
    });
    if (error || !result?.user?.id) throw Error('Login indisponível');
    const data = { user: { id: result.user.id, email: result.user.email } };
    write(sessionKey, data);
    form.reset();
    session = data;
    account = data.user.id;
    cache = read(cachePrefix + account);
    lastCacheWrite = cache;
    mode = cache ? 'ready' : 'loading';
    db = cache ? normalize(clone(cache.payload)) : null;
    if (!db) $('nav').innerHTML = '';
    status('Conectando');
    render();
    await sync();
  } catch {
    status('Não foi possível entrar · confira e-mail, senha e conexão');
  } finally {
    button.disabled = false;
  }
}

async function leave() {
  if (busy) return alert('Aguarde a sincronização terminar.');
  if (cache?.dirty && !confirm('Há alterações pendentes. Elas ficarão neste aparelho até você entrar novamente. Sair?')) return;
  clearTimeout(timer);
  if (navigator.onLine) {
    busy = true;
    try { await (await getNeonClient()).auth.signOut(); }
    catch { /* The stored session can still be removed if the server is unavailable. */ }
    finally { busy = false; }
  }
  localStorage.removeItem(sessionKey);
  session = account = cache = null;
  conflicting = false;
  lastCacheWrite = null;
  mode = 'local';
  db = openLegacy();
  status('Modo local');
  render();
}

function migrate() {
  if (mode !== 'migration' || !db || busy || !navigator.onLine) return;
  if (!confirm('Confirma o envio da versão exibida? No primeiro envio, escolha o iPhone com os registros mais recentes.')) return;
  try {
    write(cachePrefix + account + ':pre-migracao', read(legacyKey) || clone(db));
    cache = { revision: 0, payload: db, dirty: true };
    if (!persist()) return;
    return sync();
  } catch {
    status('Falha ao guardar backup · migração interrompida');
  }
}

async function recoverCloud() {
  if (!conflicting || busy || !confirm('Guardar a versão local para recuperação e abrir a versão da nuvem?')) return;
  busy = true;
  try {
    write(cachePrefix + account + ':conflito:' + Date.now(), cache.payload);
    const rows = await request('/rest/v1/futebol_state?select=revision,payload', { token: await token() });
    showRemote(rows[0]);
    conflicting = false;
    render();
  } catch {
    status('Falha ao recuperar · versão local preservada');
  } finally {
    busy = false;
  }
}

function recoveryLinks() {
  const prefix = cachePrefix + account + ':';
  const keys = Object.keys(localStorage).filter(key => key.startsWith(prefix)).sort();
  if (!keys.length) return '';
  return '<details><summary>Cópias de recuperação neste aparelho</summary>' + keys.map((key, index) =>
    '<p><button onclick="downloadRecovery(' + index + ')">Baixar cópia ' + (index + 1) + ' · ' + esc(key.slice(prefix.length).split(':')[0]) + '</button></p>').join('') + '</details>';
}

function downloadRecovery(index) {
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

async function restore(el) {
  if (!el.files[0]) return;
  try {
    const data = validate(JSON.parse(await el.files[0].text()));
    if (mode !== 'migration' && !canEdit()) return;
    if (!confirm('Substituir a versão exibida pelo arquivo? Exporte primeiro a versão atual se precisar recuperá-la.')) return;
    if (account && mode !== 'migration') {
      write(cachePrefix + account + ':pre-restauracao:' + Date.now(), clone(db));
    } else {
      write(legacyKey + ':pre-restauracao:' + Date.now(), read(legacyKey) || clone(db));
    }
    normalize(data);
    if (mode !== 'migration') save();
    render();
  } catch {
    alert('Arquivo inválido ou armazenamento indisponível. Os dados anteriores foram preservados.');
  } finally {
    el.value = '';
  }
}


async function startApp() {
  privateConfig = read(privateConfigKey);
  if (account) {
    if (cache?.payload?._appConfig) privateConfig = cache.payload._appConfig;
    if (cache && privateConfig) {
      const original = clone(cache.payload);
      db = normalize(clone(cache.payload));
      cache.payload = db;
      cache.dirty = cache.dirty || !sameData(original, db);
      mode = 'ready';
      persist();
    } else tab = 'Configurações';
    status('Conectando');
  } else {
    db = privateConfig ? openLegacy() : null;
    if (!currentStatus) status('Modo local');
  }
  render();
  await sync();
}
startApp();
window.addEventListener('online', sync);
window.addEventListener('storage', event => {
  if (account && event.key === cachePrefix + account && !cache?.dirty) sync();
});
window.addEventListener('offline', () => status(cache?.dirty ? 'Offline · alterações pendentes' : 'Offline'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (!document.hidden) sync(); }, 15000);
