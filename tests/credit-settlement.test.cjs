const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
function app(){
  const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,{value:id==='year'?'2026':'',innerHTML:'',attributes:{},setAttribute(k,v){this.attributes[k]=String(v)},addEventListener(){}});return nodes.get(id)};
  const ctx=vm.createContext({document:{getElementById:el},localStorage:{getItem:()=>null,setItem(){}},Intl,setTimeout,clearTimeout,alert(){}});
  // Browser event subscriptions are registered but not dispatched in unit fixtures.
  require('./vm-browser-fixture.cjs').browserSurface(ctx);
  new vm.Script(fs.readFileSync(path.join(root,'index.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]).runInContext(ctx);
  new vm.Script(fs.readFileSync(path.join(root,'futebol-times.js'),'utf8')).runInContext(ctx);
  const neon=fs.readFileSync(path.join(root,'futebol-neon.js'),'utf8');new vm.Script(neon.slice(0,neon.lastIndexOf('\nstartApp();'))).runInContext(ctx);
  vm.runInContext(`
    function blankYear(){return{p:[{n:'Teste',t:'🔴',a:true,v:50,m:Array(12).fill(null),creditId:'chope-2026'}],g:[],fine:[],s:{},cashV2:true,cash139Correction:true,calendarSeeded:true,f:{'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),Churrasco:Array(12).fill(null)}}}
    db={'2026':blankYear(),'2027':blankYear(),_appConfig:{creditDisplayName:'Teste'}};initial=JSON.parse(JSON.stringify(db));
    db._appConfig.calculationBaseline=initial;db._appConfig.creditAliases={'2026':['teste'],'2027':['teste']};
    function settle(){db._appConfig.creditSettlement={creditId:'chope-2026',status:'sponsorship',amount:500,cashReceived:0,effectiveFrom:'2026-12',displayName:'Teste'};}
    currentMonth=()=> '2026-12';month=11;
  `,ctx);
  return{run:code=>vm.runInContext(code,ctx),el};
}
test('legacy credit remains active until explicitly settled',()=>{const a=app();assert.equal(a.run("creditMonth(D().p[0],'2026',11)"),true);assert.equal(a.run("monthlyGroup(D().p[0],'2026',11)"),'paid')});
test('settlement restores December 2026 and January through September 2027 to pending',()=>{
  const a=app();a.run('settle()');assert.equal(a.run("monthlyGroup(db['2026'].p[0],'2026',11)"),'pending');
  for(let i=0;i<9;i++)assert.equal(a.run(`monthlyGroup(db['2027'].p[0],'2027',${i})`),'pending');
});
test('recorded cash payments and earlier exemptions remain preserved',()=>{
  const a=app();a.run("db['2026'].p[0].m[6]='Isento';db['2026'].p[0].m[11]=50;db['2027'].p[0].m[0]=50;settle()");assert.equal(a.run("monthlyGroup(db['2026'].p[0],'2026',6)"),'exempt');assert.equal(a.run("monthlyGroup(db['2026'].p[0],'2026',11)"),'paid');assert.equal(a.run("monthlyGroup(db['2027'].p[0],'2027',0)"),'paid');
});
test('settled credit is not reattached during normalization even if aliases remain',()=>{
  const a=app();a.run("settle();delete db['2026'].p[0].creditId;delete db['2027'].p[0].creditId;normalize(db)");assert.equal(a.run("db['2026'].p[0].creditId"),undefined);assert.equal(a.run("db['2027'].p[0].creditId"),undefined);
});
test('no credit balance or automatic compensation is displayed after settlement',()=>{
  const a=app();a.run('settle()');assert.equal(a.run('remainingCredit()'),0);assert.equal(a.run("creditLabel(D().p[0],'2026',11)"),'');assert.match(a.run('creditSummary()'),/sem entrada de dinheiro/);assert.doesNotMatch(a.run('creditSummary()'),/Saldo restante/);
});
test('closing amount remains 1417 with sponsorship and no cash movement',()=>{
  const a=app();a.run("settle();D().f.Churrasco[11]=917;D().closingDraft2026={amount:500,method:'Patrocínio sem movimentação de caixa'}");const text=a.run('closingSummary(D())');assert.match(text,/1\.417,00/);assert.match(text,/917,00/);assert.match(text,/500,00/);assert.match(text,/patrocínio/);assert.doesNotMatch(text,/a compensar/);
});
test('settlement metadata does not add cash income or alter the current balance',()=>{
  const a=app();a.run('D().cashAdjustment=189');const before=a.run('JSON.stringify(totals(D()))');a.run('settle();creditSummary()');assert.equal(a.run('JSON.stringify(totals(D()))'),before);assert.equal(a.run('totals(D())[4]'),189);
});
