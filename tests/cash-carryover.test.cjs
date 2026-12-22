const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const carry=src.slice(src.indexOf('function openingRecord'),src.indexOf('function renderFinancePeriod'));
const totals=src.slice(src.indexOf('function totals(d)'),src.indexOf('function monthlyStatusClass'));
const cents=src.slice(src.indexOf('function incomeCents'),src.indexOf('function incomeState'));
function app(){
 const yr=()=>({p:[],g:[],fine:[],f:{'Outras Entradas/Saldos':Array(12).fill(null),Extra:Array(12).fill(null),'Horário (Campo)':Array(12).fill(null)},cashAdjustment:0});
 const db={'2026':yr(),'2027':yr()},checked={checked:false},prompts=[];
 const ctx=vm.createContext({db,$:()=>checked,confirm:message=>{prompts.push(message);return true;},money:v=>Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),sum:a=>a.reduce((n,x)=>n+(typeof x==='number'?x:0),0),months:Array(12).fill(''),esc:String,fieldCost:()=>0,pending:d=>d.owed||0});
 vm.runInContext("let year='2026',month=-1,tab='Financeiro',editable=true,saves=0;const Y=()=>year,canEdit=()=>editable,change=fn=>{if(editable){fn();saves++}},selectExercise=y=>{year=y};",ctx);
 const financeGuard=src.slice(src.indexOf('function activeFinanceDraft'),src.indexOf('function applyPeriod'));
 vm.runInContext('let incomeDraft=null,extraDraft=null;'+totals+cents+carry+financeGuard,ctx);
 return {db,checked,prompts,run:s=>vm.runInContext(s,ctx)};
}
test('no transport on viewing; explicit operation preserves both original years and prevents duplicates',()=>{
 const a=app();a.db['2026'].cashAdjustment=320.10;a.db['2026'].f['Outras Entradas/Saldos'][11]=100.15;a.db['2027'].f['Outras Entradas/Saldos'][0]=500;
 const before=JSON.stringify(a.db);assert.match(a.run("renderCarryover(db['2026'])"),/Transportar saldo para 2027/);assert.equal(JSON.stringify(a.db),before);
 a.run('confirmCarryover()');assert.equal(a.run('saves'),0);a.checked.checked=true;a.run('confirmCarryover()');
 assert.equal(a.run("Math.round(totals(db['2026'])[4]*100)"),42025);assert.equal(a.run("Math.round(totals(db['2027'])[4]*100)"),92025);assert.equal(a.run("Math.round(totals(db['2027'])[1]*100)"),50000);
 assert.equal(a.db['2027'].openingBalance.amountCents,42025);assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],500);
 a.run('confirmCarryover()');assert.equal(a.run('saves'),1);assert.match(a.run("renderCarryover(db['2026'])"),/Saldo já transportado/);
 const original=JSON.parse(before);assert.deepEqual(a.db['2026'],original['2026']);
});
test('pending games block transport; changes after closing require explicit replacement and undo preserves revenues',()=>{
 const a=app();a.db['2026'].cashAdjustment=500;a.db['2026'].owed=100;a.db['2027'].f['Outras Entradas/Saldos'][0]=200;a.checked.checked=true;
 const blocked=a.run("renderCarryover(db['2026'])");assert.match(blocked,/pendentes/);assert.match(blocked,/disabled>Transportar saldo para 2027/);assert.match(blocked,/Ver contas a pagar/);a.run('confirmCarryover()');assert.equal(a.run('saves'),0);
 a.db['2026'].owed=0;a.run('confirmCarryover()');assert.equal(a.db['2027'].openingBalance.amountCents,50000);
 a.db['2026'].cashAdjustment=400;a.run("year='2027';month=0");assert.match(a.run("renderCarryover(db['2027'])"),/mudou após o transporte/);
 assert.equal(a.run("totals(db['2027'])[4]"),700);
 a.run("goToYearClosing('2026');confirmCarryover()");assert.equal(a.run("totals(db['2027'])[4]"),600);assert.equal(a.db['2027'].openingBalance.amountCents,40000);
 a.run('removeCarryover()');assert.equal(a.run("totals(db['2027'])[4]"),200);assert.equal(a.db['2027'].openingBalance,undefined);assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],200);
});
test('invalid reference, another month and lack of edit permission never write',()=>{
 const a=app();a.checked.checked=true;a.db['2027'].openingBalance={fromYear:'2025',amountCents:123,confirmedAt:'x'};
 assert.equal(a.run("openingCash(db['2027'])"),0);a.run('confirmCarryover()');assert.equal(a.run('saves'),0);
 delete a.db['2027'].openingBalance;a.run('month=0;confirmCarryover();month=-1;editable=false;confirmCarryover()');assert.equal(a.run('saves'),0);
});

test('missing next exercise explains unavailable transport and never writes',()=>{const a=app();delete a.db['2027'];a.checked.checked=true;assert.match(a.run("renderCarryover(db['2026'])"),/próximo exercício ainda não está disponível/);a.run('confirmCarryover()');assert.equal(a.run('saves'),0);});
