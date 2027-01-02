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
  window.saves=0;save=()=>window.saves++;canEdit=()=>true;document.querySelector('#year').value='2027';tab='Jogos';gamesMonth=-1;gamesScoreFilter='played';render();
 });
 const focus=()=>page.evaluate(()=>document.activeElement.id);
 await page.getByRole('button',{name:'+ Jogo',exact:true}).click();
 await page.locator('#gd').fill('2027-01-05');
 await page.locator('#gr').fill('0');
 await page.locator('#gb').fill('0');
 await page.getByRole('button',{name:'Salvar jogo',exact:true}).click();
 assert.equal(await focus(),'gamesResults');
 assert.equal(await page.locator('#gamesScoreFilter').inputValue(),'played');
 assert.equal(await page.locator('#gd').count(),0);
 assert.deepEqual(await page.evaluate(()=>D().g),[['2027-01-05',0,0,100,null]]);
 assert.equal(await page.evaluate(()=>window.saves),1);
 await page.getByRole('button',{name:'Editar / Placar',exact:true}).click();
 await page.locator('#gr').fill('3');
 await page.locator('#gb').fill('');
 page.once('dialog',d=>d.dismiss());
 await page.getByRole('button',{name:'Salvar jogo',exact:true}).click();
 assert.equal(await page.locator('#gd').count(),1);
 assert.notEqual(await focus(),'gamesResults');
 assert.equal(await page.locator('#gr').inputValue(),'3');
 assert.equal(await page.evaluate(()=>window.saves),1);
 await page.locator('#gb').fill('2');
 await page.getByRole('button',{name:'Salvar jogo',exact:true}).click();
 assert.equal(await focus(),'gamesResults');
 assert.deepEqual(await page.evaluate(()=>D().g),[['2027-01-05',3,2,100,null]]);
 assert.equal(await page.evaluate(()=>window.saves),2);
 assert.deepEqual(errors,[]);await page.close();console.log('PASS WebKit width '+width);
}
}finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
