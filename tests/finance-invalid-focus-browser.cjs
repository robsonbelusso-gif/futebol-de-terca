const {webkit}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const raw=fs.readFileSync(root+'/index.html','utf8');
const html=raw.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const script=raw.match(/<script>([\s\S]*?)<\/script>/)[1];
const neon=fs.readFileSync(root+'/futebol-neon.js','utf8');
(async()=>{const browser=await webkit.launch({headless:true});try{
for(const width of [320,390,1280]){
 const page=await browser.newPage({viewport:{width,height:850}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>r.request().url()==='https://fixture.invalid/'?r.fulfill({contentType:'text/html',body:html}):r.abort());
 await page.goto('https://fixture.invalid/');
 await page.addScriptTag({content:script});await page.addScriptTag({path:root+'/futebol-times.js'});
 await page.addScriptTag({content:neon.slice(0,neon.lastIndexOf('\nstartApp();'))});
 await page.evaluate(()=>{
  function blankYear(){return{p:[],g:[],fine:[],s:{},assadores:[],f:{'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),Churrasco:Array(12).fill(null),'Outras Entradas/Saldos':Array(12).fill(null)}}}
  db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};initial=JSON.parse(JSON.stringify(db));
  window.saves=0;save=()=>window.saves++;canEdit=()=>true;document.querySelector('#year').value='2027';tab='Financeiro';month=0;render();window.before=JSON.stringify(db);
 });
 for(const [prefix,button] of [['extra','Salvar despesa'],['income','Salvar entrada']]){
  await page.evaluate(()=>{extraDraft=null;incomeDraft=null;render()});
  await page.locator('#'+prefix+'-add').click();
  const desc=page.locator('#'+prefix+'-description'),val=page.locator('#'+prefix+'-value');
  const click=()=>page.getByRole('button',{name:button,exact:true}).click();
  const focus=()=>page.evaluate(()=>document.activeElement.id);
  const error=page.locator('#'+prefix+'-error');
  await desc.fill('Compra de teste');await val.fill('0');await click();
  assert.equal(await focus(),prefix+'-value');assert(await error.isVisible());assert.equal(await desc.inputValue(),'Compra de teste');assert.equal(await val.inputValue(),'0');
  await desc.fill('   ');await val.fill('12,34');await click();
  assert.equal(await focus(),prefix+'-description');assert(await error.isVisible());assert.equal(await val.inputValue(),'12,34');
  await desc.fill('');await click();assert.equal(await focus(),prefix+'-description'); // native required guard
  if(prefix==='income'){
   await desc.fill('Teste');await val.fill('12,34');
   await page.locator('#income-cash').evaluate(el=>{el.selectedIndex=-1});
   await click();assert.equal(await focus(),'income-cash');assert(await error.isVisible());
  }
  assert(await page.evaluate(()=>JSON.stringify(db)===window.before&&window.saves===0));
 }
 assert.deepEqual(errors,[]);await page.close();console.log('PASS WebKit width '+width);
}
}finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
