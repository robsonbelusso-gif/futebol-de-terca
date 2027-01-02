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
  db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};db['2027'].p=[{n:'José Teste',t:'🔵',a:true,v:50,m:Array(12).fill(null)}];initial=JSON.parse(JSON.stringify(db));
  window.saves=0;save=()=>window.saves++;canEdit=()=>true;document.querySelector('#year').value='2027';tab='Jogadores';render();
 });
 const search=page.locator('#player-search'),count=page.locator('#player-count'),notice='Este jogador está fora dos filtros atuais';
 await search.fill('José');
 await page.getByRole('button',{name:'Editar José Teste',exact:true}).click();
 await page.locator('#player-name').fill('Pedro Teste');
 await page.getByRole('button',{name:'Salvar jogador',exact:true}).click();
 assert((await count.textContent()).includes(notice));assert.equal(await search.inputValue(),'José');
 assert.equal(await page.getByRole('button',{name:'Editar Pedro Teste',exact:true}).count(),0);
 assert.equal(await page.evaluate(()=>window.saves),1);
 await page.locator('#player-reset').click();
 assert(!(await count.textContent()).includes(notice));assert.equal(await search.inputValue(),'');
 assert.equal(await page.getByRole('button',{name:'Editar Pedro Teste',exact:true}).count(),1);
 await page.getByRole('button',{name:'Editar Pedro Teste',exact:true}).click();
 await page.locator('#player-name').fill('Pedro Outro');
 await page.getByRole('button',{name:'Salvar jogador',exact:true}).click();
 assert(!(await count.textContent()).includes(notice));assert.equal(await page.evaluate(()=>window.saves),2);
 assert.deepEqual(await page.evaluate(()=>D().p),[{n:'Pedro Outro',t:'🔵',a:true,v:50,m:Array(12).fill(null)}]);
 assert.deepEqual(errors,[]);await page.close();console.log('PASS WebKit width '+width);
}
}finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
