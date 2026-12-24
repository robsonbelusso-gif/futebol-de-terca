// Synthetic mock only. Exercises actual sync/read/save and subscription gate;
// every browser request except the local intercepted fixture origin is aborted.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const width of [320,390,1280]){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
 const outbound=[];await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.hostname!=='futebol.test'){outbound.push(u.hostname);return r.abort();}
  const f=u.pathname.slice(1)||'index.html',abs=path.join(root,f);
  if(!abs.startsWith(root+path.sep)||!fs.existsSync(abs)||!fs.statSync(abs).isFile())return r.fulfill({status:404,body:''});
  if(f==='futebol-neon.js'){const js=fs.readFileSync(process.env.NEON_SOURCE||abs,'utf8');return r.fulfill({contentType:'application/javascript',body:js.slice(0,js.lastIndexOf('\nstartApp();'))});}
  return r.fulfill({path:abs});
 });
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto('https://futebol.test/');
 await page.evaluate(()=>{
  const mkYear=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Lenha/Assador','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true,closingDraft2026:{description:'Fixture',amount:0,method:'Fixture'}});
  const seed={'2026':mkYear(),'2027':mkYear()};seed['2026'].p=[{n:'Modelo A',t:'🔵',a:true,v:50,m:[50,...Array(11).fill(null)]},{n:'Modelo B',t:'🔴',a:true,v:50,m:Array(12).fill(null)}];
  seed['2027'].p=[{n:'Modelo C',t:'🔵',a:true,v:50,m:Array(12).fill(null)}];
  seed._appConfig={calculationBaseline:structuredClone(seed),creditSettlement:{creditId:'chope-2026',status:'sponsorship'}};
  window.fixtureSeed=structuredClone(seed);window.calls=[];
  const allowed=()=>({registered:true,exempt:true,is_admin:false,server_now:new Date().toISOString()});
  window.fixtureReset=()=>{
   clearTimeout(timer);localStorage.clear();initial=structuredClone(seed._appConfig.calculationBaseline);privateConfig=structuredClone(seed._appConfig);db=structuredClone(seed);account='synthetic-owner';session={user:{id:account,email:'owner@example.invalid'}};write(sessionKey,session);cache={revision:1,payload:db,dirty:false};mode='ready';busy=false;conflicting=false;groupRegistrationPending=false;lastCacheWrite=null;lastVerifiedSync=null;FutebolBilling.subscription=allowed();tab='Jogadores';$('year').value='2026';month=11;window.calls=[];window.remote={revision:1,payload:structuredClone(seed)};window.license=allowed();window.failRead=0;window.noRows=false;window.race=false;persist();render();
  };
  // Use actual readCloud/saveCloud and billing RPC functions. Only replace the SDK transport.
  getNeonClient=async()=>({from(table){assertFixture(table==='futebol_state');return {select(columns){calls.push(['read',columns]);if(failRead)return Promise.resolve({error:{message:'fixture error'},status:failRead});if(noRows)return Promise.resolve({data:[]});return Promise.resolve({data:[structuredClone(remote)]});}}},async rpc(name,args){calls.push(['rpc',name,structuredClone(args)]);if(name==='futebol_subscription_status')return {data:structuredClone(license)};assertFixture(name==='futebol_save_state');if(race){remote.revision++;remote.payload['2026'].p[1].m[2]=75;race=false;}if(args.expected_revision!==remote.revision)return {data:null};remote={revision:remote.revision+1,payload:structuredClone(args.snapshot)};return {data:remote.revision};}});
  function assertFixture(ok){if(!ok)throw Error('unexpected SDK call');}
  window.fixtureSnapshot=()=>({data:structuredClone(db),cached:structuredClone(cache),revision:cache?.revision,mode,conflicting,status:currentStatus,calls:structuredClone(calls),remote:structuredClone(remote),lastVerifiedSync,account});
  window.bumpRemote=()=>{remote.revision++;remote.payload['2026'].p[1].m[1]=30;};
  fixtureReset();
 });
 const snap=()=>page.evaluate(()=>fixtureSnapshot()),openA=()=>page.getByRole('button',{name:'Editar Modelo A',exact:true}).click(),name=page.locator('#player-name'),cancel=page.getByRole('button',{name:'Cancelar',exact:true}),saveBtn=page.getByRole('button',{name:'Salvar jogador',exact:true});
 const runSync=()=>page.evaluate(()=>sync());
 // Focus a non-input element: actual preexisting defect. No draft or cache revision mutation.
 await openA();await name.fill('Editando A');await cancel.focus();const before=await snap();await page.evaluate(()=>bumpRemote());await runSync();assert.equal(await name.count(),1,'remote refresh must not erase the open player draft with button focus');assert.equal(await name.inputValue(),'Editando A');assert.equal(await cancel.evaluate(el=>document.activeElement===el),true);let s=await snap();assert.deepEqual(s.data,before.data);assert.deepEqual(s.cached,before.cached);assert.match(s.status,/finalize a edição/);assert.equal(s.lastVerifiedSync,before.lastVerifiedSync);assert.deepEqual(s.calls.map(x=>x.slice(0,2)),[['rpc','futebol_subscription_status'],['read','revision,payload']]);
 // Cancel then actual next poll updates remote snapshot, without a write.
 await cancel.click();assert.equal(await name.count(),0);await runSync();s=await snap();assert.equal(s.revision,2);assert.equal(s.data['2026'].p[1].m[1],30);assert.equal(s.data['2026'].p[0].n,'Modelo A');assert.equal(s.calls.filter(x=>x[1]==='futebol_save_state').length,0);
 // Saving an unsaved edit after a deferred remote update remains CAS/conflict safe.
 await page.evaluate(()=>fixtureReset());await openA();await name.fill('Editar e salvar');await saveBtn.focus();await page.evaluate(()=>bumpRemote());await runSync();await saveBtn.click();await page.evaluate(()=>clearTimeout(timer));await runSync();s=await snap();assert.equal(s.conflicting,true);assert.equal(s.cached.dirty,true);assert.equal(s.revision,1);assert.match(s.status,/Conflito/);assert.equal(s.data['2026'].p[0].n,'Editar e salvar');assert.equal(s.remote.payload['2026'].p[0].n,'Modelo A');assert.equal(s.remote.payload['2026'].p[1].m[1],30);assert.equal(s.calls.filter(x=>x[1]==='futebol_save_state').length,0,'must not write stale revision');
 // Explicit recovery still replaces the local copy only after confirmation and retains recovery copy.
 await page.evaluate(()=>recoverCloud());s=await snap();assert.equal(s.conflicting,false);assert.equal(s.revision,2);assert.equal(s.data['2026'].p[0].n,'Modelo A');assert.equal(s.data['2026'].p[1].m[1],30);assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes(':conflito:')).length),1);
 // Race between read and CAS write: server mock rejects, no remote overwrite.
 await page.evaluate(()=>fixtureReset());await openA();await name.fill('Proposta concorrente');await saveBtn.click();await page.evaluate(()=>{clearTimeout(timer);race=true;});await runSync();s=await snap();assert.equal(s.conflicting,true);assert.equal(s.remote.payload['2026'].p[0].n,'Modelo A');assert.equal(s.remote.payload['2026'].p[1].m[2],75);const write=s.calls.filter(x=>x[1]==='futebol_save_state');assert.equal(write.length,1);assert.equal(write[0][2].expected_revision,1);
 // Current revision save still succeeds normally.
 await page.evaluate(()=>fixtureReset());await openA();await name.fill('Salvo normalmente');await saveBtn.click();await page.evaluate(()=>clearTimeout(timer));await runSync();s=await snap();assert.equal(s.revision,2);assert.equal(s.cached.dirty,false);assert.equal(s.remote.payload['2026'].p[0].n,'Salvo normalmente');assert.equal(s.calls.filter(x=>x[1]==='futebol_save_state').length,1);
 // Subscription revocation before data read supersedes local UI deferral.
 await page.evaluate(()=>fixtureReset());await openA();await name.fill('Draft interrompido pelo acesso');await cancel.focus();await page.evaluate(()=>{bumpRemote();license={registered:true,exempt:false,is_admin:false,server_now:new Date().toISOString()};});await runSync();s=await snap();assert.equal(await name.count(),0);assert.match(s.status,/Assinatura vencida/);assert.deepEqual(s.calls.map(x=>x.slice(0,2)),[['rpc','futebol_subscription_status']]);
 // Missing authorization / session expiry / protected cache supersede deferral.
 await page.evaluate(()=>fixtureReset());await openA();await name.fill('Draft');await cancel.focus();await page.evaluate(()=>{bumpRemote();noRows=true;});await runSync();s=await snap();assert.equal(s.mode,'unauthorized');assert.equal(s.data,null);assert.equal(await name.count(),0);assert.match(s.status,/Configure seu grupo/);
 await page.evaluate(()=>fixtureReset());await openA();await cancel.focus();await page.evaluate(()=>{failRead=401;});await runSync();s=await snap();assert.equal(s.account,null);assert.equal(s.data,null);assert.match(s.status,/sessão expirou/);assert.equal(await name.count(),0);
 await page.evaluate(()=>fixtureReset());await openA();await cancel.focus();await page.evaluate(()=>{mode='cache-protected';});await runSync();s=await snap();assert.match(s.status,/cópia local/);assert.deepEqual(s.calls.map(x=>x.slice(0,2)),[['rpc','futebol_subscription_status']]);
 // Reconnect / non-ready mode must not be trapped by the draft guard.
 await page.evaluate(()=>fixtureReset());await openA();await cancel.focus();await page.evaluate(()=>{mode='loading';bumpRemote();});await runSync();s=await snap();assert.equal(s.mode,'ready');assert.equal(s.revision,2);assert.equal(await name.count(),0);
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 console.log('PASS',width,'background deferral, cancel/refresh, CAS conflict & race, ordinary save, explicit recovery, license/authorization/session/cache/reconnect gates; zero external network');await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
