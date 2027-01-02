const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
function app(){
  const nodes=new Map(),stored=new Map(),alerts=[];
  const el=id=>{if(!nodes.has(id))nodes.set(id,{value:id==='year'?'2026':'',innerHTML:'',attributes:{},setAttribute(k,v){this.attributes[k]=String(v)},addEventListener(){},focus(){}});return nodes.get(id)};
  const ctx=vm.createContext({document:{getElementById:el},localStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)},Intl,setTimeout,clearTimeout,alert:s=>alerts.push(s),prompt(){throw Error('Unexpected prompt')}});
  // Browser event subscriptions are registered but not dispatched in unit fixtures.
  require('./vm-browser-fixture.cjs').browserSurface(ctx);
  ctx.navigator={onLine:false}; // Offline startup; preferences are local and no network is needed.
  new vm.Script(fs.readFileSync(path.join(root,'index.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]).runInContext(ctx);
  new vm.Script(fs.readFileSync(path.join(root,'futebol-times.js'),'utf8')).runInContext(ctx);
  const neon=fs.readFileSync(path.join(root,'futebol-neon.js'),'utf8');new vm.Script(neon.slice(0,neon.lastIndexOf('\nstartApp();'))).runInContext(ctx);
  vm.runInContext(`
    function blankYear(){return{p:[],g:[],fine:[],s:{},assadores:[],f:{'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),Churrasco:Array(12).fill(null),'Outras Entradas/Saldos':Array(12).fill(null)}}}
    db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};initial=JSON.parse(JSON.stringify(db));let saves=0;save=()=>saves++;month=-1;
  `,ctx);
  return{run:code=>vm.runInContext(code,ctx),el,stored,alerts};
}
test('selected exercise stays fixed while navigating every tab',()=>{
  const a=app();a.run("selectExercise('2027')");
  for(const name of ['Resumo','Times','Jogadores','Mensalidades','Assadores','Jogos','Multas','Contas a pagar','Financeiro','Configurações']){
    a.run(`selectTab(${JSON.stringify(name)})`);assert.equal(a.el('year').value,'2027',name);assert.equal(a.run('month'),-1,name);
  }
});
test('exercise and month selection survive startup and reload',async()=>{
  const a=app();a.run("selectExercise('2027');setViewMonth(3)");await a.run('startApp()');assert.equal(a.el('year').value,'2027');assert.equal(a.run('month'),3);
});
test('invalid saved preferences fall back safely to annual view',()=>{
  const a=app();a.stored.set('futebol-view-preferences-v1','{"year":"2099","month":20}');a.run('restoreViewPreferences()');assert.equal(a.el('year').value,'2026');assert.equal(a.run('month'),-1);
  a.stored.set('futebol-view-preferences-v1','not json');a.run('restoreViewPreferences()');assert.equal(a.run('month'),-1);
});
test('annual monthly view totals cash and opens each month without changing records',()=>{
  const a=app();a.run("D().p=[{n:'Teste',t:'🔴',a:true,v:50,m:[50,100,null,null,null,null,null,null,null,null,null,null]}]");const before=a.run('JSON.stringify(db)');const html=a.run('renderMonthly()');assert.match(html,/Recebido no ano:.*150,00/);assert.equal((html.match(/>Abrir mês<\/button>/g)||[]).length,12);assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
  a.run("tab='Mensalidades';setViewMonth(1)");assert.equal(a.run('month'),1);assert.match(a.el('out').innerHTML,/Pagos/);
});
test('annual financial categories sum months and paid games without mutating extras',()=>{
  const a=app();a.run("D().f.Extra[0]=20;D().f.Extra[1]=30;D().g=[['2026-01-10',1,0,100,'2026-01-11'],['2026-02-10',0,0,100,null]]");const before=a.run('JSON.stringify(db)');const html=a.run('renderFinancePeriod()');assert.match(html,/Total no ano/);assert.match(html,/50,00/);assert.match(html,/100,00/);assert.match(html,/Despesas extras do ano/);assert.equal(a.run('JSON.stringify(db)'),before);
});
test('annual mode blocks monthly writes and cannot create negative month keys',()=>{
  const a=app();a.run("D().p=[{n:'Teste',t:'🔴',a:true,v:50,m:Array(12).fill(null)}]");const before=a.run('JSON.stringify(db)');a.run("paySelect(0,'50');pay(0);finance(0);extraForm(-1);deleteExtra(0);syncExtras()");assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);assert.equal(a.run("Object.hasOwn(D().p[0].m,'-1')"),false);assert.equal(a.alerts.length,6);
});
test('switching exercise preserves the chosen period and keeps records separate',()=>{
  const a=app();a.run("tab='Mensalidades';setViewMonth(5);selectExercise('2027')");assert.equal(a.run('month'),5);assert.equal(a.el('year').value,'2027');assert.equal(a.run('D()===db["2027"]'),true);
});
test('invalid period and tab values are ignored',()=>{
  const a=app();a.run("setViewMonth('bad');setViewMonth('12');setViewMonth('');selectExercise('2099');selectTab('Unknown')");assert.equal(a.run('month'),-1);assert.equal(a.run('tab'),'Resumo');assert.equal(a.el('year').value,'2026');
});
test('field payment date remains valid when viewing the full year',()=>{
  const a=app();a.run("D().g=[['2026-12-08',1,0,100,null]];fieldPaymentToday=()=> '2026-12-22';let defaultDate;prompt=(label,value)=>{defaultDate=value;return null};let old=JSON.stringify(db);payField(0)");assert.equal(a.run('defaultDate'),'2026-12-22');assert.equal(a.run('JSON.stringify(db)'),a.run('old'));assert.equal(a.run('saves'),0);
});
test('annual sentinel is never treated as a credit installment',()=>{
  const a=app();assert.equal(a.run("creditMonth({creditId:'chope-2026'},'2027',-1)"),false);
});
test('view preferences do not save or modify operational data',()=>{
  const a=app();const before=a.run('JSON.stringify(db)');a.run("selectExercise('2027');setViewMonth(2);selectTab('Mensalidades');selectTab('Resumo')");assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);assert.ok(a.stored.has('futebol-view-preferences-v1'));
});

test('annual months have distinct accessible names and focus the chosen period',()=>{
  const a=app();a.run("tab='Mensalidades';selectExercise('2027');setViewMonth(-1)");
  const before=a.run('JSON.stringify(db)');
  const html=a.run('renderMonthly()');
  const labels=[...html.matchAll(/aria-label="Abrir mês de ([^"]+)"/g)].map(m=>m[1]);
  assert.equal(labels.length,12);assert.equal(new Set(labels).size,12);
  assert.equal(labels[0],'Janeiro de 2027');assert.equal(labels[11],'Dezembro de 2027');
  let focuses=0;a.el('monthlyMonth').focus=()=>focuses++;
  a.run('openAnnualMonthlyPeriod(-1);openAnnualMonthlyPeriod(12);openAnnualMonthlyPeriod("1")');
  assert.equal(focuses,0);assert.equal(a.run('month'),-1);
  a.run('openAnnualMonthlyPeriod(5)');
  assert.equal(focuses,1);assert.equal(a.run('month'),5);
  a.run('openAnnualMonthlyPeriod(2)');
  assert.equal(focuses,1);assert.equal(a.run('month'),5);
  assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
});
