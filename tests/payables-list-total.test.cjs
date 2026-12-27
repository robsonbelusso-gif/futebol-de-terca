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

// Deliberately dissimilar values expose accidental global totals and exclusion errors.
function setup(){
  const a=app();
  a.run(`tab='Contas a pagar';D().g=[
    ['2026-11-03',2,1,125.50,null],
    ['2026-11-10',1,1,80,'2026-11-11'],
    ['2026-11-17',0,0],
    ['2026-11-24',0,1,0,'2026-11-25'],
    ['2026-12-01',null,null,900,null]
  ];D().f.Extra[10]=860;db['2027'].g=[['2027-01-05',1,0,60,'2027-01-06']]`);
  return a;
}
function scope(a,filter,label,value,indices){
  a.run("selectPayablesFilter("+JSON.stringify(filter)+")");
  const html=a.element('out').innerHTML;
  const total=html.match(/id="payables-visible-total" role="status">([^<]+)<strong>([^<]+)<\/strong>/);
  assert.ok(total,'missing explicit visible subtotal');
  assert.equal(total[1],'Total da lista · '+label+': ');
  assert.equal(total[2],a.run('money('+value+')'));
  assert.deepEqual([...html.matchAll(/onclick="payField\((\d+)\)"/g)].map(m=>Number(m[1])),indices);
  assert.match(html,new RegExp('id="payables-filter-'+filter+'" class="active" aria-pressed="true"'));
  return html;
}
test('all rows subtotal only includes games with scores, zero and default rate',()=>{
 const a=setup(),before=a.run('JSON.stringify(db)'),html=scope(a,'all','Todos',305.5,[0,2,1,3]);
 assert.ok(html.includes('Horários a pagar: '+a.run('money(225.5)')));
 assert.ok(html.includes('Pago em<br>11/11/2026'));
 assert.ok(html.includes('Pago em<br>25/11/2026'));
 assert.ok(!html.includes('01/12/2026'));assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
});
test('paid and pending subtotals match only visible game rows, with unchanged global pending amount',()=>{
 const a=setup(),before=a.run('JSON.stringify(db)');
 for(const [filter,label,total,indices] of [['paid','Pagos',80,[1,3]],['pending','Pendentes',225.5,[0,2]]]){
   const html=scope(a,filter,label,total,indices);
   assert.ok(html.includes('Horários a pagar: '+a.run('money(225.5)')));
 }
 assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
});
test('year change isolates rows; no pending games still reports zero filtered amount',()=>{
 const a=setup(),before=a.run('JSON.stringify(db)');
 a.run("selectExercise('2027')");
 scope(a,'paid','Pagos',60,[0]);
 assert.match(scope(a,'pending','Pendentes',0,[]),/Nenhum horário pendente neste exercício/);
 assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
});
test('empty year shows zero and no rows; malformed paid date remains escaped rather than injected',()=>{
 const a=setup();a.run('D().g=[]');assert.match(scope(a,'all','Todos',0,[]),/Nenhum jogo com placar registrado/);
 a.run("D().g=[['2026-11-03',1,0,50,'<img src=x>']]");
 const html=scope(a,'paid','Pagos',50,[0]);
 assert.ok(html.includes('Pago em<br>&lt;img src=x&gt;'));assert.doesNotMatch(html,/<img/);assert.equal(a.run('saves'),0);
});
test('mobile wraps payment status in its own column without truncating date or shrinking text',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.match(html,/@media\(max-width:480px\)\{\.payables-table td:nth-child\(3\)\{white-space:normal;overflow-wrap:anywhere;word-break:normal\}\}/);
 const a=setup();assert.ok(scope(a,'paid','Pagos',80,[1,3]).includes('Pago em<br>11/11/2026'));
});
test('legacy subcent rates disclose rounding difference without changing recorded amounts',()=>{
 const a=setup();
 a.run("D().g=[['2026-11-03',1,0,100.005,null],['2026-11-10',1,0,100.005,null],['2026-11-17',1,0,60.01,'2026-11-18']]");
 const before=a.run('JSON.stringify(db)');
 const html=scope(a,'pending','Pendentes',200.01,[0,1]);
 assert.equal(html.split(a.run('money(100.005)')).length-1,2);
 assert.match(html,/id="payables-rounding-notice"/);
 assert.match(html,/O total usa os valores registrados e pode diferir da soma dos valores arredondados na tela/);
 assert.doesNotMatch(scope(a,'paid','Pagos',60.01,[2]),/payables-rounding-notice/);
 assert.match(scope(a,'all','Todos',260.02,[0,1,2]),/payables-rounding-notice/);
 assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
});
test('ordinary centavos and zero are not mislabeled as subcent precision',()=>{
 const a=setup();
 a.run("D().g=[['2026-11-03',1,0,10.01,null],['2026-11-10',1,0,0,'2026-11-11']]");
 assert.doesNotMatch(scope(a,'all','Todos',10.01,[0,1]),/payables-rounding-notice/);
});
test('legacy negative subcent values accepted by live finite-number validation disclose same caveat',()=>{
 const a=setup();
 a.run("D().g=[['2026-11-03',1,0,-100.005,null],['2026-11-10',1,0,-100.005,null]]");
 const before=a.run('JSON.stringify(db)');
 assert.match(scope(a,'pending','Pendentes',-200.01,[0,1]),/payables-rounding-notice/);
 assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
});
