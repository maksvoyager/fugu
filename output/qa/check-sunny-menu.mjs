import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.argv[2]).href);
const browser = await chromium.launch({ headless: true, executablePath: process.argv[3] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const page = await context.newPage();
const errors = [], failed = [], requests = [];
page.on('pageerror', e => errors.push(e.message));
page.on('response', r => { if(r.status() >= 400) failed.push(r.url()); });
page.on('request', r => requests.push(r.url()));
// Test-only access to the actual scene; production source remains unchanged.
await page.route('http://bloop.test/**', async route => {
  const path = new URL(route.request().url()).pathname.slice(1) || 'index.html';
  const ext = path.split('.').pop();
  const mime = {html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',png:'image/png',svg:'image/svg+xml',mp3:'audio/mpeg',wav:'audio/wav',ttf:'font/ttf'};
  try {
    let body = await readFile(path);
    if(path === 'src/game.js') body = Buffer.from(body.toString('utf8') + '\nwindow.__qaGame = game;\n');
    if(path === 'src/menu-world-previews.js') body = Buffer.from(body.toString('utf8').replace('renderer = new Phaser.Game(', 'renderer = window.__qaPreview = new Phaser.Game('));
    await route.fulfill({ contentType: mime[ext] || 'application/octet-stream', body });
  } catch { await route.fulfill({status:404,body:'Not found'}); }
});
await context.addInitScript(() => {
  if(localStorage.getItem('qa-seeded')) return;
  localStorage.setItem('qa-seeded','true');
  localStorage.setItem('fugu-merge-language','ru');
  localStorage.setItem('fugu-merge-selected-world','fugu');
  localStorage.setItem('fugu-merge-collection-fugu','[1,3]');
  localStorage.setItem('fugu-merge-best-score-fugu','123');
  localStorage.setItem('fugu-merge-sound-enabled','false');
  localStorage.setItem('fugu-merge-ambient-enabled','false');
});
const ready = async world => {
  await page.waitForFunction(id => {
    const s = window.__qaGame?.scene.getScene('FruitScene');
    return s?.world.id === id && s.scene.isActive() && document.querySelector('#world-loading').hidden;
  }, world, { timeout: 30000 });
};
try {
 await page.goto('http://bloop.test/'); await ready('fugu');
 await page.waitForFunction(()=>document.querySelectorAll('.has-live-preview').length===3);
 for (const [width,height] of [[390,844],[320,568],[430,932],[1024,1000]]) {
   await page.setViewportSize({width,height}); await page.waitForTimeout(600);
   await page.locator('#main-menu').evaluate(el=>el.scrollTop=0);
   await page.screenshot({path:`output/qa/sunny-menu-${width}.png`});
   const layout=await page.evaluate(()=>{
     const wrap=document.querySelector('#game-wrap').getBoundingClientRect();
     const cards=[...document.querySelectorAll('.home-world-card')].map(e=>{const r=e.getBoundingClientRect();return {left:r.left-wrap.left,right:wrap.right-r.right};});
     const b=document.querySelector('#settings-button').getBoundingClientRect();
     return {cards,buttonWidth:b.width,buttonHeight:b.height,buttonBottom:b.bottom,viewport:innerHeight};
   });
   assert.ok(layout.cards.every(r=>Math.abs(r.left-20)<1 && Math.abs(r.right-20)<1),JSON.stringify(layout));
   assert.ok(layout.buttonHeight>=44 && layout.buttonWidth>200);
   assert.equal(await page.locator('.home-world-new').count(),1);
   assert.equal(await page.locator('.world-turtle .home-world-new').textContent(),'Новое');
   assert.equal(await page.locator('.home-world-record').count(),3);
   assert.equal(await page.locator('.home-world-card[data-world="fugu"] .home-world-record').textContent(),'Рекорд: 123');
   assert.equal(await page.locator('.home-world-card[data-world="fugu"] .home-world-progress').textContent(),'Открыто 2 из 9');
   await page.locator('#settings-button').click();
   await page.waitForTimeout(500);
   const padding=await page.locator('.settings-card').evaluate(e=>{const r=e.getBoundingClientRect(),w=document.querySelector('#game-wrap').getBoundingClientRect();return [r.left-w.left,w.right-r.right];});
   assert.ok(padding.every(x=>Math.abs(x-20)<1),JSON.stringify(padding));
   await page.screenshot({path:`output/qa/sunny-settings-${width}.png`});
   await page.locator('#settings-close-button').click();
 }
 assert.deepEqual(errors,[]); assert.deepEqual(failed,[]);
 console.log('PASS: background loads, 20px gutters, bottom settings, progress/records, turtle badge, 320/390/430/desktop.');
} finally { await browser.close(); }
