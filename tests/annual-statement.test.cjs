const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const slice=(from,to)=>src.slice(src.indexOf(from),src.indexOf(to,src.indexOf(from)+1));
function app(){
 const arr=()=>Array(12).fill(null);
 const year=()=>({p:[],g:[],fine:[],f:{'Outras Entradas/Saldos':arr(),'Receita do Mês':arr(),Extra:arr(),Churrasco:arr(),'Horário (Campo)':arr()},cashAdjustment:0});
 const db={'2026':year(),'2027':year(),_appConfig:{}},initial=JSON.parse(JSON.stringify(db));
 const ctx=vm.createContext({db,initial,months:['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'],money:v=>Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),esc:x=>String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;'),num:x=>typeof x==='number'?x:0});
 vm.runInContext("const sum=a=>a.reduce((s,x)=>s+num(x),0);let year='2026';const Y=()=>year;function creditSettled(){return db._appConfig.creditSettlement?.status==='sponsorship'}",ctx);
 vm.runInContext(slice('function playedGame','function payField')+slice('function totals(d)','function monthlyStatusClass')+slice('function incomeCents','function parseIncomeValue')+slice('function openingRecord','function goToYearClosing')+slice('function cashAdjustmentState','function signedCash')+slice('function annualStatement','function renderFinancePeriod'),ctx);
 return {db,run:s=>vm.runInContext(s,ctx)};
}
test('R$500 cash sponsor and R$500 chope in kind remain separate, with no duplicate from legacy',()=>{
 const a=app(),d=a.db['2026'];
 d.f['Outras Entradas/Saldos'][11]=500;
 d.otherIncome={11:[{description:'Empresa patrocinadora',value:500}]};
 d.otherIncomeNonCash={11:[{description:'Chopp do encerramento',value:500}]};
 a.db._appConfig.creditSettlement={creditId:'chope-2026',status:'sponsorship',amount:500};
 const before=JSON.stringify(a.db),r=a.run("annualStatement(db['2026'],'2026')");
 assert.equal(r.income,500);assert.equal(r.balance,500);assert.equal(r.totalBenefits,500);assert.equal(r.benefits.length,1);assert.equal(r.rows[11].income,500);assert.equal(r.rows[11].donated,500);
 assert.match(a.run("renderAnnualStatement(db['2026'])"),/sem somar duas vezes/);
 assert.equal(JSON.stringify(a.db),before);
});
test('legacy sponsorship is displayed once for 2026 only and never included in cash',()=>{
 const a=app();a.db._appConfig.creditSettlement={creditId:'chope-2026',status:'sponsorship',amount:500};
 const r=a.run("annualStatement(db['2026'],'2026')");
 assert.equal(r.totalBenefits,500);assert.equal(r.balance,0);assert.equal(r.rows[11].donated,500);
 assert.equal(a.run("annualStatement(db['2027'],'2027').totalBenefits"),0);
 a.db['2026'].otherIncomeNonCash={11:[{description:'Chope',value:400}]};
 const conflicting=a.run("annualStatement(db['2026'],'2026')");
 assert.equal(conflicting.totalBenefits,400);assert.match(conflicting.benefitNotes[0],/confira/);
});
test('opening balance is not revenue; cash adjustment, payments, fines and pending expenses reconcile',()=>{
 const a=app(),d=a.db['2027'];
 d.openingBalance={fromYear:'2026',amountCents:10000,confirmedAt:'x'};
 d.p=[{m:[50,'Isento',...Array(10).fill(null)]}];
 d.f['Outras Entradas/Saldos'][0]=500;d.f['Receita do Mês'][0]=999;d.f.Extra[0]=25.25;
 d.g=[['2027-01-05',1,1,100,'2027-02-10'],['2027-01-12',2,1,100,null]];
 d.fine=[{v:10,paid:true},{v:20,paid:false}];
 d.cashAdjustment=-118.06;d.cashAdjustmentHistory={baseCents:-11806,entries:[]};
 a.run("year='2027'");
 const before=JSON.stringify(a.db),r=a.run("annualStatement(db['2027'],'2027')");
 assert.equal(r.opening,100);assert.equal(r.income,560);assert.equal(r.expenses,125.25);assert.ok(Math.abs(r.balance-416.69)<0.001);
 assert.equal(r.owed,100);assert.ok(Math.abs(r.projected-316.69)<0.001);assert.equal(r.outstandingFines,20);
 assert.equal(r.rows[0].income,550);assert.equal(r.rows[0].paid,25.25);assert.equal(r.rows[1].paid,100);assert.equal(r.monthlyMatches,true);
 const html=a.run("renderAnnualStatement(db['2027'])");
 assert.match(html,/Conciliação anterior \(sem origem detalhada\)/);assert.match(html,/118,06/);assert.match(html,/Sem as multas recebidas/);
 assert.equal(JSON.stringify(a.db),before);
});
test('details conflict is visible, cash aggregate remains authoritative and text escaped',()=>{
 const a=app(),d=a.db['2026'];d.f['Outras Entradas/Saldos'][0]=500;
 d.otherIncome={0:[{description:'Cash',value:100}]};
 d.otherIncomeNonCash={0:[{description:'<img>',value:500}]};
 const r=a.run("annualStatement(db['2026'],'2026')");
 assert.equal(r.balance,500);assert.equal(r.totalBenefits,500);assert.equal(r.discrepancies.length,1);
 const html=a.run("renderAnnualStatement(db['2026'])");
 assert.match(html,/Detalhes de entradas a conferir em Jan/);assert.match(html,/&lt;img>/);assert.doesNotMatch(html,/<img>/);
});

test('annual statement and share flag stale and unsettled opening balances without rewriting the recorded value',()=>{
 const warning=/Saldo inicial a conferir: revise o fechamento do exercício anterior/;
 for(const scenario of ['matching','changed','reopened','invalid','absent','prior absent']){
  const a=app(),prior=a.db['2026'],d=a.db['2027'];
  prior.cashAdjustment=100;d.cashAdjustment=-5;
  d.openingBalance={fromYear:'2026',amountCents:10000,confirmedAt:'2027-01-01T03:00:00.000Z'};
  if(scenario==='changed')prior.cashAdjustment=80;
  if(scenario==='reopened')prior.g=[['2026-12-22',1,0,50,null]];
  if(scenario==='invalid')d.openingBalance.fromYear='2025';
  if(scenario==='absent')delete d.openingBalance;
  if(scenario==='prior absent')delete a.db['2026'];
  a.run("year='2027'");
  const before=JSON.stringify(a.db),r=a.run("annualStatement(db['2027'],'2027')");
  const html=a.run("renderAnnualStatement(db['2027'])");
  const visible=html.replace(/<details class="statement-share"[\s\S]*?<\/details>/,'');
  const share=html.match(/<textarea id="annual-share-text" readonly>([\s\S]*?)<\/textarea>/)?.[1]||'';
  const requires=['changed','reopened','invalid'].includes(scenario);
  assert.equal(warning.test(visible),requires,scenario+' visible / print warning');
  assert.equal(warning.test(share),requires,scenario+' share warning');
  assert.equal(r.opening,['invalid','absent'].includes(scenario)?0:100,scenario+' opening');
  assert.equal(r.balance,r.opening-5,scenario+' recorded balance');
  assert.equal(JSON.stringify(a.db),before,scenario+' unchanged');
 }
});
test('annual review warns if previous year newly owes field fees even when recorded cash still matches',()=>{
 const a=app(),d=a.db['2027'],prior=a.db['2026'];
 prior.cashAdjustment=100;d.openingBalance={fromYear:'2026',amountCents:10000,confirmedAt:'2027-01-01T03:00:00Z'};
 prior.g=[['2026-12-22',1,0,100,null]];
 a.run("year='2027'");
 assert.equal(a.run("yearCarryInfo('2026').amount"),10000);
 assert.equal(a.run("yearCarryInfo('2026').owed"),10000);
 const before=JSON.stringify(a.db);
 assert.match(a.run("renderAnnualStatement(db['2027'])"),/Saldo inicial a conferir:/);
 assert.equal(JSON.stringify(a.db),before);
});
