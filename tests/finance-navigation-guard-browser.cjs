// Optional real Chromium regression: CHROMIUM_PATH=/path/to/chromium node tests/game-integrity-browser.cjs
// The origin and data are synthetic; every external request is blocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 for(const width of [320,390,768,1280,1920]){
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
  tab='Resumo';$('year').value='2026';month=10;gamesMonth=-1;window.saveHits=0;save=()=>window.saveHits++;
  fieldPaymentToday=()=> '2026-12-22';render();
 });
 const nav=async name=>{if(width<=820&&!['Resumo','Jogos','Jogadores','Financeiro'].includes(name))return page.locator('#quickNav').selectOption(name);return page.locator('#nav').getByRole('button',{name:new RegExp(name+'$')}).click()};
 const state=()=>page.evaluate(()=>({data:JSON.stringify(db),tab,year:Y(),month,saves:saveHits,balance:totals(D())[4]}));
 const before=await state();await page.getByRole('button',{name:'Ir para Jogadores'}).click();
 assert.equal(await page.locator('.page-heading h1').innerText(),'Jogadores');await nav('Times');assert.match(await page.locator('#out').innerText(),/Nenhum jogador ativo neste time/);
 await page.getByRole('button',{name:'Ir para Jogadores'}).click();assert.equal(await page.locator('.page-heading h1').innerText(),'Jogadores');assert.equal((await state()).data,before.data);
 await nav('Contas a pagar');assert.match(await page.locator('#out').innerText(),/somente horários de campo/);
 await nav('Financeiro');const receipt=page.locator('.finance-category-table tr').filter({hasText:'Receita do Mês'});
 assert.match(await receipt.innerText(),/Informativa · não altera o saldo do caixa/);
 prompts.push('125,00');await receipt.getByRole('button',{name:'Editar'}).click();
 assert.match(dialogs.at(-1).message,/informativa.*não altera o saldo do caixa/);
 const edited=await state();assert.equal(await page.evaluate(()=>D().f['Receita do Mês'][10]),125);assert.equal(edited.balance,before.balance);assert.equal(edited.saves,1);
 await page.getByRole('button',{name:'Ano todo',exact:true}).click();assert.match(await receipt.innerText(),/125,00/);assert.match(await receipt.innerText(),/não altera o saldo/);
 await page.locator('#financeMonth').selectOption('10');
 await page.locator('#income-add').click();await page.locator('#income-description').fill('Patrocínio fictício');await page.locator('#income-value').fill('50,25');await page.locator('#income-cash').selectOption('no');
 const draftBefore=await state();
 const checkHeld=async()=>{assert.deepEqual(await state(),draftBefore);assert.equal(await page.locator('#income-description').inputValue(),'Patrocínio fictício');assert.equal(await page.locator('#income-value').inputValue(),'50,25');assert.equal(await page.locator('#income-cash').inputValue(),'no');assert.equal(await page.locator('#financeMonth').inputValue(),'10');assert.equal(await page.locator('#year').inputValue(),'2026');};
 const decline=async action=>{confirmAnswers.push(false);await action();assert.match(dialogs.at(-1).message,/formulário financeiro ainda não salvo/);await checkHeld();};
 await decline(()=>nav('Resumo'));await decline(()=>nav('Contas a pagar'));await decline(()=>page.locator('#financeMonth').selectOption('9'));await decline(()=>page.locator('#financeMonthNext').click());await decline(()=>page.locator('#financeMonthPrev').click());await decline(()=>page.locator('#financeMonthAnnual').click());await decline(()=>page.locator('#financeMonthCurrent').click());await decline(()=>page.locator('#year').selectOption('2027'));await decline(()=>page.getByRole('button',{name:'Encerramento do caixa',exact:true}).click());
 await page.getByRole('button',{name:'Salvar entrada'}).click();assert.equal(await page.evaluate(()=>D().otherIncomeNonCash[10][0].value),50.25);assert.equal((await state()).balance,edited.balance);assert.equal((await state()).saves,2);
 await page.locator('#extra-add').click();await page.locator('#extra-description').fill('Bola fictícia');await page.locator('#extra-value').fill('37,10');const extraBefore=await state();
 confirmAnswers.push(false);await page.locator('#financeMonth').selectOption('11');assert.deepEqual(await state(),extraBefore);assert.equal(await page.locator('#extra-value').inputValue(),'37,10');
 confirmAnswers.push(true);await nav('Resumo');assert.equal((await state()).data,extraBefore.data);assert.equal((await state()).saves,extraBefore.saves);await nav('Financeiro');assert.equal(await page.locator('#extra-description').count(),0);
 await page.locator('#cash-adjustment-add').click();await page.locator('#cash-adjustment-value').fill('7,50');await page.locator('#cash-adjustment-reason').fill('Conciliação fictícia');const cashBefore=await state();
 confirmAnswers.push(false);await page.locator('#year').selectOption('2027');assert.deepEqual(await state(),cashBefore);assert.equal(await page.locator('#cash-adjustment-value').inputValue(),'7,50');
 await page.getByRole('button',{name:'Conferir e salvar ajuste'}).click();assert.equal((await state()).saves,3);assert.equal((await state()).balance,7.5);
 await page.locator('#year').selectOption('2027');await page.locator('#income-add').click();await page.locator('#income-description').fill('Rascunho próximo exercício');const closingBefore=await state();confirmAnswers.push(false);await page.getByRole('button',{name:'Revisar fechamento de 2026'}).click();assert.deepEqual(await state(),closingBefore);assert.equal(await page.locator('#income-description').inputValue(),'Rascunho próximo exercício');
 confirmAnswers.push(true);await page.getByRole('button',{name:'Revisar fechamento de 2026'}).click();assert.equal((await state()).year,'2026');assert.equal((await state()).month,-1);assert.equal((await state()).data,closingBefore.data);
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);console.log('PASS',width,'receita informativa, first actions, 3 forms, all navigation, save and decline');await ctx.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
