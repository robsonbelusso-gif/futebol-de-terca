const { test } = require('node:test');
const a = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = p => fs.readFileSync(require('node:path').join(__dirname,'..',p),'utf8');
test('login and recovery stay enabled; public entry points no longer collect registrations', () => {
  const source = read('futebol-neon.js');
  const login = source.slice(source.indexOf('function syncPanel()'), source.indexOf('function togglePassword('));
  for (const text of ['login(event)', 'loginWithCode(event)', 'Esqueci minha senha', 'Novos cadastros estão pausados']) a.ok(login.includes(text));
  a.doesNotMatch(login,/cadastro\.html|Começar período gratuito|R\$ 19,99/);
  for (const page of ['cadastro.html','teste-cadastro/index.html']) {
    const html=read(page); a.match(html,/Novos cadastros estão pausados/); a.doesNotMatch(html,/<form\b|<input\b|<textarea\b|<select\b|\bonsubmit\s*=|\bonclick\s*=/i);
    const scripts=Array.from(html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi));
    for(const script of scripts){a.match(script[1],/\bsrc=["']\.\/origem-site\.js\?v=1["']/);a.equal(script[2].trim(),'');}
    a.equal(scripts.length,page==='cadastro.html'?1:0);
  }
  a.doesNotMatch(read('origem-site.js'),/\bfetch\s*\(|XMLHttpRequest|\.rpc\s*\(|signUp\s*\(/);
  a.match(login,/https:\/\/sodotarp\.com\.br\/demonstracoes\/futebol\.html/);
  a.doesNotMatch(login,/teste-gratis|signUp\s*\(/);
  a.match(read('senha.html'), /request-form/);
  a.match(read('senha.js'), /client.requestPasswordReset/);
  a.doesNotMatch(read('senha.js'), /signUp\.email/);
});
test('exemption remains effective and expired UI cannot solicit a Pix', () => {
  const nodes = {nav:{},out:{}};
  const ctx = vm.createContext({neonIdentityVersion:'tab-identity-v3',requireAccountBinding(){},account:'fixture',Date,Math,$:id=>nodes[id],esc:String,currentStatus:''});
  const run = code=>vm.runInContext(code,ctx);
  run(read('futebol-billing.js'));
  run('FutebolBilling.subscription={registered:true,exempt:true}');
  a.equal(run('FutebolBilling.allowed()'),true);
  a.equal(run('FutebolBilling.gate()'),false);
  a.match(run('FutebolBilling.panel()'),/isento/);
  run('FutebolBilling.subscription={registered:true,trial_ends_at:"2020-01-01"}');
  a.equal(run('FutebolBilling.gate()'),true);
  a.match(nodes.out.innerHTML,/Não estamos iniciando cobranças/);
  a.doesNotMatch(nodes.out.innerHTML,/Já paguei|Copiar chave Pix|R\$ 19,99/);
});
test('cached PWA references the exact current versions of login and billing',()=> {
  const html=read('index.html'),worker=read('futebol-worker.js');
  for(const file of ['futebol-neon.js','futebol-billing.js']){
    const asset=html.match(new RegExp(file.replaceAll('.','\\.')+'\\?v=[a-z0-9-]+','i'));
    a.ok(asset,file);a.equal(worker.split(asset[0]).length-1,1,asset[0]);
    a.ok(fs.existsSync(require('node:path').join(__dirname,'..',file)),file);
  }
});
const modulePath = process.env.PGLITE_MODULE;
test('safe SQL pause leaves exemption intact and refuses to run against a paying or trial dataset', {skip:!modulePath}, async()=>{
  const {PGlite}=await import(modulePath);
  const db=new PGlite();
  try {
    await db.exec(`
      CREATE ROLE authenticated;
      CREATE TABLE futebol_group_subscription(exempt boolean,paid_until timestamptz);
      CREATE TABLE futebol_pix_reports(status text);
      INSERT INTO futebol_group_subscription VALUES(true,null);
      CREATE FUNCTION futebol_start_trial(text) RETURNS boolean LANGUAGE SQL AS 'SELECT true';
      CREATE FUNCTION futebol_report_pix(uuid) RETURNS boolean LANGUAGE SQL AS 'SELECT true';
      CREATE FUNCTION futebol_subscription_status() RETURNS boolean LANGUAGE SQL AS 'SELECT true';
    `);
    await db.exec("INSERT INTO futebol_group_subscription VALUES(false,null)");
    const sql=read('supabase/futebol-pausa-comercial.sql');
    await a.rejects(db.exec(sql),/revisão antes da pausa/);
    a.equal((await db.query("SELECT has_function_privilege('authenticated','futebol_start_trial(text)','EXECUTE') ok")).rows[0].ok,true);
    await db.exec("DELETE FROM futebol_group_subscription WHERE NOT exempt");
    await db.exec(sql);
    const result=await db.query(`
      SELECT has_function_privilege('authenticated','futebol_start_trial(text)','EXECUTE') AS trial,
             has_function_privilege('authenticated','futebol_report_pix(uuid)','EXECUTE') AS pix,
             has_function_privilege('authenticated','futebol_subscription_status()','EXECUTE') AS status,
             (SELECT count(*)::int FROM futebol_group_subscription WHERE exempt) AS exempt`);
    a.deepEqual(result.rows[0],{trial:false,pix:false,status:true,exempt:1});
  }finally{await db.close();}
});
