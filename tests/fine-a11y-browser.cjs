const {webkit}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const raw=fs.readFileSync(root+'/index.html','utf8');
const html=raw.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const script=raw.match(/<script>([\s\S]*?)<\/script>/)[1];
const neon=fs.readFileSync(root+'/futebol-neon.js','utf8');
(async()=>{const browser=await webkit.launch({headless:true});try{
for(const width of [320,390,1280]){
 const page=await browser.newPage({viewport:{width,height:850}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',r=>r.request().url()==='https://fixture.invalid/'?r.fulfill({contentType:'text/html',body:html}):r.abort());
 await page.goto('https://fixture.invalid/');
 await page.addScriptTag({content:script});await page.addScriptTag({path:root+'/futebol-times.js'});
 await page.addScriptTag({content:neon.slice(0,neon.lastIndexOf('\nstartApp();'))});
 await page.evaluate(()=>{
  function blankYear(){return{p:[],g:[],fine:[{n:'Teste',reason:'Atraso',v:10,paid:false},{n:'Teste',reason:'Falta',v:20,paid:true},{n:'Teste',reason:'Atraso',v:30,paid:false}],s:{},assadores:[],f:{'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),Churrasco:Array(12).fill(null),'Outras Entradas/Saldos':Array(12).fill(null)}}}
  db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};initial=JSON.parse(JSON.stringify(db));window.saves=0;save=()=>window.saves++;window.before=JSON.stringify(db);
  canEdit=()=>true;document.querySelector('#year').value='2027';tab='Multas';fineStatus='all';render();
 });
 const expected=[['Confirmar recebimento','Atraso','10,00'],['Estornar pagamento','Falta','20,00'],['Confirmar recebimento','Atraso','30,00']];
 for(const [action,reason,price] of expected){
   assert.equal(await page.getByRole('button',{name:new RegExp(action+' de Teste · '+reason+' · R\\$\\s*'+price)}).count(),1);
   assert.equal(await page.getByRole('button',{name:new RegExp('Excluir multa de Teste · '+reason+' · R\\$\\s*'+price)}).count(),1);
 }
 assert.equal(await page.locator('.fine-row').count(),3);
 await page.locator('#fineFilter').selectOption('pending');
 assert.equal(await page.locator('.fine-row').count(),2);assert.equal(await page.getByRole('button',{name:/Estornar pagamento de Teste/}).count(),0);
 await page.locator('#fineFilter').selectOption('paid');
 assert.equal(await page.locator('.fine-row').count(),1);assert.equal(await page.getByRole('button',{name:/Estornar pagamento de Teste · Falta/}).count(),1);
 await page.evaluate(()=>{canEdit=()=>false;fineStatus='all';render()});
 assert.equal(await page.getByRole('button',{name:/Excluir multa de Teste/}).count(),0);
 assert.equal(await page.locator('.fine-row').count(),3);
 assert(await page.evaluate(()=>JSON.stringify(db)===window.before&&window.saves===0));
 assert.deepEqual(errors,[]);await page.close();console.log('PASS WebKit width '+width);
}
}finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
