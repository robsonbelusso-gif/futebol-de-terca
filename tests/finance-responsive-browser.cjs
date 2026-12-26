// Optional Chromium matrix: CHROMIUM_PATH=/path/to/chromium node tests/finance-responsive-browser.cjs
// Synthetic records, blocked external requests, no real access or writes.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),out=process.env.ARTIFACTS_DIR||path.join(require('os').tmpdir(),'futebol-responsive-matrix');fs.mkdirSync(out,{recursive:true});
const tabs=['Resumo','Times','Jogadores','Mensalidades','Assadores','Jogos','Multas','Contas a pagar','Financeiro','Configurações','Admin'];
const slug=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\W+/g,'-');
const data=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Lenha/Assador','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true});
const fixture=state=>{const d={'2026':data(),'2027':data()};if(state==='populated'){
 d['2026'].p=[{n:'Ana Exemplo',t:'🔴',a:true,v:75,m:Array(12).fill(null)},{n:'Carlos Exemplo',t:'🔵',a:true,v:50,m:Array(12).fill(null)},{n:'Bruna Exemplo',t:'🔴',a:false,v:50,m:Array(12).fill(null)}];
 d['2026'].p[0].m[10]=75;d['2026'].p[1].m[11]=50;
 d['2026'].g=[['2026-11-01',2,1,100,'2026-11-02'],['2026-12-15',1,1,100,null],['2026-12-29',null,null]];
 d['2026'].assadores=[{date:'2026-12-15',red:'Ana Exemplo',blue:'Carlos Exemplo',done:false}];
 d['2026'].fine=[{n:'Ana Exemplo',reason:'Outro',v:10,paid:true},{n:'Carlos Exemplo',reason:'Atraso',v:20,paid:false}];
 d['2026'].f['Outras Entradas/Saldos'][11]=500;d['2026'].otherIncome={11:[{description:'Empresa Exemplo',value:500}]};
 d['2026'].otherIncomeNonCash={11:[{description:'Material patrocinado',value:150}]};
 d['2026'].f.Extra[11]=24;d['2026'].extras={11:[{description:'Bola',value:24}]};
}return d};
const billing={registered:true,exempt:true,is_admin:true,server_now:'2026-12-22T22:00:00Z'};
const admin={alerts:2,total:3,server_now:'2026-12-22T22:00:00Z',users:[{email:'ficticio1@example.invalid',new_user:true,verified:true,group_name:'Grupo Fictício',created_at:'2026-12-22',trial_ends_at:'2027-01-21',paid_until:null,payment:null},{email:'ficticio2@example.invalid',verified:false,group_name:null,created_at:'2026-12-20',trial_ends_at:null,payment:null},{email:'ficticio3@example.invalid',verified:true,group_name:'Grupo Exemplo',created_at:'2026-11-09',trial_ends_at:'2026-12-09',payment:{id:'fake-id',status:'pending',reported_at:'2026-12-20'}}]};
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});try{
 for(const width of [320,390,768,1280,1920]){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
 let external=[],errors=[];await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.hostname!=='futebol.test'){external.push(u.hostname);return r.abort()}const f=u.pathname.slice(1)||'index.html',abs=path.join(root,f);if(!abs.startsWith(root)||!fs.existsSync(abs)||!fs.statSync(abs).isFile())return r.fulfill({status:404,body:''});
 if(f==='futebol-neon.js'){const js=fs.readFileSync(abs,'utf8');return r.fulfill({contentType:'application/javascript',body:js.slice(0,js.lastIndexOf('\nstartApp();'))})}
 return r.fulfill({path:abs});});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());
 await page.goto('https://futebol.test/');await page.evaluate(()=>render());await page.locator('.auth-card').waitFor();
 await page.screenshot({path:out+'/'+width+'-login.png',fullPage:true});
 const login=await page.locator('#out').innerText();assert.match(login,/demonstração/i);
 assert.equal(await page.locator('a[href*="teste-gratis"]').count(),0);
 // Alternative auth route displays form, but never submits.
 await page.getByText('Entrar com código por e-mail',{exact:true}).click();assert.equal(await page.locator('input[name=otp]').isVisible(),true);
 await page.getByText('Esqueci minha senha',{exact:true}).click();await page.locator('#request-form').waitFor();
 await page.screenshot({path:out+'/'+width+'-senha.png',fullPage:true});assert.equal(await page.locator('input[name=email]').isVisible(),true);
 await page.goto('https://futebol.test/cadastro.html');assert.match(await page.locator('main').innerText(),/Cadastro pausado/);
 await page.goto('https://futebol.test/');await page.evaluate(()=>render());
 for(const state of ['empty','populated']){
 await page.evaluate(({d,base,billing,admin})=>{
   initial=structuredClone(base);db=structuredClone(d);db._appConfig={};
   account='fake-owner-id';session={user:{id:account,email:'owner@example.invalid'}};cache={revision:1,payload:db,dirty:false};mode='ready';FutebolBilling.subscription=billing;FutebolBilling.admin=admin;status('Sincronizado (teste isolado)');
   window.saveHits=0;save=()=>window.saveHits++;tab='Resumo';$('year').value='2026';month=11;render();
 },{d:fixture(state),base:fixture('empty'),billing,admin});
 const rows=[];
 const navigate=async name=>{
 if(width<=820&&!['Resumo','Jogos','Jogadores','Financeiro'].includes(name))await page.locator('#quickNav').selectOption(name);
 else if(name==='Configurações')await page.locator('#headerSettings').click();
 else if(name==='Admin')await page.locator('#nav button').filter({hasText:'Admin'}).click();
 else await page.locator('#nav').getByRole('button',{name:new RegExp(name+'$')}).click();
 };
 for(const name of tabs){
 await navigate(name);
 if(width<=820){
  assert.deepEqual(await page.locator('#nav>button:visible').evaluateAll(es=>es.map(e=>e.dataset.section)),['Resumo','Jogadores','Jogos','Financeiro']);
  assert.equal(await page.locator('#quickNav').inputValue(),['Resumo','Jogos','Jogadores','Financeiro'].includes(name)?'':name);
  if(!['Resumo','Jogos','Jogadores','Financeiro'].includes(name))assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('.page-heading h1')),true);
  assert.ok(await page.locator('#nav').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  assert.deepEqual(await page.locator('#nav').locator('button:visible,select:visible').evaluateAll(es=>es.filter(e=>e.getBoundingClientRect().height<44||e.getBoundingClientRect().width<44).map(e=>e.textContent)),[]);
 }else assert.equal(await page.locator('#quickNav').isVisible(),false);
 assert.equal(await page.locator('.page-heading h1').innerText(),name);
 const metrics=await page.evaluate(()=>{
 const visible=e=>!!(e.getBoundingClientRect().width&&e.getBoundingClientRect().height)&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
 const rect=e=>e.getBoundingClientRect();
 return {width:innerWidth,body:document.documentElement.scrollWidth,out:document.querySelector('#out').scrollWidth,
   horizontalCards:[...document.querySelectorAll('#out .card')].filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>({cls:x.className,firstText:x.innerText.split('\n').slice(0,2).join(' '),client:x.clientWidth,scroll:x.scrollWidth})),
   smallTargets:[...document.querySelectorAll('#out button,#out select')].filter(visible).map(x=>({label:x.textContent.trim()||x.getAttribute('aria-label'),w:Math.round(rect(x).width),h:Math.round(rect(x).height)})).filter(x=>x.h<44||x.w<44),
   quickNav:!document.querySelector('#quickNavLabel').hidden,navOverflow:document.querySelector('#nav').scrollWidth>document.querySelector('#nav').clientWidth,
   h:document.querySelector('#out').scrollHeight,visibleText:document.querySelector('#out').innerText,
   selects:[...document.querySelectorAll('#out select')].filter(visible).map(e=>({id:e.id,name:e.getAttribute('aria-label'),selected:e.selectedOptions[0]?.textContent})),
   buttons:[...document.querySelectorAll('#out button')].filter(visible).map(x=>x.textContent.trim())}
 });
 rows.push({tab:name,...metrics});assert.ok(metrics.body<=width+1);if(name==='Admin'){assert.equal(metrics.horizontalCards.length,0);await page.locator('.billing-admin details').last().locator('summary').click();assert.equal(await page.getByRole('button',{name:'Liberar acesso'}).isVisible(),true);assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#out .card')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className)),[]);}
 await page.locator('#out').screenshot({path:out+'/'+width+'-'+state+'-'+slug(name)+'.png'});
 if(name==='Financeiro'){assert.equal(metrics.horizontalCards.length,0);assert.ok(metrics.body<=width+1);const y=await page.locator('#financeMonthAnnual').boundingBox(), m=await page.locator('#financeMonthCurrent').boundingBox();assert.equal(y.y,m.y);await page.getByRole('button',{name:'Ano todo',exact:true}).click();await page.locator('#annual-statement').waitFor();assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#out .card')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className)),[]);assert.equal(await page.locator('#annual-statement tbody tr').count(),12);await page.locator('#out').screenshot({path:out+'/'+width+'-'+state+'-financeiro-anual.png'});await page.locator('#financeMonth').selectOption('11')}
 if(name==='Mensalidades'){await page.locator('#monthlyMonth').selectOption('-1');await page.locator('#out').screenshot({path:out+'/'+width+'-'+state+'-mensalidades-anual.png'});await page.locator('#monthlyMonth').selectOption('11')}
 }
 assert.equal(await page.evaluate(()=>window.saveHits),0);
 await page.screenshot({path:out+'/'+width+'-'+state+'-mobile-menu.png'});
 // Restricted account: no Admin button, select option or alert.
 await page.evaluate(()=>{FutebolBilling.subscription={...FutebolBilling.subscription,is_admin:false};tab='Resumo';render()});
 assert.equal(await page.locator('#nav [data-section="Admin"],#quickNav option[value="Admin"],#mobileBillingAlert').count(),0);
 if(width<=820){await page.locator('#quickNav').focus();await page.locator('#quickNav').selectOption('Multas');assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('.page-heading h1')),true);assert.equal(await page.evaluate(()=>document.activeElement.id==='quickNav'),false);await page.locator('#nav [data-section="Financeiro"]').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('.page-heading h1').innerText(),'Financeiro');assert.equal(await page.evaluate(()=>document.activeElement.dataset.section),'Financeiro');}
 await page.evaluate(()=>{FutebolBilling.subscription={...FutebolBilling.subscription,is_admin:true};tab='Resumo';render()});
 assert.equal(await page.evaluate(()=>window.saveHits),0);
 fs.writeFileSync(out+'/'+width+'-'+state+'.json',JSON.stringify(rows,null,2));
 console.log(width,state,'11 tabs OK; no writes; issues',rows.filter(x=>x.body>x.width+1||x.horizontalCards.length).map(x=>[x.tab,x.body,x.horizontalCards]));
 }
 console.log('errors',errors,'blocked external',external);assert.equal(errors.length,0);await ctx.close();
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
