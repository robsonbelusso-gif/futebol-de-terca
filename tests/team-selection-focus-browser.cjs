// Native Times view, synthetic fixtures, provider bootstrap disabled; no external requests.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),{webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{const browser=await webkit.launch();try{
for(const width of [320,390,1280]){
 const ctx=await browser.newContext({viewport:{width,height:850},hasTouch:width<600,serviceWorkers:'block'});
 const errors=[],outbound=[],dialogs=[];
 await ctx.route('**/*',r=>{
   const q=r.request(),u=new URL(q.url());
   if(u.origin!=='https://futebol.test'||q.method()!=='GET'){outbound.push(q.method());return r.abort();}
   const f=path.resolve(root,u.pathname==='/'?'index.html':u.pathname.slice(1));
   if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
   if(path.basename(f)==='futebol-neon.js'){const h=fs.readFileSync(f,'utf8');return r.fulfill({contentType:'application/javascript',body:h.slice(0,h.lastIndexOf('\nstartApp();'))});}
   if(process.env.BASE&&path.basename(f)==='futebol-times.js')return r.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(root,'base-times.js'),'utf8')});
   return r.fulfill(u.pathname==='/'?{contentType:'text/html',body:fs.readFileSync(f,'utf8')}:{path:f});
 });
 const page=await ctx.newPage();
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());return d.dismiss();});
 await page.goto('https://futebol.test/');
 await page.evaluate(()=>{
   const blank=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Lenha/Assador','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true});
   db={'2026':blank(),'2027':blank(),_appConfig:{}};initial=structuredClone(db);
   db['2027'].p=[{n:'Alfa',t:'🔴',a:true,v:50,m:Array(12).fill(null)},{n:'Beta',t:'🔴',a:true,v:50,m:Array(12).fill(null)},{n:'Gama',t:'🔵',a:true,v:50,m:Array(12).fill(null)}];
   account='fake';session={user:{id:'fake',email:'fake@example.invalid'}};cache={revision:1,payload:db,dirty:false};mode='ready';conflicting=false;groupRegistrationPending=false;
   FutebolBilling.subscription={registered:true,exempt:true,is_admin:true};FutebolBilling.admin={alerts:0};
   tab='Resumo';$('year').value='2027';month=0;window.saves=0;save=()=>window.saves++;render();
 });
 if(width<=820)await page.locator('#quickNav').selectOption('Times');else await page.locator('#nav [data-section="Times"]').click();
 const snapshot=()=>page.evaluate(()=>({db:JSON.stringify(db),saves}));
 const before=await snapshot();
 const slot=()=>page.getByRole('button',{name:'Goleiro: Vaga',exact:true});
 const heading=()=>page.getByRole('heading',{name:'Goleiro',exact:true});
 await slot().focus();await page.keyboard.press('Enter');
 A.equal(await heading().count(),1);
 A.equal(await heading().evaluate(e=>e===document.activeElement),true,'position picker focus was lost');
 A.equal(await slot().getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 A.equal(await heading().count(),0);A.equal(await slot().evaluate(e=>e===document.activeElement),true);
 A.equal(await slot().getAttribute('aria-pressed'),'false');
 const bench=()=>page.getByRole('button',{name:'Alfa',exact:true});
 await bench().focus();await page.keyboard.press('Enter');
 const pitch=()=>page.getByRole('group',{name:'Campo de Vermelho',exact:true});
 A.equal(await pitch().evaluate(e=>e===document.activeElement),true);A.equal(await bench().getAttribute('aria-pressed'),'true');
 await page.keyboard.press('Tab');A.equal(await slot().evaluate(e=>e===document.activeElement),true);
 await page.getByRole('button',{name:'Cancelar seleção',exact:true}).click();
 A.equal(await bench().evaluate(e=>e===document.activeElement),true);A.equal(await bench().getAttribute('aria-pressed'),'false');
 const blue=()=>page.getByRole('button',{name:'🔵 Azul',exact:true});
 const red=()=>page.getByRole('button',{name:'🔴 Vermelho',exact:true});
 await blue().focus();await page.keyboard.press('Enter');
 A.equal(await blue().evaluate(e=>e===document.activeElement),true);A.equal(await blue().getAttribute('aria-pressed'),'true');
 A.equal(await page.getByRole('group',{name:'Campo de Azul',exact:true}).count(),1);
 await red().focus();await page.keyboard.press('Enter');
 A.equal(await red().evaluate(e=>e===document.activeElement),true);A.equal(await red().getAttribute('aria-pressed'),'true');
 A.equal(await page.getByRole('group',{name:'Escolher time',exact:true}).count(),1);
 A.deepEqual(await snapshot(),before);
 A.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 A.deepEqual(errors,[]);A.deepEqual(outbound,[]);A.deepEqual(dialogs,[]);
 console.log('PASS',width,'keyboard selection, accessible pressed state/groups, cancel origin/team focus, zero writes/network/overflow');await ctx.close();
}
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
