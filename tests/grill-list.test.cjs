const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
function app(failCopy=false){
  const nodes=new Map();let copied='';
  const el=id=>{if(!nodes.has(id))nodes.set(id,{value:id==='year'?'2026':'',innerHTML:'',textContent:'',addEventListener(){},setAttribute(){},focus(){this.focused=true},select(){this.selected=true},setSelectionRange(a,b){this.range=[a,b]}});return nodes.get(id)};
  const ctx=vm.createContext({document:{getElementById:el},localStorage:{getItem:()=>null},Intl,setTimeout,clearTimeout,alert(){},navigator:{clipboard:{async writeText(text){if(failCopy)throw Error('Denied');copied=text}}}});
  // Browser event subscriptions are registered but not dispatched in unit fixtures.
  require('./vm-browser-fixture.cjs').browserSurface(ctx);
  new vm.Script(fs.readFileSync(path.join(root,'index.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]).runInContext(ctx);
  new vm.Script(fs.readFileSync(path.join(root,'futebol-times.js'),'utf8')).runInContext(ctx);
  const neon=fs.readFileSync(path.join(root,'futebol-neon.js'),'utf8');new vm.Script(neon.slice(0,neon.lastIndexOf('\nstartApp();'))).runInContext(ctx);
  vm.runInContext(`
    function blankYear(){return{p:[],g:[],fine:[],s:{},assadores:[],f:{'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),Churrasco:Array(12).fill(null)}}}
    db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};initial=JSON.parse(JSON.stringify(db));let saves=0;save=()=>saves++;
    D().assadores=[{date:'2026-02-10',blue:'Jogador Azul B',red:'Jogador Vermelho B',done:false},{date:'2026-01-13',blue:'Jogador Azul A',red:'Jogador Vermelho A',done:true}];
  `,ctx);
  return{run:code=>vm.runInContext(code,ctx),el,copied:()=>copied};
}
test('annual list orders months and includes both players, dates and completed markings',()=>{
  const a=app(),text=a.run('grillWhatsAppText()');
  assert.match(text,/Escala de assadores — 2026/);assert.ok(text.indexOf('Janeiro')<text.indexOf('Fevereiro'));
  for(const term of ['13/01/2026','10/02/2026','Jogador Azul A','Jogador Vermelho A','✅ Já assaram','⏳ Pendente'])assert.ok(text.includes(term),term);
});
test('month selector produces only the chosen month and handles an empty month',()=>{
  const a=app();const text=a.run("grillWhatsAppText('1')");assert.match(text,/Fevereiro/);assert.doesNotMatch(text,/Jogador Azul A/);assert.match(a.run("grillWhatsAppText('2')"),/Nenhuma dupla cadastrada/);
});
test('each exercise uses only its own list',()=>{
  const a=app();a.el('year').value='2027';assert.match(a.run('grillWhatsAppText()'),/2027/);assert.doesNotMatch(a.run('grillWhatsAppText()'),/Jogador Azul A/);
});
test('text generation and opening the list do not change data, ordering or an open editor',()=>{
  const a=app();const before=a.run('JSON.stringify(db)');a.el('grillForm').innerHTML='Editor aberto';a.run('grillWhatsAppText();toggleGrillList();setGrillListMonth("0");toggleGrillList()');
  assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);assert.equal(a.el('grillForm').innerHTML,'Editor aberto');assert.equal(a.el('grillSharePanel').hidden,true);
});
test('original cards and controls remain available alongside the optional list',()=>{
  const a=app();let html=a.run('renderGrill()');for(const text of ['+ Dupla','Lista para WhatsApp','grill-row','grillDone(','grillForm(','grillDelete('])assert.ok(html.includes(text),text);
  a.run('grillListOpen=true');html=a.run('renderGrill()');assert.match(html,/Copiar lista/);assert.match(html,/readonly/);assert.match(html,/grill-row/);
});
test('copied text uses the current filter and reports success',async()=>{
  const a=app();a.run("setGrillListMonth('1')");await a.run('copyGrillList()');assert.match(a.copied(),/Fevereiro/);assert.doesNotMatch(a.copied(),/Jogador Azul A/);assert.match(a.el('grillListFeedback').textContent,/Lista copiada/);
});
test('clipboard denial selects the text for manual copying without losing data',async()=>{
  const a=app(true),before=a.run('JSON.stringify(db)');await a.run('copyGrillList()');assert.equal(a.el('grillListText').selected,true);assert.equal(a.el('grillListText').focused,true);assert.match(a.el('grillListFeedback').textContent,/menu do aparelho/);assert.equal(a.run('JSON.stringify(db)'),before);
});
test('list reflects edits and marks without inventing missing players',()=>{
  const a=app();a.run("D().assadores[0].done=true;D().assadores[0].blue='';D().assadores[0].red='Nome alterado'");const text=a.run("grillWhatsAppText('1')");assert.match(text,/A definir/);assert.match(text,/Nome alterado/);assert.match(text,/✅ Já assaram/);
});
test('names are escaped in the textarea and invalid filter values are ignored',()=>{
  const a=app();a.run("D().assadores[0].red='</textarea><img src=x>';setGrillListMonth('bad')");assert.equal(a.run('grillListMonth'),'all');const html=a.run('renderGrillList()');assert.doesNotMatch(html,/<img/);assert.match(html,/&lt;\/textarea&gt;&lt;img/);
});
