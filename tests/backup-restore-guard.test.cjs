const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),neon=fs.readFileSync(path.join(root,'futebol-neon.js'),'utf8');
function slice(source,start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a);return source.slice(a,b);}
const blankYear=()=>({p:[],g:[],fine:[],s:{},f:Object.fromEntries(['Horário (Campo)','Extra','Churrasco','Lenha/Assador','Receita do Mês','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashV2:true,cash139Correction:true,calendarSeeded:true});
function fixture(){
 const data={'2026':blankYear(),'2027':blankYear()};
 data._appConfig={calculationBaseline:structuredClone(data)};
 data['2026'].p=[{n:'Pessoa fictícia',t:'🔴',a:true,v:50,m:Array(12).fill(null)}];
 data['2026'].p[0].m[11]=50;
 data['2026'].g=[['2026-12-15',2,1,100,'2026-12-16']];
 data['2026'].fine=[{n:'Jogador anterior',reason:'Falta',v:10,paid:true}];
 return data;
}
function setup(original=fixture()){
 const alerts=[],confirms=[],writes=[],storage=new Map(),answer=[],ctx=vm.createContext({original,alerts,confirms,answer,storage,writes,Intl,
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>{writes.push([k,v]);storage.set(k,v)},removeItem:k=>{writes.push([k,null]);storage.delete(k)}},
  alert:m=>alerts.push(m),confirm:m=>{confirms.push(m);return answer.shift()??true},
  // The official validateTeams is separately tested by the product's suite.
  validateTeams:()=>{}, formatDateBR:x=>x, 
 });
 vm.runInContext(`let account='mock-owner',mode='ready',busy=false,db=original,initial=original._appConfig.calculationBaseline,privateConfig=original._appConfig,saves=0,editable=true,cachePrefix='cache:',legacyKey='legacy',privateConfigKey='private';
 const canEdit=()=>editable,save=()=>saves++,render=()=>{};let normalize=data=>{db=data;privateConfig=data._appConfig||privateConfig;initial=privateConfig.calculationBaseline;};
 `,ctx);
 vm.runInContext(slice(neon,'const clone =','function normalize(data)')+
  slice(html,'function playedGame(g)','function fieldRate(d)')+
  slice(html,'function civilDate(value','function fieldPaymentToday()')+
  slice(html,'function incomeCents(value)','function parseIncomeValue(raw)')+
  slice(html,'function extraState(d,m)','function extraItems()')+
  slice(html,'function cashAdjustmentState(d)','function signedCash(')+
  slice(neon,'function previewBackupRestore(data)','async function startApp()'),ctx);
 vm.runInContext("const fieldPaymentToday=()=> '2026-12-22';",ctx);
 return {original,alerts,confirms,writes,storage,answer,run:s=>vm.runInContext(s,ctx),
  async restore(value){const el={value:'fake.json',files:[{text:async()=>typeof value==='string'?value:JSON.stringify(value)}]};ctx.el=el;await vm.runInContext('restore(el)',ctx);assert.equal(el.value,'');}
 };
}
test('valid backup is previewed without mutating input; confirmation preserves previous snapshot before applying',async()=>{
 const a=setup(),data=fixture();data['2026'].p[0].m[11]=75;
 const before=JSON.stringify(data);
 assert.match(a.run(`previewBackupRestore(${before})`),/2026: 1 jogador\(es\), 1 jogo\(s\), 1 multa\(s\), 1 baixa/);
 assert.equal(JSON.stringify(data),before);assert.equal(a.writes.length,0);
 await a.restore(data);
 assert.equal(a.run('saves'),1);assert.equal(a.run("db['2026'].p[0].m[11]"),75);
 assert.equal(a.writes.length,1);
 assert.equal(JSON.parse(a.writes[0][1])['2026'].p[0].m[11],50);
});
test('cancel preview never writes and preserves data',async()=>{
 const a=setup();a.answer.push(false);await a.restore(fixture());
 assert.equal(a.confirms.length,1);assert.equal(a.writes.length,0);assert.equal(a.run('saves'),0);assert.equal(a.run('db===original'),true);
});
test('malformed json, structure, civil dates, costs, payment or fine errors never preview or write',async()=>{
 const badMutations=[
 d=>d['2026'].p[0].m[11]=-150,
 d=>d['2026'].p[0].v=-50,
 d=>d['2026'].g[0][0]='2026-02-30',
 d=>d['2026'].g[0][3]=-25,
 d=>d['2026'].g[0][4]='2026-04-31',
 d=>d['2026'].g[0][1]=null,
 d=>{d['2026'].g[0][1]=null;d['2026'].g[0][2]=null;},
 d=>d['2026'].g[0][1]=1.5,
 d=>d['2026'].fine=[{v:42,paid:true}],
 d=>d['2026'].fine[0].v=-10,
 d=>d['2026'].fine[0].paid='false',
 d=>d['2026'].f.Extra[0]=-25,
 d=>d['2026'].rate=-100,
 d=>d['2026'].extras={0:[{description:'Bola fictícia',value:-5}]},
 d=>d['2026'].otherIncome={0:[{description:'Patrocínio',value:-5}]},
 d=>d._appConfig.calculationBaseline['2026'].g=[['2026-02-30',1,1]],
 d=>d._appConfig.creditAliases={'2026':true},
 d=>{d['2027'].calendarSeeded=false;d._appConfig.calculationBaseline['2027'].g=[['2027-02-28',1,1,-25,null]];},
 ];
 for(const mutation of badMutations){
   const a=setup(),data=fixture();mutation(data);await a.restore(data);
   assert.equal(a.confirms.length,0,JSON.stringify(data));
   assert.equal(a.writes.length,0);assert.equal(a.run('saves'),0);assert.equal(a.run('db===original'),true);
   assert.match(a.alerts[0],/Arquivo não restaurado/);
 }
 for(const bad of ['{malformed',{invalid:true}]){
   const a=setup();await a.restore(bad);assert.equal(a.confirms.length,0);assert.equal(a.writes.length,0);assert.equal(a.run('saves'),0);
 }
});
test('valid legacy aggregate-only data, null cost, former player fine and signed cash adjustments are retained',async()=>{
 const a=setup(),legacy=fixture();
 delete legacy._appConfig;delete legacy['2026'].calendarSeeded;delete legacy['2026'].cashV2;
 legacy['2026'].cashAdjustment=-118.06;
 legacy['2026'].g[0][3]=null;
 legacy['2026'].p[0].m[3]='Isento';legacy['2026'].p[0].m[4]='Parou';legacy['2026'].p[0].m[5]=0;
 legacy['2026'].f['Outras Entradas/Saldos'][0]=-32;
 legacy['2027'].openingBalance={fromYear:'2026',amountCents:-32,confirmedAt:'2026-12-22T12:00:00Z'};
 delete legacy['2026'].fine[0].paid;
 await a.restore(legacy);assert.equal(a.run('saves'),1);
 assert.equal(a.run("db['2026'].cashAdjustment"),-118.06);
 assert.equal(a.run("db['2026'].g[0][3]"),null);
 assert.equal(a.run("db['2027'].openingBalance.amountCents"),-32);
 assert.match(a.confirms[0],/saldo agregado antigo negativo/);
});
test('legacy duplicate, different exercise and future payment receive explicit review warning without automatic repair',async()=>{
 const a=setup(),legacy=fixture();
 legacy['2026'].g.push([...legacy['2026'].g[0]]);
 legacy['2026'].g[0][4]='2027-01-03';
 await a.restore(legacy);
 assert.equal(a.run("db['2026'].g.length"),2);
 assert.match(a.confirms[0],/outro exercício/);assert.match(a.confirms[0],/futuro/);
 // Identical date/score remains a duplicate even when payment differs.
 assert.match(a.confirms[0],/placares iguais/);
});
test('concurrent data change while reading cancels without write',async()=>{
 const a=setup(),ctxData=fixture();
 a.run("globalThis.el={value:'file',files:[{text:async()=>{db['2026'].p[0].m[11]=55;return "+JSON.stringify(JSON.stringify(ctxData))+";}}]}");
 await a.run('restore(el)');
 assert.equal(a.confirms.length,0);assert.equal(a.writes.length,0);assert.equal(a.run('saves'),0);assert.match(a.alerts[0],/dados mudaram/);
});
test('recovery copy storage failure cancels before replacing current records',async()=>{
 const a=setup();a.run("localStorage.setItem=()=>{throw Error('quota')}");
 await a.restore(fixture());
 assert.equal(a.run('db===original'),true);assert.equal(a.run('saves'),0);assert.match(a.alerts[0],/cópia de segurança/);
});

test('unexpected normalization failure restores prior live references and stored configuration, never calls save',async()=>{
 const a=setup();a.run("localStorage.setItem(scopedConfigKey(),'before');normalize=data=>{db=data;privateConfig=data._appConfig;initial={};localStorage.setItem(scopedConfigKey(),'changed');throw Error('unexpected')};");
 await a.restore(fixture());
 assert.equal(a.run('db===original'),true);assert.equal(a.run('privateConfig===original._appConfig'),true);assert.equal(a.run('initial===original._appConfig.calculationBaseline'),true);
 assert.equal(a.storage.get('private:mock-owner'),'before');assert.equal(a.run('saves'),0);assert.match(a.alerts[0],/dados anteriores foram preservados/);
});
