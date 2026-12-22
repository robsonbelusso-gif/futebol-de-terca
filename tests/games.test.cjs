const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

function app(confirmed = true) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: id === 'year' ? '2026' : '', innerHTML: '', attributes:{}, setAttribute(k,v){this.attributes[k]=String(v)}, addEventListener() {}, scrollIntoView() {} });
    return elements.get(id);
  };
  const prompts = [], alerts = [];
  const ctx = vm.createContext({ document: { getElementById: element }, Intl,
    localStorage: { getItem: () => null }, alert: message => alerts.push(message), setTimeout, clearTimeout,
    confirm: message => { prompts.push(message); return confirmed; }
  });
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  // Browser event subscriptions are registered but not dispatched in unit fixtures.
  require('./vm-browser-fixture.cjs').browserSurface(ctx);
  new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]).runInContext(ctx);
  new vm.Script(fs.readFileSync(path.join(root, 'futebol-times.js'), 'utf8')).runInContext(ctx);
  const neon = fs.readFileSync(path.join(root, 'futebol-neon.js'), 'utf8');
  new vm.Script(neon.slice(0, neon.lastIndexOf('\nstartApp();'))).runInContext(ctx);
  vm.runInContext(`
    function yearData() {return {p:[],g:[],fine:[],s:{},f:{
      'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),Churrasco:Array(12).fill(null)}}}
    db={'2026':yearData(),'2027':yearData(),_appConfig:{}};
    initial=JSON.parse(JSON.stringify(db));
    let saves=0;save=()=>saves++;
    tab='Jogos';
  `, ctx);
  return { run: code => vm.runInContext(code, ctx), element, prompts, alerts };
}

test('dates display day/month/year without changing ISO storage or timezone', () => {
  const a = app();
  assert.equal(a.run("formatDateBR('2026-12-15')"), '15/12/2026');
  assert.equal(a.run("formatDateBR('2027-01-01')"), '01/01/2027');
  assert.equal(a.run('formatDateBR(null)'), '');
  assert.equal(a.run("formatDateBR('Pendente')"), 'Pendente');
  a.run("D().g=[['2026-12-15',null,null]];render()");
  assert.match(a.element('out').innerHTML, /15\/12\/2026/);
  assert.equal(a.run('D().g[0][0]'), '2026-12-15');
});

test('every game has an accessible delete button with its original index', () => {
  const a = app();
  a.run("D().g=[['2026-12-08',1,2],['2026-12-15',null,null]];render()");
  assert.match(a.element('out').innerHTML, /aria-label="Excluir jogo de 15\/12\/2026" onclick="deleteGame\(1\)"/);
  assert.equal((a.element('out').innerHTML.match(/>Excluir<\/button>/g)||[]).length, 2);
});

test('future game deletion preserves cash, other games and other year', () => {
  const a = app();
  a.run("D().g=[['2026-12-08',2,1,100,null],['2026-12-15',null,null]];db['2027'].g=[['2027-01-05',null,null]]");
  const balance = a.run('totals(D())[4]');
  a.run('deleteGame(1)');
  assert.equal(a.run('D().g.length'), 1);
  assert.equal(a.run('D().g[0][0]'), '2026-12-08');
  assert.equal(a.run("db['2027'].g.length"), 1);
  assert.equal(a.run('totals(D())[4]'), balance);
  assert.equal(a.run('saves'), 1);
  assert.match(a.prompts[0], /15\/12\/2026/);
});

test('cancelling confirmation preserves data and does not save', () => {
  const a = app(false);
  a.run("D().g=[['2026-12-15',null,null]]");
  const before = a.run('JSON.stringify(db)');
  a.run('deleteGame(0)');
  assert.equal(a.run('JSON.stringify(db)'), before);
  assert.equal(a.run('saves'), 0);
});

test('pending played game removal removes only its payable and scoreboard', () => {
  const a = app();
  a.run("D().g=[['2026-12-08',2,1,100,null],['2026-12-01',1,1,120,null]]");
  assert.equal(a.run('pending(D())'), 220);
  a.run('deleteGame(0)');
  assert.equal(a.run('pending(D())'), 120);
  assert.equal(a.run('totals(D())[4]'), 0);
  assert.match(a.prompts[0], /contas a pagar/);
});

test('paid game removal is blocked and preserves the recorded cash expense', () => {
  const a = app();
  a.run("D().g=[['2026-12-08',2,1,100,'2026-12-09']]");
  const original=a.run('JSON.stringify(D().g)');
  assert.equal(a.run('totals(D())[4]'), -100);
  a.run('deleteGame(0)');
  assert.equal(a.run('totals(D())[4]'), -100);
  assert.equal(a.run('JSON.stringify(D().g)'),original);
  assert.equal(a.run('saves'),0);
  assert.match(a.alerts[0], /campo pago/);
  assert.equal(a.prompts.length,0);
});

test('blocked edits and invalid indices cannot delete or prompt', () => {
  const a = app();
  a.run("D().g=[['2026-12-15',null,null]];deleteGame(-1);deleteGame(2);deleteGame('0');canEdit=()=>false;deleteGame(0)");
  assert.equal(a.run('D().g.length'), 1);
  assert.equal(a.run('saves'), 0);
  assert.equal(a.prompts.length, 0);
});

test('payables show Brazilian dates while edit inputs retain valid native ISO values', () => {
  const a = app();
  a.run("D().g=[['2026-12-08',2,1,100,'2026-12-09']];tab='Contas a pagar';render()");
  assert.match(a.element('out').innerHTML, /08\/12\/2026/);
  assert.match(a.element('out').innerHTML, /09\/12\/2026/);
  a.run("tab='Jogos';render();gameForm(0)");
  assert.match(a.element('gameForm').innerHTML, /dia\/mês\/ano/);
  assert.match(a.element('gameForm').innerHTML, /type="date" value="2026-12-08"/);
});

test('game date fallback is escaped before rendering', () => {
  const a = app();
  a.run("D().g=[['<img src=x>',null,null]];render()");
  assert.doesNotMatch(a.element('out').innerHTML, /<img/);
  assert.match(a.element('out').innerHTML, /&lt;img/);
});
