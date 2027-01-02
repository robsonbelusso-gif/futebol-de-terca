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
  db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};db['2027'].p=[{n:'João Teste',t:'🔴',a:true},{n:'Ana Teste',t:'🔴',a:true},{n:'Bruno Teste',t:'🔵',a:true}];db['2027'].assadores=[{date:'2027-01-12',blue:'João Teste',red:'Ana Teste',done:true}];initial=JSON.parse(JSON.stringify(db));
  window.saves=0;save=()=>window.saves++;canEdit=()=>true;document.querySelector('#year').value='2027';tab='Assadores';render();window.before=JSON.stringify(db);
 });
 await page.locator('#grill-edit-0').click();
 const blue=page.locator('#grillBlue'),red=page.locator('#grillRed');
 assert.equal(await blue.inputValue(),'João Teste');assert.equal(await red.inputValue(),'Ana Teste');
 assert.equal(await blue.locator('option:checked').textContent(),'João Teste — fora da lista de ativos do time');
 assert.equal(await red.locator('option:checked').textContent(),'Ana Teste');
 assert.equal(await blue.locator('option[value="Bruno Teste"]').textContent(),'Bruno Teste');
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 assert(await page.evaluate(()=>window.saves===0&&JSON.stringify(db)===window.before));
 await page.locator('#grill-add').click();
 assert.equal(await page.locator('#grillBlue').inputValue(),'');
 assert(!(await page.locator('#grillBlue').textContent()).includes('fora da lista'));
 assert(!(await page.locator('#grillRed').textContent()).includes('fora da lista'));
 assert(await page.evaluate(()=>window.saves===0&&JSON.stringify(db)===window.before));
 assert.deepEqual(errors,[]);await page.close();console.log('PASS WebKit width '+width);
}
}finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
