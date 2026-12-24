const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function app(){
 const nodes=new Map();
 const context=vm.createContext({neonIdentityVersion:'tab-identity-v3',requireAccountBinding(){},account:'user',currentStatus:'',Date,Math,navigator:{},document:{getElementById:()=>null},
  $:id=>{if(!nodes.has(id))nodes.set(id,{});return nodes.get(id)},
  esc:value=>String(value??'').replaceAll('<','&lt;').replaceAll('>','&gt;'),
  table:(headers,rows)=>JSON.stringify({headers,rows}),render(){}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../futebol-billing.js'),'utf8'),context);
 return {run:code=>vm.runInContext(code,context),nodes};
}
test('expired trial and pending Pix keep access locked',()=>{
 const a=app();a.run("FutebolBilling.subscription={registered:true,trial_ends_at:'2020-01-01',payment:{status:'pending'}}");
 assert.equal(a.run('FutebolBilling.allowed()'),false);assert.equal(a.run('FutebolBilling.gate()'),true);
 assert.match(a.nodes.get('out').innerHTML,/Acesso vencido/);
 assert.match(a.nodes.get('out').innerHTML,/Não estamos iniciando cobranças/);
 assert.doesNotMatch(a.nodes.get('out').innerHTML,/Já paguei|Copiar chave Pix|R\$ 19,99|FutebolBilling\.report/);
 assert.match(a.nodes.get('nav').innerHTML,/Sair/);
});
test('loading subscription hides locally cached app data',()=>{
 const a=app();a.run("$('out').innerHTML='CACHE-PRIVADO-FICTICIO';$('nav').innerHTML='Financeiro';");
 assert.equal(a.run('FutebolBilling.allowed()'),false);assert.equal(a.run('FutebolBilling.gate()'),true);
 assert.match(a.nodes.get('out').innerHTML,/Verificação de acesso/);assert.match(a.nodes.get('out').innerHTML,/Conectando/);
 assert.doesNotMatch(a.nodes.get('out').innerHTML,/CACHE-PRIVADO-FICTICIO|Financeiro/);assert.doesNotMatch(a.nodes.get('nav').innerHTML,/Financeiro/);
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
// The removed public report action must remain unavailable while charging is paused.
// Before reactivation the previous uncertain-response idempotency contract must be restored and tested end-to-end.
test('paused public Pix cannot create a request or call payment RPC; admin review remains restricted',async()=>{
 const a=app();a.run("const stored=new Map(),rpcCalls=[];localStorage={getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)};crypto={randomUUID:()=> 'request-id'};FutebolBilling.rpc=async(...args)=>{rpcCalls.push(args);throw Error('network')};FutebolBilling.subscription={registered:true,trial_ends_at:'2020-01-01',is_admin:false};");
 assert.equal(a.run('typeof FutebolBilling.report'),'undefined');assert.equal(a.run('FutebolBilling.gate()'),true);
 assert.doesNotMatch(a.nodes.get('out').innerHTML,/report\(|Já paguei|Copiar chave Pix/);
 await a.run("FutebolBilling.review('existing-payment-fixture',true)");
 assert.equal(a.run('rpcCalls.length'),0);assert.equal(a.run('stored.size'),0);assert.equal(a.run('FutebolBilling.working'),false);
});
test('legacy admin review retains explicit confirmation and handles uncertain response without issuing public Pix',async()=>{
 const a=app();a.run("const calls=[];let confirmed=false;globalThis.confirm=()=>confirmed;FutebolBilling.subscription={registered:true,exempt:true,is_admin:true};FutebolBilling.rpc=async(...args)=>{calls.push(args);throw Error('network')};");
 await a.run("FutebolBilling.review('pending-fixture',true)");assert.equal(a.run('calls.length'),0);assert.equal(a.run('FutebolBilling.working'),false);
 a.run('confirmed=true;FutebolBilling.working=true');await a.run("FutebolBilling.review('pending-fixture',true)");assert.equal(a.run('calls.length'),0);
 a.run('FutebolBilling.working=false');await a.run("FutebolBilling.review('pending-fixture',true)");
 assert.equal(a.run('calls.length'),1);assert.equal(a.run("JSON.stringify(calls[0])"),JSON.stringify(['futebol_admin_review_pix',{payment_id:'pending-fixture',approve:true}]));
 assert.match(a.run('FutebolBilling.message'),/Atualize antes de tentar novamente/);assert.equal(a.run('FutebolBilling.working'),false);assert.equal(a.run('typeof FutebolBilling.report'),'undefined');
});
