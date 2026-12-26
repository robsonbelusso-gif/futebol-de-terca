const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const expenses=src.slice(src.indexOf('function extraState'),src.indexOf('function finance(i)'));
const moneyCode=src.slice(src.indexOf('function incomeCents'),src.indexOf('function writeIncomeItems'));
function setup(){
 const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,{value:'',innerHTML:'',textContent:'',hidden:true,focus(){},scrollIntoView(){},replaceChildren(){this.innerHTML='';}});return nodes.get(id)};
 const year=()=>({f:{Extra:Array(12).fill(null),'Outras Entradas/Saldos':Array(12).fill(null)}}),db={'2026':year(),'2027':year()};
 const ctx=vm.createContext({db,$:el,months:['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'],money:v=>Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),sum:a=>a.reduce((n,x)=>n+(x||0),0),esc:x=>String(x).replace(/[<&"']/g,c=>({'<':'&lt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c])),confirm:()=>true});
 vm.runInContext("let year='2027',month=0,tab='Financeiro',saves=0,editable=true;let incomeDraft=null,cashAdjustmentDraft=null;const Y=()=>year,D=()=>db[year],canEdit=()=>editable,requireViewMonth=()=>month>=0&&month<=11,change=fn=>{if(editable){fn();saves++}};",ctx);
 vm.runInContext((src.slice(src.indexOf('function activeFinanceDraft'),src.indexOf('function applyPeriod')))+moneyCode+expenses,ctx);
 return {db,el,run:s=>vm.runInContext(s,ctx)};
}
test('legacy total stays unchanged on viewing; ball and new expenses add exactly once',()=>{
 const a=setup();a.db['2027'].f.Extra[0]=35.10;a.db['2027'].f['Outras Entradas/Saldos'][0]=500;
 const before=JSON.stringify(a.db);assert.match(a.run('renderExtras(D(),false)'),/Despesa anterior/);assert.equal(JSON.stringify(a.db),before);
 for(const [desc,v] of [['Compra de bola de futebol','120,30'],['Água','19,90']]){
  a.run('extraForm(-1)');a.el('extra-description').value=desc;a.el('extra-value').value=v;a.run('saveExtra({preventDefault(){}})');
 }
 assert.equal(a.db['2027'].f.Extra[0],175.30);assert.equal(a.db['2027'].f['Outras Entradas/Saldos'][0],500);assert.equal(a.db['2027'].extras[0].length,3);
 a.run('extraForm(1)');a.el('extra-description').value='Bola nova';a.el('extra-value').value='100';a.run('saveExtra({preventDefault(){}})');assert.equal(a.db['2027'].f.Extra[0],155);
 a.run('deleteExtra(2)');assert.equal(a.db['2027'].f.Extra[0],135.10);
 assert.equal(a.db['2027'].f.Extra[1],null);assert.equal(a.db['2026'].f.Extra[0],null);
});
test('annual read-only, invalid values, conflict and stale draft do not overwrite',()=>{
 const a=setup();a.db['2027'].f.Extra[0]=100;
 a.run('extraForm(-1)');a.el('extra-description').value='Bola';a.el('extra-value').value='-1';a.run('saveExtra({preventDefault(){}})');assert.equal(a.run('saves'),0);
 a.el('extra-value').value='70';a.run('saveExtra({preventDefault(){}})');assert.equal(a.run('saves'),1);
 a.run('month=-1');const html=a.run('renderExtras(D(),true)');assert.match(html,/Bola/);assert.match(html,/Abrir mês/);assert.doesNotMatch(html,/id="extra-add"/);
 a.run('extraForm(-1);deleteExtra(0)');assert.equal(a.run('saves'),1);
 a.run('month=0;extraForm(-1)');a.db['2027'].f.Extra[0]=150;a.run('saveExtra({preventDefault(){}});deleteExtra(0)');assert.equal(a.run('saves'),1);
 assert.match(a.run('renderExtras(D(),false)'),/Total a conferir/);assert.equal(a.db['2027'].f.Extra[0],150);assert.equal(a.db['2027'].extras[0].length,2);
});
