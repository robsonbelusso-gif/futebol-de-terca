// Real Assadores view; synthetic data only, no provider access or external requests.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),{webkit}=require('playwright');
const root=path.resolve(__dirname,'..'),html=process.env.BASE?'base.html':'index.html';
(async()=>{const browser=await webkit.launch();try{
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
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());return confirmAnswer?d.accept():d.dismiss();});
 await page.goto('https://futebol.test/');
 await page.evaluate(()=>{
   const blank=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Lenha/Assador','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true});
   db={'2026':blank(),'2027':blank(),_appConfig:{}};initial=structuredClone(db);
   db['2027'].assadores=[{date:'2027-01-12',blue:'Azul A',red:'Vermelho A',done:false},{date:'2027-02-09',blue:'Azul B',red:'Vermelho B',done:true}];
   account='fake';session={user:{id:'fake',email:'fake@example.invalid'}};cache={revision:1,payload:db,dirty:false};mode='ready';conflicting=false;groupRegistrationPending=false;
   FutebolBilling.subscription={registered:true,exempt:true,is_admin:true};FutebolBilling.admin={alerts:0};
   tab='Resumo';$('year').value='2027';month=0;window.saves=0;save=()=>window.saves++;render();
 });
 if(width<=820)await page.locator('#quickNav').selectOption('Assadores');else await page.locator('#nav [data-section="Assadores"]').click();
 const snapshot=()=>page.evaluate(()=>({db:JSON.stringify(db),saves}));
 const before=await snapshot();
 A.equal(await page.locator('.grill-row').count(),2);
 for(const date of ['12/01/2027','09/02/2027']){
   A.equal(await page.getByRole('button',{name:'Editar dupla de '+date,exact:true}).count(),1,'edit name missing for '+date);
   A.equal(await page.getByRole('button',{name:'Excluir dupla de '+date,exact:true}).count(),1);
   A.equal(await page.getByRole('checkbox',{name:'Já assaram — dupla de '+date,exact:true}).count(),1);
 }
 A.equal(await page.getByRole('checkbox',{name:'Já assaram — dupla de 12/01/2027',exact:true}).isChecked(),false);
 A.equal(await page.getByRole('checkbox',{name:'Já assaram — dupla de 09/02/2027',exact:true}).isChecked(),true);
 const edit=()=>page.getByRole('button',{name:'Editar dupla de 09/02/2027',exact:true});
 await edit().focus();await page.keyboard.press('Enter');
 const heading=()=>page.getByRole('heading',{name:'Editar dupla de 09/02/2027',exact:true});
 A.equal(await heading().count(),1);A.equal(await heading().evaluate(e=>e===document.activeElement),true);
 A.equal(await page.getByRole('form',{name:'Editar dupla de 09/02/2027'}).count(),1);
 A.equal(await page.locator('#grillDate').inputValue(),'2027-02-09');
 await page.locator('#grillDate').fill('2027-02-10');
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 A.match(dialogs.at(-1),/Cancelar a edição/);A.equal(await page.locator('#grillDate').inputValue(),'2027-02-10');
 confirmAnswer=true;await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 A.equal(await page.locator('#grillDate').count(),0);A.equal(await edit().evaluate(e=>e===document.activeElement),true);
 await page.getByRole('button',{name:'+ Dupla',exact:true}).click();
 A.equal(await page.getByRole('heading',{name:'Nova dupla',exact:true}).evaluate(e=>e===document.activeElement),true);
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 A.equal(await page.getByRole('button',{name:'+ Dupla',exact:true}).evaluate(e=>e===document.activeElement),true);
 A.deepEqual(await snapshot(),before);
 A.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 A.deepEqual(errors,[]);A.deepEqual(outbound,[]);
 console.log('PASS',width,'contextual row names, keyboard form focus, cancelled dirty draft, restore focus, no writes/network/overflow');await ctx.close();
}
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
