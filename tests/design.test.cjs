const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

function app() {
  const nodes = new Map(), classes = new Set();
  const element = id => {
    if (!nodes.has(id)) nodes.set(id, { value: id === 'year' ? '2026' : '', innerHTML: '', attributes:{}, setAttribute(k,v){this.attributes[k]=String(v)}, textContent: '', hidden: false, addEventListener() {} });
    return nodes.get(id);
  };
  const ctx = vm.createContext({document:{getElementById:element,body:{classList:{toggle(name,yes){yes?classes.add(name):classes.delete(name)}}}},
    localStorage:{getItem:()=>null},Intl,setTimeout,clearTimeout,alert() {}});
  const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
  // Browser event subscriptions are registered but not dispatched in unit fixtures.
  require('./vm-browser-fixture.cjs').browserSurface(ctx);
  new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]).runInContext(ctx);
  new vm.Script(fs.readFileSync(path.join(root, 'futebol-times.js'), 'utf8')).runInContext(ctx);
  const neon = fs.readFileSync(path.join(root,'futebol-neon.js'),'utf8');
  new vm.Script(neon.slice(0,neon.lastIndexOf('\nstartApp();'))).runInContext(ctx);
  vm.runInContext(`
    function blankYear(){return {p:[],g:[],fine:[],s:{},f:{'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),Churrasco:Array(12).fill(null)}}}
    db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};
    initial=JSON.parse(JSON.stringify(db));
  `, ctx);
  return {run:code=>vm.runInContext(code,ctx),element,classes};
}

test('summary presents current cash, unpaid games and negative projection accurately',()=>{
  const a=app();
  a.run("D().cashAdjustment=139; D().g=[['2026-12-01',1,0,100,null],['2026-12-08',0,0,100,null],['2026-12-15',0,1,100,null]]");
  const html=a.run('renderSummary()');
  assert.match(html,/139,00/);assert.match(html,/300,00/);assert.match(html,/-R\$\s*161,00/);
  assert.match(html,/metric-negative/);assert.equal((html.match(/class="metric-card /g)||[]).length,4);
});

test('summary rendering preserves records and does not change the financial calculation',()=>{
  const a=app();
  a.run("D().p=[{n:'Teste',a:true,m:Array(12).fill(50)}];D().g=[['2026-12-08',2,1,100,'2026-12-09']]");
  const before=a.run('JSON.stringify(db)'), totals=a.run('JSON.stringify(totals(D()))');
  a.run("tab='Resumo';render()");
  assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('JSON.stringify(totals(D()))'),totals);
  assert.match(a.element('out').innerHTML,/Desempenho dos times/);
});

test('year control is hidden before login and shown when group data is available',()=>{
  const a=app();a.run('db=null;render()');
  assert.equal(a.element('periodControl').hidden,true);assert.ok(a.classes.has('signed-out'));
  a.run("db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};render()");
  assert.equal(a.element('periodControl').hidden,false);assert.ok(a.classes.has('signed-in'));
});

test('login retains password, recovery, existing-account setup and code access; signup is paused',()=>{
  const a=app();const html=a.run('db=null;syncPanel()');
  for(const text of ['login(event)','loginWithCode(event)','./senha.html','./senha.html?modo=criar','autocomplete="current-password"','aria-label="Mostrar senha"']) assert.ok(html.includes(text),text);
  assert.match(html,/id="loginFeedback"[^>]*role="status"/);
  assert.match(html,/Novos cadastros estão pausados/);assert.match(html,/https:\/\/sodotarp\.com\.br\/demonstracoes\/futebol\.html/);
  assert.doesNotMatch(html,/cadastro\.html|teste-gratis|FutebolBilling\.report|signUp\s*\(/);
});

test('login error/status is visible in the form and HTML escaped after rendering',()=>{
  const a=app();a.run("status('Não foi possível entrar');db=null;render()");
  assert.equal(a.element('loginFeedback').textContent,'Não foi possível entrar');
  assert.match(a.element('out').innerHTML,/Não foi possível entrar/);
  a.run("status('<img src=x>');render()");assert.match(a.element('out').innerHTML,/&lt;img src=x&gt;/);assert.doesNotMatch(a.element('out').innerHTML,/<img/);
});

test('navigation retains all original tabs and exposes the active page',()=>{
  const a=app();a.run("account='preview';tab='Jogos';render()");
  const html=a.element('nav').innerHTML;
  for(const name of ['Resumo','Jogadores','Mensalidades','Assadores','Jogos','Multas','Contas a pagar','Financeiro','Configurações']) assert.ok(html.includes(name),name);
  assert.match(html,/aria-current="page" onclick="selectTab\('Jogos'\)/);
  assert.match(html,/id="quickNav"[^>]*aria-label="Outras seções"/);
  assert.doesNotMatch(html,/>Sair<|data-section="Admin"|value="Admin"/);
  const source=fs.readFileSync(path.join(root,'index.html'),'utf8');
  assert.match(source,/id="headerSettings"[^>]*aria-label="Configurações"[^>]*onclick="selectTab\('Configurações'\)/);
  assert.match(source,/id="headerSignOut"[^>]*aria-label="Sair"[^>]*onclick="leave\(\)"/);
  assert.equal(a.element('headerSettings').hidden,false);assert.equal(a.element('headerSignOut').hidden,false);
  a.run("tab='Configurações';render()");assert.equal(a.element('headerSettings').getAttribute('aria-current'),'page');
  a.run("account=null;db=null;render()");assert.equal(a.element('headerSettings').hidden,true);assert.equal(a.element('headerSignOut').hidden,true);
});

test('current stylesheet and script versions are included exactly once in the offline cache',()=>{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const worker=fs.readFileSync(path.join(root,'futebol-worker.js'),'utf8');
  for(const file of ['futebol-neon.js','futebol-billing.js','futebol-theme.css','futebol-times.js','futebol-times.css','futebol-temporada.css','origem-site.js','instalar-app.js']){
    const asset=html.match(new RegExp(file.replaceAll('.','\\.')+'\\?v=[a-z0-9-]+','i'));
    assert.ok(asset,file);assert.equal(worker.split(asset[0]).length-1,1,asset[0]);assert.ok(fs.existsSync(path.join(root,file)),file);
  }
  assert.match(worker,/const cacheName\s*=\s*'futebol-de-terca-app-neon-[a-z0-9-]+'/i);
  assert.match(worker,/cache\.addAll\(appFiles\)/);assert.match(worker,/cache\.match|caches\.match/);
});

test('password recovery retains controls and accessible eye buttons; paused signup has no form',()=>{
  const html=fs.readFileSync(path.join(root,'senha.html'),'utf8');
  for(const text of ['standalone-auth','id="newPassword"','id="confirmPassword"','data-password-toggle','id="auth-message"','id="request-form"','id="reset-form"'])assert.ok(html.includes(text),text);
  assert.match(html,/futebol-theme\.css\?v=[a-z0-9-]+/i);assert.equal((html.match(/data-password-toggle/g)||[]).length,2);
  for(const p of ['cadastro.html','teste-cadastro/index.html']){
    const signup=fs.readFileSync(path.join(root,p),'utf8');assert.match(signup,/Novos cadastros estão pausados/);assert.doesNotMatch(signup,/<form\b|<input\b|data-password-toggle|signUp\s*\(/i);
  }
});
