// Optional real Chromium regression: CHROMIUM_PATH=/path/to/chromium node tests/game-integrity-browser.cjs
// The origin and data are synthetic; every external request is blocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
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
 const page=await ctx.newPage(),errors=[],dialogs=[],prompts=[],confirmAnswers=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',async d=>{
  dialogs.push({type:d.type(),message:d.message(),default:d.defaultValue()});
  if(d.type()==='prompt'){const v=prompts.shift();return v===null?d.dismiss():d.accept(v??d.defaultValue());}
  if(d.type()==='confirm'&&confirmAnswers.shift()===false)return d.dismiss();
  return d.accept();
 });
 await page.goto('https://futebol.test/');
 await page.evaluate(()=>{
  const mkYear=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Lenha/Assador','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true});
  db={'2026':mkYear(),'2027':mkYear(),_appConfig:{}};initial=structuredClone(db);
  account='fake-owner';session={user:{id:'fake-owner',email:'owner@example.invalid'}};
  cache={revision:1,payload:db,dirty:false};mode='ready';conflicting=false;groupRegistrationPending=false;
  FutebolBilling.subscription={registered:true,exempt:true,is_admin:true};FutebolBilling.admin={alerts:0,total:0,users:[]};
  tab='Jogos';$('year').value='2026';month=11;gamesMonth=-1;window.saveHits=0;save=()=>window.saveHits++;
  fieldPaymentToday=()=> '2026-12-22';render();
 });
 const nav=async name=>{if(width<=820&&!['Resumo','Jogos','Jogadores','Financeiro'].includes(name))return page.locator('#quickNav').selectOption(name);return page.locator('#nav').getByRole('button',{name:new RegExp(name+'$')}).click()};
 const newGame=async (date,red,blue)=>{
  await page.getByRole('button',{name:'+ Jogo',exact:true}).click();
  await page.locator('#gd').fill(date);await page.locator('#gr').fill(red);await page.locator('#gb').fill(blue);
  await page.getByRole('button',{name:'Salvar jogo'}).click();
 };
 const state=()=>page.evaluate(()=>({games:structuredClone(D().g),paid:fieldCost(D(),11),pending:pending(D()),balance:totals(D())[4],saves:saveHits}));
 if(width<=820){
  await page.getByRole('button',{name:'+ Jogo',exact:true}).click();await page.locator('#gd').fill('2026-12-10');await page.locator('#gr').fill('2');
  confirmAnswers.push(false);await nav('Contas a pagar');
  assert.equal(await page.locator('.page-heading h1').innerText(),'Jogos');assert.equal(await page.locator('#gr').inputValue(),'2');assert.equal(await page.locator('#quickNav').inputValue(),'');
  confirmAnswers.push(true);await nav('Contas a pagar');assert.equal(await page.locator('.page-heading h1').innerText(),'Contas a pagar');assert.equal((await state()).saves,0);await nav('Jogos');
 }
 await newGame('2026-12-15','2','1');
 assert.equal((await state()).pending,100);
 const initial=await state();
 await newGame('2026-12-15','2','1');assert.match(dialogs.at(-1).message,/Já existe um jogo/);assert.deepEqual(await state(),initial);
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 await newGame('2026-12-15','3','1');assert.equal((await state()).pending,200);
 await nav('Contas a pagar');
 const clickPay=async()=>page.getByRole('button',{name:'Confirmar pagamento',exact:true}).first().click();
 prompts.push(null);await clickPay();assert.equal(dialogs.at(-1).default,'2026-12-22');assert.equal((await state()).pending,200);
 prompts.push('2026-02-30');await clickPay();assert.match(dialogs.at(-1).message,/data válida/);assert.equal((await state()).pending,200);
 prompts.push('2027-01-02');await clickPay();assert.match(dialogs.at(-1).message,/data válida/);assert.equal((await state()).pending,200);
 prompts.push('2026-12-23');await clickPay();assert.match(dialogs.at(-1).message,/data futura/);assert.equal((await state()).pending,200);
 prompts.push('2026-12-14');confirmAnswers.push(false);await clickPay();assert.match(dialogs.at(-1).message,/anterior/);assert.equal((await state()).pending,200);
 prompts.push('2026-12-22');await clickPay();let paid=await state();assert.equal(paid.paid,100);assert.equal(paid.pending,100);assert.equal(paid.balance,-100);assert.equal(paid.games[0][4],'2026-12-22');
 await nav('Jogos');await page.getByRole('button',{name:'Editar / Placar'}).first().click();
 assert.match(await page.locator('#gameForm').innerText(),/Campo já pago/);
 await page.locator('#gr').fill('');await page.locator('#gb').fill('');await page.getByRole('button',{name:'Salvar jogo'}).click();
 assert.match(dialogs.at(-1).message,/campo pago/);assert.deepEqual(await state(),paid);await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 await page.locator('.game-more summary').first().click();await page.getByRole('button',{name:'Excluir jogo de 15/12/2026'}).first().click();
 assert.match(dialogs.at(-1).message,/não pode ser excluído/);assert.deepEqual(await state(),paid);
 await page.getByRole('button',{name:'Editar / Placar'}).first().click();await page.locator('#gr').fill('4');await page.getByRole('button',{name:'Salvar jogo'}).click();
 let edited=await state();assert.deepEqual(edited.games[0],['2026-12-15',4,1,100,'2026-12-22']);assert.equal(edited.balance,-100);assert.equal(edited.pending,100);
 await nav('Contas a pagar');await page.getByRole('button',{name:'Estornar',exact:true}).click();assert.equal((await state()).paid,0);assert.equal((await state()).pending,200);
 await nav('Jogos');await page.getByRole('button',{name:'Editar / Placar'}).first().click();await page.locator('#gr').fill('');await page.locator('#gb').fill('');await page.getByRole('button',{name:'Salvar jogo'}).click();assert.equal((await state()).pending,100);
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 const dimensions=await page.evaluate(()=>({w:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(dimensions.scroll<=dimensions.w+1,JSON.stringify(dimensions));
 console.log('PASS',width,'paid protection, duplicate, date validation, edit and explicit reversal');await ctx.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
