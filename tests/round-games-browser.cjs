'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const http = require('node:http');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { account, mockClientSource } = require('./synthetic-games-fixture.cjs');
const root = path.resolve(__dirname,'..');
const assets = new Set(['index.html','futebol-neon.js','futebol-billing.js','futebol-times.js','instalar-app.js','origem-site.js','futebol-theme.css','futebol-temporada.css','futebol-times.css','manifest.webmanifest','apple-touch-icon.png','icon.svg']);
const mime = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
async function main() {
  const httpServer = http.createServer((request,response)=>{
    const filename = new URL(request.url,'http://127.0.0.1').pathname.slice(1) || 'index.html';
    if (!assets.has(filename)) return response.writeHead(404).end();
    response.writeHead(200,{'Content-Type':mime[path.extname(filename)]});
    response.end(fs.readFileSync(path.join(root,filename)));
  });
  await new Promise(resolve=>httpServer.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:' + httpServer.address().port;
  let browser;
  const engine = process.env.BROWSER_ENGINE || 'chromium';
  try {
    const portable = process.env.CHROMIUM_BUNDLE && require(process.env.CHROMIUM_BUNDLE);
    for (const width of [320,390,1280]) {
      browser = await playwright[engine].launch(portable
        ? {executablePath:await portable.executablePath(),args:portable.args}
        : {executablePath:process.env.BROWSER_EXECUTABLE || undefined});
      const context = await browser.newContext({viewport:{width,height:860}, locale:'pt-BR', timezoneId:'America/Sao_Paulo', isMobile:width<600,hasTouch:width<600});
      await context.route('**/*', route=>{
        const url = route.request().url();
        if (url.startsWith(origin + '/')) return route.continue();
        if (url === 'https://esm.sh/@neon/neon-js@0.10.2') return route.fulfill({
          contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},
          body:mockClientSource() + '\nexport const createClient = newFixtureClient;'
        });
        return route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(7500);
      const pageErrors = [];
      page.on('pageerror', err=>pageErrors.push(err.message));
      await page.addInitScript(data=>localStorage.setItem('app-futebol-prod-session-v1',JSON.stringify(data)),account);
      await page.goto(origin + '/');
      await page.locator('#saveStatus').filter({hasText:'Sincronizado com o servidor'}).waitFor();
      if (width < 600) {
        const menu = page.getByRole('combobox',{name:'Ir para uma seção'});
        await menu.focus();
        await menu.selectOption('Jogos');
        assert.equal(await menu.inputValue(),'Jogos');
      } else await page.locator('#nav').getByRole('button',{name:'Jogos'}).click();
      await page.getByRole('heading',{name:'Jogos',exact:true}).waitFor();
      assert.match(await page.locator('#gamesResults').textContent(), /3 jogos/);
      assert.equal(await page.locator('.games-table tbody tr').count(), 3);
      assert.equal(await page.locator('.game-mobile-score').first().isVisible(), width < 600);
      assert.equal(await page.evaluate(()=> document.documentElement.scrollWidth <= innerWidth),true);
      assert.equal(await page.getByRole('button',{name:'Excluir jogo de 13/01/2026'}).isVisible(),false);
      await page.locator('#gamesMonth').selectOption('0');
      await page.getByLabel('Placar',{exact:true}).selectOption('missing');
      assert.equal(await page.getByText('Todos os jogos deste período já têm placar.').isVisible(),true);
      await page.getByRole('button',{name:'Limpar filtros'}).click();
      assert.equal(await page.locator('#gamesMonth').inputValue(),'-1');
      assert.equal(await page.getByLabel('Placar',{exact:true}).inputValue(),'all');
      await page.locator('#gamesMonth').selectOption('10');
      await page.getByText('Nenhum jogo em Novembro de 2026.').waitFor();
      await page.getByRole('button',{name:'Limpar filtros'}).click();
      await page.locator('summary[aria-label="Mais ações do jogo de 13/01/2026"]').click();
      let warning = '';
      page.once('dialog',dialog=>{warning=dialog.message();return dialog.dismiss();});
      await page.getByRole('button',{name:'Excluir jogo de 13/01/2026'}).click();
      assert.match(warning,/registro de pagamento/);
      assert.equal(await page.locator('.games-table tbody tr').count(),3);
      page.once('dialog',dialog=>dialog.accept());
      await page.getByRole('button',{name:'Excluir jogo de 13/01/2026'}).click();
      assert.equal(await page.locator('.games-table tbody tr').count(),2);
      assert.equal(await page.locator('#gamesResults').evaluate(n=>n===document.activeElement),true);
      await page.locator('#saveStatus').filter({hasText:'Sincronizado com o servidor'}).waitFor();
      await page.locator('#headerSettings').click();
      const confirmed = await page.locator('#lastVerifiedSync').textContent();
      assert.match(confirmed,/\d{2}\/\d{2}\/\d{2}/);
      const key = 'app-futebol-prod-cache-v1:futebol-fixture-a:ultima-sincronizacao';
      const old = await page.evaluate(key=>localStorage.getItem(key),key);
      await page.evaluate(()=>window.__futebolFixtureReadFail=true);
      await page.getByRole('button',{name:'Sincronizar agora'}).click();
      await page.locator('#saveStatus').filter({hasText:'Falha na sincronização · exibindo a cópia deste aparelho'}).waitFor();
      assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),old);
      assert.deepEqual(pageErrors,[]);
      console.log(engine + ' ' + width + ' px: navegação, jogos, filtros, exclusão e sincronização OK');
      await context.close();
      await browser.close();
      browser = null;
    }
  } finally { await browser?.close(); await new Promise(resolve=>httpServer.close(resolve)); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
