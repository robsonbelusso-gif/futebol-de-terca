// Read-only visual/clipboard smoke; every service request is blocked.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const b=process.env.WEBKIT?await webkit.launch():await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const width of [320,390,1280]){
  const c=await b.newContext({viewport:{width,height:850},hasTouch:width<600,serviceWorkers:'block'}),out=[],errors=[];
  await c.route('**/*',r=>{
   const q=r.request(),u=new URL(q.url());if(u.origin!=='https://futebol.test'||q.method()!=='GET'){out.push(q.method());return r.abort();}
   const f=path.resolve(root,u.pathname.slice(1)||'index.html');if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
   if(path.basename(f)==='futebol-neon.js'){const h=fs.readFileSync(f,'utf8');return r.fulfill({contentType:'application/javascript',body:h.slice(0,h.lastIndexOf('\nstartApp();'))});}
   return r.fulfill({path:f});
  });
  const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto('https://futebol.test/');
  await p.evaluate(()=>{
   const blank=()=>({p:[],g:[],fine:[],s:{},assadores:[],f:Object.fromEntries(['Extra','Churrasco','Receita do Mês','Horário (Campo)','Outras Entradas/Saldos'].map(k=>[k,Array(12).fill(null)])),cashAdjustment:0,cashV2:true,cash139Correction:true,calendarSeeded:true});
   db={'2026':blank(),'2027':blank(),_appConfig:{}};initial=structuredClone(db);
   const d=db['2027'];d.openingBalance={fromYear:'2026',amountCents:2000,confirmedAt:'2027-01-01'};
   d.p=[{n:'Jogador Exemplo PII',a:true,t:'🔵',v:50,m:[50,...Array(11).fill(null)]}];
   d.g=[['2027-01-05',1,1,100,'2027-02-10'],['2027-01-12',2,1,100,null]];
   d.fine=[{n:'Pessoa Exemplo PII',v:10,paid:true},{n:'Outra Pessoa PII',v:20,paid:false}];
   d.f['Outras Entradas/Saldos'][0]=40;d.f['Receita do Mês'][0]=999;d.f.Extra[0]=30;
   d.otherIncome={0:[{description:'Patrocinador Exemplo PII',value:39}]};
   d.otherIncomeNonCash={0:[{description:'Doador Exemplo PII',value:70}]};
   d.cashAdjustment=-115; d.cashAdjustmentHistory={baseCents:0,entries:[{reason:'Motivo Exemplo PII',valueCents:-11500,createdAt:'2027-01-01T12:00:00Z'}]};
   account='fake-owner';session={user:{id:'fake-owner',email:'owner@example.invalid'}};
   cache={revision:1,payload:db,dirty:false};mode='ready';conflicting=false;groupRegistrationPending=false;
   FutebolBilling.subscription={registered:true,exempt:true,is_admin:true};save=()=>window.qaSaves++;
   $('year').value='2027';month=-1;tab='Resumo';window.qaSaves=0;
   window.qaCopies=[];window.qaDecision=true;
   Object.defineProperty(navigator,'clipboard',{value:{async writeText(text){if(!window.qaDecision)throw Error('denied');qaCopies.push(text);}}});
   render();
  });
  await p.locator('#nav [data-section="Financeiro"]').click();
  const statement=p.locator('#annual-statement'), panel=p.locator('.statement-share'), summary=panel.locator('summary');
  A.equal(await panel.evaluate(el=>el.open),false);A.ok((await summary.boundingBox()).height>=44);
  if(width<600)await summary.tap();else await summary.press('Enter');
  A.equal(await panel.evaluate(el=>el.open),true);
  const box=panel.getByLabel('Texto do resumo'), captured=await box.inputValue();
  const before=await p.evaluate(()=>[JSON.stringify(db),qaSaves,totals(D())[4]]);
  for(const [label,n] of [['Saldo inicial transportado',20],['Entradas em dinheiro',100],['Despesas pagas',-130],['Ajustes de conciliação',-115],['Saldo atual do exercício',-125],['Horários pendentes',100],['Saldo após quitar os horários',-225],['Multas ainda a receber',20],['Patrocínios e benefícios sem caixa',70]]){
   const expected=await p.evaluate(n=>money(n),n);
   A.ok(captured.includes(label+': '+expected),label+': '+expected+' em '+captured);
  }
  A.match(captured,/Há referências ou detalhes a conferir/);
  A.doesNotMatch(captured,/Exemplo|PII|999,00|owner@example|https?:/);
  const copy=panel.getByRole('button',{name:'Copiar resumo anual'});
  if(width<600)await copy.tap();else await copy.press('Enter');
  await panel.getByRole('status').getByText('Resumo copiado. Nenhuma mensagem foi enviada.').waitFor();
  A.deepEqual(await p.evaluate(()=>qaCopies),[captured]);
  await p.evaluate(()=>qaDecision=false);await copy.click();
  await panel.getByRole('status').getByText(/Não foi possível copiar/).waitFor();
  A.equal(await box.evaluate(x=>document.activeElement===x&&x.selectionStart===0&&x.selectionEnd===x.value.length),true);
  A.deepEqual(await p.evaluate(()=>[JSON.stringify(db),qaSaves,totals(D())[4]]),before);
  A.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.emulateMedia({media:'print'});A.equal(await panel.isVisible(),false);A.equal(await statement.isVisible(),true);
  A.deepEqual(out,[]);A.deepEqual(errors,[]);await c.close();
  console.log('PASS',width,'saldo negativo, totais, benefício sem caixa, pendências, acessibilidade, 0 dados/0 rede externa');
 }}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
