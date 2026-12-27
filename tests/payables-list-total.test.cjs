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
 assert.equal(html.split('<td>'+a.run('money(100.005)')+'</td>').length-1,2);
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
test('same-day rows distinguish scores even while filtered; action names identify game, value and recorded payment',()=>{
 const a=setup();a.run("D().g=[['2026-11-03',2,1,125.50,null],['2026-11-03',0,3,125.50,'2026-11-04'],['2026-11-10',2,1,null,null],['2026-11-11',null,null,900,null]]");
 const before=a.run('JSON.stringify(db)');
 const html=scope(a,'all','Todos',351,[0,2,1]);
 assert.ok(html.includes('<small class="payables-score">Vermelho 2 × 1 Azul</small>'));
 assert.ok(html.includes('<small class="payables-score">Vermelho 0 × 3 Azul</small>'));
 assert.match(html,/aria-label="Confirmar pagamento — Jogo de 03\/11\/2026 · Vermelho 2 × 1 Azul · R\$[^"]+" onclick="payField\(0\)"/);
 assert.match(html,/aria-label="Estornar — Jogo de 03\/11\/2026 · Vermelho 0 × 3 Azul · R\$[^"]+ · Baixa em 04\/11\/2026" onclick="payField\(1\)"/);
 const paid=scope(a,'paid','Pagos',125.5,[1]);
 assert.ok(paid.includes('<small class="payables-score">Vermelho 0 × 3 Azul</small>'));
 const pending=scope(a,'pending','Pendentes',225.5,[0,2]);
 assert.ok(pending.includes('<small class="payables-score">Vermelho 2 × 1 Azul</small>'));
 assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
});
test('payment prompt identifies target and cancel leaves both same-date games and total unchanged',()=>{
 const a=setup();a.run("D().g=[['2026-11-03',2,1,125.50,null],['2026-11-03',0,3,125.50,null]];canEdit=()=>true;fieldPaymentToday=()=> '2026-12-22';let asked;prompt=(message,date)=>{asked=[message,date];return null};");
 const before=a.run('JSON.stringify(db)'),balance=a.run('totals(D())[4]');
 a.run('payField(1)');
 assert.ok(a.run('asked[0]').includes('Jogo de 03/11/2026 · Vermelho 0 × 3 Azul · '+a.run('money(125.5)')));
 assert.match(a.run('asked[0]'),/Data real do pagamento \(AAAA-MM-DD\).*baixa será registrada/);
 assert.equal(a.run('asked[1]'),'2026-12-22');assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('totals(D())[4]'),balance);assert.equal(a.run('saves'),0);
});
test('advance confirmation shows game, amount, requested payment date and preserves records on refusal',()=>{
 const a=setup();a.run("D().g=[['2026-11-03',2,1,125.50,null],['2026-11-03',0,3,125.50,null]];canEdit=()=>true;fieldPaymentToday=()=> '2026-12-22';prompt=()=> '2026-11-02';let question;confirm=message=>{question=message;return false}");
 const before=a.run('JSON.stringify(db)');
 a.run('payField(1)');
 assert.match(a.run('question'),/Pagamento anterior à data do jogo/);
 assert.ok(a.run('question').includes('Jogo de 03/11/2026 · Vermelho 0 × 3 Azul · '+a.run('money(125.5)')));
 assert.match(a.run('question'),/pago em 02\/11\/2026/);
 assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
 a.run("confirm=()=>true;payField(1)");
 assert.equal(a.run('D().g[0][4]'),null);assert.equal(a.run('D().g[1][4]'),'2026-11-02');assert.equal(a.run('saves'),1);
 assert.deepEqual(JSON.parse(a.run('JSON.stringify(db)')),JSON.parse(before.replace('["2026-11-03",0,3,125.5,null]','["2026-11-03",0,3,125.5,"2026-11-02"]')));
});
test('estorno names precise game and payment date, refusal and revocation do not mutate, acceptance restores only target pending',()=>{
 const a=setup();a.run("D().g=[['2026-11-03',2,1,125.50,'2026-11-04'],['2026-11-03',0,3,125.50,'2026-11-05']];let permitted=true;canEdit=()=>permitted;let question;confirm=message=>{question=message;return false}");
 const before=a.run('JSON.stringify(db)'),balance=a.run('totals(D())[4]');
 a.run('payField(1)');
 assert.ok(a.run('question').includes('Jogo de 03/11/2026 · Vermelho 0 × 3 Azul · '+a.run('money(125.5)')));
 assert.match(a.run('question'),/Baixa em 05\/11\/2026/);assert.match(a.run('question'),/não representa uma devolução de dinheiro/);
 assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);assert.equal(a.run('totals(D())[4]'),balance);
 a.run('confirm=()=>{permitted=false;return true};payField(1)');assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
 a.run('permitted=true;confirm=()=>true;payField(1)');
 assert.equal(a.run('D().g[0][4]'),'2026-11-04');assert.equal(a.run('D().g[1][4]'),null);assert.equal(a.run('saves'),1);
 assert.equal(a.run('totals(D())[4]'),balance+125.5);
});
test('dialog discloses subcent rounding, default and zero values, and malicious legacy date stays escaped in arialabel',()=>{
 const a=setup();a.run("D().g=[['2026-11-03',2,1,100.005,null],['2026-11-10',1,1,0,null],['2026-11-17',1,0,null,null],['2026-11-24',1,0,80,'<img onerror=bad()>']];canEdit=()=>true;fieldPaymentToday=()=> '2026-12-22';let asked=[];prompt=(label)=>{asked.push(label);return null}");
 a.run('payField(0);payField(1);payField(2)');
 const asked=JSON.parse(a.run('JSON.stringify(asked)'));assert.ok(asked[0].includes(a.run('money(100.005)')));assert.match(asked[0],/valor exibido arredondado/);
 assert.ok(asked[1].includes(a.run('money(0)')));assert.doesNotMatch(asked[1],/arredondado/);
 assert.ok(asked[2].includes(a.run('money(100)')));assert.doesNotMatch(asked[2],/arredondado/);
 const html=a.run('renderPayables()');assert.match(html,/aria-label="[^"]+&lt;img onerror=bad\(\)&gt;" onclick="payField\(3\)"/);assert.doesNotMatch(html,/<img/);
 assert.equal(a.run('saves'),0);
});
