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
  db={'2026':blankYear(),'2027':blankYear(),_appConfig:{}};db['2027'].teams=defaultTeams();db['2027'].teams[0].name='Time A & B';db['2027'].teams[1].name='Time <Azul>';
  db['2027'].g=[['2027-01-05',0,0,100,null],['2027-01-05',2,1,100,'2027-01-05']];
  initial=JSON.parse(JSON.stringify(db));window.saves=0;save=()=>window.saves++;canEdit=()=>true;
  document.querySelector('#year').value='2027';tab='Contas a pagar';payablesFilter='all';render();window.before=JSON.stringify(db);
 });
 assert.deepEqual(await page.locator('.payables-score').allTextContents(),['Time A & B 0 × 0 Time <Azul>','Time A & B 2 × 1 Time <Azul>']);
 const pay=page.getByRole('button',{name:/Confirmar pagamento.*Time A & B 0 × 0 Time <Azul>/}),undo=page.getByRole('button',{name:/Estornar.*Time A & B 2 × 1 Time <Azul>/});
 assert.equal(await pay.count(),1);assert.equal(await undo.count(),1);
 let count=0;page.once('dialog',async d=>{assert(d.message().includes('Time A & B 0 × 0 Time <Azul>'));count++;await d.dismiss()});await pay.click();assert.equal(count,1);
 page.once('dialog',async d=>{assert(d.message().includes('Time A & B 2 × 1 Time <Azul>'));count++;await d.dismiss()});await undo.click();assert.equal(count,2);
 assert(await page.evaluate(()=>window.saves===0&&JSON.stringify(db)===window.before));
 assert.deepEqual(errors,[]);await page.close();console.log('PASS WebKit width '+width);
}
}finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
