const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const slice=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
function setup(){
  const dialogs=[],prompts=[],answers=[],response=[],data={g:[],rate:120},fields={};
  const ctx=vm.createContext({data,Date,Intl,Number,money:x=>String(x),formatDateBR:x=>x,alert:x=>dialogs.push(x),
    prompt:(message,defaultValue)=>{prompts.push({message,defaultValue});return answers.shift()??null;},
    confirm:message=>{dialogs.push(message);return response.shift()??false;},mayDiscardGameDraft:()=>true,
    $:id=>fields[id]||null});
  vm.runInContext(`let saves=0,editable=true,year='2026';const Y=()=>year,D=()=>data,canEdit=()=>editable,change=fn=>{if(editable){fn();saves++}};`,ctx);
  vm.runInContext(slice('function playedGame(g)','function editRate()')+slice('function persistGame(i','// Expense detail')+slice('function deleteGame(index)','function monthlyGroup'),ctx);
  // The accounting helpers use the same baseline object as production, but the
  // fixture is entirely empty and never loads a real local/cache record.
  vm.runInContext(`const db={'2026':data,'2027':{g:[]}},initial={'2026':{g:[],f:{'Horário (Campo)':Array(12).fill(null)}},'2027':{g:[],f:{'Horário (Campo)':Array(12).fill(null)}}};`,ctx);
  vm.runInContext("fieldPaymentToday=()=> '2026-12-22'",ctx);
  return {data,dialogs,prompts,answers,response,fields,run:code=>vm.runInContext(code,ctx)};
}
test('played paid game cannot clear score or delete; payment amount and date remain unchanged',()=>{
 const a=setup();
 a.data.g=[['2026-12-15',2,1,100,'2026-12-16']];
 const before=JSON.stringify(a.data.g);
 a.run("persistGame(0,'2026-12-15','','');deleteGame(0)");
 assert.equal(JSON.stringify(a.data.g),before);
 assert.equal(a.run('saves'),0);
 assert.equal(a.run('fieldCost(D(),11)'),100);
 assert.equal(a.dialogs.length,2);
 assert.match(a.dialogs[0],/campo pago/);
});
test('valid correction preserves old amount and confirmed payment date despite changed current rate',()=>{
 const a=setup();
 a.data.g=[['2026-12-15',2,1,100,'2026-12-16']];
 a.run("persistGame(0,'2026-12-17','3','2')");
 assert.deepEqual(JSON.parse(JSON.stringify(a.data.g[0])),['2026-12-17',3,2,100,'2026-12-16']);
 assert.equal(a.run('fieldCost(D(),11)'),100);
 assert.equal(a.run('saves'),1);
});
test('an old payment with implicit field cost keeps its original null marker and date',()=>{
 const a=setup();a.data.g=[['2026-12-15',2,1,null,'2026-12-16']];
 a.run("persistGame(0,'2026-12-15','3','2')");
 assert.deepEqual(JSON.parse(JSON.stringify(a.data.g[0])),['2026-12-15',3,2,null,'2026-12-16']);
 assert.equal(a.run('fieldCost(D(),11)'),100);
});
test('duplicates rejected for new game and edit, while distinct same-day games and unchanged historical duplicates preserved',()=>{
 const a=setup();
 a.data.g=[['2026-12-15',2,1,100,null],['2026-12-16',2,1,120,null]];
 a.run("persistGame(-1,'2026-12-15','2','1');persistGame(1,'2026-12-15','2','1')");
 assert.equal(a.data.g.length,2);
 assert.equal(a.run('saves'),0);
 assert.equal(a.run('pending(D())'),220);
 a.run("persistGame(-1,'2026-12-15','3','2')");
 assert.equal(a.data.g.length,3);
 assert.equal(a.run('pending(D())'),340);
 a.data.g.push([...a.data.g[0]]);
 const count=a.data.g.length;
 a.run("persistGame(0,'2026-12-15','2','1')");
 assert.equal(a.data.g.length,count);
 assert.equal(a.data.g.filter(g=>g[0]==='2026-12-15'&&g[1]===2&&g[2]===1).length,2);
});
test('empty duplicate game and impossible game dates are rejected',()=>{
 const a=setup();a.data.g=[['2026-12-15',null,null]];
 a.run("persistGame(-1,'2026-12-15','','');persistGame(-1,'2026-02-30','2','1');persistGame(-1,'2026-12-15','2','')");
 assert.equal(a.data.g.length,1);assert.equal(a.run('saves'),0);
});
test('civil date validation distinguishes impossible days, leap year and year boundary',()=>{
 const a=setup();
 for(const d of ['2026-02-30','2026-04-31','2026-13-01','2026-00-02','2026-02-29','2026-1-01','2027-01-01','2026-12-00'])
   assert.equal(a.run(`civilDate('${d}','2026')`),false,d);
 for(const d of ['2026-12-31','2026-02-28','2026-01-01'])assert.equal(a.run(`civilDate('${d}','2026')`),true,d);
 assert.equal(a.run("civilDate('2028-02-29','2028')"),true);
});
test('payment cancel/impossible/cross-year do not write; advance requires explicit confirmation',()=>{
 const a=setup();a.data.g=[['2026-12-15',2,1,100,null]];
 a.run('payField(0)');
 assert.equal(a.dialogs.length,0);
 a.answers.push('2026-02-30','2027-01-02','2026-12-23','2026-12-14');
 a.response.push(false);
 a.run('payField(0);payField(0);payField(0);payField(0)');
 assert.equal(a.data.g[0][4],null);assert.equal(a.run('saves'),0);
 assert.match(a.dialogs[2],/data futura/);assert.match(a.dialogs[3],/anterior/);
 a.answers.push('2026-12-14');a.response.push(true);a.run('payField(0)');
 assert.equal(a.data.g[0][4],'2026-12-14');assert.equal(a.run('saves'),1);
 assert.equal(a.run('fieldCost(D(),11)'),100);
});
test('payment default uses actual date in selected exercise, explicit estorno unlocks edit',()=>{
 const a=setup();a.data.g=[['2026-12-15',2,1,100,null]];
 a.run("fieldPaymentToday=()=> '2026-12-22';payField(0)");
 assert.equal(a.prompts[0].defaultValue,'2026-12-22');
 a.answers.push('2026-12-22');a.run('payField(0)');
 assert.equal(a.data.g[0][4],'2026-12-22');
 a.response.push(false);a.run('payField(0)');
 assert.equal(a.data.g[0][4],'2026-12-22');
 a.response.push(true);a.run("payField(0);persistGame(0,'2026-12-15','','')");
 assert.deepEqual(JSON.parse(JSON.stringify(a.data.g[0])),['2026-12-15',null,null]);
 assert.equal(a.run('fieldCost(D(),11)'),0);
});
test('unplayed/invalid/no-edit payment never prompts or saves',()=>{
 const a=setup();a.data.g=[['2026-12-15',null,null],['2026-12-16',2,1,100,null]];
 a.run("payField(-1);payField(8);payField(0);editable=false;payField(1);persistGame(1,'2026-12-16','3','1');deleteGame(1)");
 assert.equal(a.prompts.length,0);assert.equal(a.dialogs.length,0);assert.equal(a.run('saves'),0);
});

function gameFields(a, red, blue, date='2026-12-15'){
  const state={focused:''};
  for(const [id,value] of [['gd',date],['gr',red],['gb',blue]])
    a.fields[id]={value,validity:{valid:true,badInput:false},focus(){state.focused=id}};
  return state;
}
test('unfinished numeric text in both score fields cannot clear a recorded unpaid score or its payable',()=>{
 const a=setup();a.data.g=[['2026-12-15',2,1,100,null]];
 const state=gameFields(a,'',''),before=JSON.stringify(a.data.g);
 for(const id of ['gr','gb'])a.fields[id].validity={badInput:true,valid:false};
 a.run('saveGame(0)');
 assert.equal(JSON.stringify(a.data.g),before);assert.equal(a.run('pending(D())'),100);
 assert.equal(a.run('saves'),0);assert.equal(a.dialogs.length,1);assert.match(a.dialogs[0],/Confira a data e os dois placares/);assert.equal(state.focused,'gr');
 assert.equal(a.fields.gr.validity.badInput,true);assert.equal(a.fields.gb.validity.badInput,true);
});
test('unfinished numeric text plus a legitimately blank score cannot create an unplayed game',()=>{
 const a=setup();const state=gameFields(a,'','');a.fields.gb.validity={valid:false,badInput:true};
 a.run('saveGame(-1)');assert.equal(a.data.g.length,0);assert.equal(a.run('saves'),0);
 assert.equal(a.dialogs.length,1);assert.equal(state.focused,'gb');
});
test('native invalid date or fractional score returns focus without a save',()=>{
 const a=setup();const state=gameFields(a,'1.5','0');
 a.fields.gr.validity={badInput:false,valid:false};a.run('saveGame(-1)');
 assert.equal(a.data.g.length,0);assert.equal(a.run('saves'),0);assert.equal(state.focused,'gr');
 a.fields.gr.value='1';a.fields.gr.validity={badInput:false,valid:true};a.fields.gd.validity={badInput:true,valid:false};a.fields.gd.value='';
 a.run('saveGame(-1)');assert.equal(a.run('saves'),0);assert.equal(state.focused,'gd');assert.equal(a.dialogs.length,2);
});
test('intentionally blank valid fields still schedule a game or clear an unpaid score; zero still counts as a played score',()=>{
 const a=setup();gameFields(a,'','');a.run('saveGame(-1)');
 assert.deepEqual(JSON.parse(JSON.stringify(a.data.g)),[['2026-12-15',null,null]]);
 gameFields(a,'0','0');a.run('saveGame(0)');
 assert.deepEqual(JSON.parse(JSON.stringify(a.data.g)),[['2026-12-15',0,0,120,null]]);assert.equal(a.run('pending(D())'),120);
 gameFields(a,'','');a.run('saveGame(0)');
 assert.deepEqual(JSON.parse(JSON.stringify(a.data.g)),[['2026-12-15',null,null]]);assert.equal(a.run('pending(D())'),0);assert.equal(a.run('saves'),3);
 assert.equal(a.dialogs.length,0);
});
test('paid score protection remains unchanged and blocked editing does not validate or alter the form',()=>{
 const a=setup();a.data.g=[['2026-12-15',0,0,100,'2026-12-16']];
 const before=JSON.stringify(a.data.g),state=gameFields(a,'','');
 a.run('saveGame(0)');assert.match(a.dialogs[0],/campo pago/);
 a.fields.gr.validity={badInput:true,valid:false};a.run('editable=false;saveGame(0)');
 assert.equal(a.dialogs.length,1);assert.equal(state.focused,'');assert.equal(JSON.stringify(a.data.g),before);
 assert.equal(a.run('saves'),0);assert.equal(a.run('fieldCost(D(),11)'),100);
});
