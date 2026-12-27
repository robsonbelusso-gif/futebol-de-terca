const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

function app() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: id === 'year' ? '2026' : '', innerHTML: '', attributes:{}, setAttribute(k,v){this.attributes[k]=String(v)}, addEventListener() {} });
    return elements.get(id);
  };
  const context = vm.createContext({
    document: { getElementById: element }, console, Intl,
    localStorage: { getItem: () => null }, alert: () => {}, confirm: () => true, setTimeout, clearTimeout
  });
  const html = fs.readFileSync(process.env.FUTEBOL_TEST_HTML || path.join(root, 'index.html'), 'utf8');
  const inline = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  // Browser event subscriptions are registered but not dispatched in unit fixtures.
  require('./vm-browser-fixture.cjs').browserSurface(context);
  new vm.Script(inline).runInContext(context);
  new vm.Script(fs.readFileSync(path.join(root, 'futebol-times.js'), 'utf8')).runInContext(context);
  const neon = fs.readFileSync(path.join(root, 'futebol-neon.js'), 'utf8');
  new vm.Script(neon.slice(0, neon.lastIndexOf('\nstartApp();'))).runInContext(context);
  vm.runInContext(`
    currentMonth = () => '2026-12';
    function player(n = 'Teste', value = null, active = true, fee = 50) {
      return { n, t: 'A', a: active, v: fee, m: Array(12).fill(value) };
    }
    function yearData() {
      return { p: [], g: [], fine: [], s: {}, f: {
        'Horário (Campo)': Array(12).fill(null), Extra: Array(12).fill(null), Churrasco: Array(12).fill(null)
      } };
    }
    db = { '2026': yearData(), '2027': yearData(), _appConfig: {} };
    initial = JSON.parse(JSON.stringify(db));
    let saves = 0;
    save = () => saves++;
    month = 11;
  `, context);
  return { run: source => vm.runInContext(source, context), element, context };
}

for (const [name, setup, expected] of [
  ['blank active month is pending', "player()", 'pending'],
  ['positive payment is paid', "player('Teste', 50)", 'paid'],
  ['custom payment is paid', "player('Teste', 32.5)", 'paid'],
  ['zero does not settle a charge', "player('Teste', 0)", 'pending'],
  ['explicit stopped month', "player('Teste', 'Parou')", 'stopped'],
  ['explicit exemption', "player('Teste', 'Isento')", 'exempt'],
  ['inactive without record is stopped', "player('Teste', null, false)", 'stopped'],
  ['historical payment remains paid for inactive player', "player('Teste', 50, false)", 'paid'],
  ['historical exemption remains exempt for inactive player', "player('Teste', 'Isento', false)", 'exempt'],
  ['unrecognized legacy record stays visible as pending', "player('Teste', 'Conferir')", 'pending']
]) test(name, () => { const a = app(); assert.equal(a.run(`monthlyGroup(${setup}, '2026', 11)`), expected); });

test('2027 default exemption and normal fee are preserved', () => {
  const a = app();
  assert.equal(a.run("monthlyGroup(player('Teste', null, true, 0), '2027', 0)"), 'exempt');
  assert.equal(a.run("monthlyGroup(player(), '2027', 0)"), 'pending');
});

test('due credit is paid without a cash entry', () => {
  const a = app();
  assert.equal(a.run("let p=player(); p.creditId='chope-2026'; monthlyGroup(p,'2026',11)"), 'paid');
  assert.equal(a.run('p.m[11]'), null);
  assert.match(a.run('creditLabel(p,"2026",11)'), /Quitada por crédito/);
});

test('future credit has its own scheduled list; normal billing resumes October', () => {
  const a = app();
  assert.equal(a.run("let p=player(); p.creditId='chope-2026'; monthlyGroup(p,'2027',0)"), 'scheduled');
  assert.equal(a.run("monthlyGroup(p,'2027',8)"), 'scheduled');
  assert.equal(a.run("monthlyGroup(p,'2027',9)"), 'pending');
  assert.equal(a.run("currentMonth=()=> '2027-09'; monthlyGroup(p,'2027',8)"), 'paid');
});

test('cash recorded in credit period remains visible for reconciliation', () => {
  const a = app();
  assert.equal(a.run("let p=player('Teste',50); p.creditId='chope-2026'; monthlyGroup(p,'2026',11)"), 'paid');
  assert.match(a.run('creditLabel(p,"2026",11)'), /conferir/);
});

test('new month starts pending and leaves old payment intact', () => {
  const a = app();
  a.run("db['2027'].p=[player()]; db['2027'].p[0].m[0]=50");
  assert.equal(a.run("monthlyGroup(db['2027'].p[0],'2027',0)"), 'paid');
  assert.equal(a.run("monthlyGroup(db['2027'].p[0],'2027',1)"), 'pending');
  assert.equal(a.run("db['2027'].p[0].m[0]"), 50);
});

test('stopped/exempt records are scoped to their recorded month', () => {
  const a = app();
  a.run("let p=player(); p.m[0]='Parou'; p.m[1]='Isento'");
  assert.equal(a.run("monthlyGroup(p,'2027',0)"), 'stopped');
  assert.equal(a.run("monthlyGroup(p,'2027',1)"), 'exempt');
  assert.equal(a.run("monthlyGroup(p,'2027',2)"), 'pending');
});

test('grouped rendering keeps original indices after alphabetic sorting', () => {
  const a = app();
  a.run("db['2026'].p=[player('Zulu'), player('Alfa')]");
  const html = a.run('renderMonthly()');
  assert.ok(html.indexOf('A Alfa') < html.indexOf('A Zulu'));
  assert.match(html, /paySelect\(1,this.value,this\)/);
  assert.match(html, /paySelect\(0,this.value,this\)/);
  a.run("paySelect(1,'50')");
  assert.equal(a.run("db['2026'].p[1].m[11]"), 50);
  assert.equal(a.run("db['2026'].p[0].m[11]"), null);
  assert.equal(a.run("monthlyGroup(db['2026'].p[1],'2026',11)"), 'paid');
});

test('payment, cancellation, exemption and stopping update only the selected month', () => {
  const a = app();
  a.run("db['2026'].p=[player()]; month=9; paySelect(0,'50')");
  assert.equal(a.run("monthlyGroup(D().p[0],Y(),month)"), 'paid');
  a.run("paySelect(0,'')");
  assert.equal(a.run("monthlyGroup(D().p[0],Y(),month)"), 'pending');
  a.run("paySelect(0,'Parou')");
  assert.equal(a.run("monthlyGroup(D().p[0],Y(),month)"), 'stopped');
  a.run("paySelect(0,'Isento')");
  assert.equal(a.run("monthlyGroup(D().p[0],Y(),month)"), 'exempt');
  assert.equal(a.run('saves'), 4);
  assert.equal(a.run("D().p[0].m[10]"), null);
});

test('rendering groups does not mutate operational data, save or change balances', () => {
  const a = app();
  a.run("db['2026'].p=[player('Pago',50),player('Pendente'),player('Saiu','Parou'),player('Isento','Isento')]");
  const before = a.run('JSON.stringify(db)');
  const balance = a.run('totals(D())[4]');
  a.run("tab='Mensalidades';render()");
  assert.equal(a.run('JSON.stringify(db)'), before);
  assert.equal(a.run('saves'), 0);
  assert.equal(a.run('totals(D())[4]'), balance);
  for (const key of ['pending','paid','stopped','exempt']) assert.match(a.element('out').innerHTML, new RegExp('id="monthly-'+key+'"'));
});

test('empty month shows all four lists with empty messages', () => {
  const a = app(); const html = a.run('renderMonthly()');
  assert.equal((html.match(/Nenhum jogador nesta lista/g)||[]).length, 4);
  assert.doesNotMatch(html, /id="monthly-scheduled"/);
});

test('credit installments in the future stay outside payment-pending list', () => {
  const a = app();
  a.element('year').value = '2027';
  a.run("month=0; D().p=[player('Crédito')]; D().p[0].creditId='chope-2026'");
  const html = a.run('renderMonthly()');
  assert.match(html, /id="monthly-scheduled"/);
  assert.match(html, /Compensação programada/);
  assert.match(html, /Compensação automática/);
});

test('names and legacy status text are HTML escaped', () => {
  const a = app();
  a.run("D().p=[player('<img src=x onerror=alert(1)>', '<script>')]");
  const html = a.run('renderMonthly()');
  assert.doesNotMatch(html, /<img|<script>/);
  assert.match(html, /&lt;img/);
  assert.match(html, /&lt;script&gt;/);
});

function monthlyControl(a,current,options=['','50','Isento','Parou']){
  const control={isConnected:true,value:current,options:options.map(value=>({value}))};
  a.context.monthlyControl=control;return control;
}
test('blocked synchronization restores a pending monthly selector without modifying data',()=>{
  const a=app();a.run("db['2026'].p=[player()]; canEdit=()=>false");
  const control=monthlyControl(a,'50'),before=a.run('JSON.stringify(db)');
  a.run("paySelect(0,'50',monthlyControl)");
  assert.equal(control.value,'');assert.equal(a.run('saves'),0);
  assert.equal(a.run('JSON.stringify(db)'),before);
});
test('blocked edit restores implicit stopped/exempt and custom payment options',()=>{
  for(const [setup,expected] of [["player('Teste',null,false)",'Parou'],["player('Teste','Isento')",'Isento'],["player('Teste',32.5)",'32.5'],["player('Teste','Conferir')",'']]){
    const a=app();a.run("db['2026'].p=["+setup+"]; canEdit=()=>false");
    const control=monthlyControl(a,'50',['','50','Isento','Parou','32.5']),before=a.run('JSON.stringify(db)');
    a.run("paySelect(0,'50',monthlyControl)");
    assert.equal(control.value,expected);assert.equal(a.run('saves'),0);assert.equal(a.run('JSON.stringify(db)'),before);
  }
});
test('compensated month reverts forbidden selection, while allowed clearing retains previous financial behavior',()=>{
  const a=app();a.run("let p=player('Teste',32.5); p.creditId='chope-2026'; db['2026'].p=[p]; canEdit=()=>true;");
  const control=monthlyControl(a,'Isento',['','50','Isento','Parou','32.5']),before=a.run('JSON.stringify(db)');
  assert.equal(a.run("creditMonth(D().p[0],Y(),month)"),true);
  a.run("paySelect(0,'Isento',monthlyControl)");
  assert.equal(control.value,'32.5');assert.equal(a.run('saves'),0);assert.equal(a.run('JSON.stringify(db)'),before);
  control.value='';a.run("paySelect(0,'',monthlyControl)");
  assert.equal(control.value,'');assert.equal(a.run('D().p[0].m[11]'),null);assert.equal(a.run('saves'),1);
});
test('successful save updates only the selected month and does not touch detached selector',()=>{
  const a=app();a.run("db['2026'].p=[player()]; canEdit=()=>true; render=()=>monthlyControl.isConnected=false");
  const control=monthlyControl(a,'50');a.run("paySelect(0,'50',monthlyControl)");
  assert.equal(a.run('D().p[0].m[11]'),50);assert.equal(a.run('D().p[0].m[10]'),null);
  assert.equal(a.run('saves'),1);assert.equal(control.isConnected,false);assert.equal(control.value,'50');
});

function collectionFixture() {
  const a=app(), attempts=[];
  a.context.navigator={clipboard:{writeText(text){return new Promise((resolve,reject)=>attempts.push({text,resolve,reject}));}}};
  a.run("db['2026'].p=[player('Exemplo')]");
  const state=a.run('JSON.stringify(db)');
  const box={value:'Resumo fictício',hidden:true,focusCount:0,focus(){this.focusCount++;},select(){},setSelectionRange(){}};
  const feedback={textContent:''};
  function disclosure(){
    return {isConnected:true,observers:new Set(),_open:true,
      get open(){return this._open;},
      set open(value){
        if(value===this._open)return;
        this._open=value;
        for(const observer of this.observers){
          observer.records.push({attributeName:'open'});
          queueMicrotask(()=>{const records=observer.takeRecords();if(records.length)observer.callback(records);});
        }
      },
      querySelector(sel){return sel==='textarea'?box:feedback;}};
  }
  a.context.MutationObserver=class{
    constructor(callback){this.callback=callback;this.records=[];}
    observe(target,options){assert.equal(options.attributes,true);assert.equal(options.attributeFilter.join(','),'open');this.target=target;target.observers.add(this);}
    takeRecords(){return this.records.splice(0);}
    disconnect(){this.target?.observers.delete(this);this.records=[];}
  };
  const panel=disclosure(),otherPanel=disclosure();
  a.context.copyButton={closest(){return panel;}};
  return {a, attempts,box,feedback,panel,otherPanel,copy:()=>a.run('copyMonthlyCollection(copyButton)'), unchanged(){assert.equal(a.run('JSON.stringify(db)'),state);assert.equal(a.run('saves'),0);}};
}
test('monthly collection: late failure cannot replace newer copy success',async()=>{
  const f=collectionFixture(), first=f.copy(), second=f.copy();
  assert.deepEqual(f.attempts.map(x=>x.text),['Resumo fictício','Resumo fictício']);
  f.attempts[1].resolve();await second;f.attempts[0].reject(Error('blocked'));await first;
  assert.match(f.feedback.textContent,/Resumo copiado/);assert.equal(f.box.hidden,true);assert.equal(f.box.focusCount,0);f.unchanged();
});
test('monthly collection: late success cannot hide newer manual-copy fallback',async()=>{
  const f=collectionFixture(), first=f.copy(), second=f.copy();
  f.attempts[1].reject(Error('blocked'));await second;f.attempts[0].resolve();await first;
  assert.match(f.feedback.textContent,/Não foi possível/);assert.equal(f.box.hidden,false);assert.equal(f.box.focusCount,1);f.unchanged();
});
test('monthly collection: closed disclosure ignores delayed failure',async()=>{
  const f=collectionFixture(), pending=f.copy();
  f.panel.open=false;f.attempts[0].reject(Error('blocked'));await pending;
  assert.equal(f.feedback.textContent,'');assert.equal(f.box.hidden,true);assert.equal(f.box.focusCount,0);f.unchanged();
});
test('monthly collection: detached disclosure ignores delayed failure',async()=>{
  const f=collectionFixture(), pending=f.copy();
  f.panel.isConnected=false;f.attempts[0].reject(Error('blocked'));await pending;
  assert.equal(f.feedback.textContent,'');assert.equal(f.box.hidden,true);assert.equal(f.box.focusCount,0);f.unchanged();
});
test('monthly collection: ordinary copy failure still offers selectable text',async()=>{
  const f=collectionFixture(), pending=f.copy();
  f.attempts[0].reject(Error('blocked'));await pending;
  assert.match(f.feedback.textContent,/Não foi possível/);assert.equal(f.box.hidden,false);assert.equal(f.box.focusCount,1);f.unchanged();
});

test('monthly collection: close and reopen invalidates old promise; new click works',async()=>{
  const f=collectionFixture(), stale=f.copy();
  f.panel.open=false;f.panel.open=true;
  await Promise.resolve(); // observer delivers open-attribute mutations
  f.attempts[0].reject(Error('blocked'));await stale;
  assert.equal(f.feedback.textContent,'');assert.equal(f.box.hidden,true);assert.equal(f.box.focusCount,0);
  assert.equal(f.panel.observers.size,0);
  const fresh=f.copy();f.attempts[1].resolve();await fresh;
  assert.match(f.feedback.textContent,/Resumo copiado/);assert.equal(f.box.hidden,true);assert.equal(f.panel.observers.size,0);f.unchanged();
});
test('monthly collection: queued attribute record invalidates stale success before observer dispatch',async()=>{
  const f=collectionFixture(), stale=f.copy();
  f.attempts[0].resolve();f.panel.open=false;f.panel.open=true;
  await stale;
  assert.equal(f.feedback.textContent,'');assert.equal(f.box.hidden,true);assert.equal(f.panel.observers.size,0);f.unchanged();
});
test('monthly collection: unrelated disclosure changes do not invalidate copy and earlier observer is retired',async()=>{
  const f=collectionFixture(), stale=f.copy(), fresh=f.copy();
  assert.equal(f.panel.observers.size,1);
  f.otherPanel.open=false;f.otherPanel.open=true;
  f.attempts[1].resolve();await fresh;
  f.attempts[0].reject(Error('blocked'));await stale;
  assert.match(f.feedback.textContent,/Resumo copiado/);assert.equal(f.panel.observers.size,0);assert.equal(f.otherPanel.observers.size,0);f.unchanged();
});

test('existing cash receipt: refusal restores native selector and exact ledger, including other months/years',()=>{
  for(const option of ['', 'Isento','Parou','50']){
    const a=app();a.run("D().p=[player('Pessoa fictícia',32.5)];db['2027'].p=[player('Outro exercício',50)];month=3;");
    const control=monthlyControl(a,option,['','50','Isento','Parou','32.5']);
    const before=a.run('JSON.stringify(db)'),balance=a.run('totals(D())[4]'),prompts=[];
    a.context.confirm=message=>{prompts.push(message);return false;};
    a.run('paySelect(0,monthlyControl.value,monthlyControl)');
    assert.equal(prompts.length,1);assert.match(prompts[0],/Pessoa fictícia · Abril de 2026/);
    assert.match(prompts[0],/Recebido:.*32,50/);assert.match(prompts[0],/saldo do caixa/);assert.match(prompts[0],/não representa devolução/);
    assert.equal(control.value,'32.5');assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('totals(D())[4]'),balance);assert.equal(a.run('saves'),0);
  }
});
test('existing cash receipt: acceptance changes exactly one month, preserves other months/year and legacy custom values',()=>{
  for(const [option,expected] of [['',null],['Isento','Isento'],['Parou','Parou'],['50',50]]){
    const a=app();a.run("D().p=[player('Pessoa fictícia',32.5),player('Outra pessoa',10)];db['2027'].p=[player('Outro exercício',50)];month=3;");
    const control=monthlyControl(a,option,['','50','Isento','Parou','32.5']);
    const before=JSON.parse(a.run('JSON.stringify(db)')),balance=a.run('totals(D())[4]'),prompts=[];
    a.context.confirm=message=>{prompts.push(message);return true;};
    a.run('paySelect(0,monthlyControl.value,monthlyControl)');
    before['2026'].p[0].m[3]=expected;assert.deepEqual(JSON.parse(a.run('JSON.stringify(db)')),before);
    assert.equal(a.run('totals(D())[4]'),balance-32.5+(typeof expected==='number'?expected:0));assert.equal(a.run('saves'),1);assert.equal(prompts.length,1);
    if(option==='')assert.match(prompts[0],/Sem pagamento registrado/);
  }
});
test('ordinary first receipt, noncash status and same existing cash value do not get an extra confirmation',()=>{
  for(const [previous,option,expected] of [[null,'50',50],['Isento','50',50],['Parou','Isento','Isento'],[0,'50',50],[50,'50',50]]){
    const a=app();a.context.previous=previous;a.context.option=option;
    a.run("D().p=[player('Pessoa fictícia',previous)]");
    a.context.confirm=()=>{throw Error('Unexpected confirmation')};a.run('paySelect(0,option)');
    assert.equal(a.run('D().p[0].m[11]'),expected);
  }
});
test('blocked edit does not prompt or mutate existing cash and restores prior select',()=>{
  const a=app();a.run("D().p=[player('Pessoa fictícia',32.5)];canEdit=()=>false;");
  const control=monthlyControl(a,'Parou',['','50','Isento','Parou','32.5']),before=a.run('JSON.stringify(db)');
  a.context.confirm=()=>{throw Error('Unexpected confirmation')};a.run("paySelect(0,'Parou',monthlyControl)");
  assert.equal(control.value,'32.5');assert.equal(a.run('saves'),0);assert.equal(a.run('JSON.stringify(db)'),before);
});
test('credit receipt reconciliation retains its existing guard and cash removal explicitly warns about automatic compensation',()=>{
  const a=app();a.run("D().p=[player('Pessoa fictícia',32.5)];D().p[0].creditId='chope-2026';");
  const control=monthlyControl(a,'Isento',['','50','Isento','Parou','32.5']),before=a.run('JSON.stringify(db)'),prompts=[];
  a.context.confirm=message=>{prompts.push(message);return false;};
  a.run("paySelect(0,'Isento',monthlyControl)");assert.equal(prompts.length,0);assert.equal(control.value,'32.5');
  control.value='';a.run("paySelect(0,'',monthlyControl)");assert.equal(prompts.length,1);assert.match(prompts[0],/compensação automática continuará/);
  assert.equal(control.value,'32.5');assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
  a.context.confirm=()=>true;control.value='';a.run("paySelect(0,'',monthlyControl)");
  assert.equal(a.run('D().p[0].m[11]'),null);assert.equal(a.run('monthlyGroup(D().p[0],Y(),month)'),'paid');assert.equal(a.run('saves'),1);
});
