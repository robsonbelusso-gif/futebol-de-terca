const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FUTEBOL_TEST_ROOT||path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
function fixture({accept=false,initialYear='2026'}={}){
 const fields=new Map(),prefs=new Map(),prompts=[],alerts=[];
 let renders=0,saves=0,markup='',editAllowed=true,confirmResult=accept;
 const year={value:initialYear};const nodes={year};
 const form={set innerHTML(value){
  markup=value;fields.clear();if(!value)return;
  const d=value.match(/id="grillDate"[^>]*value="([^"]*)"/);assert.ok(d);
  fields.set('grillDate',{value:d[1],validity:{badInput:false}});
  for(const id of ['grillBlue','grillRed']){
   const select=value.match(new RegExp('id="'+id+'">([\\s\\S]*?)</select>'));assert.ok(select,id);
   const selected=select[1].match(/<option value="([^"]*)" selected/);
   fields.set(id,{value:selected?.[1]||'',validity:{badInput:false}});
  }
 },get innerHTML(){return markup},scrollIntoView(){}};
 const nav={contains(){return false},querySelector(){return null}};
 Object.assign(nodes,{grillForm:form,nav});
 const ctx=vm.createContext({document:{getElementById:id=>nodes[id]||fields.get(id)||null,activeElement:{}},localStorage:{getItem:k=>prefs.get(k)??null,setItem:(k,v)=>prefs.set(k,v)},Intl,setTimeout,clearTimeout,confirm(s){prompts.push(s);return confirmResult},alert(s){alerts.push(s)}});
 require(path.join(root,'tests','vm-browser-fixture.cjs')).browserSurface(ctx);
 new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]).runInContext(ctx);
 ctx.onRender=()=>{renders++;form.innerHTML=''};
 ctx.teamLabel=k=>k;ctx.onSave=()=>saves++;ctx.isEditable=()=>editAllowed;
 const run=code=>vm.runInContext(code,ctx);
 run(`const makeYear = y=>({p:[{n:'Azul A',a:true,t:'🔵'},{n:'Azul B',a:true,t:'🔵'},{n:'Vermelho A',a:true,t:'🔴'},{n:'Vermelho B',a:true,t:'🔴'}],assadores:[{date:y+'-05-12',blue:'Azul A',red:'Vermelho A',done:false},{date:y+'-06-09',blue:'Azul B',red:'Vermelho B',done:true},{date:y+'-07-14',blue:'Azul A',red:'',done:false}],g:[],fine:[],s:{}});
 db={'2026':makeYear('2026'),'2027':makeYear('2027')};tab='Assadores';month=4;day='${initialYear}-05-03';render=()=>onRender();save=()=>onSave();canEdit=()=>isEditable();grillForm(0);saveViewPreferences()`);
 const f={run,year,fields,form,prompts,alerts,prefs,get state(){return run('JSON.stringify(db)')},get renders(){return renders},get saves(){return saves},choose(next){year.value=next;run('selectExercise('+JSON.stringify(next)+')')},allow(v){confirmResult=v},setEditable(v){editAllowed=v},dirty(){fields.get('grillBlue').value='Azul B'},check(){return {isConnected:true,checked:true}},mark(index){const c=f.check();ctx.control=c;run('grillDone('+index+',true,control)');return c}};
 return f;
}
test('native year cancellation preserves same form, values, exercise, filter and both datasets',()=>{
 const f=fixture(),state=f.state,view=f.prefs.get('futebol-view-preferences-v1'),blue=f.fields.get('grillBlue');f.dirty();
 f.choose('2027');assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/Trocar o exercício/);
 assert.equal(f.year.value,'2026');assert.equal(f.fields.get('grillBlue'),blue);assert.equal(blue.value,'Azul B');assert.equal(f.run('month'),4);assert.equal(f.run('day'),'2026-05-03');assert.equal(f.prefs.get('futebol-view-preferences-v1'),view);assert.equal(f.state,state);assert.equal(f.saves,0);assert.equal(f.renders,0);
});
test('native reverse direction protects bad date input',()=>{
 const f=fixture({initialYear:'2027'});f.fields.get('grillDate').validity.badInput=true;f.choose('2026');
 assert.equal(f.prompts.length,1);assert.equal(f.year.value,'2027');assert.equal(f.renders,0);
});
test('accepted year change drops only local form, updates preference, no operational writes',()=>{
 const f=fixture({accept:true}),state=f.state;f.dirty();f.choose('2027');
 assert.equal(f.prompts.length,1);assert.equal(f.year.value,'2027');assert.equal(f.renders,1);assert.equal(f.form.innerHTML,'');assert.equal(f.state,state);assert.equal(f.saves,0);assert.equal(JSON.parse(f.prefs.get('futebol-view-preferences-v1')).year,'2027');
});
test('untouched or changed then restored form changes year with no prompt',()=>{
 for(const restored of [false,true]){const f=fixture();if(restored){f.dirty();f.fields.get('grillBlue').value='Azul A'}f.choose('2027');assert.equal(f.prompts.length,0);assert.equal(f.renders,1)}
});
test('same exercise or clicked current section does not discard dirty fields',()=>{
 const f=fixture();f.dirty();f.choose('2026');f.run('selectTab("Assadores")');assert.equal(f.renders,0);assert.equal(f.prompts.length,0);assert.equal(f.fields.get('grillBlue').value,'Azul B');
});
test('section picker decline keeps current tab and editor; accept navigates only UI',()=>{
 const f=fixture(),state=f.state;f.dirty();f.run('selectTab("Jogos",true)');assert.equal(f.run('tab'),'Assadores');assert.equal(f.fields.get('grillBlue').value,'Azul B');assert.match(f.prompts[0],/Sair de Assadores/);
 f.allow(true);f.run('selectTab("Jogos",true)');assert.equal(f.run('tab'),'Jogos');assert.equal(f.renders,1);assert.equal(f.saves,0);assert.equal(f.state,state);
});
test('new/edit other form confirms then respects original draft or replaces it',()=>{
 const f=fixture();f.dirty();const blue=f.fields.get('grillBlue');f.run('grillForm(1)');assert.equal(f.fields.get('grillBlue'),blue);assert.match(f.prompts[0],/Abrir outro formulário/);
 f.allow(true);f.run('grillForm(-1)');assert.notEqual(f.fields.get('grillBlue'),blue);assert.equal(f.fields.get('grillDate').value,'2026-01-01');assert.equal(f.saves,0);
});
test('cancel explicitly confirms dirty; rejecting preserves form; accepting only renders',()=>{
 const f=fixture(),state=f.state;f.dirty();f.run('cancelGrillForm()');assert.equal(f.renders,0);assert.match(f.prompts[0],/Cancelar a edição/);f.allow(true);f.run('cancelGrillForm()');assert.equal(f.renders,1);assert.equal(f.saves,0);assert.equal(f.state,state);f.choose('2027');assert.equal(f.prompts.length,2);
});
test('status toggle decline restores the native checked control and draft without writing',()=>{
 const f=fixture(),state=f.state;f.dirty();const control=f.mark(0);assert.equal(control.checked,false);assert.equal(f.renders,0);assert.equal(f.saves,0);assert.equal(f.state,state);assert.match(f.prompts[0],/Mudar a situação/);
});
test('invalid completed toggle restores checkbox and preserves a draft without confirmation',()=>{
 const f=fixture();f.dirty();const c=f.mark(2);assert.equal(c.checked,false);assert.equal(f.alerts.length,1);assert.equal(f.prompts.length,0);assert.equal(f.renders,0);assert.equal(f.saves,0);assert.equal(f.fields.get('grillBlue').value,'Azul B');
});
test('delete warning combines destructive action and draft; decline preserves both',()=>{
 const f=fixture(),state=f.state;f.dirty();f.run('grillDelete(1)');assert.match(f.prompts[0],/Excluir.*alterações não salvas/);assert.equal(f.prompts.length,1);assert.equal(f.state,state);assert.equal(f.saves,0);assert.equal(f.renders,0);
});
test('confirm legitimate toggle or delete retains original operation, exactly one save',()=>{
 const a=fixture({accept:true});a.dirty();a.mark(0);assert.equal(a.run('D().assadores[0].done'),true);assert.equal(a.saves,1);assert.equal(a.renders,1);
 const b=fixture({accept:true});b.dirty();b.run('grillDelete(1)');assert.equal(b.run('D().assadores.length'),2);assert.equal(b.saves,1);assert.equal(b.renders,1);
});
test('read-only denied status toggle does not prompt and restores original checkbox',()=>{
 const f=fixture();f.dirty();f.setEditable(false);const c=f.mark(0);assert.equal(c.checked,false);assert.equal(f.prompts.length,0);assert.equal(f.renders,0);assert.equal(f.saves,0);
});

test('opening a legacy exercise with missing assadores never creates records or saves on view',()=>{
 const f=fixture();f.run("delete db['2026'].assadores;delete db['2027'].assadores");const state=f.state;
 for(const year of ['2026','2027','2026']){
  f.year.value=year;assert.match(f.run('renderGrill()'),/Nenhuma dupla cadastrada neste exercício/);
  assert.match(f.run('grillWhatsAppText()'),/Nenhuma dupla cadastrada neste período/);
  assert.equal(f.run('Object.hasOwn(D(),"assadores")'),false);assert.equal(f.state,state);assert.equal(f.saves,0);
 }
});
test('view is independent of edit permission and an explicit first save initializes only its selected exercise',()=>{
 const f=fixture();f.run("delete db['2026'].assadores;delete db['2027'].assadores");const state=f.state;
 f.setEditable(false);assert.match(f.run('renderGrill()'),/Nenhuma dupla/);assert.equal(f.state,state);assert.equal(f.saves,0);
 f.setEditable(true);f.run('renderGrill()');assert.equal(f.state,state);assert.equal(f.saves,0);
 f.run('grillForm(-1)');f.fields.get('grillDate').value='2026-12-08';f.fields.get('grillBlue').value='Azul A';f.fields.get('grillRed').value='Vermelho B';
 f.run('grillSubmit({preventDefault(){}},-1)');
 const expected=JSON.parse(state);expected['2026'].assadores=[{date:'2026-12-08',blue:'Azul A',red:'Vermelho B',done:false}];
 assert.deepEqual(JSON.parse(f.state),expected);assert.equal(f.saves,1);assert.equal(f.renders,1);
 assert.match(f.run('renderGrill()'),/Azul A/);assert.equal(f.saves,1);
});
test('existing rows and already present empty arrays never write while being displayed',()=>{
 const f=fixture(),state=f.state;assert.match(f.run('renderGrill()'),/Azul A/);assert.equal(f.state,state);assert.equal(f.saves,0);
 f.run('D().assadores=[]');const empty=f.state;assert.match(f.run('renderGrill()'),/Nenhuma dupla/);assert.equal(f.state,empty);assert.equal(f.saves,0);
});
