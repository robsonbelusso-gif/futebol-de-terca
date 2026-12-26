const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function app(){
 const year=()=>({cashAdjustment:-118.06,p:[],g:[],fine:[],f:{'Outras Entradas/Saldos':[500],Extra:[30]}});
 const db={'2026':year(),'2027':year()},fields={};
 for(const id of ['cash-adjustment-form','cash-adjustment-error','cash-adjustment-direction','cash-adjustment-value','cash-adjustment-reason','cash-adjustment-add'])fields[id]={focus(){},scrollIntoView(){},replaceChildren(){}};
 const ctx=vm.createContext({db,$:id=>fields[id],money:n=>n.toFixed(2),esc:String,confirm:()=>true,sum:a=>a.reduce((n,x)=>n+(x||0),0),fieldCost:()=>0});
 const pick=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b));
 vm.runInContext("let year='2026',tab='Financeiro',editable=true,saves=0;let incomeDraft=null,extraDraft=null;const Y=()=>year,D=()=>db[year],canEdit=()=>editable,change=fn=>{fn();saves++};",ctx);
 vm.runInContext((src.slice(src.indexOf('function activeFinanceDraft'),src.indexOf('function applyPeriod')))+pick('function incomeCents','function incomeState')+pick('function parseIncomeValue','function writeIncomeItems')+pick('function totals(d)','function monthlyStatusClass')+pick('function openingRecord','function yearCarryInfo')+pick('function cashAdjustmentState','function renderFinancePeriod'),ctx);
 const run=code=>vm.runInContext(code,ctx);
 const enter=(amount,direction,reason)=>{fields['cash-adjustment-value'].value=amount;fields['cash-adjustment-direction'].value=direction;fields['cash-adjustment-reason'].value=reason;run('saveCashAdjustment({preventDefault(){}})');};
 return {db,fields,run,enter};
}
test('adjustments add or subtract exactly once; preserve legacy balance, other years, expenses and income',()=>{
 const a=app(),before=JSON.stringify(a.db),next=JSON.stringify(a.db['2027']),original=JSON.stringify(a.db['2026'].f);
 assert.match(a.run('renderCashAdjustments(D())'),/Ajuste anterior/);assert.equal(JSON.stringify(a.db),before);
 a.run('openCashAdjustment()');a.enter('20,50','plus','Conferência');assert.equal(a.db['2026'].cashAdjustment,-97.56);assert.equal(a.run('saves'),1);
 a.enter('20,50','plus','Repetir');assert.equal(a.run('saves'),1);
 a.run('openCashAdjustment()');a.enter('5,25','minus','Diferença');assert.equal(a.db['2026'].cashAdjustment,-102.81);
 assert.equal(a.db['2026'].cashAdjustmentHistory.baseCents,-11806);assert.deepEqual(Array.from(a.db['2026'].cashAdjustmentHistory.entries,x=>x.valueCents),[2050,-525]);
 assert.equal(Math.round(a.run('totals(D())[4]')*100),36719);assert.equal(JSON.stringify(a.db['2026'].f),original);assert.equal(JSON.stringify(a.db['2027']),next);
});
test('invalid input, stale balance, permissions and mismatched history are blocked',()=>{
 const a=app();
 a.run('openCashAdjustment()');a.enter('1,999','plus','X');a.enter('0','minus','X');a.enter('1','plus',' ');assert.equal(a.run('saves'),0);
 a.db['2026'].f.Extra[0]=35;a.enter('5','plus','X');assert.equal(a.run('saves'),0);
 a.run('openCashAdjustment();editable=false');a.enter('5','plus','X');assert.equal(a.run('saves'),0);
 a.run('editable=true;openCashAdjustment()');a.enter('5','plus','X');assert.equal(a.run('saves'),1);
 a.db['2026'].cashAdjustment=0;assert.match(a.run('renderCashAdjustments(D())'),/não conferem/);a.run('openCashAdjustment()');a.enter('5','plus','X');assert.equal(a.run('saves'),1);
});
