// Optional Chromium regression. CHROMIUM_PATH=/path/to/chromium node tests/backup-restore-guard-browser.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
 for(const width of [320,390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const outbound=[];
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.hostname!=='futebol.test'){outbound.push(u.hostname);return r.abort();}
   const f=u.pathname.slice(1)||'index.html',abs=path.join(root,f);
   if(!abs.startsWith(root+path.sep)||!fs.existsSync(abs)||!fs.statSync(abs).isFile())return r.fulfill({status:404,body:''});
   if(f==='futebol-neon.js'){const js=fs.readFileSync(abs,'utf8');return r.fulfill({contentType:'application/javascript',body:js.slice(0,js.lastIndexOf('\nstartApp();'))})}
   return r.fulfill({path:abs});
  });
  const page=await ctx.newPage(),errors=[],dialogs=[],answer=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',async d=>{dialogs.push({type:d.type(),message:d.message()});if(d.type()==='confirm'&&answer.shift()===false)await d.dismiss();else await d.accept()});
  await page.goto('https://futebol.test/');
  await page.evaluate(()=>{
   window.mkYear=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Lenha/Assador','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true});
   window.mkData=name=>{const d={'2026':mkYear(),'2027':mkYear()};d._appConfig={calculationBaseline:structuredClone(d)};d['2026'].p.push({n:name,t:'🔴',a:true,v:50,m:Array(12).fill(null)});return d};
   db=mkData('Grupo fictício atual');initial=db._appConfig.calculationBaseline;privateConfig=db._appConfig;
   account='mock-owner';session={user:{id:account,email:'owner@example.invalid'}};cache={revision:1,payload:db,dirty:false};
   mode='ready';conflicting=false;busy=false;groupRegistrationPending=false;
   FutebolBilling.subscription={registered:true,exempt:true,is_admin:false};
   tab='Configurações';$('year').value='2026';window.saves=0;save=()=>window.saves++;
   fieldPaymentToday=()=> '2026-12-22';render();
  });
  const state=()=>page.evaluate(()=>({db:JSON.stringify(db),saves:window.saves,storage:JSON.stringify(Object.entries(localStorage).sort())}));
  const original=await state();
  const restore=async data=>{
   await page.locator('input[type=file]').setInputFiles({name:'backup-ficticio.json',mimeType:'application/json',buffer:Buffer.from(typeof data==='string'?data:JSON.stringify(data))});
   await page.waitForFunction(()=>!restorePending&&document.querySelector('input[type=file]')?.value==='');
  };
  await restore('{bad json');assert.match(dialogs.at(-1).message,/não restaurado/);assert.deepEqual(await state(),original);
  await restore({invalid:true});assert.match(dialogs.at(-1).message,/não restaurado/);assert.deepEqual(await state(),original);
  const invalid=await page.evaluate(()=>{const d=mkData('Arquivo fictício');d['2026'].p[0].m[11]=-150;d['2026'].g=[['2026-02-30',1,2,-25,'2026-02-30']];d['2026'].fine=[{v:42,paid:true}];return d});
  await restore(invalid);assert.match(dialogs.at(-1).message,/mensalidade negativa/);assert.deepEqual(await state(),original);
  invalid['2026'].p[0].m[11]=0;await restore(invalid);assert.match(dialogs.at(-1).message,/data de jogo inválida/);assert.deepEqual(await state(),original);
  invalid['2026'].g[0][0]='2026-02-28';await restore(invalid);assert.match(dialogs.at(-1).message,/custo de campo negativo/);assert.deepEqual(await state(),original);
  invalid['2026'].g[0][3]=25;await restore(invalid);assert.match(dialogs.at(-1).message,/data de pagamento inválida/);assert.deepEqual(await state(),original);
  invalid['2026'].g[0][4]='2026-02-28';await restore(invalid);assert.match(dialogs.at(-1).message,/sem jogador ou motivo/);assert.deepEqual(await state(),original);
  const valid=await page.evaluate(()=>{const d=mkData('Arquivo fictício válido');d['2026'].p[0].m[11]=50;d['2026'].cashAdjustment=-118.06;d['2026'].g=[['2026-12-15',2,1,null,'2026-12-16']];d['2026'].fine=[{n:'Jogador antigo',reason:'Exemplo',v:10}];delete d._appConfig;return d});
  answer.push(false);await restore(valid);assert.match(dialogs.at(-1).message,/Prévia do backup/);assert.match(dialogs.at(-1).message,/2026: 1 jogador/);assert.deepEqual(await state(),original);
  await restore(valid);
  assert.equal((await state()).saves,1);
  assert.equal(await page.evaluate(()=>db['2026'].cashAdjustment),-118.06);
  assert.equal(await page.evaluate(()=>db['2026'].g[0][3]),null);
  assert.equal(await page.evaluate(()=>db['2026'].g[0][4]),'2026-12-16');
  assert.equal(await page.evaluate(()=>db['2026'].p[0].n),'Arquivo fictício válido');
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('pre-restauracao:')).length),1);
  const backup=await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.includes('pre-restauracao:')))));
  assert.equal(backup['2026'].p[0].n,'Grupo fictício atual');
  const dims=await page.evaluate(()=>({w:innerWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(dims.scroll<=dims.w+1,JSON.stringify(dims));
  assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  console.log('PASS',width,'malformed/semantic rejection without local writes, cancellation, valid legacy-format backup with preserved old copy');
  await ctx.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
