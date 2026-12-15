const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function app(){
 const nodes=new Map();
 const context=vm.createContext({account:'user',Date,Math,navigator:{},document:{getElementById:()=>null},
  $:id=>{if(!nodes.has(id))nodes.set(id,{});return nodes.get(id)},
  esc:value=>String(value??'').replaceAll('<','&lt;').replaceAll('>','&gt;'),
  table:(headers,rows)=>JSON.stringify({headers,rows}),render(){}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../futebol-billing.js'),'utf8'),context);
 return {run:code=>vm.runInContext(code,context),nodes};
}
test('expired trial and pending Pix keep access locked',()=>{
 const a=app();a.run("FutebolBilling.subscription={registered:true,trial_ends_at:'2020-01-01',payment:{status:'pending'}}");
 assert.equal(a.run('FutebolBilling.allowed()'),false);assert.equal(a.run('FutebolBilling.gate()'),true);
 assert.match(a.nodes.get('out').innerHTML,/Aguardando conferência/);
});
test('loading subscription hides locally cached app data',()=>{
 const a=app();assert.equal(a.run('FutebolBilling.gate()'),true);assert.match(a.nodes.get('out').innerHTML,/verificar sua assinatura/);
});
test('owner exemption and paid access allow app use',()=>{
 const a=app();a.run('FutebolBilling.subscription={exempt:true}');assert.equal(a.run('FutebolBilling.allowed()'),true);
 assert.match(a.run('FutebolBilling.panel()'),/isento/);assert.doesNotMatch(a.run('FutebolBilling.panel()'),/Já paguei/);
 a.run("FutebolBilling.subscription={paid_until:'2099-01-01'}");assert.equal(a.run('FutebolBilling.allowed()'),true);
});
test('admin is hidden from ordinary users and escapes customer text',()=>{
 const a=app();a.run('FutebolBilling.subscription={is_admin:false}');assert.equal(a.run('FutebolBilling.adminPanel()'),'');
 a.run("FutebolBilling.subscription.is_admin=true;FutebolBilling.admin={alerts:1,total:1,users:[{email:'<script>',group_name:'<img>',new_user:true}]}");
 const html=a.run('FutebolBilling.adminPanel()');assert.doesNotMatch(html,/<script>|<img>/);assert.match(html,/Novo cadastro/);
});
test('uncertain Pix response keeps idempotency key for a safe retry',async()=>{
 const a=app();a.run("const stored=new Map();localStorage={getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)};crypto={randomUUID:()=> 'request-id'};FutebolBilling.rpc=async()=>{throw Error('network')}");
 await a.run('FutebolBilling.report()');assert.equal(a.run("stored.get('futebol-pix-request:user')"),'request-id');assert.equal(a.run('FutebolBilling.working'),false);
});
