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
  await page.goto('http://bloop.test/');
  await ready('fugu');
  await page.waitForFunction(() => document.querySelectorAll('.has-live-preview').length === 3);
  await page.waitForTimeout(500);
  await page.screenshot({path:'output/qa/home-worlds-390.png'});
  const pose = () => page.evaluate(() => {
    const scene=window.__qaPreview.scene.scenes[0];
    return scene.children.list.filter(x=>x.type==='Container').map(x=>x.list[0].list[0].vertices.slice(200,230).map(v=>[v.x,v.y]));
  });
  const before=await pose();
  await page.waitForTimeout(300);
  assert.notDeepEqual(await pose(),before,'Gameplay mesh vertices must move in all portraits.');

  for (const id of ['fugu','jellyfish','turtle','fugu']) {
    await page.locator(`.home-world-card[data-world="${id}"]`).click();
    await ready(id);
    assert.equal(await page.locator('#main-menu').isVisible(), false);
    assert.equal(await page.evaluate(() => window.__qaGame.scene.getScene('FruitScene').time.paused), false);
    await page.evaluate(() => window.__qaGame.scene.getScene('FruitScene').openMainMenu());
  }
  assert.equal(await page.evaluate(()=>window.__qaPreview.loop.running),true);
  await page.locator('#settings-button').click();
  assert.equal(await page.evaluate(()=>window.__qaPreview.loop.running),false);
  await page.locator('#atlas-button').click();
  assert.equal(await page.locator('#atlas-modal').isVisible(),true);
  await page.locator('#atlas-close-button').click();
  assert.equal(await page.locator('#settings-modal').isVisible(),true);
  await page.locator('#settings-close-button').click();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>window.__qaPreview.loop.running),false);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>window.__qaPreview.loop.running);
  assert.equal(await page.evaluate(()=>window.__qaPreview.loop.running),true);
  for (const [width,height] of [[320,568],[430,932],[844,390]]) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(600);
    await page.screenshot({path:`output/qa/home-worlds-${width}.png`});
    const bounds=await page.locator('.home-world-card').evaluateAll(cards=>cards.map(c=>({left:c.getBoundingClientRect().left,right:c.getBoundingClientRect().right,height:c.getBoundingClientRect().height})));
    assert.ok(bounds.every(r=>r.left>=0 && r.right<=width && r.height>=44));
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(failed,[]);
  assert.equal(await page.evaluate(()=>localStorage.getItem('fugu-merge-best-score-fugu')),'123');
  console.log('PASS: 3 animated portraits, direct start in all worlds, settings/Atlas return, 320/390/430/landscape, saved best.');
} finally { await browser.close(); }
