// Native Jogos view, synthetic data only; no external requests or writable provider.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..'), html=process.env.BASE?'base.html':'index.html';
(async()=>{const browser=process.env.WEBKIT?await webkit.launch():await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});try{
for(const width of [320,390,1280]){
 const ctx=await browser.newContext({viewport:{width,height:850},hasTouch:width<600,serviceWorkers:'block'});
 const errors=[],outbound=[],dialogs=[];let confirmAnswer=false;
 await ctx.route('**/*',r=>{
   const q=r.request(),u=new URL(q.url());
   if(u.origin!=='https://futebol.test'||q.method()!=='GET'){outbound.push(q.method());return r.abort();}
   const f=path.resolve(root,u.pathname==='/'?html:u.pathname.slice(1));
   if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
   if(path.basename(f)==='futebol-neon.js'){const h=fs.readFileSync(f,'utf8');return r.fulfill({contentType:'application/javascript',body:h.slice(0,h.lastIndexOf('\nstartApp();'))});}
   return r.fulfill(u.pathname==='/'?{contentType:'text/html',body:fs.readFileSync(f,'utf8')}:{path:f});
 });
 const page=await ctx.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',async d=>{dialogs.push(d.message());return confirmAnswer?d.accept():d.dismiss();});
 await page.goto('https://futebol.test/');
 await page.evaluate(()=>{
   const blank=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Lenha/Assador','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true});
   db={'2026':blank(),'2027':blank(),_appConfig:{}};initial=structuredClone(db);
   db['2027'].g=[['2027-01-01',null,null,100,null],['2027-01-08',0,0,100,'2027-01-10'],['2027-02-05',null,null,100,null],['2027-01-15',3,2,100,null]];
   db['2026'].g=[['2026-12-01',null,null,100,null]];
   account='fake';session={user:{id:'fake',email:'fake@example.invalid'}};cache={revision:1,payload:db,dirty:false};mode='ready';conflicting=false;groupRegistrationPending=false;
   FutebolBilling.subscription={registered:true,exempt:true,is_admin:true};FutebolBilling.admin={alerts:0};
   tab='Resumo';$('year').value='2027';gamesMonth=-1;month=11;window.saves=0;save=()=>window.saves++;render();
 });
 await page.locator('#nav [data-section="Jogos"]').click();
 const rows=()=>page.locator('.games-table tbody tr'), filter=()=>page.locator('#gamesScoreFilter'), month=()=>page.locator('#gamesMonth');
 const snapshot=()=>page.evaluate(()=>({db:JSON.stringify(db),saves,pending:pending(D()),balance:totals(D())[4]}));
 const before=await snapshot();
 A.equal(await rows().count(),4);
 A.equal(await filter().locator('option[value="played"]').count(),1,'Com placar option missing');
 await filter().selectOption('played');
 A.equal(await rows().count(),2);
 A.match(await rows().first().innerText(),/08\/01\/2027/);
 A.match(await rows().last().innerText(),/15\/01\/2027/);
 A.match(await page.locator('#gamesResults').innerText(),/2 jogos com placar de 4/);
 A.match(await rows().first().getByRole('button',{name:'Editar / Placar'}).getAttribute('onclick'),/gameForm\(1,this\)/);
 A.match(await rows().last().getByRole('button',{name:'Editar / Placar'}).getAttribute('onclick'),/gameForm\(3,this\)/);
 A.equal(await filter().evaluate(e=>e===document.activeElement),true);
 // A dirty score must not be discarded just because the new filter is selected.
 await rows().last().getByRole('button',{name:'Editar / Placar'}).click();
 await page.locator('#gr').fill('7');await filter().selectOption('missing');
 A.match(dialogs.at(-1),/Mudar o filtro/);A.equal(await filter().inputValue(),'played');A.equal(await page.locator('#gr').inputValue(),'7');
 confirmAnswer=true;await filter().selectOption('missing');
 A.equal(await rows().count(),2);A.match(await rows().first().innerText(),/01\/01\/2027/);
 A.equal(await page.locator('#gr').count(),0);A.match(await page.locator('#gamesResults').innerText(),/2 jogos sem placar de 4/);
 await filter().selectOption('played');await month().selectOption('1');
 A.equal(await rows().count(),0);A.match(await page.locator('#out').innerText(),/Nenhum jogo deste período tem placar registrado/);
 await month().selectOption('0');A.equal(await rows().count(),2);A.match(await page.locator('#gamesResults').innerText(),/2 jogos com placar de 3/);
 await page.getByRole('button',{name:'Limpar filtros'}).click();A.equal(await rows().count(),4);A.equal(await filter().inputValue(),'all');A.equal(await month().inputValue(),'-1');
 A.deepEqual(await snapshot(),before);
 await filter().selectOption('played');await page.locator('#year').selectOption('2026');
 A.equal(await rows().count(),0);A.match(await page.locator('#out').innerText(),/Nenhum jogo deste período tem placar registrado/);
 await page.locator('#year').selectOption('2027');
 A.equal(await rows().count(),2);A.deepEqual(await snapshot(),before);
 A.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 A.deepEqual(errors,[]);A.deepEqual(outbound,[]);
 console.log('PASS',width,'native Jogos filters, 0×0, source indices, draft cancellation/discard, months and exercises, no writes/network/overflow');await ctx.close();
}
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
