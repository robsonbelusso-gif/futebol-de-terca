const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');

function app(confirm=true){
  const nodes=new Map(),alerts=[],confirmations=[];
  const el=id=>{if(!nodes.has(id))nodes.set(id,{value:id==='year'?'2026':'',innerHTML:'',attributes:{},setAttribute(k,v){this.attributes[k]=String(v)},addEventListener(){},scrollIntoView(){}});return nodes.get(id)};
  const ctx=vm.createContext({document:{getElementById:el},localStorage:{getItem:()=>null},Intl,setTimeout,clearTimeout,
    alert:s=>alerts.push(s),confirm:s=>{confirmations.push(s);return confirm}});
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  // Browser event subscriptions are registered but not dispatched in unit fixtures.
  require('./vm-browser-fixture.cjs').browserSurface(ctx);
  new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]).runInContext(ctx);
  new vm.Script(fs.readFileSync(path.join(root,'futebol-times.js'),'utf8')).runInContext(ctx);
  const neon=fs.readFileSync(path.join(root,'futebol-neon.js'),'utf8');
  new vm.Script(neon.slice(0,neon.lastIndexOf('\nstartApp();'))).runInContext(ctx);
  vm.runInContext(`
    function blankYear(){return{p:[],g:[],fine:[],s:{},cashV2:true,cash139Correction:true,calendarSeeded:true,
      f:{'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),Churrasco:Array(12).fill(null)}}}
    db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};initial=JSON.parse(JSON.stringify(db));
    for(const [n,t,a] of [['Alfa','🔴',true],['Beta','🔴',true],['Gama','🔵',true],['Inativo','🔴',false]])D().p.push({n,t,a,v:50,m:Array(12).fill(null)});
    let saves=0;save=()=>saves++;tab='Times';render();
  `,ctx);
  return{run:code=>vm.runInContext(code,ctx),el,alerts,confirmations};
}

test('viewing legacy team data does not migrate or save operational data',()=>{
  const a=app(),before=a.run('JSON.stringify(db)');a.run('renderTeams()');
  assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
  assert.equal(a.run('teamRecords().length'),2);assert.equal(a.run('currentTeam().size'),7);
});
test('field formats include exactly 5,7 or 11 unique positions and one goalkeeper',()=>{
  const a=app();for(const n of [5,7,11]){assert.equal(a.run(`teamLayouts[${n}].length`),n);assert.equal(a.run(`new Set(teamLayouts[${n}].map(x=>x[0])).size`),n);assert.equal(a.run(`teamLayouts[${n}].filter(x=>x[0]==='GK').length`),1)}
});
test('seven-player format has one goalkeeper, one center-back, two full-backs, two midfielders and one striker',()=>{
  const a=app();
  const roles=JSON.parse(a.run('JSON.stringify(teamLayouts[7].map(slot=>slot[1]))'));
  assert.deepEqual(roles,['Goleiro','Zagueiro','Lateral esquerdo','Lateral direito','Meia esquerdo','Meia direito','Atacante']);
});
test('updated seven-player layout retains every existing position reference',()=>{
  const a=app();
  const keys=JSON.parse(a.run('JSON.stringify(teamLayouts[7].map(slot=>slot[0]).sort())'));
  assert.deepEqual(keys,['D1','D2','F1','GK','M1','M2','M3']);
  a.run("placeTeamPlayer(0,'D1');placeTeamPlayer(1,'M3');let saved=JSON.parse(JSON.stringify(db));validate(saved);db=saved");
  assert.equal(a.run("positionPlayer('D1').player.n"),'Alfa');
  assert.equal(a.run("positionPlayer('M3').player.n"),'Beta');
});
test('touch flow assigns only an active player from the selected team',()=>{
  const a=app();a.run("chooseTeamPosition('GK');teamPickPlayer(0)");
  assert.equal(a.run("positionPlayer('GK').player.n"),'Alfa');assert.equal(a.run('saves'),1);
  a.run("placeTeamPlayer(2,'D1');placeTeamPlayer(3,'D1')");assert.equal(a.run("positionPlayer('D1')"),undefined);assert.equal(a.run('saves'),1);
});
test('bench-first touch flow assigns the player to the next selected position',()=>{
  const a=app();a.run("teamPickPlayer(1);chooseTeamPosition('F1')");assert.equal(a.run("positionPlayer('F1').player.n"),'Beta');assert.equal(a.run('selectedTeamPlayer'),null);
});
test('moving an assigned player swaps positions without duplicates',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK');placeTeamPlayer(1,'F1');placeTeamPlayer(0,'F1')");
  assert.equal(a.run("positionPlayer('F1').player.n"),'Alfa');assert.equal(a.run("positionPlayer('GK').player.n"),'Beta');assert.equal(a.run('new Set(Object.values(teamLineup())).size'),2);
});
test('moving a player to a vacant position clears their previous position',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK');placeTeamPlayer(0,'D1')");assert.equal(a.run("positionPlayer('GK')"),undefined);assert.equal(a.run('Object.keys(teamLineup()).length'),1);
});
test('clearing one position keeps the player, monthly records and other positions',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK');placeTeamPlayer(1,'F1');D().p[0].m[11]=50;clearTeamPosition('GK')");
  assert.equal(a.run("positionPlayer('GK')"),undefined);assert.equal(a.run("positionPlayer('F1').player.n"),'Beta');assert.equal(a.run('D().p[0].m[11]'),50);assert.equal(a.run('D().p.length'),4);
});
test('each field size preserves its own lineup',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK');changeTeamSize(5);placeTeamPlayer(1,'GK');changeTeamSize(11);placeTeamPlayer(0,'F2');changeTeamSize(7)");
  assert.equal(a.run("positionPlayer('GK').player.n"),'Alfa');a.run('changeTeamSize(5)');assert.equal(a.run("positionPlayer('GK').player.n"),'Beta');a.run('changeTeamSize(11)');assert.equal(a.run("positionPlayer('F2').player.n"),'Alfa');
});
test('invalid field sizes and position ids are ignored',()=>{
  const a=app();a.run("changeTeamSize(9);placeTeamPlayer(0,'UNKNOWN');placeTeamPlayer('0','GK')");assert.equal(a.run('saves'),0);assert.equal(a.run('currentTeam().size'),7);
});
test('team rename uses stable identity and does not modify financial history',()=>{
  const a=app();const before=a.run('JSON.stringify(D().p)');a.el('teamName').value='Novo Vermelho';a.run('teamSaveName({preventDefault(){}})');
  assert.equal(a.run("teamName('🔴')"),'Novo Vermelho');assert.equal(a.run('JSON.stringify(D().p)'),before);assert.match(a.run('renderSummary()'),/Novo Vermelho/);
});
test('empty, duplicate and oversized team names are rejected',()=>{
  const a=app();for(const name of ['', 'Azul', 'a'.repeat(49)]){a.el('teamName').value=name;a.run('teamSaveName({preventDefault(){}})')}
  assert.equal(a.run('saves'),0);assert.equal(a.alerts.length,3);
});
test('player rename keeps their position because lineup references stable ids',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK');D().p[0].n='Novo nome'");assert.equal(a.run("positionPlayer('GK').player.n"),'Novo nome');
});
test('inactive player is no longer shown on the pitch but is not deleted',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK');D().p[0].a=false");assert.equal(a.run("positionPlayer('GK')"),undefined);assert.equal(a.run('D().p.length'),4);
});
test('moving a player between teams preserves payments and credit and clears former lineup',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK');D().p[0].m[11]=50;D().p[0].creditId='chope-2026';selectTeam('🔵')");
  a.el('teamExistingPlayer').value='0';a.run('teamMovePlayer({preventDefault(){}})');
  assert.equal(a.run('D().p[0].t'),'🔵');assert.equal(a.run('D().p[0].m[11]'),50);assert.equal(a.run('D().p[0].creditId'),'chope-2026');a.run("selectTeam('🔴')");assert.equal(a.run("positionPlayer('GK')"),undefined);
});
test('cancelling a transfer leaves the player and lineup intact',()=>{
  const a=app(false);a.run("placeTeamPlayer(0,'GK');selectTeam('🔵')");a.el('teamExistingPlayer').value='0';const before=a.run('JSON.stringify(db)');a.run('teamMovePlayer({preventDefault(){}})');assert.equal(a.run('JSON.stringify(db)'),before);
});
test('clearing the current lineup preserves the other size and the other team',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK');changeTeamSize(5);placeTeamPlayer(1,'GK');selectTeam('🔵');placeTeamPlayer(2,'GK');selectTeam('🔴');clearTeamLineup()");
  assert.equal(a.run('Object.keys(teamLineup()).length'),0);a.run('changeTeamSize(7)');assert.equal(a.run("positionPlayer('GK').player.n"),'Alfa');a.run("selectTeam('🔵')");assert.equal(a.run("positionPlayer('GK').player.n"),'Gama');
});
test('year switch keeps lineups independent',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK')");a.el('year').value='2027';a.run('renderTeams()');assert.equal(a.run("positionPlayer('GK')"),undefined);a.el('year').value='2026';a.run('renderTeams()');assert.equal(a.run("positionPlayer('GK').player.n"),'Alfa');
});
test('teams and lineups survive JSON export, validation and import',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK');changeTeamSize(5);placeTeamPlayer(1,'F1');let snapshot=JSON.parse(JSON.stringify(db));validate(snapshot);db=snapshot");assert.equal(a.run("positionPlayer('F1').player.n"),'Beta');a.run('changeTeamSize(7)');assert.equal(a.run("positionPlayer('GK').player.n"),'Alfa');
});
test('legacy backups without team metadata still pass validation',()=>{const a=app();assert.equal(a.run('validate(db)===db'),true)});
test('backup validation rejects unsafe colors, duplicate positions and malformed configuration',()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK')");const valid=a.run('JSON.stringify(db)');
  for(const mutation of ["db['2026'].teams[0].color='red;background:url(x)'","db['2026'].teams[0].size=9","db['2026'].teams[0].lineups['7'].F1=db['2026'].teams[0].lineups['7'].GK","db['2026'].teams[0].lineups['7'].BAD='lp-abcdef'"]){a.run('db='+valid);assert.throws(()=>a.run(mutation+';validate(db)'))}
});
function pointerSetup(a){a.run(`
  document.createElement=()=>({style:{},remove(){}});document.body={appendChild(){},classList:{toggle(){}}};
  document.elementFromPoint=()=>({closest:()=>({getAttribute:()=> 'GK'})});
  let down={pointerType:'mouse',button:0,pointerId:1,clientX:0,clientY:0,currentTarget:{}};
  let move={pointerId:1,clientX:100,clientY:100,preventDefault(){}};
`)}
test('desktop pointer drag assigns a player to the target position',()=>{
  const a=app();pointerSetup(a);a.run('teamPointerStart(down,0);teamPointerMove(move);teamPointerEnd(move)');assert.equal(a.run("positionPlayer('GK').player.n"),'Alfa');assert.equal(a.run('teamPointerDrag'),null);
});
test('cancelled drag or drop in another year cannot alter the lineup',()=>{
  const a=app();pointerSetup(a);a.run('teamPointerStart(down,0);teamPointerMove(move);teamPointerEnd(move,true)');assert.equal(a.run('saves'),0);
  a.run("teamPointerStart(down,0);teamPointerMove(move);$('year').value='2027';teamPointerEnd(move)");assert.equal(a.run('saves'),0);
});
test('touch and small mouse movements remain click interactions without assignment',()=>{
  const a=app();pointerSetup(a);a.run("teamPointerStart({...down,pointerType:'touch'},0)");assert.equal(a.run('teamPointerDrag'),null);
  a.run('teamPointerStart(down,0);teamPointerMove({...move,clientX:1,clientY:1});teamPointerEnd(move)');assert.equal(a.run('saves'),0);
});
test('sync payload carries lineups through the existing revision-protected RPC',async()=>{
  const a=app();a.run("placeTeamPlayer(0,'GK');let sent;session={user:{id:'fixture'}};account='fixture';localStorage.getItem=key=>key===sessionKey?JSON.stringify(session):null;getNeonClient=async()=>({rpc:async(name,args)=>{sent={name,args};return{data:15,error:null,status:200}}})");await a.run('saveCloud(14,JSON.parse(JSON.stringify(db)))');
  assert.equal(a.run('sent.name'),'futebol_save_state');assert.equal(a.run('sent.args.expected_revision'),14);assert.equal(a.run("sent.args.snapshot['2026'].teams[0].lineups['7'].GK"),a.run('D().p[0].lineupId'));
});
test('locked editing cannot change the lineup or team name',()=>{
  const a=app();a.run('canEdit=()=>false');const before=a.run('JSON.stringify(db)');a.el('teamName').value='Novo';a.run("placeTeamPlayer(0,'GK');chooseTeamPosition('GK');teamSaveName({preventDefault(){}});clearTeamLineup()");assert.equal(a.run('JSON.stringify(db)'),before);assert.equal(a.run('saves'),0);
});
test('rendered names are escaped in selectors, pitch and player picker',()=>{
  const a=app();a.run("D().p[0].n='<img src=x>';placeTeamPlayer(0,'GK');writeTeam().name='<script>';selectedTeamPosition='F1'");const html=a.run('renderTeams()');assert.doesNotMatch(html,/<img|<script>/);assert.match(html,/&lt;img/);assert.match(html,/&lt;script&gt;/);
});
