const {webkit}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(root+'/index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const script=fs.readFileSync(root+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const neon=fs.readFileSync(root+'/futebol-neon.js','utf8');
(async()=>{const browser=await webkit.launch({headless:true});try{
for(const width of [320,390,1280]){
 const page=await browser.newPage({viewport:{width,height:850}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',r=>r.request().url()==='https://fixture.invalid/'?r.fulfill({contentType:'text/html',body:html}):r.abort());
 await page.goto('https://fixture.invalid/');
 await page.addScriptTag({content:script});
 await page.addScriptTag({path:root+'/futebol-times.js'});
 await page.addScriptTag({content:neon.slice(0,neon.lastIndexOf('\nstartApp();'))});
 await page.evaluate(()=>{
  function blankYear(){return{p:[{n:'Teste',t:'🔴',a:true,v:50,m:Array(12).fill(null)}],g:[],fine:[],s:{},assadores:[],f:{'Horário (Campo)':Array(12).fill(null),Extra:Array(12).fill(null),Churrasco:Array(12).fill(null),'Outras Entradas/Saldos':Array(12).fill(null)}}}
  db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};initial=JSON.parse(JSON.stringify(db));window.saves=0;save=()=>window.saves++;window.before=JSON.stringify(db);
  document.querySelector('#year').value='2027';tab='Mensalidades';month=-1;render();
 });
 const buttons=page.getByRole('button',{name:/Abrir mês de .* de 2027/});
 assert.equal(await buttons.count(),12);
 await page.getByRole('button',{name:'Abrir mês de Janeiro de 2027',exact:true}).click();
 assert.equal(await page.locator('#monthlyMonth').inputValue(),'0');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'monthlyMonth');
 await page.evaluate(()=>setViewMonth(-1));
 const december=page.getByRole('button',{name:'Abrir mês de Dezembro de 2027',exact:true});
 await december.focus();await december.press('Enter');
 assert.equal(await page.locator('#monthlyMonth').inputValue(),'11');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'monthlyMonth');
 assert(await page.evaluate(()=>JSON.stringify(db)===window.before&&window.saves===0));
 assert.deepEqual(errors,[]);await page.close();console.log('PASS WebKit width '+width);
}
}finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
