// Actual startup/reload with synthetic identities and an intercepted SDK.
// All non-fixture network requests are aborted; existing local data never used.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{for(const width of [320,390,1280]){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),outbound=[],errors=[];
 await ctx.addInitScript(()=>{
   const mkYear=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Lenha/Assador','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true,closingDraft2026:{description:'Fixture',amount:0,method:'Fixture'}});
   const seed={'2026':mkYear(),'2027':mkYear()};seed['2026'].p=[{n:'Somente Grupo A',t:'🔵',a:true,v:50,m:[50,...Array(11).fill(null)]}];seed['2027'].p=[{n:'Grupo A ano seguinte',t:'🔵',a:true,v:50,m:Array(12).fill(null)}];
   seed._appConfig={calculationBaseline:structuredClone(seed),creditSettlement:{creditId:'chope-2026',status:'sponsorship'}};
   const prefix='app-futebol-prod-cache-v1:',sid='app-futebol-prod-session-v1',config='app-futebol-prod-config-v1';
   // Set up only once, then real reload retains all actual browser storage.
   if (!localStorage.getItem(prefix+'synthetic-a')) {
     localStorage.setItem(sid,JSON.stringify({user:{id:'synthetic-a',email:'a@example.invalid'}}));
     localStorage.setItem(prefix+'synthetic-a',JSON.stringify({revision:1,payload:seed,dirty:false}));
     localStorage.setItem(config,JSON.stringify(seed._appConfig));
     localStorage.setItem(prefix+'synthetic-a:conflito:fixture',JSON.stringify(seed));
   }
   window.seed=seed;window.calls=[];window.remote={revision:1,payload:structuredClone(seed)};
   const getItem=Storage.prototype.getItem,setItem=Storage.prototype.setItem;
   if (sessionStorage.getItem('fixture-storage-read-block')==='yes') Storage.prototype.getItem=function(key){if(this===localStorage&&key.startsWith('app-futebol-prod-access-denied-v1:'))throw Error('synthetic denied storage read');return getItem.call(this,key);};
   if (sessionStorage.getItem('fixture-storage-write-block')==='yes') Storage.prototype.setItem=function(key,value){if(this===localStorage&&key.startsWith('app-futebol-prod-access-denied-v1:'))throw Error('synthetic denied storage write');return setItem.call(this,key,value);};
   window.failRead=+sessionStorage.getItem('fixture-read')||0;window.failBilling=+sessionStorage.getItem('fixture-billing')||0;window.noRows=false;window.holdWrite=false;window.holdRead=sessionStorage.getItem('fixture-hold')==='yes';
 });
 await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.hostname!=='futebol.test'){outbound.push(u.hostname);return r.abort();}
   const f=u.pathname.slice(1)||'index.html',abs=path.join(root,f);
   if(!abs.startsWith(root+path.sep)||!fs.existsSync(abs)||!fs.statSync(abs).isFile())return r.fulfill({status:404,body:''});
   if(f==='futebol-neon.js'){
     const js=fs.readFileSync(process.env.NEON_SOURCE||abs,'utf8');
     // Only replace SDK transport. Actual startup and event handlers retained.
     const transport=`getNeonClient=async()=>({from(table){if(table!=='futebol_state')throw Error('unexpected table');return {async select(columns){calls.push(['read',columns]);if(holdRead){await new Promise(resolve=>window.releaseRead=resolve);holdRead=false;}if(failRead)return {error:{message:'fixture error'},status:failRead};if(noRows)return {data:[]};return {data:[structuredClone(remote)]};}}},async rpc(name,args){calls.push(['rpc',name]);if(name==='futebol_subscription_status')return failBilling?{error:{message:'fixture denied'},status:failBilling}:{data:{registered:true,exempt:true,is_admin:false,server_now:new Date().toISOString()}};if(name==='futebol_save_state'){if(holdWrite){await new Promise(resolve=>window.releaseWrite=resolve);holdWrite=false;}if(args.expected_revision!==remote.revision)return {data:null};remote={revision:remote.revision+1,payload:structuredClone(args.snapshot)};return {data:remote.revision};}throw Error('unexpected rpc');}});\nwindow.started=startApp();`;
     return r.fulfill({contentType:'application/javascript',body:js.replace('\nstartApp();','\n'+transport)});
   }
   return r.fulfill({path:abs});
 });
 const page=await ctx.newPage();page.on('dialog',d=>d.accept());page.on('pageerror',e=>errors.push(e.message));
 const status=()=>page.evaluate(()=>{let marker;try{marker=localStorage.getItem('app-futebol-prod-access-denied-v1:'+account)}catch{marker='storage-unavailable'}return {mode,db:!!db,account,dirty:cache?.dirty,marker}});
 const groupNav=()=>page.locator('#nav').innerText().then(t=>Number(t.includes('Jogadores')));
 const raw=()=>page.evaluate(()=>[localStorage.getItem(cachePrefix+account),localStorage.getItem(cachePrefix+account+':conflito:fixture')]);
 const start=async()=>{await page.goto('https://futebol.test/');await page.evaluate(()=>started);};
 await start();assert.equal((await status()).mode,'ready');assert.equal(await groupNav(),1);
 // Known denial, dirty local cache, and saved recovery copy must survive real reloads.
 await page.evaluate(async()=>{cache.dirty=true;persist();failRead=403;await sync();});
 assert.equal((await status()).mode,'unauthorized');assert.equal((await status()).db,false);assert.equal(await groupNav(),0);
 assert.ok((await status()).marker,'account denial must persist across reload');const saved=await raw();
 await page.evaluate(()=>{sessionStorage.setItem('fixture-read','500');sessionStorage.setItem('fixture-hold','yes');});
 await page.reload();await page.waitForFunction(()=>typeof window.releaseRead==='function');
 assert.equal((await status()).db,false);assert.equal(await groupNav(),0);
 assert.equal(await page.getByText('Cópias de recuperação neste aparelho',{exact:true}).count(),0);
 await page.evaluate(async()=>{releaseRead();await started;});assert.equal((await status()).mode,'unauthorized');assert.equal((await status()).db,false);assert.equal((await status()).dirty,true);assert.deepEqual(await raw(),saved);
 // Billing success alone is not permission. Denied identity re-login remains closed on failure.
 await page.evaluate(async()=>{resetLocalSession('');await finishLogin({user:{id:'synthetic-a',email:'a@example.invalid'}},{reset(){}});});
 assert.equal((await status()).db,false);assert.deepEqual(await raw(),saved);
 // New positive state read (same revision) re-enables only after authoritative read and resumes dirty sync.
 await page.evaluate(async()=>{failRead=0;await sync();});assert.equal((await status()).mode,'ready');assert.equal((await status()).marker,null);assert.equal((await status()).dirty,false);assert.equal(await groupNav(),1);
 // A fresh, non-denied cache is not revealed while the first authoritative read hangs.
 await page.evaluate(()=>{sessionStorage.setItem('fixture-read','403');sessionStorage.setItem('fixture-hold','yes');});
 await page.reload();await page.waitForFunction(()=>typeof window.releaseRead==='function');assert.equal(await groupNav(),0);
 await page.evaluate(async()=>{releaseRead();await started;});assert.equal((await status()).db,false);assert.ok((await status()).marker);
 // A different identity can authenticate without inheriting the denied marker.
 await page.evaluate(async()=>{resetLocalSession('');failRead=0;remote.payload['2026'].p[0].n='Somente Grupo B';remote.revision=4;await finishLogin({user:{id:'synthetic-b',email:'b@example.invalid'}},{reset(){}});});
 assert.equal((await status()).account,'synthetic-b');assert.equal((await status()).mode,'ready');assert.equal((await status()).marker,null);
 assert.ok(await page.evaluate(()=>localStorage.getItem('app-futebol-prod-access-denied-v1:synthetic-a')));
 // Ordinary generic error with an unmarked cached identity retains local UX after attempted read.
 await page.evaluate(()=>{sessionStorage.setItem('fixture-read','500');sessionStorage.removeItem('fixture-hold');});await page.reload();await page.evaluate(()=>started);assert.equal((await status()).mode,'ready');assert.equal((await status()).marker,null);assert.equal(await groupNav(),1);
 // 403 after a write is not persisted as a revoked account (covered by existing suite).
 // Zero rows also persist denial, waiting for authoritative registration/access read.
 await page.evaluate(async()=>{failRead=0;noRows=true;await sync();});assert.equal((await status()).mode,'unauthorized');assert.ok((await status()).marker);
 assert.equal(await page.getByText('Novos grupos estão pausados',{exact:true}).count(),1);
 // Separate marker namespace must not enter recovery list after successful revalidation.
 await page.evaluate(async()=>{noRows=false;await sync();tab='Configurações';render();});
 assert.equal((await status()).marker,null);assert.equal(await page.getByText(/access-denied-v1/).count(),0);
 // Actual other-tab storage event during a pending positive read cannot reopen data.
 const second=await ctx.newPage();second.on('pageerror',e=>errors.push(e.message));second.on('dialog',d=>d.accept());
 await second.goto('https://futebol.test/');await second.evaluate(()=>started);
 await page.evaluate(()=>{holdRead=true;delete window.releaseRead;window.inFlight=sync();});await page.waitForFunction(()=>typeof window.releaseRead==='function');
 await second.evaluate(async()=>{failRead=403;await sync();});
 await page.waitForFunction(()=>mode==='unauthorized'&&db===null);assert.equal(await groupNav(),0);
 await page.evaluate(async()=>{releaseRead();await inFlight;});assert.equal((await status()).mode,'unauthorized');assert.equal(await groupNav(),0);
 await page.evaluate(async()=>{failRead=0;await sync();});assert.equal((await status()).mode,'ready');assert.equal((await status()).marker,null);
 // Marker deletion in another tab alone is not proof of access for the denied tab.
 assert.equal(await second.evaluate(()=>mode),'unauthorized');await second.evaluate(async()=>{failRead=0;await sync();});assert.equal(await second.evaluate(()=>mode),'ready');
 // A new denial during an already-issued save must not reopen UI when it returns;
 // the local draft remains available for reconciliation after a fresh read.
 await second.evaluate(()=>busy=true);
 await page.evaluate(()=>{cache.dirty=true;persist();holdWrite=true;delete window.releaseWrite;window.inFlight=sync();});
 await page.waitForFunction(()=>typeof window.releaseWrite==='function');
 await second.evaluate(async()=>{busy=false;failRead=403;await sync();});
 await page.waitForFunction(()=>mode==='unauthorized'&&db===null);const pending=await raw();
 await page.evaluate(async()=>{releaseWrite();await inFlight;});assert.equal((await status()).mode,'unauthorized');assert.equal((await status()).dirty,true);assert.deepEqual(await raw(),pending);assert.equal(await groupNav(),0);
 await second.close();
 await page.evaluate(async()=>{failRead=0;await sync();});assert.equal((await status()).mode,'ready');assert.equal((await status()).dirty,false);
 // Unrecognized marker contents must never bypass the gate.
 await page.evaluate(()=>{localStorage.setItem('app-futebol-prod-access-denied-v1:'+account,'not-a-valid-marker');sessionStorage.setItem('fixture-read','500');});
 await page.reload();await page.evaluate(()=>started);assert.equal((await status()).mode,'unauthorized');assert.equal((await status()).db,false);
 await page.evaluate(async()=>{failRead=0;await sync();});assert.equal((await status()).mode,'ready');
 // If marker writes fail, keep a tab-local fallback; reload under generic failure stays closed.
 await page.evaluate(()=>{sessionStorage.setItem('fixture-storage-write-block','yes');sessionStorage.setItem('fixture-read','0');});await page.reload();await page.evaluate(()=>started);
 await page.evaluate(async()=>{failRead=403;await sync();sessionStorage.setItem('fixture-read','500');});
 assert.equal((await status()).mode,'unauthorized');assert.equal((await status()).marker,null);
 assert.ok(await page.evaluate(()=>sessionStorage.getItem('app-futebol-prod-access-denied-v1:'+account)));
 await page.reload();await page.evaluate(()=>started);assert.equal((await status()).db,false);
 await page.evaluate(async()=>{failRead=0;await sync();sessionStorage.removeItem('fixture-storage-write-block');sessionStorage.setItem('fixture-storage-read-block','yes');sessionStorage.setItem('fixture-read','500');});
 // Storage read unavailable: require fresh group read, do not assume no marker.
 await page.reload();await page.evaluate(()=>started);assert.equal((await status()).mode,'unauthorized');assert.equal((await status()).db,false);
 await page.evaluate(async()=>{failRead=0;await sync();});assert.equal((await status()).mode,'ready');assert.equal(await groupNav(),1);
 // Conflict recovery independently handles explicit group-read denial.
 await page.evaluate(()=>{sessionStorage.removeItem('fixture-storage-read-block');sessionStorage.setItem('fixture-read','0');});await page.reload();await page.evaluate(()=>started);
 await page.evaluate(async()=>{cache.dirty=true;persist();remote.revision=cache.revision+1;remote.payload['2026'].p[0].n='Alteração remota fictícia';await sync();});
 assert.equal(await page.evaluate(()=>conflicting),true);const priorRecovery=await raw();
 await page.evaluate(async()=>{failRead=403;await recoverCloud();});assert.equal((await status()).mode,'unauthorized');assert.equal((await status()).db,false);assert.ok((await status()).marker);assert.deepEqual(await raw(),priorRecovery);
 // A same-browser storage clear from another tab is not a positive access check.
 const third=await ctx.newPage();third.on('pageerror',e=>errors.push(e.message));await third.goto('https://futebol.test/');await third.evaluate(()=>started);
 await page.evaluate(async()=>{failRead=0;remote.revision=cache.revision;await sync();});assert.equal((await status()).mode,'ready');
 await third.evaluate(()=>localStorage.clear());await page.waitForFunction(()=>mode==='local'&&account===null&&db===null);assert.equal(await groupNav(),0);await third.close();
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);console.log('PASS',width,'actual reload, dirty/re-login, first-read gate, identity, generic fallback, zero rows, cross-tab read/write, storage failure and recovery');await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
