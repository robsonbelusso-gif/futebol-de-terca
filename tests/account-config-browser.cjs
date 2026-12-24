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
   window.seed=seed;window.calls=[];window.remote={revision:1,payload:structuredClone(seed)};window.seedForMigration=null;window.saves=[];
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
     const transport=`getNeonClient=async()=>({from(table){if(table!=='futebol_state')throw Error('unexpected table');return {async select(columns){calls.push(['read',columns]);if(holdRead){await new Promise(resolve=>window.releaseRead=resolve);holdRead=false;}if(failRead)return {error:{message:'fixture error'},status:failRead};if(noRows)return {data:[]};return {data:[columns==='legacy_seed'?{legacy_seed:structuredClone(seedForMigration)}:structuredClone(remote)]};}}},async rpc(name,args){calls.push(['rpc',name]);if(name==='futebol_subscription_status')return failBilling?{error:{message:'fixture denied'},status:failBilling}:{data:{registered:true,exempt:true,is_admin:false,server_now:new Date().toISOString()}};if(name==='futebol_save_state'){saves.push(structuredClone(args.snapshot));if(holdWrite){await new Promise(resolve=>window.releaseWrite=resolve);holdWrite=false;}if(args.expected_revision!==remote.revision)return {data:null};remote={revision:remote.revision+1,payload:structuredClone(args.snapshot)};return {data:remote.revision};}throw Error('unexpected rpc');}});\nwindow.started=startApp();`;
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
 const unscoped=await page.evaluate(()=>{const old=structuredClone(seed);old['2026'].p[0].n='LEGACY A ONLY';old._appConfig.calculationBaseline['2026'].p[0].n='BASELINE A ONLY';localStorage.setItem(legacyKey,JSON.stringify(old));localStorage.setItem(privateConfigKey,JSON.stringify(old._appConfig));return [localStorage.getItem(legacyKey),localStorage.getItem(privateConfigKey),localStorage.getItem(cachePrefix+'synthetic-a')];});
 // A qualified cache remains editable and the config is associated with A.
 await page.evaluate(async()=>{db['2026'].p[0].m[0]=75;save();clearTimeout(timer);await sync();});
 assert.equal(await page.evaluate(()=>cache.dirty),false);
 assert.equal(await page.evaluate(()=>remote.payload['2026'].p[0].m[0]),75);
 const qualifiedA=await page.evaluate(()=>localStorage.getItem(cachePrefix+'synthetic-a'));
 // Independent negative: B has a preexisting scoped dirty cache, with no config, while server is same revision.
 await page.evaluate(async()=>{resetLocalSession('');saves.length=0;const b=structuredClone(seed);delete b._appConfig;b['2026'].p[0].n='B DIRTY NO BASELINE';remote={revision:2,payload:structuredClone(b)};b['2026'].p[0].m[0]=99;localStorage.setItem(cachePrefix+'synthetic-b',JSON.stringify({revision:2,payload:b,dirty:true}));window.bBefore=localStorage.getItem(cachePrefix+'synthetic-b');await finishLogin({user:{id:'synthetic-b',email:'b@example.invalid'}},{reset(){}});});
 assert.equal(await page.evaluate(()=>saves.length),0,'B dirty cache without config must NOT be sent without validated baseline');
 assert.equal(await page.evaluate(()=>localStorage.getItem(cachePrefix+'synthetic-b')),await page.evaluate(()=>window.bBefore));
 await page.evaluate(async()=>{const b=structuredClone(remote.payload);b._appConfig={calculationBaseline:structuredClone(b)};remote={revision:2,payload:b};await sync();});
 assert.equal(await page.evaluate(()=>saves.length),1,'B dirty copy retries only when own config arrives');
 assert.equal(await page.evaluate(()=>saves[0]['2026'].p[0].m[0]),99,'B own draft value preserved');
 assert.equal(await page.evaluate(()=>saves[0]._appConfig.calculationBaseline['2026'].p[0].n),'B DIRTY NO BASELINE','B own baseline, not global A');
 await page.evaluate(()=>{resetLocalSession('');localStorage.removeItem(cachePrefix+'synthetic-b');localStorage.removeItem(privateConfigKey+':synthetic-b');});
 // B responds with a valid historical payload missing its own configuration.
 await page.evaluate(async()=>{resetLocalSession('');saves.length=0;const b=structuredClone(seed);b['2026'].p[0].n='ONLY B';delete b._appConfig;remote={revision:2,payload:b};localStorage.setItem('futebol-auth-v1',JSON.stringify({user:{id:'synthetic-old',email:'b@example.invalid'}}));localStorage.setItem('futebol-cloud-v1:synthetic-old',JSON.stringify({dirty:true,payload:seed}));await finishLogin({user:{id:'synthetic-b',email:'b@example.invalid'}},{reset(){}});});
 assert.equal((await status()).account,'synthetic-b');
 assert.equal((await status()).db,false,'B must never inherit global A config');
 await page.evaluate(()=>sync());
 assert.equal(await page.evaluate(()=>saves.length),0,'B must not upload A baseline');
 assert.equal(await page.evaluate(()=>localStorage.getItem(cachePrefix+'synthetic-b')),null);
 assert.equal(await page.evaluate(()=>localStorage.getItem(cachePrefix+'synthetic-b:supabase-pendente')),null);
 assert.ok(await page.evaluate(()=>localStorage.getItem('futebol-cloud-v1:synthetic-old')));
 assert.equal(await groupNav(),0);
 // Actual valid remote B configuration enables only B, with no A baseline.
 await page.evaluate(async()=>{const b=structuredClone(remote.payload);b._appConfig={calculationBaseline:structuredClone(b),creditSettlement:{creditId:'chope-2026',status:'sponsorship'}};remote={revision:3,payload:b};await sync();});
 assert.equal((await status()).db,true);assert.equal(await page.evaluate(()=>db._appConfig.calculationBaseline['2026'].p[0].n),'ONLY B');
 assert.equal(await page.evaluate(()=>JSON.stringify(db).includes('BASELINE A ONLY')),false);
 // Known same account configuration permits a later old payload, no global access.
 await page.evaluate(async()=>{const b=structuredClone(remote.payload);delete b._appConfig;remote={revision:4,payload:b};await sync();});
 assert.equal(await page.evaluate(()=>db._appConfig.calculationBaseline['2026'].p[0].n),'ONLY B');
 // A new account on migration revision=0 cannot open the unbound legacy key.
 await page.evaluate(async()=>{resetLocalSession('');saves.length=0;remote={revision:0,payload:null};seedForMigration=null;await finishLogin({user:{id:'synthetic-c',email:'c@example.invalid'}},{reset(){}});});
 assert.equal((await status()).db,false);assert.equal(await groupNav(),0);
 assert.equal(await page.evaluate(()=>saves.length),0);
 assert.equal(await page.evaluate(()=>localStorage.getItem(cachePrefix+'synthetic-c')),null);
 // A server-provided, account-specific seed enables migration; global legacy stays intact.
 await page.evaluate(async()=>{const c=structuredClone(seed);c['2026'].p[0].n='ONLY C';c._appConfig={calculationBaseline:structuredClone(c)};delete c._appConfig.calculationBaseline._appConfig;seedForMigration=c;await sync();});
 assert.equal((await status()).mode,'migration');assert.equal(await page.evaluate(()=>db['2026'].p[0].n),'ONLY C');
 await page.evaluate(()=>migrate());
 assert.equal(await page.evaluate(()=>saves.length),1);
 assert.equal(await page.evaluate(()=>saves[0]['2026'].p[0].n),'ONLY C');
 const copy=await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith(cachePrefix+'synthetic-c:pre-migracao')))));
 assert.equal(copy['2026'].p[0].n,'ONLY C');
 assert.deepEqual(await page.evaluate(()=>[localStorage.getItem(legacyKey),localStorage.getItem(privateConfigKey),localStorage.getItem(cachePrefix+'synthetic-a')]),[unscoped[0],unscoped[1],qualifiedA]);
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);console.log('PASS',width,'A cache preserved and save, B missing-config fail closed, B revalidation, same-account fallback, C legacy migration isolation, exact legacy preservation');await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
