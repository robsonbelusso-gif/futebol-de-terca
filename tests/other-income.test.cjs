const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const start=src.indexOf('function incomeCents'),end=src.indexOf('function renderFinancePeriod',start);
assert.ok(start>=0&&end>start);
function setup(){
 const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,{value:id==='income-cash'?'yes':'',innerHTML:'',textContent:'',hidden:true,focus(){},scrollIntoView(){},replaceChildren(){this.innerHTML='';}});return nodes.get(id)};
 const year=()=>({f:{'Outras Entradas/Saldos':Array(12).fill(null)}}),db={'2026':year(),'2027':year()};
 const context=vm.createContext({db,$:el,months:['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'],money:v=>Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),sum:a=>a.reduce((n,x)=>n+(x||0),0),esc:x=>String(x).replace(/[<&"']/g,c=>({'<':'&lt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c])),confirm:()=>true});
 vm.runInContext("let year='2027',month=0,tab='Financeiro',saves=0,editable=true;let extraDraft=null;const Y=()=>year,D=()=>db[year],canEdit=()=>editable,requireViewMonth=()=>month>=0&&month<=11,change=fn=>{if(editable){fn();saves++}};",context);
 vm.runInContext((src.slice(src.indexOf('function activeFinanceDraft'),src.indexOf('function applyPeriod')))+src.slice(start,end),context);
 return {db,el,run:s=>vm.runInContext(s,context)};
}
test('four individual sponsorships preserve legacy aggregate exactly once and persist across reload',()=>{
 const a=setup();a.db['2027'].f['Outras Entradas/Saldos'][0]=500;
 const before=JSON.stringify(a.db);
 assert.match(a.run('renderOtherIncome(D(),false)'),/Entrada anterior/);assert.equal(JSON.stringify(a.db),before);
 for(const [desc,value] of [['A','120,10'],['B','50.25'],['C','1.000,00'],['D','75,05']]){
   a.run('openIncomeForm(-1)');a.el('income-description').value=desc;a.el('income-value').value=value;a.run('saveIncome({preventDefault(){}})');
 }
 assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],1745.40);
 assert.equal(a.db['2027'].otherIncome[0].length,5);assert.equal(a.run('saves'),4);
 const snapshot=JSON.parse(JSON.stringify(a.db));assert.equal(snapshot['2027'].otherIncome[0][0].value,500);
 a.run('openIncomeForm(0)');a.el('income-description').value='Patrocínio anterior';a.el('income-value').value='500,00';a.run('saveIncome({preventDefault(){}})');
 assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],1745.4);
 a.run('deleteIncome(2)');assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],1695.15);
 assert.deepEqual(a.db['2026'].f['Outras Entradas/Saldos'],Array(12).fill(null));
});
test('invalid blank or zero/negative/fractional inputs do not mutate records',()=>{
 const a=setup();const before=JSON.stringify(a.db);
 for(const value of ['', '0','-1','1,234','1e3','NaN','1.2.3']){
  a.run('openIncomeForm(-1)');a.el('income-description').value='Patrocínio';a.el('income-value').value=value;a.run('saveIncome({preventDefault(){}})');
 }
 a.run('openIncomeForm(-1)');a.el('income-description').value=' ';a.el('income-value').value='10,00';a.run('saveIncome({preventDefault(){}})');
 assert.equal(JSON.stringify(a.db),before);assert.equal(a.run('saves'),0);
});
test('annual view is read-only, conflicts retain cash and never overwrite details',()=>{
 const a=setup();a.db['2027'].f['Outras Entradas/Saldos'][0]=100;
 a.run('openIncomeForm(-1)');a.el('income-description').value='<Fornecedor>';a.el('income-value').value='70';a.run('saveIncome({preventDefault(){}})');
 a.run('month=-1');const html=a.run('renderOtherIncome(D(),true)');assert.match(html,/&lt;Fornecedor>/);assert.match(html,/Abrir mês/);assert.doesNotMatch(html,/id="income-add"/);
 a.run('openIncomeForm(-1);deleteIncome(0)');assert.equal(a.run('saves'),1);
 a.db['2027'].f['Outras Entradas/Saldos'][0]=50;a.run('month=0');
 assert.match(a.run('renderOtherIncome(D(),false)'),/Total a conferir/);assert.equal(a.run('incomeState(D(),0).conflict'),true);
 a.run('openIncomeForm(-1);deleteIncome(0)');assert.equal(a.run('saves'),1);assert.equal(a.db['2027'].otherIncome[0].length,2);
 assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],50);
});
test('stale draft, changed months and blocked access cannot save',()=>{
 const a=setup();a.run('openIncomeForm(-1);month=1');a.el('income-description').value='A';a.el('income-value').value='100';a.run('saveIncome({preventDefault(){}})');assert.equal(a.run('saves'),0);
 a.run('month=0;openIncomeForm(-1)');a.db['2027'].f['Outras Entradas/Saldos'][0]=120;a.run('saveIncome({preventDefault(){}})');assert.equal(a.run('saves'),0);
 a.run('openIncomeForm(-1);editable=false;saveIncome({preventDefault(){}});deleteIncome(0)');assert.equal(a.run('saves'),0);
});

test('chopp in kind is stored without changing $500 cash, with explicit edit and deletion',()=>{
 const a=setup();a.db['2027'].f['Outras Entradas/Saldos'][0]=500;
 a.run('openIncomeForm(-1)');a.el('income-description').value='Chopp do encerramento';a.el('income-value').value='500';a.el('income-cash').value='no';a.run('saveIncome({preventDefault(){}})');
 assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],500);assert.equal(a.db['2027'].otherIncome[0].length,1);assert.equal(a.db['2027'].otherIncomeNonCash[0][0].value,500);
 let html=a.run('renderOtherIncome(D(),false)');assert.match(html,/Patrocínios sem caixa/);assert.match(html,/Sem movimentação de caixa/);
 a.run('openIncomeForm(1)');assert.match(a.el('income-form').innerHTML,/value="no" selected/);a.el('income-cash').value='yes';a.run('saveIncome({preventDefault(){}})');assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],1000);assert.equal(a.db['2027'].otherIncomeNonCash[0].length,0);
 a.run('openIncomeForm(1)');a.el('income-cash').value='no';a.run('saveIncome({preventDefault(){}})');assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],500);
 a.run('month=-1');html=a.run('renderOtherIncome(D(),true)');assert.match(html,/Patrocínios sem caixa/);assert.match(html,/Chopp do encerramento/);
 a.run('month=0;deleteIncome(1)');assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],500);assert.equal(a.db['2027'].otherIncomeNonCash[0].length,0);
});
