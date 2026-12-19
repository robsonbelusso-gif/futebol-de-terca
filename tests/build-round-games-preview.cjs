'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {account,mockClientSource} = require('./synthetic-games-fixture.cjs');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const scripts = [];
let page = read('index.html').replace(/<link\b[^>]*>/g, tag => {
  const match = tag.match(/href="(?:\.\/)?([^"?]+)(?:\?[^"]*)?"/);
  if (!match) return tag;
  if (match[1].endsWith('.css')) return '<style>' + read(match[1]) + '</style>';
  return '';
}).replace(/<script src="([^"?]+)(?:\?[^"]*)?" defer><\/script>/g, (_, file) => {
  if (file.includes('instalar-app') || file.includes('origem-site')) return '';
  let source = read(file);
  if (file === 'futebol-neon.js') {
    source = source.replace(/function loadNeonModule\(\) \{[\s\S]*?(?=^const privateConfigKey)/m,
      'function getNeonClient() { return Promise.resolve(fixtureClient); }\n');
    source = source.replace(/if \('serviceWorker' in navigator[\s\S]*$/, '');
  }
  scripts.push(source);
  return '';
}).replace(/<meta property="og:[^>]+>/g,'');
const fixture = '<script>const fixtureClient = (() => {' + mockClientSource() + '\nreturn newFixtureClient();})();\n' + `
  try {
    localStorage.setItem('app-futebol-prod-session-v1', JSON.stringify(${JSON.stringify(account)}));
    localStorage.removeItem('app-futebol-prod-cache-v1:futebol-fixture-a');
    localStorage.removeItem('app-futebol-prod-cache-v1:futebol-fixture-a:ultima-sincronizacao');
    localStorage.removeItem('app-futebol-prod-config-v1');
    localStorage.removeItem('futebol-jogos-periodo-v1');
    localStorage.setItem('futebol-view-preferences-v1','{"year":"2026","month":-1}');
  } catch {}
  document.addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault(); }, true);
</script>`;
const banner = '<aside style="background:#fff0ce;color:#352100;padding:12px 18px;font:600 .875rem system-ui">Demonstração do Futebol · dados fictícios. Nada altera o aplicativo real. <button type="button" onclick="selectTab(&quot;Jogos&quot;)">Abrir Jogos</button> <button type="button" onclick="window.__futebolFixtureReadFail=!window.__futebolFixtureReadFail;this.textContent=window.__futebolFixtureReadFail?&quot;Restaurar sincronização de teste&quot;:&quot;Simular falha de sincronização&quot;;sync()">Simular falha de sincronização</button></aside>';
page = page.replace('</head>', `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'">
<style>#headerSignOut,.signed-in input[type=file],[data-install-app]{display:none!important}</style></head>`)
  .replace(/<body[^>]*>/, match=>match + banner)
  .replace('</body>',()=>fixture + scripts.map(s=>'<script>'+s.replace(/<\/script/gi,'<\\/script')+'</script>').join('') + '</body>');
if (!page.includes('function getNeonClient() { return Promise.resolve(fixtureClient); }') || page.includes('return neonModule') || page.includes('<script src=') || page.includes('serviceWorker.register(')) throw Error('A prévia não ficou isolada');
process.stdout.write(page);
