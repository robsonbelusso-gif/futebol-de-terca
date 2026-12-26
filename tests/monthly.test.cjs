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
    localStorage: { getItem: () => null }, alert: () => {}, setTimeout, clearTimeout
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
