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
   clearTimeout(timer);localStorage.clear();initial=structuredClone(seed._appConfig.calculationBaseline);privateConfig=structuredClone(seed._appConfig);db=structuredClone(seed);account='synthetic-owner';session={user:{id:account,email:'owner@example.invalid'}};write(sessionKey,session);cache={revision:1,payload:db,dirty:false};mode='ready';busy=false;conflicting=false;groupRegistrationPending=false;lastCacheWrite=null;lastVerifiedSync=null;FutebolBilling.subscription=allowed();tab='Jogadores';$('year').value='2026';month=11;window.calls=[];window.remote={revision:1,payload:structuredClone(seed)};window.license=allowed();window.failRead=0;window.failBilling=0;window.failWrite=0;window.noRows=false;window.race=false;persist();render();
  };
  // Use actual readCloud/saveCloud and billing RPC functions. Only replace the SDK transport.
  getNeonClient=async()=>({from(table){assertFixture(table==='futebol_state');return {select(columns){calls.push(['read',columns]);if(failRead)return Promise.resolve({error:{message:'fixture error'},status:failRead});if(noRows)return Promise.resolve({data:[]});return Promise.resolve({data:[structuredClone(remote)]});}}},async rpc(name,args){calls.push(['rpc',name,structuredClone(args)]);if(name==='futebol_subscription_status')return failBilling?{error:{message:'fixture denial'},status:failBilling}:{data:structuredClone(license)};assertFixture(name==='futebol_save_state');if(failWrite)return {error:{message:'fixture denial'},status:failWrite};if(race){remote.revision++;remote.payload['2026'].p[1].m[2]=75;race=false;}if(args.expected_revision!==remote.revision)return {data:null};remote={revision:remote.revision+1,payload:structuredClone(args.snapshot)};return {data:remote.revision};}});
  function assertFixture(ok){if(!ok)throw Error('unexpected SDK call');}
  window.fixtureSnapshot=()=>({data:structuredClone(db),cached:structuredClone(cache),revision:cache?.revision,mode,conflicting,status:currentStatus,calls:structuredClone(calls),remote:structuredClone(remote),lastVerifiedSync,account});
  window.bumpRemote=()=>{remote.revision++;remote.payload['2026'].p[1].m[1]=30;};
  fixtureReset();
 });
 const snap=()=>page.evaluate(()=>fixtureSnapshot()),openA=()=>page.getByRole('button',{name:'Editar Modelo A',exact:true}).click(),name=page.locator('#player-name'),cancel=page.getByRole('button',{name:'Cancelar',exact:true}),saveBtn=page.getByRole('button',{name:'Salvar jogador',exact:true});
 const runSync=()=>page.evaluate(()=>sync());
 // Explicit state read denial removes private UI immediately, preserves local data and blocks edits/saves.
 await openA();await name.fill('Draft denial');await cancel.focus();const before=await snap();
 await page.evaluate(()=>{failRead=403;});await runSync();let s=await snap();
 assert.equal(s.mode,'unauthorized');assert.equal(s.data,null);assert.equal(await name.count(),0);
 assert.equal(await page.getByText('Modelo A',{exact:true}).count(),0);
 assert.match(s.status,/validar o acesso/);assert.equal(await page.evaluate(()=>canEdit()),false);
 assert.deepEqual(s.cached,before.cached);assert.equal(s.calls.filter(x=>x[1]==='futebol_save_state').length,0);
 // Transient denial clears only once current access was revalidated; no stale draft.
 await page.evaluate(()=>{failRead=0;});await runSync();s=await snap();
 assert.equal(s.mode,'ready');assert.deepEqual(s.data,before.data);assert.equal(await name.count(),0);
 // After denial, successful billing verification alone does not authorize local
 // recovery views/downloads if the authoritative group read is still unavailable.
 await page.evaluate(()=>{fixtureReset();tab='Configurações';window.fixtureDownloadCount=0;download=()=>fixtureDownloadCount++;
 write(cachePrefix+account+':conflito:fixture',structuredClone(fixtureSeed));
 failRead=403;});const recoveredCopy=await page.evaluate(()=>localStorage.getItem(cachePrefix+account+':conflito:fixture'));
 await runSync();await page.evaluate(()=>{failRead=500;});await runSync();s=await snap();
 assert.equal(s.mode,'unauthorized');assert.equal(s.data,null);
 assert.equal(await page.getByText('Cópias de recuperação neste aparelho',{exact:true}).count(),0);
 await page.evaluate(()=>downloadRecovery(0));assert.equal(await page.evaluate(()=>fixtureDownloadCount),0);
 assert.equal(await page.evaluate(()=>localStorage.getItem(cachePrefix+account+':conflito:fixture')),recoveredCopy);
 await page.evaluate(()=>{failRead=0;});await runSync();s=await snap();
 assert.equal(s.mode,'ready');
 assert.equal(await page.getByText('Cópias de recuperação neste aparelho',{exact:true}).count(),1);
 await page.evaluate(()=>downloadRecovery(0));assert.equal(await page.evaluate(()=>fixtureDownloadCount),1);
 assert.equal(await page.evaluate(()=>localStorage.getItem(cachePrefix+account+':conflito:fixture')),recoveredCopy);
 // A confirmed access denial with previously persisted pending changes preserves the dirty cache and never sends on denied read.
 await page.evaluate(()=>fixtureReset());await openA();await name.fill('Pendente fictício');await saveBtn.click();
 await page.evaluate(()=>{clearTimeout(timer);failRead=403;});const dirty=await snap();await runSync();s=await snap();
 assert.equal(s.mode,'unauthorized');assert.equal(s.data,null);assert.deepEqual(s.cached,dirty.cached);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(cachePrefix+account)).payload['2026'].p[0].n),'Pendente fictício');
 assert.equal(s.calls.filter(x=>x[1]==='futebol_save_state').length,0);
 // A second denial still leaves the group hidden; a newly validated current version may resume expected existing pending sync.
 await runSync();s=await snap();assert.equal(s.mode,'unauthorized');assert.equal(s.data,null);
 await page.evaluate(()=>{failRead=0;});await runSync();s=await snap();
 assert.equal(s.mode,'ready');assert.equal(s.data['2026'].p[0].n,'Pendente fictício');assert.equal(s.cached.dirty,false);
 assert.equal(s.remote.payload['2026'].p[0].n,'Pendente fictício');
 // No access on revalidation: zero state rows supersedes the pending-cache retry.
 await page.evaluate(()=>fixtureReset());await openA();await name.fill('Outro pendente');await saveBtn.click();
 await page.evaluate(()=>{clearTimeout(timer);failRead=403;});await runSync();
 await page.evaluate(()=>{failRead=0;noRows=true;});await runSync();s=await snap();
 assert.equal(s.mode,'unauthorized');assert.equal(s.data,null);assert.equal(s.calls.filter(x=>x[1]==='futebol_save_state').length,0);
 assert.equal(s.cached.payload['2026'].p[0].n,'Outro pendente');
 // Denied subscription verification is also an access check. A denied write alone is not revocation.
 await page.evaluate(()=>{fixtureReset();failBilling=403;});await runSync();s=await snap();
 assert.equal(s.mode,'unauthorized');assert.equal(s.data,null);assert.equal(await page.evaluate(()=>FutebolBilling.subscription),null);
 assert.deepEqual(s.calls.map(c=>c.slice(0,2)),[['rpc','futebol_subscription_status']]);
 await page.evaluate(()=>fixtureReset());await openA();await name.fill('RPC recusada');await saveBtn.click();
 await page.evaluate(()=>{clearTimeout(timer);failWrite=403;});await runSync();s=await snap();
 assert.equal(s.mode,'ready');assert.equal(s.data['2026'].p[0].n,'RPC recusada');assert.equal(s.cached.dirty,true);
 assert.equal(s.remote.payload['2026'].p[0].n,'Modelo A');assert.equal(s.cached.payload['2026'].p[0].n,'RPC recusada');
 assert.equal(s.calls.filter(x=>x[1]==='futebol_save_state').length,1);
 // 401 remains an expired session, not a retained-account retry.
 await page.evaluate(()=>{fixtureReset();failRead=401;});await runSync();s=await snap();
 assert.equal(s.mode,'local');assert.equal(s.account,null);assert.equal(s.data,null);assert.match(s.status,/sessão expirou/);
 // A different authenticated identity is not given the denied account's cache.
 await page.evaluate(async()=>{fixtureReset();failRead=403;await sync();const previous=localStorage.getItem(cachePrefix+account);
 const b=structuredClone(fixtureSeed);b['2026'].p=[{n:'Grupo B fictício',t:'🔵',a:true,v:50,m:Array(12).fill(null)}];b._appConfig.calculationBaseline=structuredClone(b);
 b._appConfig.calculationBaseline._appConfig=undefined;
 remote={revision:2,payload:b};failRead=0;noRows=false;
 await finishLogin({user:{id:'synthetic-other',email:'other@example.invalid'}},{reset(){}});
 window.savedFirst=previous;});
 s=await snap();assert.equal(s.account,'synthetic-other');assert.equal(s.data['2026'].p[0].n,'Grupo B fictício');
 assert.equal(await page.getByText('Modelo A',{exact:true}).count(),0);
 assert.equal(await page.evaluate(()=>localStorage.getItem(cachePrefix+'synthetic-owner')===savedFirst),true);
 // A generic availability error is not an explicit authorization denial.
 await page.evaluate(()=>{fixtureReset();failRead=500;});await runSync();s=await snap();
 assert.equal(s.mode,'ready');assert.equal(s.data['2026'].p[0].n,'Modelo A');assert.match(s.status,/Falha na sincronização/);
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 console.log('PASS',width,'authorization denial, blocked edit, preserved dirty cache, revalidation and zero rows; zero external network');await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
