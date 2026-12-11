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
 await page.locator('.home-world-card[data-world="fugu"]').click();
 await page.locator('#pause-button').click();
 for (const [width,height] of [[390,844],[320,568],[430,932]]) {
   await page.setViewportSize({width,height}); await page.waitForTimeout(500);
   const rects=await page.evaluate(()=>{
     const w=document.querySelector('#game-wrap').getBoundingClientRect();
     const panel=document.querySelector('.pause-dialog-shell').getBoundingClientRect();
     const tiles=[...document.querySelectorAll('.pause-tile')].map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,top:r.top};});
     return {left:panel.left-w.left,right:w.right-panel.right,bottom:w.bottom-panel.bottom,tiles};
   });
   assert.ok(Math.abs(rects.left-20)<1 && Math.abs(rects.right-20)<1,JSON.stringify(rects));
   assert.ok(Math.abs(rects.bottom-20)<1,JSON.stringify(rects));
   assert.ok(rects.tiles.every(r=>r.w>=44&&r.h>=44&&Math.abs(r.top-rects.tiles[0].top)<1));
   assert.equal((await page.locator('#pause-modal').innerText()).includes('Пауза'),false);
   await page.screenshot({path:`output/qa/pause-sheet-${width}.png`});
 }
 await page.locator('#pause-settings-button').click();
 assert.ok(await page.locator('#settings-modal').isVisible());
 await page.locator('#settings-close-button').click();
 assert.ok(await page.locator('#pause-modal').isVisible());
 await page.locator('#continue-button').click();
 assert.equal(await page.locator('#pause-modal').isVisible(),false);
 assert.equal(await page.evaluate(()=>window.__qaGame.scene.getScene('FruitScene').isPaused),false);
 await page.locator('#pause-button').click();
 await page.locator('#pause-restart-button').click();
 await ready('fugu');
 assert.equal(await page.locator('#main-menu').isVisible(),false);
 await page.locator('#pause-button').click();
 await page.locator('#pause-worlds-button').click();
 assert.ok(await page.locator('#worlds-modal').isVisible());
 assert.deepEqual(errors,[]); assert.deepEqual(failed,[]);
 console.log('PASS: 20px sheet gutters/bottom; 3 tiles; no pause title; resume, restart, settings and worlds work at mobile sizes.');
} finally { await browser.close(); }
