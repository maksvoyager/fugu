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
 await page.locator('#home-worlds [data-world="fugu"]').click();
 for (const [width,height,id] of [[390,844,'fugu'],[320,568,'jellyfish'],[430,932,'turtle'],[390,844,'fugu']]) {
   await page.setViewportSize({width,height});
   await page.locator('#pause-button').click();
   await page.locator('#pause-worlds-button').click();
   await page.waitForTimeout(500);
   assert.equal(await page.locator('#worlds-grid .home-world-card').count(),3);
   assert.equal(await page.locator('#worlds-grid .home-world-record').count(),3);
   assert.equal(await page.locator('#worlds-grid .home-world-new').count(),1);
   assert.equal(await page.locator('#worlds-grid .has-live-preview').count(),3);
   assert.equal(await page.locator('canvas').count(),2,'One gameplay canvas plus one shared preview renderer.');
   const placement=await page.evaluate(()=>{
     const host=document.querySelector('#menu-world-previews').getBoundingClientRect();
     const wrap=document.querySelector('#game-wrap').getBoundingClientRect();
     const visuals=window.__qaPreview.scene.scenes[0].children.list.filter(x=>x.type==='Container');
     return [...document.querySelectorAll('.home-world-card')].map((c,i)=>{const a=c.querySelector('.home-world-portrait').getBoundingClientRect(),r=c.getBoundingClientRect();return {left:r.left-wrap.left,right:wrap.right-r.right,y:visuals[i].y+host.top,top:a.top,bottom:a.bottom};});
   });
   assert.ok(placement.every(p=>Math.abs(p.left-20)<1&&Math.abs(p.right-20)<1&&p.y>p.top&&p.y<p.bottom),JSON.stringify(placement));
   await page.screenshot({path:`output/qa/shared-world-cards-${width}-${id}.png`});
   await page.locator('#worlds-close-button').click();
   assert.ok(await page.locator('#pause-modal').isVisible());
   assert.equal(await page.locator('#main-menu #home-worlds .home-world-card').count(),3);
   await page.locator('#pause-worlds-button').click();
   await page.locator(`#worlds-grid .home-world-card[data-world="${id}"]`).click();
   await ready(id);
   assert.equal(await page.locator('#worlds-modal').isVisible(),false);
   assert.equal(await page.locator('#pause-modal').isVisible(),false);
   assert.equal(await page.evaluate(()=>window.__qaGame.scene.getScene('FruitScene').time.paused),false);
 }
 assert.deepEqual(errors,[]); assert.deepEqual(failed,[]);
 console.log('PASS: shared animated cards in both menus, stats/badge, 20px margins, close/resume/switch, 2 canvases across repeated moves.');
} finally { await browser.close(); }
