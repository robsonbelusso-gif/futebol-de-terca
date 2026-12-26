const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FUTEBOL_TEST_ROOT||path.join(__dirname,'..');
const html=fs.readFileSync(process.env.FUTEBOL_TEST_HTML||path.join(root,'index.html'),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const ids=['finePlayer','fineReason','fineOther','fineOtherWrap','fineValue','fineError'];
function fixture(fines=[{n:'Jogador A',reason:'Pendente fictícia',v:10,paid:false},{n:'Jogador B',reason:'Paga fictícia',v:15,paid:true}],editable=true){
  const nodes=new Map(),prompts=[],prefs=new Map();let mounts=0,saves=0,summary='',countNode,resultNode,allowDiscard=false;
  const year={value:'2026'};
  const makeNode=(init={})=>({value:'',innerHTML:'',textContent:'',attrs:{},setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]??null},focus(){doc.activeElement=this},...init});
  const nav={contains(){return false},querySelector(){return null}};
  const doc={getElementById:id=>id==='year'?year:id==='nav'?nav:nodes.get(id)||null};
  const ctx=vm.createContext({document:doc,localStorage:{getItem:key=>prefs.get(key)??null,setItem(key,value){prefs.set(key,value)}},Intl,setTimeout,clearTimeout,confirm(message){prompts.push(message);return allowDiscard},alert(){throw Error('unexpected alert')}});
  require(path.join(root,'tests','vm-browser-fixture.cjs')).browserSurface(ctx);
  new vm.Script(script).runInContext(ctx);
  const run=code=>vm.runInContext(code,ctx);
  const mount=()=>{
    mounts++;
    const markup=run('renderFines()');
    const summaryMarkup=markup.match(/<div class="fines-summary"[\s\S]*?<\/strong><\/div><\/div>/);
    assert.ok(summaryMarkup);
    summary=summaryMarkup[0];nodes.clear();
    const filter=makeNode({value:run('fineStatus')});nodes.set('fineFilter',filter);
    const count=markup.match(/<p(?: id="fineCount")? role="status">([^<]*)<\/p>/);
    assert.ok(count);countNode=makeNode({textContent:count[1]});
    if(markup.includes('id="fineCount"'))nodes.set('fineCount',countNode);
    const result=markup.slice(markup.indexOf('</p>',markup.indexOf('Lançamento manual'))+4).replace(/^\s*<\/div>/,'');
    resultNode=makeNode({innerHTML:result});
    if(markup.includes('id="fineResults"'))nodes.set('fineResults',resultNode);
    const add=makeNode({attrs:{'aria-expanded':'false'}});
    if(markup.includes('id="addFine"'))nodes.set('addFine',add);
    let formMarkup='';
    const clear=()=>{formMarkup='';for(const id of ids)nodes.delete(id)};
    const form=makeNode({replaceChildren:clear,querySelectorAll(){return[]}});
    Object.defineProperty(form,'innerHTML',{get(){return formMarkup},set(v){
      clear();formMarkup=v;
      if(v)for(const id of ids){assert.ok(v.includes('id="'+id+'"'));nodes.set(id,makeNode({value:id==='fineValue'?'10':'',validity:{valid:true},hidden:id==='fineOtherWrap'}))}
    }});
    nodes.set('fineForm',form);
  };
  ctx.mount=mount;ctx.recordSave=()=>saves++;ctx.fines=JSON.stringify(fines);ctx.editable=editable;
  run("function emptyYear(){return {p:[{n:'Jogador A',t:'🔵',a:true}],fine:[],g:[],s:{}}} db={'2026':emptyYear(),'2027':emptyYear()};D().fine=JSON.parse(fines);tab='Multas';render=()=>mount();save=()=>recordSave();canEdit=()=>editable;");
  mount();
  return {run,nodes,doc,mount,year,prompts,prefs,allow(v){allowDiscard=v},choose(v){year.value=v;run('selectExercise('+JSON.stringify(v)+')')},get mounts(){return mounts},get saves(){return saves},get summary(){return summary},get count(){return countNode.textContent},get list(){return resultNode.innerHTML},get state(){return run('JSON.stringify(db)')},changeFilter(value){const field=nodes.get('fineFilter');field.value=value;field.focus();run('setFineStatus('+JSON.stringify(value)+')');}};
}
test('filtering preserves the exact open fine editor, values, errors, and native select focus',()=>{
  const f=fixture(),state=f.state,summary=f.summary;
  f.run("fine();showFineOther(true)");
  const form=f.nodes.get('fineForm'),add=f.nodes.get('addFine'),field=f.nodes.get('fineFilter');
  const player=f.nodes.get('finePlayer'),reason=f.nodes.get('fineReason'),other=f.nodes.get('fineOther'),value=f.nodes.get('fineValue'),error=f.nodes.get('fineError');
  player.value='0';reason.value='Outro';other.value='Descrição não salva';value.value='12.50';error.textContent='Erro fictício';
  for(const filter of ['paid','pending','all']){
    f.changeFilter(filter);
    assert.equal(f.mounts,1);
    for(const [id,node] of [['fineForm',form],['addFine',add],['fineFilter',field],['finePlayer',player],['fineReason',reason],['fineOther',other],['fineValue',value],['fineError',error]]) assert.equal(f.nodes.get(id),node,id);
    assert.equal(player.value,'0');assert.equal(reason.value,'Outro');assert.equal(other.value,'Descrição não salva');assert.equal(value.value,'12.50');assert.equal(error.textContent,'Erro fictício');
    assert.equal(add.getAttribute('aria-expanded'),'true');assert.equal(f.nodes.get('fineOtherWrap').hidden,false);assert.equal(f.doc.activeElement,field);
    assert.equal(f.summary,summary);assert.equal(f.state,state);assert.equal(f.saves,0);
  }
});
test('filter count, status, buttons and original indexes match all three filters',()=>{
  const f=fixture(),state=f.state,summary=f.summary;
  assert.equal(f.count,'2 de 2 multas');assert.match(f.list,/Jogador A/);assert.match(f.list,/Jogador B/);
  f.changeFilter('paid');assert.equal(f.count,'1 de 2 multas');assert.doesNotMatch(f.list,/Jogador A/);assert.match(f.list,/Estornar pagamento/);assert.match(f.list,/setFinePaid\(1\)/);assert.match(f.list,/deleteFine\(1\)/);
  f.changeFilter('pending');assert.equal(f.count,'1 de 2 multas');assert.doesNotMatch(f.list,/Jogador B/);assert.match(f.list,/Confirmar recebimento/);assert.match(f.list,/setFinePaid\(0\)/);assert.match(f.list,/deleteFine\(0\)/);
  f.changeFilter('all');assert.equal(f.count,'2 de 2 multas');assert.equal(f.summary,summary);assert.equal(f.state,state);assert.equal(f.saves,0);
});
test('empty filtered state, empty exercise, singular count, invalid and unchanged filter',()=>{
  const a=fixture([{n:'Jogador A',reason:'Teste',v:10,paid:false}]);
  assert.equal(a.count,'1 de 1 multa');a.changeFilter('paid');assert.equal(a.count,'0 de 1 multa');assert.match(a.list,/Nenhuma multa com esta situação/);
  const m=a.mounts,list=a.list; a.run("setFineStatus('bad');setFineStatus('paid')");
  assert.equal(a.run('fineStatus'),'paid');assert.equal(a.mounts,m);assert.equal(a.list,list);
  const b=fixture([]);b.changeFilter('pending');assert.equal(b.count,'0 de 0 multas');assert.match(b.list,/Nenhuma multa neste exercício/);
});
test('read-only rendering and escaping preserved, no writes or unexpected UI navigation',()=>{
  const f=fixture([{n:'<img src=x>',reason:'<script>bad</script>',v:8,paid:true}],false),state=f.state;
  f.changeFilter('paid');assert.match(f.list,/&lt;img src=x&gt;/);assert.match(f.list,/&lt;script&gt;bad&lt;\/script&gt;/);assert.doesNotMatch(f.list,/<img|<script|setFinePaid\(|deleteFine\(/);assert.equal(f.nodes.has('addFine'),false);assert.equal(f.state,state);assert.equal(f.saves,0);
  const list=f.list;f.nodes.delete('fineFilter');f.run("setFineStatus('pending')");assert.equal(f.run('fineStatus'),'paid');assert.equal(f.list,list);
});

test('closing and saving after filtering use the unchanged editor actions',()=>{
  const f=fixture(),before=f.state;f.run('fine()');f.nodes.get('finePlayer').value='0';f.nodes.get('fineReason').value='Outro';f.nodes.get('fineOther').value='Descrição fictícia';f.nodes.get('fineValue').value='11.25';
  f.changeFilter('paid');f.run('saveFine()');
  const stored=JSON.parse(f.state),expected=JSON.parse(before);expected['2026'].fine.push({n:'Jogador A',reason:'Descrição fictícia',v:11.25,paid:false});assert.deepEqual(stored,expected);assert.equal(f.saves,1);assert.equal(f.run('fineStatus'),'pending');assert.equal(f.count,'2 de 3 multas');assert.equal(f.nodes.get('fineForm').innerHTML,'');
  const second=f.state;f.run('fine()');f.nodes.get('fineValue').value='20';f.changeFilter('all');f.run('closeFine()');assert.equal(f.nodes.get('fineForm').innerHTML,'');assert.equal(f.nodes.get('addFine').getAttribute('aria-expanded'),'false');assert.equal(f.doc.activeElement,f.nodes.get('addFine'));assert.equal(f.state,second);assert.equal(f.saves,1);
});

test('reopening the Multas editor preserves unsaved values and validation',()=>{
  const f=fixture(),state=f.state;f.run('fine()');
  const player=f.nodes.get('finePlayer'),value=f.nodes.get('fineValue'),error=f.nodes.get('fineError');
  player.value='0';value.value='12.35';error.textContent='Erro fictício';
  f.run('fine()');
  assert.equal(f.nodes.get('finePlayer'),player);assert.equal(value.value,'12.35');
  assert.equal(error.textContent,'Erro fictício');assert.equal(f.doc.activeElement,player);
  assert.equal(f.prompts.length,0);assert.equal(f.state,state);assert.equal(f.saves,0);
});
test('year rejection restores selector while retaining same fine draft and filter',()=>{
  const f=fixture(),state=f.state;f.run('fine();showFineOther(true)');
  f.nodes.get('fineReason').value='Outro';const other=f.nodes.get('fineOther');other.value='Não salvo';
  f.changeFilter('paid');f.run('saveViewPreferences()');
  const before=f.prefs.get('futebol-view-preferences-v1');
  f.choose('2027');
  assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/Trocar o exercício/);assert.equal(f.year.value,'2026');
  assert.equal(f.nodes.get('fineOther'),other);assert.equal(other.value,'Não salvo');
  assert.equal(f.mounts,1);assert.equal(f.state,state);assert.equal(f.saves,0);
  assert.equal(f.prefs.get('futebol-view-preferences-v1'),before);assert.equal(f.run('fineStatus'),'paid');
  f.allow(true);f.choose('2027');assert.equal(f.year.value,'2027');assert.equal(f.mounts,2);
  assert.equal(f.nodes.get('fineForm').innerHTML,'');assert.equal(f.state,state);assert.equal(f.saves,0);
});
test('clean fine form can switch year without prompting; same year preserves editor',()=>{
  const f=fixture(),state=f.state;f.run('fine()');
  f.choose('2026');assert.equal(f.mounts,1);
  f.choose('2027');assert.equal(f.prompts.length,0);assert.equal(f.mounts,2);assert.equal(f.state,state);
});
test('tab navigation guards dirty fine draft, and reselecting current section is inert',()=>{
  const f=fixture(),state=f.state;f.run('fine()');const value=f.nodes.get('fineValue');value.value='20';
  f.run("selectTab('Multas')");assert.equal(f.mounts,1);assert.equal(f.prompts.length,0);
  f.run("selectTab('Jogos')");assert.equal(f.prompts.length,1);assert.match(f.prompts[0],/Sair de Multas/);
  assert.equal(f.run('tab'),'Multas');assert.equal(f.nodes.get('fineValue'),value);assert.equal(f.mounts,1);
  f.allow(true);f.run("selectTab('Jogos')");
  assert.equal(f.run('tab'),'Jogos');assert.equal(f.mounts,2);assert.equal(f.saves,0);assert.equal(f.state,state);
});
test('invalid numeric draft protects even if input value equals baseline',()=>{
  const f=fixture();f.run('fine()');f.nodes.get('fineValue').validity.badInput=true;
  f.choose('2027');assert.equal(f.prompts.length,1);assert.equal(f.year.value,'2026');assert.equal(f.mounts,1);assert.equal(f.saves,0);
});
