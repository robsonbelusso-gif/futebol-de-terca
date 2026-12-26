const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');

function app(){
  const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,{value:id==='year'?'2026':'',innerHTML:'',attributes:{},setAttribute(k,v){this.attributes[k]=String(v)},addEventListener(){}});return nodes.get(id)};
  const ctx=vm.createContext({document:{getElementById:id=>['gd','gr','gb'].includes(id)?null:el(id)},localStorage:{getItem:()=>null},Intl,setTimeout,clearTimeout,alert(){}});
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  // Browser event subscriptions are registered but not dispatched in unit fixtures.
  require('./vm-browser-fixture.cjs').browserSurface(ctx);
  new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]).runInContext(ctx);
  new vm.Script(fs.readFileSync(path.join(root,'futebol-times.js'),'utf8')).runInContext(ctx);
  const neon=fs.readFileSync(path.join(root,'futebol-neon.js'),'utf8');
  new vm.Script(neon.slice(0,neon.lastIndexOf('\nstartApp();'))).runInContext(ctx);
  vm.runInContext(`
    function blankYear(){return{p:[],g:[],fine:[],s:{},f:{'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),Churrasco:Array(12).fill(null)}}}
    db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};initial=JSON.parse(JSON.stringify(db));
    let saves=0;save=()=>saves++;
  `,ctx);
  return{run:code=>vm.runInContext(code,ctx),el};
}
test('points place the leading team first and add final placement column',()=>{
  const a=app();a.run("D().g=[['2026-12-01',0,2],['2026-12-08',1,1]]");
  assert.equal(a.run('seasonStandings()[0].id'),'🔵');assert.equal(a.run('seasonStandings()[0].points'),4);
  const html=a.run('renderStandings(D())');assert.ok(html.indexOf('🔵 Azul')<html.indexOf('🔴 Vermelho'));assert.match(html,/1º colocado/);assert.match(html,/2º colocado/);
  assert.ok(html.indexOf('Colocação')>html.indexOf('Gols'));
});
test('goal difference breaks tied points and victories',()=>{
  const a=app();a.run("D().g=[['2026-12-01',4,0],['2026-12-08',0,1]]");assert.equal(a.run('seasonStandings()[0].id'),'🔴');assert.equal(a.run('seasonStandings()[0].goalDifference'),3);
});
test('future and incomplete games are excluded; a zero-zero result is a draw',()=>{
  const a=app();a.run("D().g=[['2026-12-01',0,0],['2026-12-08',null,null],['2026-12-15',3,null]]");assert.equal(a.run('seasonStandings()[0].played'),1);assert.equal(a.run('seasonStandings()[0].draws'),1);assert.equal(a.run('seasonStandings()[0].points'),1);
});
test('marking the season ended presents the winner and unmarking removes the trophy',()=>{
  const a=app();a.run("D().g=[['2026-12-01',2,0]];setSeasonEnded(true)");assert.equal(a.run('seasonChampion().id'),'🔴');assert.match(a.run('renderSummary()'),/Campeão: 🔴 Vermelho/);
  a.run('setSeasonEnded(false)');assert.equal(a.run('seasonChampion()'),null);assert.match(a.run('renderSummary()'),/Temporada em andamento/);assert.doesNotMatch(a.run('renderSummary()'),/class="season-trophy"/);assert.equal(a.run('saves'),2);
});
test('ending one exercise leaves the following exercise open',()=>{
  const a=app();a.run('setSeasonEnded(true)');a.el('year').value='2027';assert.equal(a.run('D().seasonEnded'),undefined);assert.match(a.run('renderGames()'),/role="switch"/);assert.doesNotMatch(a.run('renderGames()'),/checked onchange/);
});
test('tied teams share the rank without falsely declaring a champion',()=>{
  const a=app();a.run("D().g=[['2026-12-01',1,0],['2026-12-08',0,1]];setSeasonEnded(true)");assert.equal(a.run('seasonStandings()[0].rank'),1);assert.equal(a.run('seasonStandings()[1].rank'),1);assert.equal(a.run('seasonChampion()'),null);assert.match(a.run('renderSummary()'),/Campeão ainda não definido/);assert.match(a.run('renderStandings(D())'),/empatado/);
});
test('empty season has no placements or champion',()=>{
  const a=app();a.run('setSeasonEnded(true)');assert.equal(a.run('seasonStandings()[0].rank'),null);assert.equal(a.run('seasonChampion()'),null);assert.match(a.run('renderSummary()'),/Sem resultados para definir o campeão/);
});
test('champion is recalculated when a score is corrected',()=>{
  const a=app();a.run("D().g=[['2026-12-01',2,0]];setSeasonEnded(true)");assert.equal(a.run('seasonChampion().id'),'🔴');a.run("D().g[0][1]=0;D().g[0][2]=3");assert.equal(a.run('seasonChampion().id'),'🔵');
});
test('ending a season does not modify games, players or financial totals',()=>{
  const a=app();a.run("D().g=[['2026-12-01',2,0,100,'2026-12-02']];D().cashAdjustment=139");
  const games=a.run('JSON.stringify(D().g)'),balance=a.run('JSON.stringify(totals(D()))');a.run('setSeasonEnded(true);renderSummary()');assert.equal(a.run('JSON.stringify(D().g)'),games);assert.equal(a.run('JSON.stringify(totals(D()))'),balance);
});
test('read-only and conflict mode cannot toggle season state',()=>{
  const a=app();a.run('canEdit=()=>false;setSeasonEnded(true)');assert.equal(a.run('D().seasonEnded'),undefined);assert.equal(a.run('saves'),0);
});
test('flag remains compatible with old backups and survives JSON export and validation',()=>{
  const a=app();assert.equal(a.run('validate(db)===db'),true);a.run('setSeasonEnded(true);db=validate(JSON.parse(JSON.stringify(db)))');assert.equal(a.run('D().seasonEnded'),true);assert.throws(()=>a.run("D().seasonEnded='true';validate(db)"));
});
test('season state is sent with the existing revision-protected snapshot',async()=>{
  const a=app();a.run("setSeasonEnded(true);let sent;session={user:{id:'fixture'}};account='fixture';localStorage.getItem=key=>key===sessionKey?JSON.stringify(session):null;getNeonClient=async()=>({rpc:async(name,args)=>{sent=args;return{data:16,error:null,status:200}}})");await a.run('saveCloud(15,JSON.parse(JSON.stringify(db)))');assert.equal(a.run('sent.expected_revision'),15);assert.equal(a.run("sent.snapshot['2026'].seasonEnded"),true);
});
test('the champion banner uses the renamed team and escapes HTML',()=>{
  const a=app();a.run("D().g=[['2026-12-01',2,0]];writeTeam().name='<img src=x>';setSeasonEnded(true)");assert.match(a.run('renderSeasonResult(D())'),/&lt;img src=x&gt;/);assert.doesNotMatch(a.run('renderSeasonResult(D())'),/<img/);
});
test('invalid toggle values and standings rendering cannot silently modify the season',()=>{
  const a=app();const before=a.run('JSON.stringify(db)');a.run("setSeasonEnded('true');renderStandings(D());seasonStandings();renderSeasonResult(D())");assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
});
