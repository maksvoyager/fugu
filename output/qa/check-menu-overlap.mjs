import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.argv[2]).href);
const browser = await chromium.launch({ headless: true, executablePath: process.argv[3] });
const context = await browser.newContext({ viewport: { width: 1024, height: 1000 }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true });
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
await context.addInitScript(id => { window.__qaSelectedWorld=id; },process.argv[4] || 'jellyfish');
await context.addInitScript(() => {
  if(localStorage.getItem('qa-seeded')) return;
  localStorage.setItem('qa-seeded','true');
  localStorage.setItem('fugu-merge-language','ru');
  localStorage.setItem('fugu-merge-selected-world',window.__qaSelectedWorld);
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
 await page.goto('http://bloop.test/'); await ready(process.argv[4] || 'jellyfish');
 await page.waitForFunction(()=>document.querySelectorAll('.has-live-preview').length===3);
 await page.waitForTimeout(500);
 const positions = await page.evaluate(()=>{
   const host=document.querySelector('#menu-world-previews').getBoundingClientRect();
   const visuals=window.__qaPreview.scene.scenes[0].children.list.filter(x=>x.type==='Container');
   return [...document.querySelectorAll('.home-world-card')].map((card,i)=>{
     const r=card.querySelector('.home-world-portrait').getBoundingClientRect();
     return {world:card.dataset.world, texture:visuals[i].list[0].list[0].texture.key,
       x:visuals[i].x+host.left,y:visuals[i].y+host.top,left:r.left,right:r.right,top:r.top,bottom:r.bottom};
   });
 });
 for(const p of positions) {
   assert.equal(p.texture,p.world+'-level-1');
   assert.ok(p.x>p.left && p.x<p.right && p.y>p.top && p.y<p.bottom,JSON.stringify(p));
 }
 assert.deepEqual(errors,[]); assert.deepEqual(failed,[]);
 await page.screenshot({path:`output/qa/menu-overlap-fixed-${process.argv[4] || 'jellyfish'}.png`});
 console.log('PASS: saved world',process.argv[4] || 'jellyfish','— each animated character stays in its own card.');
} finally { await browser.close(); }
