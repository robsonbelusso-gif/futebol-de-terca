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
  window.saves=0;save=()=>window.saves++;canEdit=()=>true;document.querySelector('#year').value='2027';tab='Times';selectedTeam='🔴';render();window.before=JSON.stringify(db);
 });
 const name=page.locator('#teamName'),red=page.locator('#team-choice-red'),blue=page.locator('#team-choice-blue');
 assert.equal(await red.getAttribute('aria-pressed'),'true');
 const original=await name.inputValue();
 await name.fill('Nome rascunhado');
 let prompts=0;
 const cancel=async d=>{prompts++;assert(d.message().includes('Descartar o nome'));await d.dismiss()};
 page.once('dialog',cancel);await blue.click();
 assert.equal(prompts,1);assert.equal(await red.getAttribute('aria-pressed'),'true');assert.equal(await name.inputValue(),'Nome rascunhado');
 page.once('dialog',async d=>{prompts++;await d.accept()});await blue.click();
 assert.equal(prompts,2);assert.equal(await blue.getAttribute('aria-pressed'),'true');assert.equal(await name.inputValue(),'Azul');
 await name.fill('Outro');await name.fill('Azul');
 page.on('dialog',async d=>{prompts++;await d.dismiss()});await red.click();
 assert.equal(prompts,2);assert.equal(await red.getAttribute('aria-pressed'),'true');assert.equal(await name.inputValue(),original);
 assert(await page.evaluate(()=>window.saves===0&&JSON.stringify(db)===window.before));
 assert.deepEqual(errors,[]);await page.close();console.log('PASS WebKit width '+width);
}
}finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
