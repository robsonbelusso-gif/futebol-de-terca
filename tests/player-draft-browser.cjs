// Browser regression with synthetic data only; block every external request.
// CHROMIUM_PATH=/tmp/chromium node tests/player-draft-browser.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 for(const width of [320,390,1280]){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
 const outbound=[];await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.hostname!=='futebol.test'){outbound.push(u.hostname);return r.abort();}
  const f=u.pathname.slice(1)||'index.html',abs=path.join(root,f);
  if(!abs.startsWith(root+path.sep)||!fs.existsSync(abs)||!fs.statSync(abs).isFile())return r.fulfill({status:404,body:''});
  if(f==='futebol-neon.js'){const js=fs.readFileSync(abs,'utf8');return r.fulfill({contentType:'application/javascript',body:js.slice(0,js.lastIndexOf('\nstartApp();'))});}
  return r.fulfill({path:abs});
 });
 const page=await ctx.newPage(),errors=[],dialogs=[],answers=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',async d=>{dialogs.push(d.message());if(answers.shift()===true)return d.accept();return d.dismiss();});
 await page.goto('https://futebol.test/');
 await page.evaluate(()=>{
  const mkYear=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Lenha/Assador','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true});
  db={'2026':mkYear(),'2027':mkYear(),_appConfig:{}};
  db['2026'].p=[{n:'Jogador Modelo A',t:'🔵',a:true,v:50,m:[50,...Array(11).fill(null)]},{n:'Jogador Modelo B',t:'🔴',a:true,v:50,m:Array(12).fill(null)}];
  db['2027'].p=[{n:'Jogador Modelo C',t:'🔵',a:true,v:50,m:Array(12).fill(null)}];
  initial=structuredClone(db);account='fake-owner';session={user:{id:'fake-owner',email:'owner@example.invalid'}};cache={revision:1,payload:db,dirty:false};mode='ready';conflicting=false;groupRegistrationPending=false;
  FutebolBilling.subscription={registered:true,exempt:true,is_admin:true};FutebolBilling.admin={alerts:0,total:0,users:[]};tab='Jogadores';$('year').value='2026';month=11;window.saveHits=0;save=()=>window.saveHits++;render();
 });
 const state=()=>page.evaluate(()=>({db:structuredClone(db),saveHits,year:Y(),tab,storage:localStorage.getItem('futebol-view-preferences-v1')}));
 const before=await state(), name=page.locator('#player-name'),team=page.locator('#player-team'),status=page.locator('#player-status');
 const openA=()=>page.getByRole('button',{name:'Editar Jogador Modelo A',exact:true}).click();
 const nav=async label=>{if(width<=820&&!['Resumo','Jogos','Jogadores','Financeiro'].includes(label))return page.locator('#quickNav').selectOption(label);return page.locator('#nav').getByRole('button',{name:new RegExp(label+'$')}).click()};
 await openA();await name.fill('Nome temporário');
 await nav('Jogadores');assert.equal(await name.count(),1,'draft must remain on current tab');assert.equal(await name.inputValue(),'Nome temporário');assert.equal(dialogs.length,0);
 await nav('Resumo');assert.match(dialogs.at(-1),/descartar.*jogador/i);assert.equal(await name.inputValue(),'Nome temporário');assert.deepEqual(await state(),before);
 await nav('Times');assert.equal(await name.inputValue(),'Nome temporário');assert.deepEqual(await state(),before);
 if(width<=820)assert.equal(await page.locator('#quickNav').inputValue(),'');
 await page.locator('#year').selectOption('2027');assert.match(dialogs.at(-1),/descartar.*jogador/i);assert.equal(await name.inputValue(),'Nome temporário');assert.deepEqual(await state(),before);
 await page.getByRole('button',{name:'+ Jogador',exact:true}).click();assert.equal(await name.inputValue(),'Nome temporário');
 await page.getByRole('button',{name:'Editar Jogador Modelo B',exact:true}).click();assert.equal(await name.inputValue(),'Nome temporário');
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();assert.equal(await name.inputValue(),'Nome temporário');
 answers.push(true);await page.getByRole('button',{name:'Cancelar',exact:true}).click();assert.equal(await name.count(),0);assert.deepEqual(await state(),before);
 await openA();await team.selectOption('🔴');await page.locator('#player-search').fill('Modelo A');assert.equal(await team.inputValue(),'🔴');await page.locator('#player-search').fill('');await nav('Resumo');assert.equal(await team.inputValue(),'🔴');assert.deepEqual(await state(),before);
 answers.push(true);await page.getByRole('button',{name:'Editar Jogador Modelo B',exact:true}).click();assert.equal(await name.inputValue(),'Jogador Modelo B');
 await status.selectOption('inactive');await page.locator('#year').selectOption('2027');assert.equal(await status.inputValue(),'inactive');assert.deepEqual(await state(),before);
 answers.push(true);await page.locator('#year').selectOption('2027');let switched=await state();assert.equal(switched.year,'2027');assert.equal(await name.count(),0);assert.deepEqual(switched.db,before.db);assert.equal(switched.saveHits,0);
 await page.locator('#year').selectOption('2026');await openA();await name.fill('Não salvar');answers.push(true);await nav('Resumo');assert.equal(await name.count(),0);assert.deepEqual((await state()).db,before.db);assert.equal((await state()).saveHits,0);await nav('Jogadores');await openA();
 const count=dialogs.length;await page.getByRole('button',{name:'Editar Jogador Modelo B',exact:true}).click();assert.equal(dialogs.length,count);assert.equal(await name.inputValue(),'Jogador Modelo B');
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();assert.equal(dialogs.length,count);
 await openA();await name.fill('Jogador Modelo A Alterado');await page.getByRole('button',{name:'Salvar jogador',exact:true}).click();
 const saved=await state();assert.equal(saved.saveHits,1);assert.deepEqual(saved.db['2026'].p[0],{...before.db['2026'].p[0],n:'Jogador Modelo A Alterado'});assert.deepEqual(saved.db['2027'],before.db['2027']);assert.deepEqual(saved.db['2026'].p[1],before.db['2026'].p[1]);assert.equal(await name.count(),0);
 await nav('Resumo');assert.equal(dialogs.length,count);assert.equal((await state()).saveHits,1);
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 console.log('PASS',width,'draft preserved on cancelled navigation/year/new form/cancel, explicit discard, unchanged fields, save and no external writes');await ctx.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
