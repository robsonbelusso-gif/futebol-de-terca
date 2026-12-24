// Actual startup/reload with synthetic identities and an intercepted SDK.
// All non-fixture network requests are aborted; existing local data never used.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{for(const width of [320,390,1280]){
 let mixed=false;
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
   if(f==='futebol-billing.js'&&mixed&&process.env.BILLING_SOURCE)return r.fulfill({contentType:'application/javascript',body:fs.readFileSync(process.env.BILLING_SOURCE,'utf8')});
   if(f==='futebol-neon.js'){
     const js=fs.readFileSync((mixed&&process.env.NEON_SOURCE)||abs,'utf8');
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
 // Establish a normalized dirty draft and persist it using the matching pair.
 const rawBefore=await page.evaluate(()=>{db['2026'].p[0].m[0]=99;save();clearTimeout(timer);return [localStorage.getItem(cachePrefix+'synthetic-a'),localStorage.getItem(sessionKey)]});
 mixed=true;await page.reload();await page.evaluate(()=>started);
 assert.equal(await page.getByRole('heading',{name:'Atualização necessária'}).count(),1);
 assert.equal(await groupNav(),0);
 assert.equal(await page.locator('#headerSettings').isVisible(),false);
 assert.equal(await page.locator('#headerSignOut').isVisible(),false);
 assert.equal(await page.evaluate(()=>calls.length),0,'mismatched pair must call no fixture transport');
 assert.deepEqual(await page.evaluate(()=>[localStorage.getItem(cachePrefix+'synthetic-a'),localStorage.getItem(sessionKey)]),rawBefore);
 // Direct legacy billing RPC must also remain blocked, even if invoked while storage identity changes.
 const outcome=await page.evaluate(async()=>{write(sessionKey,{user:{id:'synthetic-b',email:'b@example.invalid'}});let rejected=false;try{await FutebolBilling.rpc('futebol_admin_overview')}catch{rejected=true}return {rejected,calls:[...calls],owner:read(sessionKey).user.id,raw:localStorage.getItem(cachePrefix+'synthetic-a')}});
 assert.equal(outcome.rejected,true);assert.deepEqual(outcome.calls,[]);assert.equal(outcome.owner,'synthetic-b');assert.equal(outcome.raw,rawBefore[0]);
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);console.log('PASS',width,'mixed pair blocked, draft and new session preserved');await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
