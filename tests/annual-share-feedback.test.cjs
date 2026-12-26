const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const start=html.indexOf('const annualShareCopies = new WeakMap();');
const source=html.slice(start<0?html.indexOf('async function copyAnnualShare'):start,html.indexOf('function renderAnnualStatement'));
function fixture(){
  const attempts=[],observers=new Set(),feedback={textContent:''};
  const box={value:'Prestação de contas · 2026\nSaldo fictício: R$ 100,00',focused:0,selected:0,selection:null,
    focus(){this.focused++},select(){this.selected++},setSelectionRange(...range){this.selection=range}};
  const panel={isConnected:true,_open:true,get open(){return this._open},set open(value){
    if(value===this._open)return;this._open=value;
    for(const observer of observers){
      observer.records.push({attributeName:'open'});
      queueMicrotask(()=>{const records=observer.takeRecords();if(records.length)observer.callback(records);});
    }
  },querySelector(selector){return selector==='textarea'?box:feedback}};
  class MutationObserver{
    constructor(callback){this.callback=callback;this.records=[]}
    observe(target,options){assert.equal(target,panel);assert.equal(options.attributes,true);assert.equal(options.attributeFilter.join(','),'open');observers.add(this)}
    disconnect(){observers.delete(this);this.records=[]}
    takeRecords(){return this.records.splice(0)}
  }
  const clipboard={writeText(text){return new Promise((resolve,reject)=>attempts.push({text,resolve,reject}))}};
  const ctx=vm.createContext({MutationObserver,navigator:{clipboard},button:{closest(){return panel}}});
  vm.runInContext(source,ctx);
  return {panel,observers,feedback,box,attempts,copy:()=>vm.runInContext('copyAnnualShare(button)',ctx)};
}
test('annual copy: normal success shows feedback only; same exact summary copied',async()=>{
  const f=fixture(),run=f.copy();
  assert.equal(f.attempts[0].text,f.box.value);
  f.attempts[0].resolve();await run;
  assert.match(f.feedback.textContent,/Resumo copiado/);assert.equal(f.box.focused,0);assert.equal(f.observers.size,0);
});
test('annual copy: normal rejection keeps manual copy accessible',async()=>{
  const f=fixture(),run=f.copy();
  f.attempts[0].reject(Error('blocked'));await run;
  assert.match(f.feedback.textContent,/Não foi possível/);assert.equal(f.box.focused,1);assert.equal(f.box.selected,1);
  assert.deepEqual(f.box.selection,[0,f.box.value.length]);assert.equal(f.observers.size,0);
});
test('annual copy: older rejection cannot focus/select after newer success',async()=>{
  const f=fixture(),older=f.copy(),newer=f.copy();
  assert.equal(f.observers.size,1);
  f.attempts[1].resolve();await newer;f.attempts[0].reject(Error('blocked'));await older;
  assert.match(f.feedback.textContent,/Resumo copiado/);assert.equal(f.box.focused,0);assert.equal(f.observers.size,0);
});
test('annual copy: older success cannot replace newer fallback',async()=>{
  const f=fixture(),older=f.copy(),newer=f.copy();
  f.attempts[1].reject(Error('blocked'));await newer;f.attempts[0].resolve();await older;
  assert.match(f.feedback.textContent,/Não foi possível/);assert.equal(f.box.focused,1);
});
test('annual copy: closed then reopened invalidates older rejection, fresh click succeeds',async()=>{
  const f=fixture(),run=f.copy();
  f.panel.open=false;f.panel.open=true;await Promise.resolve();
  f.attempts[0].reject(Error('blocked'));await run;
  assert.equal(f.feedback.textContent,'');assert.equal(f.box.focused,0);assert.equal(f.observers.size,0);
  const next=f.copy();f.attempts[1].resolve();await next;assert.match(f.feedback.textContent,/Resumo copiado/);
});
test('annual copy: pending close/reopen records prevent stale success even before observer dispatch',async()=>{
  const f=fixture(),run=f.copy();
  f.attempts[0].resolve();f.panel.open=false;f.panel.open=true;
  await run;assert.equal(f.feedback.textContent,'');assert.equal(f.observers.size,0);
});
test('annual copy: previous feedback cleared immediately and closed/disconnected requests rejected',async()=>{
  const f=fixture(),first=f.copy();f.attempts[0].resolve();await first;
  const next=f.copy();assert.equal(f.feedback.textContent,'');
  f.panel.isConnected=false;f.attempts[1].reject(Error('blocked'));await next;
  assert.equal(f.feedback.textContent,'');assert.equal(f.box.focused,0);assert.equal(f.observers.size,0);
  await f.copy();f.panel.isConnected=true;f.panel.open=false;await f.copy();assert.equal(f.attempts.length,2);
});
