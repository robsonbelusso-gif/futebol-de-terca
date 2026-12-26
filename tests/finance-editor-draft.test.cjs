const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=process.env.FUTEBOL_TEST_ROOT||path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const {test}=require('node:test');
function fixture(html,accept=false) {
 const fields=new Map(),nodes=new Map(),prompts=[],prefs=new Map(),alerts=[];
 let count=0,editable=true,rendered=0,confirmResult=accept,valueResponse=null;const valuePrompts=[];
 const year={value:'2026'};nodes.set('year',year);
 const ids={
  'income-form':['income-description','income-value','income-cash'],
  'extra-form':['extra-description','extra-value'],
  'cash-adjustment-form':['cash-adjustment-direction','cash-adjustment-value','cash-adjustment-reason']
 };
 for(const [kind,list] of Object.entries(ids)){
  let markup='';
  nodes.set(kind,{
   get innerHTML(){return markup},set innerHTML(s){
    markup=s;for(const id of list)fields.delete(id);
    if(!s)return;
    for(const id of list){
     const select=s.match(new RegExp('<select id="'+id+'"[^>]*>([\\s\\S]*?)</select>'));
     const input=s.match(new RegExp('<input id="'+id+'"[^>]*>'));
     if(!select)assert.ok(input,id);
     const value=select?((select[1].match(/<option value="([^"]*)" selected/)||select[1].match(/<option value="([^"]*)"/))[1]):(input[0].match(/value="([^"]*)"/)?.[1]||'');
     fields.set(id,{value,validity:{badInput:false},focus(){}});
    }
   },replaceChildren(){this.innerHTML=''},scrollIntoView(){}
  });
 }
 for(const id of ['income-error','extra-error','cash-adjustment-error','income-add','extra-add','cash-adjustment-add'])nodes.set(id,{focus(){},hidden:false});
 const ctx=vm.createContext({document:{getElementById:id=>nodes.get(id)||fields.get(id)||null,activeElement:{}},localStorage:{getItem:k=>prefs.get(k)??null,setItem:(k,v)=>prefs.set(k,v)},Intl,setTimeout,clearTimeout,prompt(s,v){valuePrompts.push([s,v]);return valueResponse},confirm(s){prompts.push(s);return confirmResult},alert(s){alerts.push(s)}});
 require(path.join(root,'tests','vm-browser-fixture.cjs')).browserSurface(ctx);
 new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]).runInContext(ctx);
 ctx.onSave=()=>count++;ctx.isEditable=()=>editable;ctx.onRender=()=>{rendered++;for(const id of Object.keys(ids))nodes.get(id).replaceChildren()};
 const run=code=>vm.runInContext(code,ctx);
 run(`const blankYear=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:{'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),'Outras Entradas/Saldos':Array(12).fill(null)}});db={'2026':blankYear(),'2027':blankYear()};initial=JSON.parse(JSON.stringify(db));tab='Financeiro';month=0;render=()=>{incomeDraft=extraDraft=cashAdjustmentDraft=null;onRender()};save=()=>onSave();canEdit=()=>isEditable();`);
 return {run,fields,nodes,prompts,alerts,valuePrompts,response(v){valueResponse=v},yes(v){confirmResult=v},permit(v){editable=v},get count(){return count},get rendered(){return rendered},get db(){return run('JSON.stringify(db)')}};
}
const open=['openIncomeForm(-1)','extraForm(-1)','openCashAdjustment()'];
const prefix=['income','extra','cash-adjustment'];
const changed=['income-description','extra-value','cash-adjustment-reason'];
const fieldValues=['Patrocínio teste','12,34','Conferência fictícia'];
{
 const tally=(name,fn)=>test(name,fn);
 for(let i=0;i<3;i++)for(let j=0;j<3;j++){
  const tag=prefix[i]+'->'+prefix[j];
  tally('decline '+tag,()=>{
   const f=fixture(html);const before=f.db;f.run(open[i]);const old=f.fields.get(changed[i]);old.value=fieldValues[i];f.run(open[j]);
   assert.equal(f.prompts.length,1);assert.equal(f.fields.get(changed[i]),old);assert.equal(old.value,fieldValues[i]);assert.equal(f.db,before);assert.equal(f.count,0);assert.equal(f.rendered,0);assert.equal(prefix.filter(k=>f.nodes.get(k+'-form').innerHTML).length,1);
  });
  tally('accept '+tag,()=>{
   const f=fixture(html,true),before=f.db;f.run(open[i]);const old=f.fields.get(changed[i]);old.value=fieldValues[i];f.run(open[j]);
   assert.equal(f.prompts.length,1);assert.notEqual(f.fields.get(changed[i]),old);assert.deepEqual(prefix.filter(k=>f.nodes.get(k+'-form').innerHTML),[prefix[j]]);assert.equal(f.db,before);assert.equal(f.count,0);assert.equal(f.rendered,0);
  });
  tally('untouched '+tag,()=>{
   const f=fixture(html),before=f.db;f.run(open[i]);f.run(open[j]);assert.equal(f.prompts.length,0);assert.deepEqual(prefix.filter(k=>f.nodes.get(k+'-form').innerHTML),[prefix[j]]);assert.equal(f.db,before);assert.equal(f.count,0);
  });
 }
 tally('untouched existing entry defaults do not prompt or mutate',()=>{const f=fixture(html);f.run("D().f['Outras Entradas/Saldos'][0]=100;D().otherIncome={0:[{description:'Entrada anterior',value:100}]}");const before=f.db;f.run('openIncomeForm(0)');assert.equal(f.fields.get('income-description').value,'Entrada anterior');assert.equal(f.fields.get('income-cash').value,'yes');f.run(open[1]);assert.equal(f.prompts.length,0);assert.equal(f.fields.has('income-description'),false);assert.equal(f.db,before);assert.equal(f.count,0)});
 tally('restored and select changes',()=>{
  const f=fixture(html),before=f.db;f.run(open[0]);f.fields.get('income-cash').value='no';f.run(open[1]);assert.equal(f.prompts.length,1);assert.equal(f.fields.get('income-cash').value,'no');f.fields.get('income-cash').value='yes';f.run(open[1]);assert.equal(f.prompts.length,1);assert.equal(f.fields.has('income-cash'),false);assert.equal(f.db,before);
 });
 tally('badInput protected',()=>{const f=fixture(html);f.run(open[2]);f.fields.get('cash-adjustment-value').validity.badInput=true;f.run(open[0]);assert.equal(f.prompts.length,1);assert.equal(f.fields.has('cash-adjustment-value'),true);assert.equal(f.count,0)});
 tally('ineligible other editor keeps draft',()=>{const f=fixture(html);f.run(open[0]);f.fields.get(changed[0]).value='A';f.permit(false);f.run(open[1]);assert.equal(f.prompts.length,0);assert.equal(f.fields.get(changed[0]).value,'A');assert.equal(f.count,0)});
 tally('save new accepted editor alone',()=>{const f=fixture(html,true);f.run(open[0]);f.fields.get(changed[0]).value='A';f.run(open[1]);f.fields.get('extra-description').value='Bola';f.fields.get('extra-value').value='20,00';f.run('saveExtra({preventDefault(){}})');assert.equal(f.count,1);assert.equal(f.rendered,1);assert.equal(f.run("D().f.Extra[0]"),20);assert.equal(f.run("D().f['Outras Entradas/Saldos'][0]"),null);assert.equal(f.run('activeFinanceDraft()'),null)});
}function deletionFixture(accept){
 const f=fixture(html,accept);
 f.run("D().otherIncome={0:[{description:'Entrada alvo',value:20},{description:'Entrada mantida',value:50}]};D().otherIncomeNonCash={0:[{description:'Benefício',value:10}]};D().f['Outras Entradas/Saldos'][0]=70;D().extras={0:[{description:'Despesa alvo',value:15},{description:'Despesa mantida',value:45}]};D().f.Extra[0]=60;");
 return f;
}
const deletion=['deleteIncome(0)','deleteExtra(0)'];
function assertDeletion(f,j){
 assert.equal(f.count,1);assert.equal(f.rendered,1);
 assert.equal(f.run("D().f['Outras Entradas/Saldos'][0]"),j===0?50:70);
 assert.equal(f.run("D().f.Extra[0]"),j===1?45:60);
 const d=JSON.parse(f.db)['2026'];
 assert.deepEqual(d.otherIncome[0].map(x=>x.description),j===0?['Entrada mantida']:['Entrada alvo','Entrada mantida']);
 assert.deepEqual(d.extras[0].map(x=>x.description),j===1?['Despesa mantida']:['Despesa alvo','Despesa mantida']);
 assert.deepEqual(d.otherIncomeNonCash[0],[{description:'Benefício',value:10}]);
 assert.equal(f.run('activeFinanceDraft()'),null);
}
for(let i=0;i<open.length;i++)for(let j=0;j<deletion.length;j++){
 const label=prefix[i]+' → '+deletion[j];
 test('delete dirty refuse '+label,()=>{
  const f=deletionFixture(false);f.run(open[i]);const before=f.db,old=f.fields.get(changed[i]);old.value=fieldValues[i];
  f.run(deletion[j]);
  assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/Excluir a (entrada|despesa)/);assert.match(f.prompts[0],/alterações não salvas.*descartadas/);
  assert.equal(f.fields.get(changed[i]),old);assert.equal(old.value,fieldValues[i]);assert.equal(f.db,before);assert.equal(f.count,0);assert.equal(f.rendered,0);
 });
 test('delete dirty accept '+label,()=>{
  const f=deletionFixture(true);f.run(open[i]);f.fields.get(changed[i]).value=fieldValues[i];f.run(deletion[j]);
  assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/alterações não salvas.*descartadas/);
  assertDeletion(f,j);
 });
 test('delete unchanged accept '+label,()=>{
  const f=deletionFixture(true);f.run(open[i]);f.run(deletion[j]);
  assert.equal(f.prompts.length,1);assert.doesNotMatch(f.prompts[0],/alterações não salvas/);
  assertDeletion(f,j);
 });
}
for(let j=0;j<deletion.length;j++)test('delete no draft '+deletion[j],()=>{
 const f=deletionFixture(true);f.run(deletion[j]);assert.equal(f.prompts.length,1);assert.doesNotMatch(f.prompts[0],/alterações não salvas/);assertDeletion(f,j);
});
test('restored input retains only existing deletion confirmation',()=>{
 const f=deletionFixture(false);f.run(open[0]);const field=f.fields.get('income-cash');field.value='no';field.value='yes';const before=f.db;f.run(deletion[1]);
 assert.equal(f.prompts.length,1);assert.doesNotMatch(f.prompts[0],/alterações não salvas/);assert.equal(f.fields.get('income-cash'),field);assert.equal(f.db,before);assert.equal(f.count,0);
});
test('dirty select and badInput always warn, refusal preserves draft',()=>{
 for(const mode of ['select','badInput']){
  const f=deletionFixture(false);f.run(open[0]);const field=f.fields.get(mode==='select'?'income-cash':'income-value');
  if(mode==='select')field.value='no';else field.validity.badInput=true;
  const before=f.db;f.run(deletion[1]);assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/alterações não salvas.*descartadas/);
  assert.equal(f.db,before);assert.equal(f.count,0);assert.equal(f.rendered,0);
 }
});
test('invalid targets and unauthorized deletes do not prompt or discard edits',()=>{
 const f=deletionFixture(true);f.run(open[0]);const old=f.fields.get(changed[0]);old.value='A';const before=f.db;
 f.run('deleteIncome(55);deleteExtra(55)');f.permit(false);f.run('deleteIncome(0);deleteExtra(0)');
 assert.equal(f.prompts.length,0);assert.equal(f.fields.get(changed[0]),old);assert.equal(old.value,'A');assert.equal(f.db,before);assert.equal(f.count,0);assert.equal(f.rendered,0);
});
test('editing the entry being deleted still requires explicit discard',()=>{
 const f=deletionFixture(false);f.run('openIncomeForm(0)');const old=f.fields.get('income-description');old.value='Alteração';const before=f.db;
 f.run('deleteIncome(0)');assert.match(f.prompts[0],/alterações não salvas.*descartadas/);assert.equal(f.db,before);assert.equal(f.fields.get('income-description'),old);assert.equal(f.count,0);
 f.yes(true);f.run('deleteIncome(0)');assertDeletion(f,0);
});
test('deleting a noncash sponsorship warns about dirty draft without changing cash',()=>{
 const f=deletionFixture(true);f.run(open[1]);f.fields.get(changed[1]).value='Valor';f.run('deleteIncome(2)');
 assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/O caixa não será alterado/);assert.match(f.prompts[0],/alterações não salvas.*descartadas/);
 assert.equal(f.run("D().f['Outras Entradas/Saldos'][0]"),70);assert.equal(f.run("D().f.Extra[0]"),60);
 assert.equal(f.run('D().otherIncomeNonCash[0].length'),0);assert.equal(f.count,1);assert.equal(f.rendered,1);
});

function categoryFixture(accept){
 const f=fixture(html,accept);
 f.run("D().f.Churrasco=Array(12).fill(0);D().f.Churrasco[0]=10;D().f.Churrasco[1]=77;");
 return f;
}
const editCategory="finance(Object.keys(D().f).indexOf('Churrasco'))";
for(let i=0;i<open.length;i++){
 for(const scenario of ['refuse','accept','unchanged','cancel','invalid','negative','readonly']){
  test('category '+prefix[i]+' '+scenario,()=>{
   const f=categoryFixture(scenario==='accept');f.run(open[i]);const old=f.fields.get(changed[i]);if(scenario!=='unchanged')old.value=fieldValues[i];
   const before=f.db;
   f.response(({cancel:null,invalid:'abc',negative:'-4'})[scenario]??(scenario==='cancel'?null:'12,34'));if(scenario==='readonly')f.permit(false);
   f.run(editCategory);
   assert.equal(f.valuePrompts.length,1);assert.equal(f.valuePrompts[0][0],'Churrasco');assert.equal(f.valuePrompts[0][1],10);
   const warns=['refuse','accept'].includes(scenario);assert.equal(f.prompts.length,warns?1:0);
   if(warns)assert.match(f.prompts[0],/Salvar o valor de Churrasco e descartar as alterações não salvas/);
   const applied=['accept','unchanged'].includes(scenario);
   if(applied){assert.equal(f.count,1);assert.equal(f.rendered,1);assert.equal(f.run('D().f.Churrasco[0]'),12.34);assert.equal(f.run('D().f.Churrasco[1]'),77);assert.equal(f.run('activeFinanceDraft()'),null);const expected=JSON.parse(before);expected['2026'].f.Churrasco[0]=12.34;assert.deepEqual(JSON.parse(f.db),expected);}
   else{assert.equal(f.count,0);assert.equal(f.rendered,0);assert.equal(f.db,before);assert.equal(f.fields.get(changed[i]),old);assert.equal(old.value,fieldValues[i]);}
  });
 }
}
test('no draft category editing retains one value prompt, no confirmation',()=>{const f=categoryFixture();f.response('22');f.run(editCategory);assert.equal(f.valuePrompts.length,1);assert.equal(f.prompts.length,0);assert.equal(f.run('D().f.Churrasco[0]'),22);assert.equal(f.count,1);});
