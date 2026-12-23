// Synthetic status filter + entry-point smoke: never accesses production.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
const browser=process.env.WEBKIT?await webkit.launch():await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
try{for(const width of [320,390,1280]){
 const ctx=await browser.newContext({viewport:{width,height:850},hasTouch:width<600,serviceWorkers:'block'});
 const errors=[],outbound=[],dialogs=[];
 await ctx.route('**/*',r=>{
   const q=r.request(),u=new URL(q.url());if(u.origin!=='https://futebol.test'||q.method()!=='GET'){outbound.push(q.method());return r.abort();}
   const f=path.resolve(root,u.pathname.slice(1)||'index.html');if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
   if(path.basename(f)==='futebol-neon.js'){const h=fs.readFileSync(f,'utf8');return r.fulfill({contentType:'application/javascript',body:h.slice(0,h.lastIndexOf('\nstartApp();'))});}
   return r.fulfill({path:f});
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss();});
 await page.goto('https://futebol.test/');
 await page.evaluate(()=>{
   const blank=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Lenha/Assador','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true});
   db={'2026':blank(),'2027':blank(),_appConfig:{}};initial=structuredClone(db);
   db['2026'].g=[['2026-10-01',2,1,100,'2026-10-02'],['2026-11-02',1,1,125,null],['2026-12-30',null,null,100,null],['2026-12-12',3,1,75,null]];
   account='fake';session={user:{id:'fake',email:'fake@example.invalid'}};cache={revision:1,payload:db,dirty:false};mode='ready';conflicting=false;groupRegistrationPending=false;FutebolBilling.subscription={registered:true,exempt:true,is_admin:true};FutebolBilling.admin={alerts:0};
   tab='Resumo';$('year').value='2026';month=11;window.saves=0;save=()=>window.saves++;render();
 });
 if(width<600)await page.locator('#quickNav').selectOption('Contas a pagar');else await page.locator('#nav [data-section="Contas a pagar"]').click();
 const before=await page.evaluate(()=>({db:JSON.stringify(db),saves,pending:pending(D()),balance:totals(D())[4]}));
 A.equal(before.pending,200);A.equal(before.balance,-100);
 const rows=()=>page.locator('.payables-table tbody tr');
 A.equal(await rows().count(),3);A.match(await rows().first().innerText(),/02\/11\/2026/);A.match(await rows().last().innerText(),/01\/10\/2026/);
 A.equal(await page.locator('#payables-filter-all').innerText(),'Todos (3)');
 const filter=id=>page.locator('#payables-filter-'+id);
 await filter('paid').click();A.equal(await filter('paid').getAttribute('aria-pressed'),'true');A.equal(await rows().count(),1);A.match(await rows().first().innerText(),/02\/10\/2026/);
 A.equal(await rows().first().getByRole('button',{name:'Estornar',exact:true}).getAttribute('onclick'),'payField(0)');
 await rows().first().getByRole('button',{name:'Estornar',exact:true}).click();A.match(dialogs.at(-1),/Estornar/);
 await filter('pending').click();A.equal(await rows().count(),2);
 A.equal(await rows().first().getByRole('button',{name:'Confirmar pagamento',exact:true}).getAttribute('onclick'),'payField(1)');
 A.equal(await rows().last().getByRole('button',{name:'Confirmar pagamento',exact:true}).getAttribute('onclick'),'payField(3)');
 await rows().last().getByRole('button',{name:'Confirmar pagamento',exact:true}).click();A.match(dialogs.at(-1),/Data real do pagamento/);
 await filter('all').click();A.equal(await rows().count(),3);
 // Keyboard activation redraws the list and must preserve a visible focus indicator.
 await filter('pending').focus();await page.keyboard.press('Enter');
 A.equal(await filter('pending').getAttribute('aria-pressed'),'true');
 A.equal(await filter('pending').evaluate(e=>e===document.activeElement&&e.matches(':focus-visible')),true);
 A.equal(await filter('pending').evaluate(e=>getComputedStyle(e).outlineColor),'rgb(22, 62, 101)');
 await filter('all').click();A.equal(await rows().count(),3);
 A.deepEqual(await page.evaluate(()=>({db:JSON.stringify(db),saves,pending:pending(D()),balance:totals(D())[4]})),before);
 await page.evaluate(()=>{$('year').value='2027';render()});A.match(await page.locator('#out').innerText(),/Nenhum jogo com placar/);
 A.equal(await rows().count(),0);A.equal(await filter('all').innerText(),'Todos (0)');
 A.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 A.deepEqual(errors,[]);A.deepEqual(outbound,[]);await ctx.close();
 console.log('PASS',width,'pending first, counts, paid filter, source indices, cancel/no writes, empty year, no overflow/network');
}}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
